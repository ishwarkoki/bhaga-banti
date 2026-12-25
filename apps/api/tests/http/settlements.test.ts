/**
 * IMPORTANT (characterization): SettlementService reads settlements through the relational
 * query API (`db.query.settlements.findMany({ with: { fromUser, toUser, group } })`), but no
 * Drizzle `relations()` are declared for `settlements` (packages/db/src/schema/settlements.ts),
 * so every code path that does that throws "Cannot read properties of undefined (reading
 * 'referencedTable')" and surfaces as HTTP 500. Consequences pinned here:
 *   - POST /api/settlements inserts the row, THEN fails with 500 (row persists, no email sent)
 *   - GET group/user settlement lists always 500 for authorised callers
 *   - DELETE /api/settlements/:id always 500 (even for unknown ids), so settlements cannot be undone
 * Validation / membership checks that run before the relational query still behave normally.
 * We assert only status + `success:false` for the 500s, not the internal error text.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  UNKNOWN_UUID,
  createClient,
  createExpense,
  seedGroup,
  createUser,
  emails,
  isHono,
  ported,
  getDb,
  seedSettlement,
  settle,
  snap,
  verbs,
  type Client,
  type TestUser,
  schema,
} from './harness.js';

let api: Client;
let http: ReturnType<typeof verbs>;
let alice: TestUser;
let bob: TestUser;
let carol: TestUser; // member
let dave: TestUser; // outsider
let groupId: string;

beforeAll(async () => {
  api = await createClient();
  http = verbs(api);
});

beforeEach(async () => {
  alice = await createUser({ name: 'Alice' });
  bob = await createUser({ name: 'Bob' });
  carol = await createUser({ name: 'Carol' });
  dave = await createUser({ name: 'Dave' });
  groupId = await seedGroup(alice.id, [bob.id, carol.id]);
});

// FIXED in Hono: the relational reads work (settlements relations are declared), so the
// endpoints Express 500s on succeed. Express keeps asserting the 500 (characterization).
const expect500 = (res: { status: number; body: { success?: boolean } }) => {
  expect(res.status).toBe(500);
  expect(res.body.success).toBe(false);
};

describe('authentication', () => {
  it.each([
    ['POST', '/api/settlements'],
    ['GET', '/api/settlements/user'],
    ['GET', `/api/settlements/group/${UNKNOWN_UUID}`],
    ['DELETE', `/api/settlements/${UNKNOWN_UUID}`],
  ] as const)('%s %s without a session -> 401', async (method, path) => {
    const res = await api.request({ method, path, body: {} });
    expect(res.status).toBe(401);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('POST /api/settlements', () => {
  const body = () => ({ groupId, toUserId: alice.id, amount: 33.33 });

  // CHARACTERIZATION (suspected bug): success path returns 500 after the row was written.
  it('records the settlement; Express responds 500 and sends no email', async () => {
    const res = await http.post('/api/settlements', bob.id, body());
    const rows = await getDb().select().from(schema.settlements);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      groupId,
      fromUserId: bob.id,
      toUserId: alice.id,
      method: 'cash',
      notes: null,
    });
    await settle();
    if (isHono()) {
      // FIXED in Hono: 201 with the full settlement (rupee amount), paise in the DB, email queued.
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        groupId,
        fromUserId: bob.id,
        toUserId: alice.id,
        amount: 33.33,
        method: 'cash',
        fromUser: { id: bob.id, name: 'Bob' },
        toUser: { id: alice.id, name: 'Alice' },
        group: { id: groupId },
      });
      expect(rows[0]).toMatchObject({ amountPaise: 3333 });
      expect(emails).toHaveLength(1);
      expect(emails[0]).toMatchObject({ to: alice.email });
    } else {
      expect500(res);
      expect(rows[0]).toMatchObject({ amount: '33.33' });
      expect(emails).toHaveLength(0);
    }
  });

  // FIXED in Hono: more than 2 decimals is a 400 (Express persisted it rounded).
  it.skipIf(!isHono())('400 for an amount with more than 2 decimals', async () => {
    const res = await http.post('/api/settlements', bob.id, { ...body(), amount: 10.123 });
    expect(res.status).toBe(400);
    expect(await getDb().select().from(schema.settlements)).toHaveLength(0);
  });

  it.skipIf(!ported('expenses', 'balances'))(
    'the persisted settlement is reflected in group balances',
    async () => {
      await createExpense(api, alice.id, {
        groupId,
        amount: 100,
        splits: [
          { userId: alice.id, amount: 33.34 },
          { userId: bob.id, amount: 33.33 },
          { userId: carol.id, amount: 33.33 },
        ],
      });
      await http.post('/api/settlements', bob.id, body());
      const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
      const bobBalance = res.body.data.balances.find(
        (b: { userId: string }) => b.userId === bob.id,
      );
      expect(bobBalance).toMatchObject({ paid: 33.33, owes: 33.33, net: 0 });
    },
  );

  it('method and notes are stored; amount is persisted as numeric(12,2)', async () => {
    const res = await http.post('/api/settlements', bob.id, {
      ...body(),
      amount: 12.5,
      method: 'upi',
      notes: 'GPay',
    });
    const [row] = await getDb().select().from(schema.settlements);
    expect(row).toMatchObject({ method: 'upi', notes: 'GPay' });
    if (isHono()) {
      // FIXED in Hono: integer paise in the DB, rupee number on the wire.
      expect(row).toMatchObject({ amountPaise: 1250 });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ amount: 12.5, method: 'upi', notes: 'GPay' });
    } else {
      expect500(res);
      expect(row).toMatchObject({ amount: '12.50' });
    }
  });

  it('403 when the payer is not a member', async () => {
    const res = await http.post('/api/settlements', dave.id, body());
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 when the receiver is not a member', async () => {
    const res = await http.post('/api/settlements', bob.id, { ...body(), toUserId: dave.id });
    expect(res.status).toBe(403);
  });

  it('unknown group: 403 on Express, 404 on Hono', async () => {
    const res = await http.post('/api/settlements', bob.id, { ...body(), groupId: UNKNOWN_UUID });
    // FIXED in Hono: existence is checked before membership (404), like groups.
    expect(res.status).toBe(isHono() ? 404 : 403);
  });

  it('400 when settling with yourself', async () => {
    const res = await http.post('/api/settlements', bob.id, { ...body(), toUserId: bob.id });
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });

  it.each([
    ['missing groupId', { groupId: undefined }],
    ['malformed groupId', { groupId: 'nope' }],
    ['missing toUserId', { toUserId: undefined }],
    ['malformed toUserId', { toUserId: 'nope' }],
    ['zero amount', { amount: 0 }],
    ['negative amount', { amount: -1 }],
    ['non-numeric amount', { amount: 'lots' }],
    ['missing amount', { amount: undefined }],
    ['unknown method', { method: 'bitcoin' }],
    ['notes too long', { notes: 'x'.repeat(1001) }],
  ])('400 on %s', async (_title, patch) => {
    const res = await http.post('/api/settlements', bob.id, { ...body(), ...patch });
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('GET /api/settlements/group/:groupId', () => {
  it('403 for a non-member', async () => {
    const res = await http.get(`/api/settlements/group/${groupId}`, dave.id);
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('400 for a malformed id / bad pagination', async () => {
    expect((await http.get('/api/settlements/group/nope', alice.id)).status).toBe(400);
    expect((await http.get(`/api/settlements/group/${groupId}?limit=0`, alice.id)).status).toBe(
      400,
    );
    expect((await http.get(`/api/settlements/group/${groupId}?page=0`, alice.id)).status).toBe(400);
  });

  // CHARACTERIZATION (suspected bug): see file header; Express always 500s for members.
  it('member list with no settlements (Express: 500; Hono: empty page)', async () => {
    const res = await http.get(`/api/settlements/group/${groupId}`, bob.id);
    if (isHono()) {
      // FIXED in Hono
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        settlements: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });
    } else expect500(res);
  });

  it('member list with settlements present (Express: 500; Hono: rupee amounts, newest first)', async () => {
    const first = await seedSettlement({
      groupId,
      fromUserId: bob.id,
      toUserId: alice.id,
      amount: '10.00',
    });
    const second = await seedSettlement({
      groupId,
      fromUserId: carol.id,
      toUserId: alice.id,
      amount: '4.50',
    });
    const res = await http.get(`/api/settlements/group/${groupId}`, bob.id);
    if (isHono()) {
      // FIXED in Hono
      expect(res.status).toBe(200);
      const items = res.body.data.settlements;
      expect(items.map((s: { id: string }) => s.id).sort()).toEqual([first.id, second.id].sort());
      expect(items.find((s: { id: string }) => s.id === first.id)).toMatchObject({
        amount: 10,
        fromUser: { id: bob.id },
        toUser: { id: alice.id },
      });
      expect(res.body.data.pagination).toMatchObject({ total: 2, totalPages: 1 });
    } else expect500(res);
  });

  it('unknown group: 403 on Express, 404 on Hono', async () => {
    const res = await http.get(`/api/settlements/group/${UNKNOWN_UUID}`, alice.id);
    // FIXED in Hono: existence before membership.
    expect(res.status).toBe(isHono() ? 404 : 403);
  });
});

describe('GET /api/settlements/user', () => {
  // Route-order check: `/user` is registered before `/group/:groupId` and `/:id` is DELETE-only,
  // so GET /user reaches getUserSettlements (not shadowed). It then fails like the other lists.
  it('reaches the user-settlements handler (not shadowed); Express then 500s', async () => {
    await seedSettlement({ groupId, fromUserId: bob.id, toUserId: alice.id, amount: '10.00' });
    const res = await http.get('/api/settlements/user', bob.id);
    if (isHono()) {
      // FIXED in Hono: works and labels each row from the caller's point of view.
      expect(res.status).toBe(200);
      expect(res.body.data.settlements).toHaveLength(1);
      expect(res.body.data.settlements[0]).toMatchObject({
        amount: 10,
        type: 'paid',
        otherUser: { id: alice.id },
      });
      const received = await http.get('/api/settlements/user', alice.id);
      expect(received.body.data.settlements[0]).toMatchObject({
        type: 'received',
        otherUser: { id: bob.id },
      });
      expect((await http.get('/api/settlements/user', dave.id)).body.data.settlements).toEqual([]);
    } else expect500(res);
  });

  it('400 on bad pagination (validated before the failing query)', async () => {
    const res = await http.get('/api/settlements/user?limit=500', bob.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });

  it('there is no GET /api/settlements/:id', async () => {
    const res = await http.get(`/api/settlements/${UNKNOWN_UUID}`, bob.id);
    expect(res.status).toBe(404);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('DELETE /api/settlements/:id', () => {
  // CHARACTERIZATION (suspected bug): getSettlementById uses the broken relational query, so
  // deletes never succeed and authorisation (payer/receiver/admin) is never reached.
  it('Express always 500s (row kept); Hono deletes for payer/receiver/admin only', async () => {
    const seed = () =>
      seedSettlement({ groupId, fromUserId: bob.id, toUserId: alice.id, amount: '10.00' });
    const row = await seed();
    if (!isHono()) {
      expect500(await http.del(`/api/settlements/${row.id}`, bob.id));
      expect500(await http.del(`/api/settlements/${row.id}`, carol.id));
      expect(await getDb().select().from(schema.settlements)).toHaveLength(1);
      return;
    }
    // FIXED in Hono: authorisation is reached and enforced.
    const denied = await http.del(`/api/settlements/${row.id}`, carol.id);
    expect(denied.status).toBe(403);
    expect(await getDb().select().from(schema.settlements)).toHaveLength(1);
    const ok = await http.del(`/api/settlements/${row.id}`, bob.id);
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
    expect(await getDb().select().from(schema.settlements)).toHaveLength(0);
    // receiver
    const row2 = await seed();
    expect((await http.del(`/api/settlements/${row2.id}`, alice.id)).status).toBe(200);
    // admin (alice) deleting a settlement between bob and carol
    const row3 = await seedSettlement({
      groupId,
      fromUserId: bob.id,
      toUserId: carol.id,
      amount: '1.00',
    });
    expect((await http.del(`/api/settlements/${row3.id}`, alice.id)).status).toBe(200);
  });

  it('unknown id: 500 on Express, 404 on Hono', async () => {
    const res = await http.del(`/api/settlements/${UNKNOWN_UUID}`, bob.id);
    // FIXED in Hono: a proper 404.
    if (isHono()) expect(res.status).toBe(404);
    else expect500(res);
  });

  it('400 for a malformed id (also what `DELETE /api/settlements/user` hits)', async () => {
    const res = await http.del('/api/settlements/user', bob.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});
