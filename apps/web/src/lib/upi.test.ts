import { describe, expect, it } from 'vitest';
import { buildUpiLink, isValidUpiId } from './upi';

describe('buildUpiLink', () => {
  it('builds the upi://pay deep link with INR and two-decimal amount', () => {
    expect(buildUpiLink({ upiId: 'ravi@okhdfc', name: 'Ravi Das', amount: 460 })).toBe(
      'upi://pay?pa=ravi%40okhdfc&pn=Ravi%20Das&am=460.00&cu=INR',
    );
  });

  it('rounds to paise and encodes special characters in the name', () => {
    const link = buildUpiLink({ upiId: ' a.b@upi ', name: 'Mo & Co', amount: 416.666 });
    expect(link).toContain('pa=a.b%40upi&');
    expect(link).toContain('pn=Mo%20%26%20Co&');
    expect(link).toContain('am=416.67&');
  });
});

describe('isValidUpiId', () => {
  it('accepts handles and rejects junk', () => {
    expect(isValidUpiId('ravi@okhdfc')).toBe(true);
    expect(isValidUpiId('9876543210@ybl')).toBe(true);
    expect(isValidUpiId('ravi')).toBe(false);
    expect(isValidUpiId('')).toBe(false);
    expect(isValidUpiId(null)).toBe(false);
  });
});
