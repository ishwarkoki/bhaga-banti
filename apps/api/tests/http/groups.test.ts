import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ERROR_MESSAGES } from '@bhaga/shared/constants';
import {
  UNKNOWN_UUID,
  createClient,
  createExpense,
  createGroup,
  createUser,
  emails,
  getDb,
  isHono,
  label,
  ported,
  schema,
  settle,
  snap,
  snapWithoutUpi,
  verbs,
  type Client,
  type ClientResponse,
  type TestUser,
} from './harness.js';

/** FIXED in Hono: an unknown group is 404 (existence checked before membership). */
function expectUnknownGroup(res: ClientResponse) {
  if (isHono()) {
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: ERROR_MESSAGES.GROUP_NOT_FOUND,
      message: ERROR_MESSAGES.GROUP_NOT_FOUND,
    });
  } else {
    expect(res.status).toBe(403);
  }
}

let api: Client;
let http: ReturnType<typeof verbs>;
let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
let dave: TestUser;

beforeAll(async () => {
  api = await createClient();
  http = verbs(api);
});

beforeEach(async () => {
  alice = await createUser({ name: 'Alice' });
  bob = await createUser({ name: 'Bob' });
  carol = await createUser({ name: 'Carol' });
  dave = await createUser({ name: 'Dave' }); // never a member of anything
});

