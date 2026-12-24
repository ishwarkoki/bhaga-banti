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
import * as schema from '@bhaga/db';
import {
  UNKNOWN_UUID,
  createClient,
  createExpense,
  seedGroup,
  createUser,
  emails,
  getDb,
  seedSettlement,
  settle,
  snap,
  verbs,
  type Client,
  type TestUser,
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
  it('records the settlement but responds 500; no notification email is sent', async () => {
    const res = await http.post('/api/settlements', bob.id, body());
    expect500(res);
    const rows = await getDb().select().from(schema.settlements);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      groupId,
      fromUserId: bob.id,
      toUserId: alice.id,
      amount: '33.33',
      method: 'cash',
      notes: null,
    });
    await settle();
    expect(emails).toHaveLength(0);
  });

  it('the persisted settlement is reflected in group balances', async () => {
    await createExpense(api, alice.id, {
      groupId,
      amount: 100,
      splits: [
        { userId: alice.id, amount: 33.34 },
        { userId: bob.id, amount: 33.33 },
        { userId: carol.id, amount: 33.33 },
      ],
    });
    expect500(await http.post('/api/settlements', bob.id, body()));
    const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
    const bobBalance = res.body.data.balances.find((b: { userId: string }) => b.userId === bob.id);
    expect(bobBalance).toMatchObject({ paid: 33.33, owes: 33.33, net: 0 });
  });

  it('method and notes are stored; amount is persisted as numeric(12,2)', async () => {
    expect500(
      await http.post('/api/settlements', bob.id, {
        ...body(),
        amount: 12.5,
        method: 'upi',
        notes: 'GPay',
      }),
    );
    const [row] = await getDb().select().from(schema.settlements);
    expect(row).toMatchObject({ method: 'upi', notes: 'GPay', amount: '12.50' });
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

  it('403 for an unknown group', async () => {
    const res = await http.post('/api/settlements', bob.id, { ...body(), groupId: UNKNOWN_UUID });
    expect(res.status).toBe(403);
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

  // CHARACTERIZATION (suspected bug): see file header; list always 500s for members.
  it('member gets 500 even when there are no settlements', async () => {
    expect500(await http.get(`/api/settlements/group/${groupId}`, bob.id));
  });

  it('member gets 500 with settlements present', async () => {
    await seedSettlement({ groupId, fromUserId: bob.id, toUserId: alice.id, amount: '10.00' });
    expect500(await http.get(`/api/settlements/group/${groupId}`, bob.id));
  });

  it('unknown group -> 403 (not 404)', async () => {
    expect((await http.get(`/api/settlements/group/${UNKNOWN_UUID}`, alice.id)).status).toBe(403);
  });
});

describe('GET /api/settlements/user', () => {
  // Route-order check: `/user` is registered before `/group/:groupId` and `/:id` is DELETE-only,
  // so GET /user reaches getUserSettlements (not shadowed). It then fails like the other lists.
  it('reaches the user-settlements handler (not shadowed) but 500s', async () => {
    await seedSettlement({ groupId, fromUserId: bob.id, toUserId: alice.id, amount: '10.00' });
    expect500(await http.get('/api/settlements/user', bob.id));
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
  it('always 500 for an existing settlement (row is kept)', async () => {
    const row = await seedSettlement({
      groupId,
      fromUserId: bob.id,
      toUserId: alice.id,
      amount: '10.00',
    });
    expect500(await http.del(`/api/settlements/${row.id}`, bob.id));
    expect500(await http.del(`/api/settlements/${row.id}`, carol.id));
    expect(await getDb().select().from(schema.settlements)).toHaveLength(1);
  });

  it('unknown id is also 500 (not 404)', async () => {
    expect500(await http.del(`/api/settlements/${UNKNOWN_UUID}`, bob.id));
  });

  it('400 for a malformed id (also what `DELETE /api/settlements/user` hits)', async () => {
    const res = await http.del('/api/settlements/user', bob.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});
