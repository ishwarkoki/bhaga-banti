import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  FIXED_DATE,
  FIXED_DATE_2,
  UNKNOWN_UUID,
  createClient,
  createExpense,
  seedGroup,
  createUser,
  getDb,
  isHono,
  ported,
  snapLegacySplitStrings,
  label,
  snap,
  verbs,
  type Client,
  type TestUser,
  schema,
} from './harness.js';

let api: Client;
let http: ReturnType<typeof verbs>;
let alice: TestUser; // group admin
let bob: TestUser; // member
let carol: TestUser; // member
let dave: TestUser; // not in the group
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

const equalThree = () => [
  { userId: alice.id, amount: 33.34 },
  { userId: bob.id, amount: 33.33 },
  { userId: carol.id, amount: 33.33 },
];

describe('authentication', () => {
  it.each([
    ['POST', '/api/expenses'],
    ['GET', `/api/expenses/${UNKNOWN_UUID}`],
    ['PUT', `/api/expenses/${UNKNOWN_UUID}`],
    ['DELETE', `/api/expenses/${UNKNOWN_UUID}`],
    ['GET', `/api/expenses/group/${UNKNOWN_UUID}`],
  ] as const)('%s %s without a session -> 401', async (method, path) => {
    const res = await api.request({ method, path, body: {} });
    expect(res.status).toBe(401);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('GET /api/expenses/group/:groupId', () => {
  it('lists newest expenseDate first, with payer and splits, amounts as numbers', async () => {
    const older = await createExpense(
      api,
      alice.id,
      {
        groupId,
        amount: 30,
        description: 'Older',
        expenseDate: FIXED_DATE,
        splits: equalThree().map((s) => ({ ...s, amount: 10 })),
      },
      'older',
    );
    const newer = await createExpense(
      api,
      bob.id,
      {
        groupId,
        amount: 50,
        description: 'Newer',
        expenseDate: FIXED_DATE_2,
        splits: [{ userId: bob.id, amount: 50 }],
      },
      'newer',
    );
    expect(older.status).toBe(201);
    expect(newer.status).toBe(201);
    const res = await http.get(`/api/expenses/group/${groupId}`, carol.id);
    expect(res.status).toBe(200);
    expect(res.body.data.expenses.map((e: { description: string }) => e.description)).toEqual([
      'Newer',
      'Older',
    ]);
    expect(snap(res)).toMatchSnapshot();
  });

  it('paginates', async () => {
    for (let i = 1; i <= 3; i++) {
      await createExpense(api, alice.id, {
        groupId,
        amount: 10,
        description: `E${i}`,
        expenseDate: `2025-01-0${i}T00:00:00.000Z`,
        splits: [{ userId: alice.id, amount: 10 }],
      });
    }
    const p1 = await http.get(`/api/expenses/group/${groupId}?page=1&limit=2`, alice.id);
    const p2 = await http.get(`/api/expenses/group/${groupId}?page=2&limit=2`, alice.id);
    expect(p1.body.data.expenses.map((e: { description: string }) => e.description)).toEqual([
      'E3',
      'E2',
    ]);
    expect(p2.body.data.expenses.map((e: { description: string }) => e.description)).toEqual([
      'E1',
    ]);
    expect(p1.body.data.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
  });

  it('empty group -> empty list', async () => {
    const res = await http.get(`/api/expenses/group/${groupId}`, alice.id);
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 for a non-member', async () => {
    const res = await http.get(`/api/expenses/group/${groupId}`, dave.id);
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('unknown group -> 403 (Express) / 404 (Hono)', async () => {
    // FIXED in Hono: existence is checked before membership.
    expect((await http.get(`/api/expenses/group/${UNKNOWN_UUID}`, alice.id)).status).toBe(
      isHono() ? 404 : 403,
    );
  });

  it.each([
    ['malformed group id', '/api/expenses/group/nope'],
    ['page=0', `/api/expenses/group/${UNKNOWN_UUID}?page=0`],
    ['limit=101', `/api/expenses/group/${UNKNOWN_UUID}?limit=101`],
  ])('400 on %s', async (_title, path) => {
    const res = await http.get(path, alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });

  // Route-order check: `/api/expenses/group` (no id) is captured by `/:id`, not `/group/:groupId`.
  it('GET /api/expenses/group is captured by /:id and fails uuid validation', async () => {
    const res = await http.get('/api/expenses/group', alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('GET /api/expenses/:id', () => {
  it('returns the expense with payer, splits and group', async () => {
    const created = await createExpense(api, alice.id, {
      groupId,
      amount: 100,
      splits: equalThree(),
    });
    const res = await http.get(`/api/expenses/${created.body.data.id}`, bob.id);
    expect(res.status).toBe(200);
    label(created.body.data.id, 'expense:dinner');
    expect(snapLegacySplitStrings(res)).toMatchSnapshot();
  });

  // CHARACTERIZATION (suspected bug / security): no membership check, so any authenticated
  // user can read any expense by id (expenses.controller.ts getExpenseById only checks req.user).
  it('a user outside the group can read the expense (Hono: 403)', async () => {
    const created = await createExpense(api, alice.id, {
      groupId,
      amount: 100,
      splits: equalThree(),
    });
    const res = await http.get(`/api/expenses/${created.body.data.id}`, dave.id);
    // FIXED in Hono: expense reads require group membership
    if (isHono()) {
      expect(res.status).toBe(403);
    } else {
      expect(res.status).toBe(200);
      expect(res.body.data.description).toBe('Dinner');
    }
  });

  it('404 for an unknown id', async () => {
    const res = await http.get(`/api/expenses/${UNKNOWN_UUID}`, alice.id);
    expect(res.status).toBe(404);
    expect(snap(res)).toMatchSnapshot();
  });

  it('400 for a malformed id', async () => {
    const res = await http.get('/api/expenses/nope', alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('PUT /api/expenses/:id', () => {
  let expenseId: string;

  beforeEach(async () => {
    // paid by Bob (a regular member); Alice is admin; Carol is a bystander member
    const created = await createExpense(api, bob.id, {
      groupId,
      amount: 100,
      splits: equalThree(),
    });
    expenseId = created.body.data.id;
    label(expenseId, 'expense:dinner');
  });

  it('the payer can update scalar fields', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, {
      description: 'Lunch',
      category: 'food',
      notes: 'n',
      expenseDate: FIXED_DATE_2,
    });
    expect(res.status).toBe(200);
    expect(snapLegacySplitStrings(res)).toMatchSnapshot();
  });

  it('a group admin who is not the payer can update', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, alice.id, { description: 'By admin' });
    expect(res.status).toBe(200);
    expect(res.body.data.description).toBe('By admin');
    expect(res.body.data.paidBy).toBe(bob.id);
  });

  it('403 for a regular member who is not the payer', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, carol.id, { description: 'Nope' });
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 for a user outside the group', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, dave.id, { description: 'Nope' });
    expect(res.status).toBe(403);
  });

  it('replaces splits when provided and validates them against the (new) amount', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, {
      amount: 60,
      splits: [
        { userId: alice.id, amount: 20 },
        { userId: bob.id, amount: 20 },
        { userId: carol.id, amount: 20 },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.amount).toBe(60);
    expect(res.body.data.splits).toHaveLength(3);
    expect(snapLegacySplitStrings(res)).toMatchSnapshot();
  });

  it('400 when new splits do not match the existing amount', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, {
      splits: [{ userId: alice.id, amount: 10 }],
    });
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });

  // CHARACTERIZATION (suspected bug): changing `amount` without `splits` leaves the old splits
  // in place, so the expense total and its splits disagree and balances stop summing to zero
  // (expense.service.ts:245-257).
  // FIXED in Hono: an amount-only edit of an equal split recomputes the equal splits.
  it.skipIf(!ported('balances'))('amount-only update on an equal split', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, { amount: 500 });
    expect(res.status).toBe(200);
    expect(res.body.data.amount).toBe(500);
    const total = res.body.data.splits.reduce(
      (acc: number, s: { amount: string | number }) => acc + Number(s.amount),
      0,
    );
    const balances = await http.get(`/api/groups/${groupId}/balances`, alice.id);
    const net = balances.body.data.balances.reduce(
      (acc: number, b: { net: number }) => acc + b.net,
      0,
    );
    if (isHono()) {
      expect(total).toBeCloseTo(500, 2);
      expect(res.body.data.splits.map((s: { amount: number }) => s.amount)).toEqual([
        166.67, 166.67, 166.66,
      ]);
      expect(net).toBeCloseTo(0, 2);
    } else {
      expect(total).toBeCloseTo(100, 2);
      expect(net).toBeCloseTo(400, 2);
    }
  });

  // CHARACTERIZATION (suspected bug): splitType is not part of updateExpenseSchema, so it
  // cannot be changed on update; it is silently stripped. `percentage`/`shares` follow the
  // same rules as create.
  // FIXED in Hono: splitType is accepted, but changing it needs new splits (400 without).
  it('splitType in the body without splits', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, { splitType: 'exact' });
    if (isHono()) {
      expect(res.status).toBe(400);
    } else {
      expect(res.status).toBe(200);
      expect(res.body.data.splitType).toBe('equal');
    }
  });

  // FIXED in Hono: splitType, paidBy and splits can all change in one atomic update.
  it.skipIf(!isHono())('changes splitType with new splits', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, {
      splitType: 'exact',
      splits: [
        { userId: alice.id, amount: 70 },
        { userId: bob.id, amount: 30 },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.splitType).toBe('exact');
    expect(res.body.data.splits.map((s: { amount: number }) => s.amount)).toEqual([70, 30]);
  });

  it.skipIf(!isHono())('amount-only update on a non-equal split is 400', async () => {
    await http.put(`/api/expenses/${expenseId}`, bob.id, {
      splitType: 'exact',
      splits: [
        { userId: alice.id, amount: 70 },
        { userId: bob.id, amount: 30 },
      ],
    });
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, { amount: 200 });
    expect(res.status).toBe(400);
    const after = await http.get(`/api/expenses/${expenseId}`, bob.id);
    expect(after.body.data.amount).toBe(100);
  });

  it.skipIf(!isHono())('paidBy can move to another member', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, { paidBy: carol.id });
    expect(res.status).toBe(200);
    expect(res.body.data.paidBy).toBe(carol.id);
    expect(res.body.data.payer.id).toBe(carol.id);
  });

  it.skipIf(!isHono())('paidBy must be a group member', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, { paidBy: dave.id });
    expect(res.status).toBe(400);
    const after = await http.get(`/api/expenses/${expenseId}`, bob.id);
    expect(after.body.data.paidBy).toBe(bob.id);
  });

  it.skipIf(!isHono())('a non-payer non-admin cannot reassign paidBy', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, carol.id, { paidBy: carol.id });
    expect(res.status).toBe(403);
  });

  it('notes can be set to an empty string', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, { notes: '' });
    expect(res.status).toBe(200);
    expect(res.body.data.notes).toBe('');
  });

  it('empty body is accepted and only bumps updatedAt', async () => {
    const res = await http.put(`/api/expenses/${expenseId}`, bob.id, {});
    expect(res.status).toBe(200);
    expect(res.body.data.description).toBe('Dinner');
  });

  it('404 for an unknown id', async () => {
    const res = await http.put(`/api/expenses/${UNKNOWN_UUID}`, bob.id, { description: 'x' });
    expect(res.status).toBe(404);
    expect(snap(res)).toMatchSnapshot();
  });

  it.each([
    ['malformed id', '/api/expenses/nope', { description: 'x' }],
    ['zero amount', 'ID', { amount: 0 }],
    ['negative amount', 'ID', { amount: -1 }],
    ['empty description', 'ID', { description: '' }],
    ['unknown category', 'ID', { category: 'cars' }],
    ['empty splits', 'ID', { splits: [] }],
    ['invalid date', 'ID', { expenseDate: 'garbage' }],
  ])('400 on %s', async (_title, path, body) => {
    const res = await http.put(path === 'ID' ? `/api/expenses/${expenseId}` : path, bob.id, body);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('DELETE /api/expenses/:id', () => {
  let expenseId: string;

  beforeEach(async () => {
    const created = await createExpense(api, bob.id, {
      groupId,
      amount: 100,
      splits: equalThree(),
    });
    expenseId = created.body.data.id;
  });

  it('the payer can delete; splits cascade; subsequent GET is 404', async () => {
    const res = await http.del(`/api/expenses/${expenseId}`, bob.id);
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
    expect((await http.get(`/api/expenses/${expenseId}`, bob.id)).status).toBe(404);
    expect(await getDb().select().from(schema.expenseSplits)).toHaveLength(0);
  });

  it('a group admin who is not the payer can delete', async () => {
    expect((await http.del(`/api/expenses/${expenseId}`, alice.id)).status).toBe(200);
  });

  it('403 for a regular member who is not the payer', async () => {
    const res = await http.del(`/api/expenses/${expenseId}`, carol.id);
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
    expect((await http.get(`/api/expenses/${expenseId}`, bob.id)).status).toBe(200);
  });

  it('403 for a user outside the group', async () => {
    expect((await http.del(`/api/expenses/${expenseId}`, dave.id)).status).toBe(403);
  });

  it('404 for an unknown id', async () => {
    const res = await http.del(`/api/expenses/${UNKNOWN_UUID}`, bob.id);
    expect(res.status).toBe(404);
    expect(snap(res)).toMatchSnapshot();
  });

  it('400 for a malformed id', async () => {
    const res = await http.del('/api/expenses/nope', bob.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});