describe('authentication', () => {
  it.each([
    ['POST', '/api/groups'],
    ['GET', '/api/groups'],
    ['GET', `/api/groups/${UNKNOWN_UUID}`],
    ['PUT', `/api/groups/${UNKNOWN_UUID}`],
    ['DELETE', `/api/groups/${UNKNOWN_UUID}`],
    ['GET', `/api/groups/${UNKNOWN_UUID}/members`],
    ['POST', `/api/groups/${UNKNOWN_UUID}/members`],
    ['DELETE', `/api/groups/${UNKNOWN_UUID}/members/${UNKNOWN_UUID}`],
  ] as const)('%s %s without a session -> 401', async (method, path) => {
    const res = await api.request({ method, path, body: {} });
    expect(res.status).toBe(401);
    expect(snap(res)).toMatchSnapshot();
  });

  it('a session for a user that does not exist -> 401', async () => {
    const res = await http.get('/api/groups', UNKNOWN_UUID);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/groups', () => {
  it('creates a group and makes the creator an admin', async () => {
    const res = await http.post('/api/groups', alice.id, {
      name: 'Goa Trip',
      description: 'Beach',
    });
    expect(res.status).toBe(201);
    label(res.body.data.id, 'group:goa');
    expect(snap(res)).toMatchSnapshot();

    const members = await http.get(`/api/groups/${res.body.data.id}/members`, alice.id);
    expect(members.body.data).toHaveLength(1);
    expect(members.body.data[0].role).toBe('admin');
  });

  it('description is optional and stored as null', async () => {
    const res = await http.post('/api/groups', alice.id, { name: 'Flat' });
    expect(res.status).toBe(201);
    expect(res.body.data.description).toBeNull();
  });

  it('unknown body keys are ignored (stripped by zod)', async () => {
    const res = await http.post('/api/groups', alice.id, { name: 'Flat', createdBy: bob.id });
    expect(res.status).toBe(201);
    expect(res.body.data.createdBy).toBe(alice.id);
  });

  it.each([
    ['missing name', {}],
    ['empty name', { name: '' }],
    ['name too long', { name: 'x'.repeat(256) }],
    ['name not a string', { name: 42 }],
    ['description too long', { name: 'ok', description: 'x'.repeat(1001) }],
  ])('400 on %s', async (_title, body) => {
    const res = await http.post('/api/groups', alice.id, body);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });

  it('400 when no body is sent at all', async () => {
    const res = await http.post('/api/groups', alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('GET /api/groups', () => {
  it('lists only groups the user belongs to, with pagination', async () => {
    await createGroup(api, alice.id, 'Alpha', [bob.id]);
    await createGroup(api, bob.id, 'Beta');
    await createGroup(api, carol.id, 'Gamma');

    const res = await http.get('/api/groups', bob.id);
    expect(res.status).toBe(200);
    expect(res.body.data.groups.map((g: { name: string }) => g.name).sort()).toEqual([
      'Alpha',
      'Beta',
    ]);
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
  });

  it('paginates with page/limit', async () => {
    await createGroup(api, alice.id, 'One');
    await createGroup(api, alice.id, 'Two');
    await createGroup(api, alice.id, 'Three');

    const page1 = await http.get('/api/groups?page=1&limit=2', alice.id);
    const page2 = await http.get('/api/groups?page=2&limit=2', alice.id);
    const page3 = await http.get('/api/groups?page=3&limit=2', alice.id);
    expect(page1.body.data.groups).toHaveLength(2);
    expect(page2.body.data.groups).toHaveLength(1);
    expect(page3.body.data.groups).toHaveLength(0);
    expect(page1.body.data.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
  });

  it('empty list for a user with no groups', async () => {
    const res = await http.get('/api/groups', dave.id);
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
  });

  it('list entries embed members (with image) and creator (without image)', async () => {
    await createGroup(api, alice.id, 'Alpha', [bob.id]);
    const res = await http.get('/api/groups', alice.id);
    expect(snap(res)).toMatchSnapshot();
  });

  it.each([
    ['page=0', '?page=0'],
    ['limit=0', '?limit=0'],
    ['limit=101', '?limit=101'],
    ['page=abc', '?page=abc'],
    ['limit=1.5', '?limit=1.5'],
  ])('400 on %s', async (_title, query) => {
    const res = await http.get(`/api/groups${query}`, alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('GET /api/groups/:id', () => {
  it('returns the group with members and creator to a member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id]);
    const res = await http.get(`/api/groups/${groupId}`, bob.id);
    expect(res.status).toBe(200);
    expect(snapWithoutUpi(res)).toMatchSnapshot();
  });

  // FIXED in Hono: members expose their nullable upiId (needed for "Pay with UPI").
  it.skipIf(!isHono())('members carry upiId (null when unset)', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id]);
    await getDb()
      .update(schema.users)
      .set({ upiId: 'bob@okhdfc' })
      .where(eq(schema.users.id, bob.id));
    const res = await http.get(`/api/groups/${groupId}`, alice.id);
    const upi = Object.fromEntries(
      res.body.data.members.map((m: { user: { id: string; upiId: string | null } }) => [
        m.user.id,
        m.user.upiId,
      ]),
    );
    expect(upi).toEqual({ [alice.id]: null, [bob.id]: 'bob@okhdfc' });
  });

  it('403 for a non-member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.get(`/api/groups/${groupId}`, dave.id);
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('400 for a malformed id', async () => {
    const res = await http.get('/api/groups/not-a-uuid', alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });

  // CHARACTERIZATION (suspected bug): a group that does not exist answers 403, never 404,
  // because the membership check runs first (group.service.ts:47-53). The 404 at :81-83
  // is effectively unreachable. Arguably deliberate (no existence leak) but undocumented.
  // FIXED in Hono: 404 GROUP_NOT_FOUND (see expectUnknownGroup).
  it('unknown group id -> 403 (not 404)', async () => {
    const res = await http.get(`/api/groups/${UNKNOWN_UUID}`, alice.id);
    expectUnknownGroup(res);
    if (!isHono()) expect(snap(res)).toMatchSnapshot();
  });
});

describe('PUT /api/groups/:id', () => {
  it('admin updates name, description and default split type', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.put(`/api/groups/${groupId}`, alice.id, {
      name: 'Alpha 2',
      description: 'new',
      defaultSplitType: 'percentage',
    });
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
  });

  it('empty body is accepted and only bumps updatedAt', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.put(`/api/groups/${groupId}`, alice.id, {});
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Alpha');
  });

  it('403 for a regular member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id]);
    const res = await http.put(`/api/groups/${groupId}`, bob.id, { name: 'Hijack' });
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 for a non-member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.put(`/api/groups/${groupId}`, dave.id, { name: 'Hijack' });
    expect(res.status).toBe(403);
  });

  // CHARACTERIZATION (suspected bug): unknown group is 403, not 404 (group.service.ts:157-163).
  // FIXED in Hono: 404.
  it('unknown group -> 403 (not 404)', async () => {
    expectUnknownGroup(await http.put(`/api/groups/${UNKNOWN_UUID}`, alice.id, { name: 'x' }));
  });

  it.each([
    ['invalid split type', { defaultSplitType: 'bogus' }],
    ['empty name', { name: '' }],
    ['name too long', { name: 'x'.repeat(256) }],
  ])('400 on %s', async (_title, body) => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.put(`/api/groups/${groupId}`, alice.id, body);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });

  it('400 for a malformed id', async () => {
    const res = await http.put('/api/groups/nope', alice.id, { name: 'x' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/groups/:id', () => {
  it.skipIf(!ported('expenses'))(
    'admin deletes the group; members, expenses and splits cascade',
    async () => {
      const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id]);
      await createExpense(api, alice.id, {
        groupId,
        amount: 10,
        splits: [
          { userId: alice.id, amount: 5 },
          { userId: bob.id, amount: 5 },
        ],
      });

      const res = await http.del(`/api/groups/${groupId}`, alice.id);
      expect(res.status).toBe(200);
      expect(snap(res)).toMatchSnapshot();

      const db = getDb();
      expect(await db.select().from(schema.groups)).toHaveLength(0);
      expect(await db.select().from(schema.groupMembers)).toHaveLength(0);
      expect(await db.select().from(schema.expenses)).toHaveLength(0);
      expect(await db.select().from(schema.expenseSplits)).toHaveLength(0);
      expectUnknownGroup(await http.get(`/api/groups/${groupId}`, alice.id));
    },
  );

  it('403 for a regular member (group survives)', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id]);
    const res = await http.del(`/api/groups/${groupId}`, bob.id);
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
    expect((await http.get(`/api/groups/${groupId}`, alice.id)).status).toBe(200);
  });

  it('403 for a non-member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    expect((await http.del(`/api/groups/${groupId}`, dave.id)).status).toBe(403);
  });

  it('400 for a malformed id', async () => {
    expect((await http.del('/api/groups/nope', alice.id)).status).toBe(400);
  });

  // FIXED in Hono: 404.
  it('unknown group -> 403 (not 404)', async () => {
    expectUnknownGroup(await http.del(`/api/groups/${UNKNOWN_UUID}`, alice.id));
  });
});

describe('GET /api/groups/:id/members', () => {
  it('lists members with role and joinedAt', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id, carol.id]);
    const res = await http.get(`/api/groups/${groupId}/members`, carol.id);
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 for a non-member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.get(`/api/groups/${groupId}/members`, dave.id);
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('400 for a malformed id', async () => {
    expect((await http.get('/api/groups/nope/members', alice.id)).status).toBe(400);
  });

  // FIXED in Hono: 404.
  it('unknown group -> 403 (not 404)', async () => {
    expectUnknownGroup(await http.get(`/api/groups/${UNKNOWN_UUID}/members`, alice.id));
  });
});

describe('POST /api/groups/:id/members', () => {
  it('admin adds an existing user as a regular member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.post(`/api/groups/${groupId}/members`, alice.id, { userId: bob.id });
    // FIXED in Hono: 201 Created (Express: 200). The body is identical.
    expect(res.status).toBe(isHono() ? 201 : 200);
    expect({ ...snap(res), status: 200 }).toMatchSnapshot();
  });

  // CHARACTERIZATION (suspected bug): EmailService.notifyAddedToGroup exists but is never
  // called, so added members get no email (group.service.ts:205-239).
  // FIXED in Hono: the added user is emailed via c.executionCtx.waitUntil (non-blocking).
  it('does not email the added user', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    await http.post(`/api/groups/${groupId}/members`, alice.id, { userId: bob.id });
    await settle();
    if (isHono()) {
      expect(emails).toHaveLength(1);
      expect(emails[0]).toMatchObject({ to: bob.email, subject: "You've been added to Alpha" });
      expect(emails[0].html).toContain('Alice has added you to the group "Alpha"');
    } else {
      expect(emails).toHaveLength(0);
    }
  });

  it('403 for a regular member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id]);
    const res = await http.post(`/api/groups/${groupId}/members`, bob.id, { userId: carol.id });
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 for a non-member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.post(`/api/groups/${groupId}/members`, dave.id, { userId: carol.id });
    expect(res.status).toBe(403);
  });

  it('400 when the user is already a member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id]);
    const res = await http.post(`/api/groups/${groupId}/members`, alice.id, { userId: bob.id });
    // FIXED in Hono: 409 Conflict (unique index on group_id, user_id). Same body.
    expect(res.status).toBe(isHono() ? 409 : 400);
    expect({ ...snap(res), status: 400 }).toMatchSnapshot();
  });

  it('400 when userId is missing', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.post(`/api/groups/${groupId}/members`, alice.id, {});
    expect(res.status).toBe(400);
    if (isHono()) {
      // FIXED in Hono: userId is validated by zod like every other input.
      expect(res.body).toEqual({
        success: false,
        error: 'Validation Error',
        message: 'userId: Invalid input: expected string, received undefined',
      });
    } else {
      expect(snap(res)).toMatchSnapshot();
    }
  });

  it.skipIf(!isHono())('400 when userId is not a uuid (Hono only)', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.post(`/api/groups/${groupId}/members`, alice.id, { userId: 'nope' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('userId: Invalid UUID');
  });

  it('400 for a malformed group id', async () => {
    expect((await http.post('/api/groups/nope/members', alice.id, { userId: bob.id })).status).toBe(
      400,
    );
  });

  // CHARACTERIZATION (suspected bug): `userId` in the body is not validated (no zod schema;
  // addMemberSchema with `email` is unused) and the user's existence is not checked, so an
  // unknown id hits the FK constraint and surfaces as a 500 (group.controller.ts addMember).
  // FIXED in Hono: 404 USER_NOT_FOUND.
  it('unknown userId -> 500 (FK violation, not a 4xx)', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.post(`/api/groups/${groupId}/members`, alice.id, {
      userId: UNKNOWN_UUID,
    });
    expect(res.status).toBe(isHono() ? 404 : 500);
    expect(res.body.success).toBe(false);
    if (isHono()) expect(res.body.error).toBe(ERROR_MESSAGES.USER_NOT_FOUND);
  });

  // FIXED in Hono: 404.
  it('unknown group -> 403 (not 404)', async () => {
    const res = await http.post(`/api/groups/${UNKNOWN_UUID}/members`, alice.id, {
      userId: bob.id,
    });
    expectUnknownGroup(res);
  });
});

