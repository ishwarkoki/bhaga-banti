import { describe, expect, it } from 'vitest';
import { computeSplits } from './splits';

const sum = (lines: { amount: number }[]) =>
  Math.round(lines.reduce((a, l) => a + l.amount, 0) * 100) / 100;

describe('computeSplits', () => {
  it('splits equally and the lines add up to the total', () => {
    const result = computeSplits(1000, 'equal', ['a', 'b', 'c'], {});
    expect(result.valid).toBe(true);
    expect(sum(result.lines)).toBe(1000);
    expect(result.lines.map((l) => l.amount)).toEqual([333.34, 333.33, 333.33]);
  });

  it('reports what is left to assign for exact splits', () => {
    const partial = computeSplits(500, 'exact', ['a', 'b'], { a: 200, b: 100 });
    expect(partial).toMatchObject({ valid: false, remaining: 200 });
    const full = computeSplits(500, 'exact', ['a', 'b'], { a: 200, b: 300 });
    expect(full).toMatchObject({ valid: true, remaining: 0 });
  });

  it('needs percentages to reach 100 and never loses a paisa', () => {
    const result = computeSplits(100, 'percentage', ['a', 'b', 'c'], {
      a: 33.33,
      b: 33.33,
      c: 33.34,
    });
    expect(result.valid).toBe(true);
    expect(sum(result.lines)).toBe(100);
    expect(computeSplits(100, 'percentage', ['a', 'b'], { a: 50, b: 40 }).remaining).toBe(10);
  });

  it('weights by shares (default one share each)', () => {
    const result = computeSplits(900, 'shares', ['a', 'b'], { a: 2 });
    expect(result.lines.map((l) => l.amount)).toEqual([600, 300]);
  });
});
