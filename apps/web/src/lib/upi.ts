/**
 * UPI deep link: opens the payer's UPI app with payee, name and amount filled in.
 * The amount is a rupee number with at most 2 decimals (same as the API).
 */
export function buildUpiLink({
  upiId,
  name,
  amount,
}: {
  upiId: string;
  name: string;
  amount: number;
}): string {
  const params = [
    ['pa', upiId.trim()],
    ['pn', name.trim()],
    ['am', (Math.round(amount * 100) / 100).toFixed(2)],
    ['cu', 'INR'],
  ];
  return `upi://pay?${params.map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&')}`;
}

/** `name@bank`: loose check, UPI handles are letters, digits, dots, dashes, underscores. */
export function isValidUpiId(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^[\w.-]{2,}@[a-zA-Z][\w.-]{1,}$/.test(value.trim());
}
