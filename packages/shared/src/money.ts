const DECIMAL_PATTERN = /^([+-]?)(\d*)(?:\.(\d*))?$/;

/**
 * Private fixed-2-decimals scaler: converts a decimal number/string with at
 * most 2 fractional digits into an exact integer (value * 100).
 */
function scaleByHundred(value: number | string, label: string): number {
  let text: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RangeError(`${label}: value must be finite`);
    }
    text = String(value);
  } else {
    text = value.trim();
  }

  const match = DECIMAL_PATTERN.exec(text);
  if (!match || (match[2] === '' && (match[3] ?? '') === '')) {
    throw new RangeError(`${label}: not a plain decimal number: ${String(value)}`);
  }

  const sign = match[1];
  const intPart = match[2] ?? '';
  // Trailing zeros beyond 2 places carry no information ("1.500" is fine).
  const fracPart = (match[3] ?? '').replace(/0+$/, '');
  if (fracPart.length > 2) {
    throw new RangeError(`${label}: at most 2 decimal places allowed: ${String(value)}`);
  }

  const scaled = Number(`${intPart || '0'}${fracPart.padEnd(2, '0')}`);
  if (!Number.isSafeInteger(scaled)) {
    throw new RangeError(`${label}: value out of safe range: ${String(value)}`);
  }
  // Avoid returning -0.
  return scaled === 0 ? 0 : sign === '-' ? -scaled : scaled;
}

/**
 * Private inverse of the scaler: integer (value * 100) -> number with at most
 * 2 decimals, using integer remainder arithmetic rather than float division.
 */
function unscaleByHundred(scaled: number, label: string): number {
  if (!Number.isSafeInteger(scaled)) {
    throw new RangeError(`${label}: must be a safe integer: ${String(scaled)}`);
  }
  if (scaled === 0) return 0;
  const abs = Math.abs(scaled);
  const remainder = abs % 100;
  const whole = (abs - remainder) / 100;
  const result = Number(`${whole}.${String(remainder).padStart(2, '0')}`);
  return scaled < 0 ? -result : result;
}

/** Converts rupees (number or decimal string, max 2 decimals) to exact integer paise. */
export function toPaise(rupees: number | string): number {
  return scaleByHundred(rupees, 'toPaise');
}

/** Converts integer paise to a rupee number with at most 2 decimals. */
export function fromPaise(paise: number): number {
  return unscaleByHundred(paise, 'fromPaise');
}

/** Converts a percentage (max 2 decimals, e.g. 33.33) to integer basis points (3333). */
export function percentToBasisPoints(p: number): number {
  return scaleByHundred(p, 'percentToBasisPoints');
}

/** Converts integer basis points to a percentage number with at most 2 decimals. */
export function basisPointsToPercent(bp: number): number {
  return unscaleByHundred(bp, 'basisPointsToPercent');
}

/** Converts shares (max 2 decimals, e.g. 1.5) to integer hundredths (150). */
export function sharesToHundredths(shares: number): number {
  return scaleByHundred(shares, 'sharesToHundredths');
}

/** Converts integer hundredths of a share to a shares number with at most 2 decimals. */
export function hundredthsToShares(hundredths: number): number {
  return unscaleByHundred(hundredths, 'hundredthsToShares');
}
