import { describe, expect, it } from 'vitest';
import { calculateOverallScore, calculatePercentageDifference, describeSpending } from '@/lib/utils';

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
