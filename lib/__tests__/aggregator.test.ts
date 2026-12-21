import { describe, expect, it } from 'vitest';
import { aggregateTransactions } from '@/lib/aggregator';
import type { Transaction } from '@/lib/types';

function tx(merchant: string, amount: number, category?: string, date = '2025-01-15'): Transaction {
  const transaction: Transaction = { date, description: merchant.toUpperCase(), merchant, amount };
  if (category !== undefined) transaction.category = category;
  return transaction;
}

const TRANSACTIONS: Transaction[] = [
  tx('Amazon', 80, 'Shopping'),
  tx('Amazon', 45.1, 'Shopping'),
  tx('Amazon', -20, 'Shopping'), // refund
  tx('Target', 64.2, 'Shopping'),
  tx('Whole Foods', 120.5, 'Groceries'),
  tx('Whole Foods', 30.25, 'Groceries'),
  tx('Corner Bakery', 12.5, 'Dining'),
  tx('City Fitness', 49), // no category
];

describe('aggregateTransactions, retailer mode', () => {
  it('groups by the cleaned merchant name, not the raw description', () => {
    const groups = aggregateTransactions(
      [
        { date: '2025-01-04', description: 'AMAZON MKTPL*AB12CD', merchant: 'Amazon', amount: 45.1 },
        { date: '2025-01-06', description: 'Amazon.com*XY99', merchant: 'Amazon', amount: 30 },
        { date: '2025-01-09', description: 'AMZN Mktp US*ZZ11', merchant: 'Amazon', amount: 24.9 },
      ],
      { mode: 'retailer' },
    );
    expect(groups).toEqual([{ name: 'Amazon', amount: 100, transactionCount: 3 }]);
  });

  it('nets refunds out of the amount and counts purchases only', () => {
    const groups = aggregateTransactions(TRANSACTIONS, { mode: 'retailer' });
    expect(groups.find((g) => g.name === 'Amazon')).toEqual({ name: 'Amazon', amount: 105.1, transactionCount: 2 });
  });

  it('sorts biggest first', () => {
    const groups = aggregateTransactions(TRANSACTIONS, { mode: 'retailer' });
    expect(groups.map((g) => g.name)).toEqual(['Whole Foods', 'Amazon', 'Target', 'City Fitness', 'Corner Bakery']);
    expect(groups.map((g) => g.amount)).toEqual([150.75, 105.1, 64.2, 49, 12.5]);
  });

  it('rounds the net amount to cents', () => {
    const groups = aggregateTransactions([tx('Amazon', 127.43), tx('Amazon', 98.76), tx('Shell', 0.1), tx('Shell', 0.2)], {
      mode: 'retailer',
    });
    expect(groups).toEqual([
      { name: 'Amazon', amount: 226.19, transactionCount: 2 },
      { name: 'Shell', amount: 0.3, transactionCount: 2 },
    ]);
  });

  it('leaves out excluded names', () => {
    const groups = aggregateTransactions(TRANSACTIONS, { mode: 'retailer', excludeNames: ['Amazon', 'Whole Foods'] });
    expect(groups.map((g) => g.name)).toEqual(['Target', 'City Fitness', 'Corner Bakery']);
  });

  it('applies the minimum to the net amount', () => {
    const groups = aggregateTransactions(TRANSACTIONS, { mode: 'retailer', minAmount: 50 });
    expect(groups.map((g) => g.name)).toEqual(['Whole Foods', 'Amazon', 'Target']);

    // $60 of purchases, but only $45 after the refund: below the minimum.
    const netted = aggregateTransactions([tx('Target', 60), tx('Target', -15)], { mode: 'retailer', minAmount: 50 });
    expect(netted).toEqual([]);
  });

  it('includes a group that is exactly at the minimum', () => {
    const groups = aggregateTransactions([tx('Target', 50)], { mode: 'retailer', minAmount: 50 });
    expect(groups).toEqual([{ name: 'Target', amount: 50, transactionCount: 1 }]);
  });

  it('leaves out a group whose refunds outweigh its purchases', () => {
    // Can happen when the date filter keeps a refund but not the purchase it belongs to.
    const groups = aggregateTransactions([tx('Target', -15), tx('Amazon', 20)], { mode: 'retailer' });
    expect(groups).toEqual([{ name: 'Amazon', amount: 20, transactionCount: 1 }]);
  });

  it('takes the top N when asked', () => {
    const groups = aggregateTransactions(TRANSACTIONS, { mode: 'retailer', topN: 2 });
    expect(groups.map((g) => g.name)).toEqual(['Whole Foods', 'Amazon']);
    expect(aggregateTransactions(TRANSACTIONS, { mode: 'retailer', topN: 0 })).toEqual([]);
  });

  it('has no implicit limit of 10 when topN is omitted', () => {
    const many = Array.from({ length: 25 }, (_, i) => tx(`Shop ${String(i).padStart(2, '0')}`, 100 + i));
    const groups = aggregateTransactions(many, { mode: 'retailer', minAmount: 50 });
    expect(groups).toHaveLength(25);
    expect(groups[0]).toEqual({ name: 'Shop 24', amount: 124, transactionCount: 1 });
    expect(groups[24].name).toBe('Shop 00');
  });

  it('returns nothing for no transactions', () => {
    expect(aggregateTransactions([], { mode: 'retailer' })).toEqual([]);
  });

  it('does not change the transactions it is given', () => {
    const copy = structuredClone(TRANSACTIONS);
    aggregateTransactions(TRANSACTIONS, { mode: 'retailer', topN: 3, minAmount: 50 });
    expect(TRANSACTIONS).toEqual(copy);
  });
});

