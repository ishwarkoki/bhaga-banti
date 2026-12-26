import { ERROR_MESSAGES } from '@bhaga/shared/constants';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  FIXED_DATE,
  UNKNOWN_UUID,
  createClient,
  createExpense,
  seedGroup,
  createUser,
  emails,
  getDb,
  settle,
  snap,
  verbs,
  waitForEmails,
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

describe('POST /api/expenses', () => {
  describe('amount serialisation', () => {
    // Amounts (expense and splits) are JSON numbers in rupees.
    it('create: expense and split amounts are numbers', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 100,
        splits: equalThree(),
      });
      expect(typeof res.body.data.amount).toBe('number');
      expect(res.body.data.amount).toBe(100);
      expect(res.body.data.splits.map((s: { amount: unknown }) => s.amount)).toEqual([
        33.34, 33.33, 33.33,
      ]);
      expect(snap(res)).toMatchSnapshot();
    });

    it('get by id: same shape as create', async () => {
      const created = await createExpense(api, alice.id, {
        groupId,
        amount: 100,
        splits: equalThree(),
      });
      const res = await http.get(`/api/expenses/${created.body.data.id}`, alice.id);
      expect(typeof res.body.data.amount).toBe('number');
      expect(typeof res.body.data.splits[0].amount).toBe('number');
    });

    it('12.5 and 6.25 are returned as numbers (top-level and nested split)', async () => {
      const created = await createExpense(api, alice.id, {
        groupId,
        amount: 12.5,
        splits: [
          { userId: alice.id, amount: 6.25 },
          { userId: bob.id, amount: 6.25 },
        ],
      });
      expect(created.body.data.amount).toBe(12.5);
      expect(created.body.data.splits[0].amount).toBe(6.25);
      const list = await http.get(`/api/expenses/group/${groupId}`, alice.id);
      expect(list.body.data.expenses[0].amount).toBe(12.5);
      expect(list.body.data.expenses[0].splits[0].amount).toBe(6.25);
    });

    it('amounts with more than 2 decimals are rejected with 400', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId,
        amount: 10.004,
        description: 'Too precise',
        expenseDate: FIXED_DATE,
        splits: [{ userId: alice.id, amount: 10.004 }],
      });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(ERROR_MESSAGES.INVALID_DECIMALS);
    });

    it('numeric strings in the body are coerced to numbers', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId,
        amount: '100',
        description: 'Coerced',
        expenseDate: FIXED_DATE,
        splits: [{ userId: alice.id, amount: '100' }],
      });
      expect(res.status).toBe(201);
      expect(res.body.data.amount).toBe(100);
    });
  });

  describe('split types', () => {
    // The server never computes splits: the client sends the final per-user amounts and the
    // server only checks that they sum to the total (within 0.01). `splitType` is stored as
    // metadata and `percentage` is stored when truthy.
    it('equal: 100 split 3 ways (client supplies 33.34/33.33/33.33)', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 100,
        splitType: 'equal',
        splits: equalThree(),
      });
      expect(res.status).toBe(201);
      expect(res.body.data.splitType).toBe('equal');
    });

    it('splitType defaults to equal and category defaults to other', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId,
        amount: 10,
        description: 'Defaults',
        expenseDate: FIXED_DATE,
        splits: [{ userId: alice.id, amount: 10 }],
      });
      expect(res.body.data.splitType).toBe('equal');
      expect(res.body.data.category).toBe('other');
    });

    it('exact: arbitrary amounts that add up', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 100,
        splitType: 'exact',
        splits: [
          { userId: alice.id, amount: 10 },
          { userId: bob.id, amount: 30 },
          { userId: carol.id, amount: 60 },
        ],
      });
      expect(res.status).toBe(201);
      expect(snap(res)).toMatchSnapshot();
    });

    it('percentage: percentage is stored alongside the amount', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 200,
        splitType: 'percentage',
        splits: [
          { userId: alice.id, amount: 100, percentage: 50 },
          { userId: bob.id, amount: 60, percentage: 30 },
          { userId: carol.id, amount: 40, percentage: 20 },
        ],
      });
      expect(res.status).toBe(201);
      expect(res.body.data.splits.map((s: { percentage: unknown }) => s.percentage)).toEqual([
        50, 30, 20,
      ]);
      expect(snap(res)).toMatchSnapshot();
    });

    // Percentages are not validated to sum to 100 nor checked against the amounts.
    it('percentage: inconsistent percentages are accepted', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 100,
        splitType: 'percentage',
        splits: [
          { userId: alice.id, amount: 50, percentage: 10 },
          { userId: bob.id, amount: 50, percentage: 10 },
        ],
      });
      expect(res.status).toBe(201);
    });

    it('percentage: 0 is kept', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 100,
        splitType: 'percentage',
        splits: [
          { userId: alice.id, amount: 99.99, percentage: 100 },
          { userId: bob.id, amount: 0.01, percentage: 0 },
        ],
      });
      expect(res.status).toBe(201);
      expect(res.body.data.splits[1].percentage).toBe(0);
    });

    it('shares: amounts and shares are stored', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 90,
        splitType: 'shares',
        splits: [
          { userId: alice.id, amount: 45, shares: 3 },
          { userId: bob.id, amount: 30, shares: 2 },
          { userId: carol.id, amount: 15, shares: 1 },
        ],
      });
      expect(res.status).toBe(201);
      expect(res.body.data.splitType).toBe('shares');
      // shares are persisted (hundredths in the DB) and returned as numbers
      expect(res.body.data.splits.map((s: { shares: unknown }) => s.shares)).toEqual([3, 2, 1]);
    });

    // splits are not required to match splitType semantics at all
    it('splitType is not enforced against the split payload', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 10,
        splitType: 'percentage',
        splits: [{ userId: alice.id, amount: 10 }],
      });
      expect(res.status).toBe(201);
    });
  });

  describe('split sum validation (tolerance 0.01)', () => {
    it('400 when splits do not add up', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId,
        amount: 100,
        description: 'Short',
        expenseDate: FIXED_DATE,
        splits: [
          { userId: alice.id, amount: 50 },
          { userId: bob.id, amount: 40 },
        ],
      });
      expect(res.status).toBe(400);
      expect(snap(res)).toMatchSnapshot();
    });

    // 49.995 has more than 2 decimals -> 400
    it('a 0.005 difference is rejected as sub-paisa precision', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId,
        amount: 100,
        description: 'Tiny',
        expenseDate: FIXED_DATE,
        splits: [
          { userId: alice.id, amount: 50 },
          { userId: bob.id, amount: 49.995 },
        ],
      });
      expect(res.status).toBe(400);
    });

    // 33.33 * 3 = 99.99 is exactly 1 paisa away from 100; the tolerance is 1 paisa in exact
    // integers, so this is accepted.
    it('three splits of 33.33 for 100 are accepted', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId,
        amount: 100,
        description: 'Naive',
        expenseDate: FIXED_DATE,
        splits: [
          { userId: alice.id, amount: 33.33 },
          { userId: bob.id, amount: 33.33 },
          { userId: carol.id, amount: 33.33 },
        ],
      });
      expect(res.status).toBe(201);
    });

    it('a 0.01 difference is accepted', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId,
        amount: 10,
        description: 'Edge',
        expenseDate: FIXED_DATE,
        splits: [{ userId: alice.id, amount: 9.99 }],
      });
      expect(res.status).toBe(201);
    });
  });

  describe('optional fields', () => {
    it('stores category, notes and receiptUrl', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 10,
        splits: [{ userId: alice.id, amount: 10 }],
        category: 'food',
        notes: 'extra cheese',
        receiptUrl: 'https://example.com/r.png',
      });
      expect(res.body.data.category).toBe('food');
      expect(res.body.data.notes).toBe('extra cheese');
      expect(res.body.data.receiptUrl).toBe('https://example.com/r.png');
    });

    it('expenseDate keeps millisecond ISO format', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 10,
        splits: [{ userId: alice.id, amount: 10 }],
        expenseDate: '2025-03-01',
      });
      expect(res.body.data.expenseDate).toBe('2025-03-01T00:00:00.000Z');
    });
  });

  describe('authorization and validation', () => {
    it('403 when the caller is not a member of the group', async () => {
      const res = await http.post('/api/expenses', dave.id, {
        groupId,
        amount: 10,
        description: 'Sneaky',
        expenseDate: FIXED_DATE,
        splits: [{ userId: dave.id, amount: 10 }],
      });
      expect(res.status).toBe(403);
      expect(snap(res)).toMatchSnapshot();
    });

    it('unknown group -> 404', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId: UNKNOWN_UUID,
        amount: 10,
        description: 'Nowhere',
        expenseDate: FIXED_DATE,
        splits: [{ userId: alice.id, amount: 10 }],
      });
      // existence is checked before membership
      expect(res.status).toBe(404);
    });

    // Split users are not required to be group members; a non-member with an account can be
    // charged and then shows up in the group's balances.
    it('splits may include users who are not in the group', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 20,
        splits: [
          { userId: alice.id, amount: 10 },
          { userId: dave.id, amount: 10 },
        ],
      });
      expect(res.status).toBe(201);
      const balances = await http.get(`/api/groups/${groupId}/balances`, alice.id);
      expect(balances.body.data.balances.map((b: { userId: string }) => b.userId)).toContain(
        dave.id,
      );
    });

    // Unknown split users are 404 and nothing is written (batched insert).
    it('split for an unknown user -> 404 and nothing written', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId,
        amount: 10,
        description: 'Ghost',
        expenseDate: FIXED_DATE,
        splits: [{ userId: UNKNOWN_UUID, amount: 10 }],
      });
      expect(res.body.success).toBe(false);
      const db = getDb();
      expect(res.status).toBe(404);
      expect(res.body.error).toBe(ERROR_MESSAGES.USER_NOT_FOUND);
      expect(await db.select().from(schema.expenses)).toHaveLength(0);
      expect(await db.select().from(schema.expenseSplits)).toHaveLength(0);
    });

    it.each([
      ['missing groupId', { groupId: undefined }],
      ['malformed groupId', { groupId: 'nope' }],
      ['zero amount', { amount: 0 }],
      ['negative amount', { amount: -5 }],
      ['non-numeric amount', { amount: 'abc' }],
      ['missing description', { description: undefined }],
      ['empty description', { description: '' }],
      ['description too long', { description: 'x'.repeat(501) }],
      ['unknown category', { category: 'cars' }],
      ['unknown splitType', { splitType: 'weird' }],
      ['missing expenseDate', { expenseDate: undefined }],
      ['invalid expenseDate', { expenseDate: 'yesterday-ish' }],
      ['empty splits', { splits: [] }],
      ['missing splits', { splits: undefined }],
      ['split with zero amount', { splits: [{ userId: 'ALICE', amount: 0 }] }],
      ['split with malformed userId', { splits: [{ userId: 'nope', amount: 10 }] }],
      ['percentage above 100', { splits: [{ userId: 'ALICE', amount: 10, percentage: 101 }] }],
      ['negative percentage', { splits: [{ userId: 'ALICE', amount: 10, percentage: -1 }] }],
      ['zero shares', { splits: [{ userId: 'ALICE', amount: 10, shares: 0 }] }],
      ['bad receiptUrl', { receiptUrl: 'not a url' }],
      ['notes too long', { notes: 'x'.repeat(1001) }],
    ])('400 on %s', async (_title, patch) => {
      const base: Record<string, unknown> = {
        groupId,
        amount: 10,
        description: 'Valid',
        expenseDate: FIXED_DATE,
        splits: [{ userId: alice.id, amount: 10 }],
      };
      const body = JSON.parse(
        JSON.stringify({ ...base, ...patch }).replaceAll('ALICE', alice.id),
      ) as unknown;
      const res = await http.post('/api/expenses', alice.id, body);
      expect(res.status).toBe(400);
      expect(snap(res)).toMatchSnapshot();
    });

    it('400 when the body is empty', async () => {
      const res = await http.post('/api/expenses', alice.id);
      expect(res.status).toBe(400);
    });
  });

  describe('notifications', () => {
    it('emails every group member except the payer (fire-and-forget)', async () => {
      await createExpense(api, alice.id, { groupId, amount: 100, splits: equalThree() });
      await waitForEmails(2);
      await settle();
      expect(emails.map((e) => e.to).sort()).toEqual(['bob@example.com', 'carol@example.com']);
      expect(emails[0].subject).toMatchSnapshot();
      expect(emails[0].html).toContain('100.00');
      expect(emails[0].html).toContain('Dinner');
    });

    it('a failing email does not fail the request', async () => {
      const { emailFailure } = await import('./harness.js');
      emailFailure.enabled = true;
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 100,
        splits: equalThree(),
      });
      expect(res.status).toBe(201);
    });
  });
});
