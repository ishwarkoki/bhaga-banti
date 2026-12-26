import { describe, expect, it } from 'vitest';
import { parseSettleAmount } from './settle';

describe('parseSettleAmount', () => {
  it('accepts the exact amount owed and partial amounts', () => {
    expect(parseSettleAmount('460', 460)).toEqual({ ok: true, amount: 460 });
    expect(parseSettleAmount('₹1,200.50', 2000)).toEqual({ ok: true, amount: 1200.5 });
  });

  it('rejects empty, zero, negative and non-numeric input', () => {
    expect(parseSettleAmount('', 100)).toEqual({ ok: false, error: 'amountRequired' });
    expect(parseSettleAmount('0', 100)).toEqual({ ok: false, error: 'amountInvalid' });
    expect(parseSettleAmount('-5', 100)).toEqual({ ok: false, error: 'amountInvalid' });
    expect(parseSettleAmount('abc', 100)).toEqual({ ok: false, error: 'amountInvalid' });
    expect(parseSettleAmount('.', 100)).toEqual({ ok: false, error: 'amountInvalid' });
  });

  it('rejects more than 2 decimals and more than is owed', () => {
    expect(parseSettleAmount('10.123', 100)).toEqual({ ok: false, error: 'amountDecimals' });
    expect(parseSettleAmount('100.01', 100)).toEqual({ ok: false, error: 'amountTooLarge' });
  });
});
