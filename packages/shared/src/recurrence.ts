/**
 * Calendar-date math for recurring expenses. Dates are plain `YYYY-MM-DD` strings (no time,
 * no timezone); arithmetic is done on UTC dates so it never depends on the runtime's zone.
 *
 * Occurrence `n` is always computed from the schedule anchor (`start`), never from the
 * previous occurrence, so month-end anchors do not drift: a schedule starting Jan 31 runs on
 * Jan 31, Feb 28 (29 in leap years), Mar 31, Apr 30, ... and a yearly Feb 29 runs on Feb 28 in
 * common years.
 */

export const RECURRENCE_FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

/** The app's calendar timezone: "today" for the scheduler is the date in India. */
export const RECURRENCE_TIMEZONE = 'Asia/Kolkata';

/** At most this many missed occurrences of one template are created in a single run. */
export const MAX_CATCH_UP_OCCURRENCES = 12;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date in `YYYY-MM-DD` form (rejects 2025-02-30). */
export function isIsoDate(value: string): boolean {
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

function parse(date: string): [number, number, number] {
  const m = ISO_DATE_RE.exec(date);
  if (!m || !isIsoDate(date)) throw new RangeError(`Invalid ISO date: ${date}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function format(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Days in month `m` (1-12) of year `y`. */
export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function addDays(date: string, days: number): string {
  const [y, m, d] = parse(date);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return format(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

function addMonthsClamped(date: string, months: number): string {
  const [y, m, d] = parse(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return format(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** Date of occurrence `index` (0 = `start`) of a schedule. */
export function occurrenceDate(
  start: string,
  frequency: RecurrenceFrequency,
  index: number,
): string {
  if (!Number.isInteger(index) || index < 0) throw new RangeError(`Invalid index: ${index}`);
  switch (frequency) {
    case 'daily':
      return addDays(start, index);
    case 'weekly':
      return addDays(start, index * 7);
    case 'monthly':
      return addMonthsClamped(start, index);
    case 'yearly':
      return addMonthsClamped(start, index * 12);
  }
}

/** Smallest index >= `minIndex` whose occurrence is on or after `date`. */
export function firstIndexOnOrAfter(
  start: string,
  frequency: RecurrenceFrequency,
  date: string,
  minIndex = 0,
): number {
  let index = minIndex;
  if (date > start) {
    // Jump close to the target, then walk; occurrences are monotonic in index.
    const [sy, sm, sd] = parse(start);
    const [ty, tm, td] = parse(date);
    const days = (Date.UTC(ty, tm - 1, td) - Date.UTC(sy, sm - 1, sd)) / 86_400_000;
    const months = (ty - sy) * 12 + (tm - sm);
    const estimate = {
      daily: days,
      weekly: Math.floor(days / 7),
      monthly: months - 1,
      yearly: Math.floor(months / 12) - 1,
    }[frequency];
    index = Math.max(index, estimate);
  }
  while (occurrenceDate(start, frequency, index) < date) index += 1;
  return index;
}

/** Today's calendar date in `timeZone` (default: India). */
export function todayIn(now: Date = new Date(), timeZone: string = RECURRENCE_TIMEZONE): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
