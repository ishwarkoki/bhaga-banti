export const SETTLE_METHODS = ['cash', 'upi', 'bank_transfer', 'other'] as const;
export type SettleMethod = (typeof SETTLE_METHODS)[number];

/** Translation key for each settlement method, shared by settle-up and activity rows. */
export const SETTLE_METHOD_KEYS = {
  cash: 'methodCash',
  upi: 'methodUpi',
  bank_transfer: 'methodBank',
  other: 'methodOther',
} as const;

export type SettleError = 'amountRequired' | 'amountInvalid' | 'amountTooLarge' | 'amountDecimals';

/**
 * Validates the amount typed into the record-payment form (rupees, at most 2 decimals,
 * more than zero, not above what is owed). Returns the number or an error key.
 */
export function parseSettleAmount(
  raw: string,
  max: number,
): { ok: true; amount: number } | { ok: false; error: SettleError } {
  const text = raw.replace(/[,\s₹]/g, '');
  if (text === '') return { ok: false, error: 'amountRequired' };
  if (!/^\d*\.?\d*$/.test(text) || text === '.') return { ok: false, error: 'amountInvalid' };
  if (/\.\d{3,}$/.test(text)) return { ok: false, error: 'amountDecimals' };
  const amount = Number(text);
  if (!(amount > 0)) return { ok: false, error: 'amountInvalid' };
  if (Math.round(amount * 100) > Math.round(max * 100))
    return { ok: false, error: 'amountTooLarge' };
  return { ok: true, amount: Math.round(amount * 100) / 100 };
}
