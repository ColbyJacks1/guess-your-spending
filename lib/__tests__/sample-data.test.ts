import { describe, expect, it } from 'vitest';
import { aggregateTransactions } from '@/lib/aggregator';
import { parseTransactionCSVText } from '@/lib/csv-parser';
import { filterByDayRange, getAnchorDay, getDataExtent, resolveDateSelection } from '@/lib/dates';
import { generateSampleCSV } from '@/lib/sample-data';

// A few "todays", including awkward ones: a leap day, new year's day, the end of a 31-day month.
const TODAYS: [string, Date][] = [
  ['2026-12-20', new Date(2026, 11, 20)],
  ['2028-02-29', new Date(2028, 1, 29)],
  ['2027-01-01', new Date(2027, 0, 1)],
  ['2025-03-31', new Date(2025, 2, 31)],
  ['2026-07-04', new Date(2026, 6, 4, 23, 59, 59)],
];

describe('generateSampleCSV', () => {
  it('always gives the same text for the same day', () => {
    const first = generateSampleCSV(new Date(2026, 11, 20));
    expect(generateSampleCSV(new Date(2026, 11, 20))).toBe(first);
    // The time of day does not matter, only the calendar day.
    expect(generateSampleCSV(new Date(2026, 11, 20, 18, 45))).toBe(first);
    expect(generateSampleCSV(new Date(2026, 11, 21))).not.toBe(first);
  });

  it('defaults to today', () => {
    // Try twice in case midnight passes between the two calls.
    const matches = [1, 2].some(() => generateSampleCSV() === generateSampleCSV(new Date()));
    expect(matches).toBe(true);
  });

  it('is a bank-style CSV with the documented header', () => {
    const lines = generateSampleCSV(new Date(2026, 11, 20)).trimEnd().split('\n');
    expect(lines[0]).toBe('Date,Description,Amount,Category');
    expect(lines.length).toBeGreaterThan(300);
    for (const line of lines.slice(1)) {
      expect(line).toMatch(/^\d{2}\/\d{2}\/\d{4},[^,]+,-?\d+\.\d{2},[^,]+$/);
    }
    // Bank style: most rows are money out, written as negatives.
    const negatives = lines.slice(1).filter((line) => /,-\d/.test(line)).length;
    expect(negatives).toBeGreaterThan((lines.length - 1) * 0.9);
  });

  it('includes messy raw spellings that the cleaner has to group', () => {
    const text = generateSampleCSV(new Date(2026, 11, 20));
    for (const raw of ['AMAZON MKTPL*AB12CD', 'Amazon.com*XY99', 'AMZN Mktp US*ZZ11', 'SQ *BLUE BOTTLE COFFEE', 'WHOLEFDS MKT #10234']) {
      expect(text).toContain(raw);
    }
  });

  describe.each(TODAYS)('with today = %s', (todayISO, today) => {
    const text = generateSampleCSV(today);
    const result = parseTransactionCSVText(text);
    const anchor = getAnchorDay(result.transactions, today);
    const lastTwelveMonths = filterByDayRange(
      result.transactions,
      resolveDateSelection({ kind: 'preset', preset: 'last-12-months' }, anchor),
    );

    it('parses cleanly through the real pipeline', () => {
      expect(result.success).toBe(true);
      expect(result.warnings).toEqual([]);
      expect(result.summary?.skipped.badDate).toBe(0);
      expect(result.summary?.skipped.zero).toBe(0);
      expect(result.summary?.skipped.noDescription).toBe(0);
    });

    it('has no date after today and covers about 13 months', () => {
      const extent = getDataExtent(result.transactions);
      expect(extent).not.toBeNull();
      if (!extent) return;
      expect(extent.last <= todayISO).toBe(true);
      const days = (Date.parse(`${extent.last}T00:00:00Z`) - Date.parse(`${extent.first}T00:00:00Z`)) / 86_400_000;
      expect(days).toBeGreaterThan(380);
      expect(days).toBeLessThanOrEqual(397);
      // Every raw date in the text, kept or skipped, is on or before today.
      for (const line of text.trimEnd().split('\n').slice(1)) {
        const [month, day, year] = line.split(',')[0].split('/');
        expect(`${year}-${month}-${day}` <= todayISO).toBe(true);
      }
    });

    it('has at least 20 retailers of $50 or more in the last 12 months, so a second round exists', () => {
      const retailers = aggregateTransactions(lastTwelveMonths, { mode: 'retailer', minAmount: 50 });
      expect(retailers.length).toBeGreaterThanOrEqual(20);
      // About 25 merchants in all, each under one clean name.
      const all = aggregateTransactions(result.transactions, { mode: 'retailer' });
      expect(all.length).toBeGreaterThanOrEqual(24);
      expect(all.length).toBeLessThanOrEqual(30);
      expect(all.map((g) => g.name)).toEqual(expect.arrayContaining(['Amazon', 'Whole Foods', 'Starbucks', 'Blue Bottle Coffee']));
    });

    it('has at least 6 categories of $50 or more in the last 12 months', () => {
      const categories = aggregateTransactions(lastTwelveMonths, { mode: 'category', minAmount: 50 });
      expect(categories.length).toBeGreaterThanOrEqual(6);
      expect(result.transactions.every((t) => t.category !== undefined)).toBe(true);
    });

    it('keeps no payroll or card payment row', () => {
      expect(text).toContain('ACME CORP PAYROLL');
      expect(text).toContain('CHASE CREDIT CRD AUTOPAY');
      for (const t of result.transactions) {
        expect(t.description).not.toMatch(/payroll|autopay/i);
        expect(t.category).not.toBe('Income');
        expect(t.category).not.toBe('Credit Card Payment');
      }
      // One paycheck and one card payment a month.
      expect(result.summary?.skipped.income).toBeGreaterThanOrEqual(12);
      expect(result.summary?.skipped.transfer).toBeGreaterThanOrEqual(12);
    });

    it('nets exactly two refunds', () => {
      expect(result.summary?.refundsNetted).toBe(2);
      const refunds = result.transactions.filter((t) => t.amount < 0);
      expect(refunds.map((t) => t.merchant).sort()).toEqual(['Amazon', 'Target']);
    });
  });
});
