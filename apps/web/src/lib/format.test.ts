import { describe, expect, it } from 'vitest';
import { translate } from '@/i18n';
import { directionOf, formatINR } from './format';

describe('formatINR', () => {
  it('uses Indian digit grouping and drops zero paise', () => {
    expect(formatINR(123456.5)).toBe('₹1,23,456.50');
    expect(formatINR(2340)).toBe('₹2,340');
  });

  it('classifies balances with half-paisa tolerance', () => {
    expect(directionOf(10)).toBe('owed');
    expect(directionOf(-0.5)).toBe('owe');
    expect(directionOf(0.001)).toBe('settled');
  });
});

describe('i18n', () => {
  it('fills placeholders in both languages', () => {
    expect(translate('en', 'owesYou', { name: 'Ravi' })).toBe('Ravi owes you');
    expect(translate('or', 'owesYou', { name: 'Ravi' })).toContain('Ravi');
  });
});
