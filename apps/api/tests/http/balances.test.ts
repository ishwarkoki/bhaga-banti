import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  UNKNOWN_UUID,
  createClient,
  createExpense,
  createGroup,
  seedGroup,
  createUser,
  isHono,
  seedSettlement,
  snap,
  snapWithoutUpi,
  getDb,
  schema,
  verbs,
  type Client,
  type TestUser,
} from './harness.js';

let api: Client;
let http: ReturnType<typeof verbs>;
let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
let dave: TestUser; // outsider
let groupId: string;

type Balance = { userId: string; paid: number; owes: number; net: number };
const byUser = (balances: Balance[], id: string) => balances.find((b) => b.userId === id)!;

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

/** Alice pays 100, split 33.34 / 33.33 / 33.33 (how a client must split 100 three ways). */
async function hundredThreeWays() {
  await createExpense(api, alice.id, {
    groupId,
    amount: 100,
    splits: [
      { userId: alice.id, amount: 33.34 },
      { userId: bob.id, amount: 33.33 },
      { userId: carol.id, amount: 33.33 },
    ],
  });
}

describe('authentication', () => {
  it.each([
    `/api/groups/${UNKNOWN_UUID}/balances`,
    `/api/groups/${UNKNOWN_UUID}/simplify`,
    '/api/balances',
  ])('GET %s without a session -> 401', async (path) => {
    const res = await api.request({ method: 'GET', path });
    expect(res.status).toBe(401);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('GET /api/groups/:groupId/balances', () => {
  it('amounts are plain JSON numbers (floats, 2dp rounding only on `net`)', async () => {
    await hundredThreeWays();
    const res = await http.get(`/api/groups/${groupId}/balances`, bob.id);
    expect(res.status).toBe(200);
    for (const b of res.body.data.balances as Balance[]) {
      expect(typeof b.paid).toBe('number');
      expect(typeof b.owes).toBe('number');
      expect(typeof b.net).toBe('number');
    }
    expect(snap(res)).toMatchSnapshot();
  });

  it('100 split 3 ways: nets are +66.66 / -33.33 / -33.33 and sum to zero', async () => {
    await hundredThreeWays();
    const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
    const balances = res.body.data.balances as Balance[];
    expect(byUser(balances, alice.id).net).toBe(66.66);
    expect(byUser(balances, bob.id).net).toBe(-33.33);
    expect(byUser(balances, carol.id).net).toBe(-33.33);
    const sum = balances.reduce((acc, b) => acc + b.net, 0);
    expect(Math.abs(sum)).toBeLessThan(0.005);
  });

  it('sorted by net descending', async () => {
    await hundredThreeWays();
    const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
    const nets = (res.body.data.balances as Balance[]).map((b) => b.net);
    expect(nets).toEqual([...nets].sort((a, b) => b - a));
  });

  // CHARACTERIZATION (suspected bug): only `net` is rounded to 2dp; `paid` and `owes` are raw
  // floating-point sums of parseFloat()ed numerics (expense.service.ts:367,400), so they leak
  // artefacts like 0.30000000000000004. Integer paise would remove this.
  it('paid and owes are unrounded float sums', async () => {
    await createExpense(api, bob.id, {
      groupId,
      amount: 0.1,
      splits: [
        { userId: alice.id, amount: 0.05 },
        { userId: bob.id, amount: 0.05 },
      ],
    });
    await createExpense(api, bob.id, {
      groupId,
      amount: 0.2,
      splits: [
        { userId: alice.id, amount: 0.1 },
        { userId: bob.id, amount: 0.1 },
      ],
    });
    const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
    const balances = res.body.data.balances as Balance[];
    if (isHono()) {
      // FIXED in Hono: integer paise, so paid/owes are exact.
      expect(byUser(balances, bob.id).paid).toBe(0.3);
      expect(byUser(balances, alice.id).owes).toBe(0.15);
      expect(byUser(balances, alice.id).net).toBe(-0.15);
      return;
    }
    expect(byUser(balances, bob.id).paid).toBe(0.30000000000000004);
    expect(byUser(balances, alice.id).owes).toBe(0.15000000000000002);
    expect(byUser(balances, alice.id).net).toBe(-0.15);
    expect(snap(res)).toMatchSnapshot();
  });

  it('nets multiple expenses across payers', async () => {
    await hundredThreeWays();
    await createExpense(api, bob.id, {
      groupId,
      amount: 60,
      description: 'Taxi',
      splits: [
        { userId: alice.id, amount: 20 },
        { userId: bob.id, amount: 20 },
        { userId: carol.id, amount: 20 },
      ],
    });
    const res = await http.get(`/api/groups/${groupId}/balances`, carol.id);
    const balances = res.body.data.balances as Balance[];
    expect(byUser(balances, alice.id)).toMatchObject({ paid: 100, owes: 53.34, net: 46.66 });
    expect(byUser(balances, bob.id)).toMatchObject({ paid: 60, owes: 53.33, net: 6.67 });
    expect(byUser(balances, carol.id)).toMatchObject({ paid: 0, owes: 53.33, net: -53.33 });
  });

  // CHARACTERIZATION: members who have never paid for or been charged on an expense are
  // omitted from the balances list entirely (balances are derived from expenses).
  it('members with no expense activity are not listed', async () => {
    await createExpense(api, alice.id, {
      groupId,
      amount: 10,
      splits: [
        { userId: alice.id, amount: 5 },
        { userId: bob.id, amount: 5 },
      ],
    });
    const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
    const ids = (res.body.data.balances as Balance[]).map((b) => b.userId);
    expect(ids).not.toContain(carol.id);
  });

  it('empty group -> empty balances', async () => {
    const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
  });

  it('deleting an expense updates the balances', async () => {
    await hundredThreeWays();
    const list = await http.get(`/api/expenses/group/${groupId}`, alice.id);
    await http.del(`/api/expenses/${list.body.data.expenses[0].id}`, alice.id);
    const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
    expect(res.body.data.balances).toEqual([]);
  });

  describe('settlements (seeded directly; the create endpoint currently 500s)', () => {
    it('a settlement increases the payer`s `paid` and the receiver`s `owes`', async () => {
      await hundredThreeWays();
      await seedSettlement({
        groupId,
        fromUserId: bob.id,
        toUserId: alice.id,
        amount: '33.33',
      });
      const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
      const balances = res.body.data.balances as Balance[];
      expect(byUser(balances, bob.id)).toMatchObject({ paid: 33.33, owes: 33.33, net: 0 });
      expect(byUser(balances, alice.id)).toMatchObject({ paid: 100, owes: 66.67, net: 33.33 });
      expect(snap(res)).toMatchSnapshot();
    });

    it('settling everything zeroes all nets', async () => {
      await hundredThreeWays();
      await seedSettlement({ groupId, fromUserId: bob.id, toUserId: alice.id, amount: '33.33' });
      await seedSettlement({ groupId, fromUserId: carol.id, toUserId: alice.id, amount: '33.33' });
      const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
      for (const b of res.body.data.balances as Balance[]) {
        expect(Math.abs(b.net)).toBeLessThan(0.005);
      }
    });

    it('over-settling flips the sign (no cap on settlement amount)', async () => {
      await hundredThreeWays();
      await seedSettlement({ groupId, fromUserId: bob.id, toUserId: alice.id, amount: '50.00' });
      const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
      expect(byUser(res.body.data.balances, bob.id).net).toBe(16.67);
    });

    // CHARACTERIZATION (suspected bug): a settlement is only applied to a side whose user
    // already has an entry in the expense-derived balances (balance.service.ts:66-75).
    // A settlement involving a user with no expense activity is half-applied, so nets stop
    // summing to zero.
    it('settlement with a user absent from the expense balances is applied one-sided', async () => {
      await createExpense(api, alice.id, {
        groupId,
        amount: 10,
        splits: [
          { userId: alice.id, amount: 5 },
          { userId: bob.id, amount: 5 },
        ],
      });
      await seedSettlement({ groupId, fromUserId: carol.id, toUserId: alice.id, amount: '4.00' });
      const res = await http.get(`/api/groups/${groupId}/balances`, alice.id);
      const balances = res.body.data.balances as Balance[];
      const sum = balances.reduce((acc, b) => acc + b.net, 0);
      if (isHono()) {
        // FIXED in Hono: the settlement is applied to both sides, so nets sum to 0.
        expect(byUser(balances, carol.id)).toMatchObject({ paid: 4, owes: 0, net: 4 });
        expect(byUser(balances, alice.id).net).toBe(1);
        expect(sum).toBe(0);
        return;
      }
      expect(balances.map((b) => b.userId)).not.toContain(carol.id);
      expect(byUser(balances, alice.id).net).toBe(1);
      expect(sum).toBe(-4);
    });
  });

  it('403 for a non-member', async () => {
    const res = await http.get(`/api/groups/${groupId}/balances`, dave.id);
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('unknown group -> 403 (not 404)', async () => {
    const res = await http.get(`/api/groups/${UNKNOWN_UUID}/balances`, alice.id);
    // FIXED in Hono: 404 (existence is checked before membership).
    expect(res.status).toBe(isHono() ? 404 : 403);
  });

  it('400 for a malformed group id', async () => {
    const res = await http.get('/api/groups/nope/balances', alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('GET /api/groups/:groupId/simplify', () => {
  it('100 split 3 ways: Bob and Carol each pay Alice 33.33 (2 transactions)', async () => {
    await hundredThreeWays();
    const res = await http.get(`/api/groups/${groupId}/simplify`, alice.id);
    expect(res.status).toBe(200);
    expect(res.body.data.totalTransactions).toBe(2);
    const debts = res.body.data.simplifiedDebts as {
      from: { userId: string };
      to: { userId: string };
      amount: number;
    }[];
    expect(debts.every((d) => d.to.userId === alice.id && d.amount === 33.33)).toBe(true);
    expect(snapWithoutUpi(res)).toMatchSnapshot();
  });

  // FIXED in Hono: each party carries the payer's/payee's nullable upiId.
  it.skipIf(!isHono())('parties carry upiId (null when unset)', async () => {
    await hundredThreeWays();
    await getDb()
      .update(schema.users)
      .set({ upiId: 'alice@okhdfc' })
      .where(eq(schema.users.id, alice.id));
    const res = await http.get(`/api/groups/${groupId}/simplify`, alice.id);
    for (const d of res.body.data.simplifiedDebts) {
      expect(d.to.upiId).toBe('alice@okhdfc');
      expect(d.from.upiId).toBeNull();
    }
  });

  it('includes originalBalances identical to the balances endpoint', async () => {
    await hundredThreeWays();
    const simplify = await http.get(`/api/groups/${groupId}/simplify`, alice.id);
    const balances = await http.get(`/api/groups/${groupId}/balances`, alice.id);
    expect(simplify.body.data.originalBalances).toEqual(balances.body.data.balances);
    expect(simplify.body.data.group).toEqual(balances.body.data.group);
  });

  it('chains collapse: A->B and B->C become fewer transfers', async () => {
    // Alice paid 30 for Bob, Bob paid 30 for Carol: Bob is even, Carol owes Alice 30.
    await createExpense(api, alice.id, {
      groupId,
      amount: 30,
      splits: [{ userId: bob.id, amount: 30 }],
    });
    await createExpense(api, bob.id, {
      groupId,
      amount: 30,
      splits: [{ userId: carol.id, amount: 30 }],
    });
    const res = await http.get(`/api/groups/${groupId}/simplify`, alice.id);
    expect(res.body.data.totalTransactions).toBe(1);
    expect(res.body.data.simplifiedDebts[0].from.userId).toBe(carol.id);
    expect(res.body.data.simplifiedDebts[0].to.userId).toBe(alice.id);
    expect(res.body.data.simplifiedDebts[0].amount).toBe(30);
  });

  it('settled group -> no debts', async () => {
    await hundredThreeWays();
    await seedSettlement({ groupId, fromUserId: bob.id, toUserId: alice.id, amount: '33.33' });
    await seedSettlement({ groupId, fromUserId: carol.id, toUserId: alice.id, amount: '33.33' });
    const res = await http.get(`/api/groups/${groupId}/simplify`, alice.id);
    expect(res.body.data.simplifiedDebts).toEqual([]);
    expect(res.body.data.totalTransactions).toBe(0);
  });

  it('settlements shrink the remaining debts', async () => {
    await hundredThreeWays();
    await seedSettlement({ groupId, fromUserId: bob.id, toUserId: alice.id, amount: '33.33' });
    const res = await http.get(`/api/groups/${groupId}/simplify`, alice.id);
    expect(res.body.data.totalTransactions).toBe(1);
    expect(res.body.data.simplifiedDebts[0].from.userId).toBe(carol.id);
    expect(snapWithoutUpi(res)).toMatchSnapshot();
  });

  it('empty group -> no debts', async () => {
    const res = await http.get(`/api/groups/${groupId}/simplify`, alice.id);
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
  });

  it('403 for a non-member', async () => {
    const res = await http.get(`/api/groups/${groupId}/simplify`, dave.id);
    expect(res.status).toBe(403);
    expect(snap(res)).toMatchSnapshot();
  });

  it('unknown group -> 403 (not 404)', async () => {
    // FIXED in Hono: 404 (existence is checked before membership).
    const res = await http.get(`/api/groups/${UNKNOWN_UUID}/simplify`, alice.id);
    expect(res.status).toBe(isHono() ? 404 : 403);
  });

  it('400 for a malformed group id', async () => {
    const res = await http.get('/api/groups/nope/simplify', alice.id);
    expect(res.status).toBe(400);
    expect(snap(res)).toMatchSnapshot();
  });
});

describe('GET /api/balances (user total)', () => {
  it('no groups -> zeros', async () => {
    const res = await http.get('/api/balances', dave.id);
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
  });

  it('single group, creditor', async () => {
    await hundredThreeWays();
    const res = await http.get('/api/balances', alice.id);
    expect(res.body.data).toMatchObject({ totalOwed: 66.66, totalOwes: 0, netBalance: 66.66 });
    expect(snap(res)).toMatchSnapshot();
  });

  it('single group, debtor', async () => {
    await hundredThreeWays();
    const res = await http.get('/api/balances', bob.id);
    expect(res.body.data).toMatchObject({ totalOwed: 0, totalOwes: 33.33, netBalance: -33.33 });
  });

  it('aggregates across groups, sorted by absolute balance', async () => {
    await hundredThreeWays();
    const second = await createGroup(api, bob.id, 'Flat', [alice.id], 'flat');
    await createExpense(api, bob.id, {
      groupId: second,
      amount: 200,
      splits: [
        { userId: alice.id, amount: 150 },
        { userId: bob.id, amount: 50 },
      ],
    });
    const res = await http.get('/api/balances', alice.id);
    expect(res.body.data.totalOwed).toBe(66.66);
    expect(res.body.data.totalOwes).toBe(150);
    expect(res.body.data.netBalance).toBe(-83.34);
    expect(res.body.data.groupBalances.map((g: { balance: number }) => g.balance)).toEqual([
      -150, 66.66,
    ]);
    expect(snap(res)).toMatchSnapshot();
  });

  it('groups where the user has no expense activity are omitted from groupBalances', async () => {
    const res = await http.get('/api/balances', alice.id);
    expect(res.body.data.groupBalances).toEqual([]);
  });

  it('includes settlements', async () => {
    await hundredThreeWays();
    await seedSettlement({ groupId, fromUserId: bob.id, toUserId: alice.id, amount: '33.33' });
    const res = await http.get('/api/balances', bob.id);
    expect(res.body.data).toMatchObject({ totalOwed: 0, totalOwes: 0, netBalance: 0 });
  });
});
