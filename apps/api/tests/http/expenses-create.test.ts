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
  isHono,
  ported,
  snapLegacySplitStrings,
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
    // The create/get responses convert the expense amount to a JSON number but leave the
    // split amounts as the raw Postgres numeric STRINGS ("33.34"). The list endpoint
    // converts both to numbers. The Hono/D1 port (integer paise) must decide on one shape.
    it('create: expense.amount is a number, split amounts are strings', async () => {
      const res = await createExpense(api, alice.id, {
        groupId,
        amount: 100,
        splits: equalThree(),
      });
      expect(typeof res.body.data.amount).toBe('number');
      expect(res.body.data.amount).toBe(100);
      // FIXED in Hono: split amounts are numbers too.
      expect(res.body.data.splits.map((s: { amount: unknown }) => s.amount)).toEqual(
        isHono() ? [33.34, 33.33, 33.33] : ['33.34', '33.33', '33.33'],
      );
      expect(snapLegacySplitStrings(res)).toMatchSnapshot();
    });

    it('get by id: same mixed shape as create', async () => {
      const created = await createExpense(api, alice.id, {
        groupId,
        amount: 100,
        splits: equalThree(),
      });
      const res = await http.get(`/api/expenses/${created.body.data.id}`, alice.id);
      expect(typeof res.body.data.amount).toBe('number');
      // FIXED in Hono: numbers, not numeric strings.
      expect(typeof res.body.data.splits[0].amount).toBe(isHono() ? 'number' : 'string');
    });

    it('12.5 is returned as the number 12.5 (top-level) and the string "6.25" (nested split)', async () => {
      const created = await createExpense(api, alice.id, {
        groupId,
        amount: 12.5,
        splits: [
          { userId: alice.id, amount: 6.25 },
          { userId: bob.id, amount: 6.25 },
        ],
      });
      expect(created.body.data.amount).toBe(12.5);
      // FIXED in Hono: split amounts are numbers.
      expect(created.body.data.splits[0].amount).toBe(isHono() ? 6.25 : '6.25');
      const list = await http.get(`/api/expenses/group/${groupId}`, alice.id);
      expect(list.body.data.expenses[0].amount).toBe(12.5);
      expect(list.body.data.expenses[0].splits[0].amount).toBe(6.25);
    });

    it('amounts with more than 2 decimals are rounded by the numeric(12,2) column (nested numerics lose trailing zeros)', async () => {
      if (isHono()) {
        // FIXED in Hono: more than 2 decimals is a 400 instead of silent rounding.
        const res = await http.post('/api/expenses', alice.id, {
          groupId,
          amount: 10.004,
          description: 'Too precise',
          expenseDate: FIXED_DATE,
          splits: [{ userId: alice.id, amount: 10.004 }],
        });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(ERROR_MESSAGES.INVALID_DECIMALS);
        return;
      }
      const created = await createExpense(api, alice.id, {
        groupId,
        amount: 10.004,
        splits: [{ userId: alice.id, amount: 10.004 }],
      });
      expect(created.body.data.amount).toBe(10);
      // nested numerics go through json_agg in the relational query, which drops trailing zeros
      expect(created.body.data.splits[0].amount).toBe('10');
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
      expect(snapLegacySplitStrings(res)).toMatchSnapshot();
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
      // FIXED in Hono: percentages are numbers.
      expect(res.body.data.splits.map((s: { percentage: unknown }) => s.percentage)).toEqual(
        isHono() ? [50, 30, 20] : ['50', '30', '20'],
      );
      expect(snapLegacySplitStrings(res)).toMatchSnapshot();
    });

    // CHARACTERIZATION (suspected bug): percentages are never validated to sum to 100
    // and are not checked against the amounts (expense.service.ts:37-40).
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

    // CHARACTERIZATION (suspected bug): `percentage: 0` is falsy so it is dropped to null
    // (expense.service.ts:67).
    it('percentage: 0 is stored as null', async () => {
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
      // FIXED in Hono: a 0 percentage is kept, not dropped to null.
      expect(res.body.data.splits[1].percentage).toBe(isHono() ? 0 : null);
    });

    // CHARACTERIZATION (suspected bug): the `shares` field is accepted by the validator but
    // never persisted (expense.service.ts:62-68 omits it), so the column is always null.
    it('shares: amounts are stored, the shares field is silently dropped', async () => {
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
      // FIXED in Hono: shares are persisted (hundredths in the DB) and returned as numbers.
      expect(res.body.data.splits.map((s: { shares: unknown }) => s.shares)).toEqual(
        isHono() ? [3, 2, 1] : [null, null, null],
      );
      if (!isHono()) expect(snap(res)).toMatchSnapshot();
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

    // FIXED in Hono: 49.995 has more than 2 decimals -> 400 (Express rounded it away).
    it('a 0.005 difference is accepted (Express) / rejected as sub-paisa precision (Hono)', async () => {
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
      expect(res.status).toBe(isHono() ? 400 : 201);
    });

    // CHARACTERIZATION (suspected bug): 33.33 * 3 = 99.99, which is exactly 0.01 away from
    // 100, but the float comparison `Math.abs(sum - total) <= 0.01` evaluates 0.0100000000000051
    // <= 0.01 and rejects it. A naive client splitting 100 three ways with floor(33.333...) fails.
    // FIXED in Hono: the tolerance is 1 paisa in exact integers, so this is accepted.
    it('three splits of 33.33 for 100: rejected by float error (Express) / accepted (Hono)', async () => {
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
      expect(res.status).toBe(isHono() ? 201 : 400);
    });

    it('a 0.01 difference that is exact in floats is accepted', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId,
        amount: 10,
        description: 'Edge',
        expenseDate: FIXED_DATE,
        splits: [{ userId: alice.id, amount: 9.99 }],
      });
      // 10 - 9.99 = 0.009999999999999787 (<= 0.01)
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

    it('unknown group -> 403 (Express) / 404 (Hono)', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId: UNKNOWN_UUID,
        amount: 10,
        description: 'Nowhere',
        expenseDate: FIXED_DATE,
        splits: [{ userId: alice.id, amount: 10 }],
      });
      // FIXED in Hono: existence is checked before membership.
      expect(res.status).toBe(isHono() ? 404 : 403);
    });

    // CHARACTERIZATION (suspected bug): split users are not required to be group members
    // (expense.service.ts:36-70). A non-member with an account can be charged and then shows
    // up in the group's balances.
    it.skipIf(!ported('balances'))(
      'splits may include users who are not in the group',
      async () => {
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
      },
    );

    // CHARACTERIZATION (suspected bug): a split for a user id that does not exist violates the
    // FK and surfaces as a 500 instead of a 4xx. The expense row is inserted first and is NOT
    // rolled back (no transaction), leaving an expense without splits.
    // FIXED in Hono: unknown split users are 404 and nothing is written (batched insert).
    it('split for an unknown user -> 500 + orphan expense (Express) / 404 + nothing written (Hono)', async () => {
      const res = await http.post('/api/expenses', alice.id, {
        groupId,
        amount: 10,
        description: 'Ghost',
        expenseDate: FIXED_DATE,
        splits: [{ userId: UNKNOWN_UUID, amount: 10 }],
      });
      expect(res.body.success).toBe(false);
      const db = getDb();
      if (isHono()) {
        expect(res.status).toBe(404);
        expect(res.body.error).toBe(ERROR_MESSAGES.USER_NOT_FOUND);
        expect(await db.select().from(schema.expenses)).toHaveLength(0);
        expect(await db.select().from(schema.expenseSplits)).toHaveLength(0);
        return;
      }
      expect(res.status).toBe(500);
      expect(await db.select().from(schema.expenses)).toHaveLength(1);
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
