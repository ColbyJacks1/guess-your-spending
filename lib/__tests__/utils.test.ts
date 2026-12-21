import { describe, expect, it } from 'vitest';
import { calculateOverallScore, calculatePercentageDifference, describeSpending, parseGuess } from '@/lib/utils';

describe('calculatePercentageDifference', () => {
  it('is the absolute gap as a percentage of the actual amount', () => {
    expect(calculatePercentageDifference(80, 100)).toBe(20);
    expect(calculatePercentageDifference(150, 100)).toBe(50);
    expect(calculatePercentageDifference(100, 100)).toBe(0);
  });

  it('handles an actual amount of zero', () => {
    expect(calculatePercentageDifference(0, 0)).toBe(0);
    expect(calculatePercentageDifference(25, 0)).toBe(100);
  });
});

describe('calculateOverallScore', () => {
  it('is 0 with no results', () => {
    expect(calculateOverallScore([])).toBe(0);
  });

  it('is 100 minus the average percent off', () => {
    expect(calculateOverallScore([{ percentOff: 10 }, { percentOff: 30 }])).toBe(80);
  });

  it('caps each miss at 100 percent', () => {
    expect(calculateOverallScore([{ percentOff: 500 }, { percentOff: 0 }])).toBe(50);
  });
});

describe('describeSpending', () => {
  it('gives the monthly average and the transaction count', () => {
    expect(describeSpending(14, 85.4)).toBe('≈ $85 a month · 14 transactions');
  });

  it('uses the singular for one transaction', () => {
    expect(describeSpending(1, 12)).toBe('≈ $12 a month · 1 transaction');
  });

  it('leaves the monthly part out when there is no monthly average', () => {
    expect(describeSpending(3, null)).toBe('3 transactions');
  });
});

describe('parseGuess', () => {
  it.each([
    ['3500', 3500],
    ['$3,500', 3500],
    ['1,200.50', 1200.5],
    [' 2 000 ', 2000],
    ['$ 1,234,567', 1234567],
    ['0', 0],
    ['.5', 0.5],
    ['5.', 5],
    ['12.345', 12.35],
  ])('reads "%s" as %d dollars', (text, amount) => {
    expect(parseGuess(text)).toBe(amount);
  });

  it.each([
    ['2k', 2000],
    ['2K', 2000],
    ['1.5k', 1500],
    ['$12k', 12000],
    ['1.2m', 1200000],
  ])('reads "%s" as %d dollars (k is thousand, m is million)', (text, amount) => {
    expect(parseGuess(text)).toBe(amount);
  });

  it.each([
    [''],
    ['   '],
    ['$'],
    ['.'],
    ['k'],
    ['abc'],
    ['-50'],
    ['1,5'],        // a comma that is not a thousands separator
    ['1,2345'],
    ['12,34,567'],
    ['2kk'],
    ['2 thousand'],
    ['1.2.3'],
    ['3500$'],
  ])('rejects "%s" instead of guessing what was meant', (text) => {
    expect(parseGuess(text)).toBeNull();
  });
});
