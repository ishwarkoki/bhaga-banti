import { describe, expect, it } from 'vitest';
import { firstIndexOnOrAfter, isIsoDate, occurrenceDate, todayIn } from './recurrence.js';

const series = (start: string, f: Parameters<typeof occurrenceDate>[1], n: number) =>
  Array.from({ length: n }, (_, i) => occurrenceDate(start, f, i));

describe('occurrenceDate', () => {
  it('daily and weekly cross month and year boundaries', () => {
    expect(series('2025-12-30', 'daily', 4)).toEqual([
      '2025-12-30',
      '2025-12-31',
      '2026-01-01',
      '2026-01-02',
    ]);
    expect(series('2025-12-25', 'weekly', 3)).toEqual(['2025-12-25', '2026-01-01', '2026-01-08']);
  });

  it('monthly on the 31st clamps to month end without drifting', () => {
    expect(series('2025-01-31', 'monthly', 5)).toEqual([
      '2025-01-31',
      '2025-02-28',
      '2025-03-31',
      '2025-04-30',
      '2025-05-31',
    ]);
    expect(occurrenceDate('2024-01-31', 'monthly', 1)).toBe('2024-02-29');
    expect(occurrenceDate('2025-11-30', 'monthly', 3)).toBe('2026-02-28');
  });

  it('yearly on Feb 29 falls back to Feb 28', () => {
    expect(series('2024-02-29', 'yearly', 5)).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ]);
  });

  it('rejects bad input', () => {
    expect(() => occurrenceDate('2025-02-30', 'daily', 0)).toThrow(RangeError);
    expect(() => occurrenceDate('2025-01-01', 'daily', -1)).toThrow(RangeError);
  });
});

describe('firstIndexOnOrAfter', () => {
  it('returns the first occurrence on or after a date', () => {
    expect(firstIndexOnOrAfter('2025-01-31', 'monthly', '2025-03-01')).toBe(2);
    expect(firstIndexOnOrAfter('2025-01-31', 'monthly', '2025-02-28')).toBe(1);
    expect(firstIndexOnOrAfter('2025-01-01', 'weekly', '2025-01-08')).toBe(1);
    expect(firstIndexOnOrAfter('2025-01-01', 'weekly', '2025-01-09')).toBe(2);
    expect(firstIndexOnOrAfter('2025-01-01', 'daily', '2025-03-01')).toBe(59);
    expect(firstIndexOnOrAfter('2024-02-29', 'yearly', '2026-03-01')).toBe(3);
  });

  it('respects minIndex and dates before the start', () => {
    expect(firstIndexOnOrAfter('2025-06-15', 'monthly', '2025-01-01')).toBe(0);
    expect(firstIndexOnOrAfter('2025-06-15', 'monthly', '2025-06-15', 1)).toBe(1);
  });
});

describe('isIsoDate / todayIn', () => {
  it('validates calendar dates', () => {
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2025-02-29')).toBe(false);
    expect(isIsoDate('2025-1-01')).toBe(false);
  });

  it('uses the India calendar date', () => {
    // 20:00 UTC is 01:30 the next day in IST.
    expect(todayIn(new Date('2025-01-31T20:00:00Z'))).toBe('2025-02-01');
    expect(todayIn(new Date('2025-01-31T10:00:00Z'))).toBe('2025-01-31');
  });
});
