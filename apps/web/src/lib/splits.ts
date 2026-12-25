import { splitEqual } from '@bhaga/shared/calculations';

export type SplitType = 'equal' | 'exact' | 'percentage' | 'shares';

export type SplitLine = { userId: string; amount: number; percentage?: number; shares?: number };

export type SplitResult = {
  lines: SplitLine[];
  /** Equal/shares: 0. Exact: rupees still unassigned (negative = over). Percentage: % left. */
  remaining: number;
  valid: boolean;
};

const toPaise = (rupees: number) => Math.round(rupees * 100);
const toRupees = (paise: number) => paise / 100;

/** Spread `totalPaise` by integer weights; leftover paise go to the first people. */
function byWeights(totalPaise: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => Math.floor((totalPaise * w) / sum));
  let left = totalPaise - raw.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0 && i < raw.length; i++) {
    if (weights[i]! > 0) {
      raw[i]! += 1;
      left -= 1;
    }
  }
  return raw;
}

/**
 * Live split preview for the add-expense sheet. Works in paise so the lines always sum to
 * the total; equal splits reuse the shared `splitEqual` the API uses.
 */
export function computeSplits(
  amount: number,
  type: SplitType,
  userIds: string[],
  values: Record<string, number | undefined>,
): SplitResult {
  if (!(amount > 0) || userIds.length === 0) return { lines: [], remaining: 0, valid: false };

  if (type === 'equal') {
    const parts = splitEqual(amount, userIds.length);
    return {
      lines: userIds.map((userId, i) => ({ userId, amount: parts[i] ?? 0 })),
      remaining: 0,
      valid: true,
    };
  }

  if (type === 'exact') {
    const lines = userIds.map((userId) => ({ userId, amount: values[userId] ?? 0 }));
    const assigned = lines.reduce((a, l) => a + toPaise(l.amount), 0);
    const remaining = toRupees(toPaise(amount) - assigned);
    return {
      lines: lines.filter((l) => l.amount > 0),
      remaining,
      valid: remaining === 0 && lines.some((l) => l.amount > 0),
    };
  }

  if (type === 'percentage') {
    const pcts = userIds.map((id) => values[id] ?? 0);
    const totalPct = Math.round(pcts.reduce((a, b) => a + b, 0) * 100) / 100;
    const paise = byWeights(
      toPaise(amount),
      pcts.map((p) => Math.round(p * 100)),
    );
    return {
      lines: userIds
        .map((userId, i) => ({ userId, amount: toRupees(paise[i]!), percentage: pcts[i] }))
        .filter((l) => (l.percentage ?? 0) > 0),
      remaining: Math.round((100 - totalPct) * 100) / 100,
      valid: totalPct === 100,
    };
  }

  const shares = userIds.map((id) => values[id] ?? 1);
  const paise = byWeights(
    toPaise(amount),
    shares.map((s) => Math.max(0, Math.round(s * 100))),
  );
  const lines = userIds
    .map((userId, i) => ({ userId, amount: toRupees(paise[i]!), shares: shares[i] }))
    .filter((l) => (l.shares ?? 0) > 0);
  return { lines, remaining: 0, valid: lines.length > 0 };
}
