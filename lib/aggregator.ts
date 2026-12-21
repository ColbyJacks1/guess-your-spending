import { GameMode, Transaction, SpendingCategory } from './types';

export interface AggregationOptions {
  mode: GameMode;
  topN?: number; // How many of the biggest groups to return. Omitted: all of them.
  minAmount?: number; // Minimum net amount to include
  excludeNames?: string[]; // Categories/retailers to exclude (already guessed)
}

/**
 * Aggregate transactions by retailer (the cleaned merchant name) or category.
 *
 * `amount` is the net sum (purchases minus refunds), rounded to cents.
 * `transactionCount` counts purchases only (rows with `amount > 0`).
 * Biggest first. The caller filters by date first.
 */
export function aggregateTransactions(
  transactions: Transaction[],
  options: AggregationOptions
): SpendingCategory[] {
  const { mode, topN, minAmount = 0, excludeNames = [] } = options;

  const excluded = new Set(excludeNames);
  const grouped = new Map<string, { total: number; count: number }>();

  transactions.forEach((transaction) => {
    const key = mode === 'retailer' ? transaction.merchant : transaction.category;

    // Skip rows with nothing to group by (no category, in category mode)
    if (!key || key.trim() === '') {
      return;
    }

    // Skip excluded names (already guessed)
    if (excluded.has(key)) {
      return;
    }

    const existing = grouped.get(key) || { total: 0, count: 0 };
    grouped.set(key, {
      total: existing.total + transaction.amount,
      count: existing.count + (transaction.amount > 0 ? 1 : 0),
    });
  });

  // Convert to array and filter by minimum amount
  const categories: SpendingCategory[] = Array.from(grouped.entries())
    .map(([name, data]) => ({
      name,
      amount: Math.round(data.total * 100) / 100,
      transactionCount: data.count,
    }))
    .filter((cat) => cat.amount >= minAmount);

  // Sort by amount (descending) and take the top N when asked to
  categories.sort((a, b) => b.amount - a.amount);

  return topN === undefined ? categories : categories.slice(0, topN);
}