describe('aggregateTransactions, category mode', () => {
  it('groups by category, nets refunds and counts purchases only', () => {
    const groups = aggregateTransactions(TRANSACTIONS, { mode: 'category' });
    expect(groups).toEqual([
      { name: 'Shopping', amount: 169.3, transactionCount: 3 },
      { name: 'Groceries', amount: 150.75, transactionCount: 2 },
      { name: 'Dining', amount: 12.5, transactionCount: 1 },
    ]);
  });

  it('leaves out rows with no category', () => {
    const groups = aggregateTransactions(TRANSACTIONS, { mode: 'category' });
    const total = groups.reduce((sum, g) => sum + g.transactionCount, 0);
    expect(total).toBe(6); // City Fitness has no category; the refund is not a purchase
    expect(aggregateTransactions([tx('City Fitness', 49), tx('Corner Bakery', 5, '  ')], { mode: 'category' })).toEqual([]);
  });

  it('applies exclude names, the minimum and top N to categories', () => {
    expect(
      aggregateTransactions(TRANSACTIONS, { mode: 'category', excludeNames: ['Shopping'], minAmount: 50 }),
    ).toEqual([{ name: 'Groceries', amount: 150.75, transactionCount: 2 }]);
    expect(aggregateTransactions(TRANSACTIONS, { mode: 'category', topN: 1 }).map((g) => g.name)).toEqual(['Shopping']);
  });
});

describe('aggregateTransactions, old dateRange option (kept until the game page stops using it)', () => {
  const dated = [
    tx('Amazon', 10, 'Shopping', '2024-12-31'),
    tx('Amazon', 20, 'Shopping', '2025-01-01'),
    tx('Amazon', 30, 'Shopping', '2025-03-31'),
    tx('Amazon', 40, 'Shopping', '2025-04-01'),
  ];

  it('keeps rows from the first day to the last day of the range, inclusive', () => {
    const groups = aggregateTransactions(dated, {
      mode: 'retailer',
      dateRange: { start: new Date(2025, 0, 1), end: new Date(2025, 2, 31) },
    });
    expect(groups).toEqual([{ name: 'Amazon', amount: 50, transactionCount: 2 }]);
  });

  it('ignores a null range', () => {
    const groups = aggregateTransactions(dated, { mode: 'retailer', dateRange: null });
    expect(groups).toEqual([{ name: 'Amazon', amount: 100, transactionCount: 4 }]);
  });
});