describe('DELETE /api/groups/:id/members/:userId', () => {
  it('admin removes a member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id]);
    const res = await http.del(`/api/groups/${groupId}/members/${bob.id}`, alice.id);
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
    expect((await http.get(`/api/groups/${groupId}`, bob.id)).status).toBe(403);
  });

  it('400 when an admin removes themself', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.del(`/api/groups/${groupId}/members/${alice.id}`, alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 for a regular member (even when removing themself)', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id, carol.id]);
    const other = await http.del(`/api/groups/${groupId}/members/${carol.id}`, bob.id);
    const self = await http.del(`/api/groups/${groupId}/members/${bob.id}`, bob.id);
    expect(other.status).toBe(403);
    expect(self.status).toBe(403);
    expect(snap(other)).toMatchSnapshot();
  });

  it('403 for a non-member', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id]);
    expect((await http.del(`/api/groups/${groupId}/members/${bob.id}`, dave.id)).status).toBe(403);
  });

  // CHARACTERIZATION (suspected bug): removing a user that is not a member is a silent
  // success (delete matches 0 rows) instead of 404 (group.service.ts:259-261).
  // FIXED in Hono: 404 NOT_A_MEMBER.
  it('removing a non-member is a silent 200', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.del(`/api/groups/${groupId}/members/${dave.id}`, alice.id);
    expect(res.status).toBe(isHono() ? 404 : 200);
    if (isHono()) expect(res.body.error).toBe(ERROR_MESSAGES.NOT_A_MEMBER);
  });

  // CHARACTERIZATION (suspected bug): removing a member leaves their expenses/splits behind,
  // so they keep showing up in group balances (group.service.ts:259-261).
  it.skipIf(!ported('expenses', 'balances'))(
    'removed member still appears in group balances',
    async () => {
      const groupId = await createGroup(api, alice.id, 'Alpha', [bob.id]);
      await createExpense(api, alice.id, {
        groupId,
        amount: 10,
        splits: [
          { userId: alice.id, amount: 5 },
          { userId: bob.id, amount: 5 },
        ],
      });
      await http.del(`/api/groups/${groupId}/members/${bob.id}`, alice.id);
      const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
      expect(res.body.data.balances.map((b: { userId: string }) => b.userId)).toContain(bob.id);
    },
  );

  it('400 for malformed ids', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const res = await http.del(`/api/groups/${groupId}/members/nope`, alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });

  // FIXED in Hono: 404.
  it('unknown group -> 403 (not 404)', async () => {
    expectUnknownGroup(await http.del(`/api/groups/${UNKNOWN_UUID}/members/${bob.id}`, alice.id));
  });
});

describe('database state helper sanity', () => {
  it('group rows are keyed by the creator as admin', async () => {
    const groupId = await createGroup(api, alice.id, 'Alpha');
    const rows = await getDb()
      .select()
      .from(schema.groupMembers)
      .where(eq(schema.groupMembers.groupId, groupId));
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe(alice.id);
  });
});
