import { describe, expect, it } from 'vitest';
import {
  basisPointsToPercent,
  fromPaise,
  hundredthsToShares,
  percentToBasisPoints,
  sharesToHundredths,
  toPaise,
} from './money.js';

describe('toPaise', () => {
  it('converts exactly', () => {
    expect(toPaise(19.99)).toBe(1999);
    expect(toPaise(0.07)).toBe(7);
    expect(toPaise('12.5')).toBe(1250);
    expect(toPaise(-3.1)).toBe(-310);
    expect(toPaise(100)).toBe(10000);
    expect(toPaise(1.1)).toBe(110);
    expect(toPaise(4.35)).toBe(435);
    expect(toPaise('1.500')).toBe(150);
    expect(toPaise('.5')).toBe(50);
  });

  it('never returns -0', () => {
    expect(Object.is(toPaise(-0), 0)).toBe(true);
    expect(Object.is(toPaise('-0.00'), 0)).toBe(true);
  });

  it('rejects invalid input', () => {
    expect(() => toPaise(1.005)).toThrow(RangeError);
    expect(() => toPaise('1.234')).toThrow(RangeError);
    expect(() => toPaise(NaN)).toThrow(RangeError);
    expect(() => toPaise(Infinity)).toThrow(RangeError);
    expect(() => toPaise(-Infinity)).toThrow(RangeError);
    expect(() => toPaise('abc')).toThrow(RangeError);
    expect(() => toPaise('')).toThrow(RangeError);
    expect(() => toPaise('.')).toThrow(RangeError);
    expect(() => toPaise('1e3')).toThrow(RangeError);
    expect(() => toPaise(1e-7)).toThrow(RangeError);
    expect(() => toPaise(1e21)).toThrow(RangeError);
    expect(() => toPaise(Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
    expect(() => toPaise('99999999999999999999')).toThrow(RangeError);
  });
});

describe('fromPaise', () => {
  it('converts exactly', () => {
    expect(fromPaise(1999)).toBe(19.99);
    expect(fromPaise(7)).toBe(0.07);
    expect(fromPaise(-310)).toBe(-3.1);
    expect(fromPaise(10000)).toBe(100);
  });

  it('never returns -0', () => {
    expect(Object.is(fromPaise(0), 0)).toBe(true);
    expect(Object.is(fromPaise(-0), 0)).toBe(true);
  });

  it('rejects non-safe-integers', () => {
    expect(() => fromPaise(1.5)).toThrow(RangeError);
    expect(() => fromPaise(NaN)).toThrow(RangeError);
    expect(() => fromPaise(Infinity)).toThrow(RangeError);
    expect(() => fromPaise(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });

  it('round-trips every paise value in [-100000, 100000]', () => {
    const mismatches: number[] = [];
    for (let p = -100000; p <= 100000; p++) {
      if (toPaise(fromPaise(p)) !== p) mismatches.push(p);
    }
    expect(mismatches).toEqual([]);
  });

  it('round-trips large safe values', () => {
    for (const p of [900719925474, 123456789012]) {
      expect(toPaise(fromPaise(p))).toBe(p);
    }
  });
});

describe('percent / basis points', () => {
  it('converts', () => {
    expect(percentToBasisPoints(33.33)).toBe(3333);
    expect(percentToBasisPoints(100)).toBe(10000);
    expect(basisPointsToPercent(3333)).toBe(33.33);
    expect(basisPointsToPercent(5)).toBe(0.05);
    expect(() => percentToBasisPoints(33.333)).toThrow(RangeError);
    expect(() => basisPointsToPercent(0.5)).toThrow(RangeError);
  });
});

describe('shares / hundredths', () => {
  it('converts', () => {
    expect(sharesToHundredths(1.5)).toBe(150);
    expect(sharesToHundredths(2)).toBe(200);
    expect(hundredthsToShares(150)).toBe(1.5);
    expect(hundredthsToShares(1)).toBe(0.01);
    expect(() => sharesToHundredths(1.005)).toThrow(RangeError);
    expect(() => hundredthsToShares(NaN)).toThrow(RangeError);
  });
});
