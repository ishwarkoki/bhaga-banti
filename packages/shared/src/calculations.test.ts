import { describe, expect, it } from 'vitest';
import {
  calculateNetBalance,
  formatCurrency,
  formatIndianNumber,
  simplifyDebts,
  simplifyDebtsPaise,
  splitEqual,
  validateSplits,
  type Balance,
  type Transaction,
} from './calculations.js';

const user = (id: string, amount: number): Balance => ({
  userId: id,
  userName: `Name ${id}`,
  userEmail: `${id}@example.com`,
  userImage: null,
  amount,
});

/** Applies transactions to balances; a settled group ends with every balance ~0. */
function applyTransactions(balances: Balance[], txs: Transaction[]): Record<string, number> {
  const result: Record<string, number> = Object.fromEntries(
    balances.map((b) => [b.userId, b.amount]),
  );
  for (const tx of txs) {
    result[tx.from.userId] += tx.amount; // debtor pays: balance rises towards 0
    result[tx.to.userId] -= tx.amount; // creditor receives: balance falls towards 0
  }
  return result;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('calculateNetBalance', () => {
  it('is paid minus owed, rounded to 2 decimals', () => {
    expect(calculateNetBalance(100, 33.34)).toBe(66.66);
    expect(calculateNetBalance(0, 10)).toBe(-10);
    expect(calculateNetBalance(10, 10)).toBe(0);
  });

  it('rounds away float noise', () => {
    expect(calculateNetBalance(0.3, 0.1)).toBe(0.2); // 0.19999999999999998 raw
    expect(calculateNetBalance(0.1 + 0.2, 0.3)).toBe(0);
  });

  it('rounds halves toward +infinity (Math.round semantics), so negatives differ', () => {
    expect(calculateNetBalance(1.005, 0)).toBe(1); // 1.005 is 1.00499999999999989...
    expect(calculateNetBalance(2.675, 0)).toBe(2.68);
    expect(calculateNetBalance(0, 2.675)).toBe(-2.67); // asymmetry: -267.5 rounds up to -267
  });
});

describe('splitEqual', () => {
  it('returns [] for zero or negative member count', () => {
    expect(splitEqual(100, 0)).toEqual([]);
    expect(splitEqual(100, -2)).toEqual([]);
  });

  it('splits evenly when divisible', () => {
    expect(splitEqual(100, 4)).toEqual([25, 25, 25, 25]);
    expect(splitEqual(10, 1)).toEqual([10]);
  });

  it('100 / 3: the remainder goes to the first person', () => {
    expect(splitEqual(100, 3)).toEqual([33.34, 33.33, 33.33]);
  });

  it('is floor-based per share with the remainder on the first share', () => {
    expect(splitEqual(10, 3)).toEqual([3.34, 3.33, 3.33]);
    expect(splitEqual(0.01, 3)).toEqual([0.01, 0, 0]);
    expect(splitEqual(0, 3)).toEqual([0, 0, 0]);
  });

  it('shares always sum to the total (to the cent) for a range of totals and counts', () => {
    for (const amount of [0.01, 1, 9.99, 10, 33.33, 100, 100.01, 999.99, 12345.67]) {
      for (let n = 1; n <= 12; n++) {
        const shares = splitEqual(amount, n);
        expect(shares).toHaveLength(n);
        expect(Math.round(sum(shares) * 100)).toBe(Math.round(amount * 100));
        // no share differs from another by more than a few cents and none is negative
        expect(Math.min(...shares)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThan(0.1);
      }
    }
  });

  it('float flooring does not lose a cent on awkward totals', () => {
    // (4.35 / 1) * 100 = 434.99999999999994 -> floor gives 4.34, the remainder 0.01 is added back
    expect(splitEqual(4.35, 1)).toEqual([4.35]);
    expect(splitEqual(0.29, 1)).toEqual([0.29]);
  });
});

describe('validateSplits', () => {
  it('accepts exact sums', () => {
    expect(validateSplits([{ amount: 60 }, { amount: 40 }], 100)).toBe(true);
  });

  it('rejects sums that are off by more than the tolerance', () => {
    expect(validateSplits([{ amount: 60 }, { amount: 39 }], 100)).toBe(false);
    expect(validateSplits([{ amount: 60 }, { amount: 41 }], 100)).toBe(false);
  });

  it('default tolerance is 0.01 (inclusive, subject to float error)', () => {
    expect(validateSplits([{ amount: 99.995 }], 100)).toBe(true);
    expect(validateSplits([{ amount: 99.99 }], 100)).toBe(false); // |99.99-100| = 0.01000000000000512
    expect(validateSplits([{ amount: 9.99 }], 10)).toBe(true); // |9.99-10| = 0.00999999999999979
  });

  it('honours a custom tolerance', () => {
    expect(validateSplits([{ amount: 99 }], 100, 1)).toBe(true);
    expect(validateSplits([{ amount: 98 }], 100, 1)).toBe(false);
    expect(validateSplits([{ amount: 99.99 }], 100, 0)).toBe(false);
    expect(validateSplits([{ amount: 100 }], 100, 0)).toBe(true);
  });

  it('empty splits only validate against a total of ~0', () => {
    expect(validateSplits([], 0)).toBe(true);
    expect(validateSplits([], 5)).toBe(false);
  });

  it('accepts what splitEqual produces', () => {
    for (let n = 1; n <= 10; n++) {
      expect(
        validateSplits(
          splitEqual(100, n).map((amount) => ({ amount })),
          100,
        ),
      ).toBe(true);
    }
  });
});

describe('formatCurrency / formatIndianNumber', () => {
  const normalise = (s: string) => s.replace(/\u00a0/g, ' ');

  it('formats INR with lakh/crore grouping and 2 decimals', () => {
    expect(normalise(formatCurrency(1234567.5))).toBe('₹12,34,567.50');
    expect(normalise(formatCurrency(0))).toBe('₹0.00');
    expect(normalise(formatCurrency(999))).toBe('₹999.00');
  });

  it('formats negatives with a leading minus', () => {
    expect(normalise(formatCurrency(-1500))).toBe('-₹1,500.00');
  });

  it('formatIndianNumber uses lakh grouping and at most 2 decimals', () => {
    expect(formatIndianNumber(1234567)).toBe('12,34,567');
    expect(formatIndianNumber(1234567.891)).toBe('12,34,567.89');
    expect(formatIndianNumber(0.5)).toBe('0.5');
    expect(formatIndianNumber(100000)).toBe('1,00,000');
  });
});

describe('simplifyDebts', () => {
  it('returns [] for fewer than two balances, null, or undefined', () => {
    expect(simplifyDebts([])).toEqual([]);
    expect(simplifyDebts([user('a', 10)])).toEqual([]);
    expect(simplifyDebts(undefined as unknown as Balance[])).toEqual([]);
    expect(simplifyDebts(null as unknown as Balance[])).toEqual([]);
  });

  it('returns [] when everyone is settled (including |amount| <= 0.01 noise)', () => {
    expect(simplifyDebts([user('a', 0), user('b', 0)])).toEqual([]);
    expect(simplifyDebts([user('a', 0.01), user('b', -0.01)])).toEqual([]);
  });

  it('a single debtor and creditor produce one transaction with the full amount', () => {
    const txs = simplifyDebts([user('a', 50), user('b', -50)]);
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({
      from: { userId: 'b', name: 'Name b', email: 'b@example.com', image: null },
      to: { userId: 'a', name: 'Name a', email: 'a@example.com', image: null },
      amount: 50,
    });
  });

  it('collapses chains: A owes B 30, B owes C 30 -> A pays C 30', () => {
    const txs = simplifyDebts([user('a', -30), user('b', 0), user('c', 30)]);
    expect(txs).toHaveLength(1);
    expect(txs[0].from.userId).toBe('a');
    expect(txs[0].to.userId).toBe('c');
  });

  it('matches the largest debtor with the largest creditor first', () => {
    const txs = simplifyDebts([user('c1', 70), user('c2', 30), user('d1', -60), user('d2', -40)]);
    expect(txs.map((t) => [t.from.userId, t.to.userId, t.amount])).toEqual([
      ['d1', 'c1', 60],
      ['d2', 'c1', 10],
      ['d2', 'c2', 30],
    ]);
  });

  it('100 split three ways: two payers of 33.33 to the payer', () => {
    const txs = simplifyDebts([user('a', 66.66), user('b', -33.33), user('c', -33.33)]);
    expect(txs).toHaveLength(2);
    expect(txs.every((t) => t.to.userId === 'a' && t.amount === 33.33)).toBe(true);
  });

  it('rounds transaction amounts to 2 decimals', () => {
    const txs = simplifyDebts([user('a', 10.004), user('b', -10.004)]);
    expect(txs[0].amount).toBe(10);
  });

  it('ignores zero balances and does not mutate its input', () => {
    const input = [user('a', 10), user('b', -10), user('z', 0)];
    const snapshot = JSON.parse(JSON.stringify(input));
    const txs = simplifyDebts(input);
    expect(txs).toHaveLength(1);
    expect(input).toEqual(snapshot);
  });

  it('propagates user details including a missing image as undefined', () => {
    const a: Balance = { userId: 'a', userName: 'A', userEmail: 'a@x', amount: 5 };
    const b: Balance = { userId: 'b', userName: 'B', userEmail: 'b@x', amount: -5 };
    const [tx] = simplifyDebts([a, b]);
    expect(tx.from.image).toBeUndefined();
    expect(tx.to.image).toBeUndefined();
  });

  // CHARACTERIZATION (suspected bug): the 0.01 dust threshold means an imbalance of exactly
  // 0.01 is dropped silently, so the simplified transfers do not fully settle the group.
  it('drops a 0.01 residual (dust threshold is exclusive)', () => {
    const txs = simplifyDebts([user('a', 0.01), user('b', -0.01)]);
    expect(txs).toEqual([]);
  });

  describe('invariants', () => {
    // Deterministic pseudo-random generator so failures are reproducible.
    function rng(seed: number) {
      let s = seed;
      return () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
      };
    }

    function randomBalances(seed: number): Balance[] {
      const rand = rng(seed);
      const n = 2 + Math.floor(rand() * 9); // 2..10 members
      const cents = Array.from({ length: n - 1 }, () => Math.round((rand() - 0.5) * 200000));
      cents.push(-sum(cents)); // net balances sum to exactly zero
      return cents.map((c, i) => user(`u${i}`, c / 100));
    }

    it('net balances of the generated groups sum to zero', () => {
      for (let seed = 1; seed <= 50; seed++) {
        const total = sum(randomBalances(seed).map((b) => Math.round(b.amount * 100)));
        expect(total).toBe(0);
      }
    });

    it('transactions settle every balance (within a cent), count <= n-1, amounts positive', () => {
      for (let seed = 1; seed <= 200; seed++) {
        const balances = randomBalances(seed);
        const txs = simplifyDebts(balances);
        const after = applyTransactions(balances, txs);
        for (const remaining of Object.values(after)) {
          expect(Math.abs(remaining)).toBeLessThanOrEqual(0.011 * balances.length);
        }
        const nonZero = balances.filter((b) => Math.abs(b.amount) > 0.01).length;
        expect(txs.length).toBeLessThanOrEqual(Math.max(nonZero - 1, 0));
        expect(txs.length).toBeLessThanOrEqual(balances.length - 1);
        for (const tx of txs) {
          expect(tx.amount).toBeGreaterThan(0);
          expect(tx.from.userId).not.toBe(tx.to.userId);
        }
      }
    });

    it('debtors only pay and creditors only receive', () => {
      for (let seed = 1; seed <= 100; seed++) {
        const balances = randomBalances(seed);
        const byId = new Map(balances.map((b) => [b.userId, b.amount]));
        for (const tx of simplifyDebts(balances)) {
          expect(byId.get(tx.from.userId)!).toBeLessThan(0);
          expect(byId.get(tx.to.userId)!).toBeGreaterThan(0);
        }
      }
    });

    it('total money moved equals total owed (within rounding)', () => {
      for (let seed = 1; seed <= 100; seed++) {
        const balances = randomBalances(seed);
        const owed = sum(balances.filter((b) => b.amount < -0.01).map((b) => -b.amount));
        const moved = sum(simplifyDebts(balances).map((t) => t.amount));
        expect(Math.abs(owed - moved)).toBeLessThanOrEqual(0.011 * balances.length);
      }
    });

    it('a worst-case pairing needs exactly n-1 transactions', () => {
      // 1 creditor owed by n-1 debtors with no subset netting out
      const balances = [user('c', 60), user('d1', -10), user('d2', -20), user('d3', -30)];
      expect(simplifyDebts(balances)).toHaveLength(3);
    });
  });
});

describe('simplifyDebtsPaise', () => {
  const p = (userId: string, amountPaise: number) => ({
    userId,
    userName: userId,
    userEmail: `${userId}@x.test`,
    amountPaise,
  });

  it('settles exactly and preserves every net balance', () => {
    const input = [p('a', 6666), p('b', -3333), p('c', -3333)];
    const txs = simplifyDebtsPaise(input);
    expect(txs).toHaveLength(2);
    const net = new Map(input.map((b) => [b.userId, b.amountPaise]));
    for (const t of txs) {
      net.set(t.from.userId, net.get(t.from.userId)! + t.amountPaise);
      net.set(t.to.userId, net.get(t.to.userId)! - t.amountPaise);
    }
    expect([...net.values()]).toEqual([0, 0, 0]);
  });

  it('returns nothing for fewer than two balances or all-zero', () => {
    expect(simplifyDebtsPaise([p('a', 100)])).toEqual([]);
    expect(simplifyDebtsPaise([p('a', 0), p('b', 0)])).toEqual([]);
  });
});
