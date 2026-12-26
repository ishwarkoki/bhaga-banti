const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/** ₹1,23,456.50 (Indian digit grouping). Whole rupees drop the paise: ₹2,340. */
export function formatINR(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? inrWhole.format(rounded) : inr.format(rounded);
}

/** Absolute value, for amounts shown next to words like "you owe". */
export function formatINRAbs(amount: number): string {
  return formatINR(Math.abs(amount));
}

export type Direction = 'owed' | 'owe' | 'settled';

/** Positive net = others owe you. Anything under half a paisa counts as settled. */
export function directionOf(net: number): Direction {
  if (net > 0.004) return 'owed';
  if (net < -0.004) return 'owe';
  return 'settled';
}

export function formatDate(iso: string, locale = 'en-IN'): string {
  return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

/** A plain `YYYY-MM-DD` calendar date as "31 Jan" (no timezone shift). */
export function formatCalendarDate(date: string, locale = 'en-IN'): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
  });
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase() ||
    '?'
  );
}
