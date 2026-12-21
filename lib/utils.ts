import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Format a number as currency
 */
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Reads a typed guess as dollars. Understands "3500", "$3,500", "1,200.50",
 * "2 000", "2k" and "1.5k". Returns null for anything else, so a typo is never
 * quietly read as a different number ("2k" must not become $2).
 */
export function parseGuess(text: string): number | null {
  const cleaned = text.replace(/\s+/g, '').replace(/^\$/, '');
  // Whole part (plain digits, or groups of three split by commas), an optional
  // decimal part, and an optional k (thousand) or m (million).
  const match = /^(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d*))?([km])?$/i.exec(cleaned);
  if (!match) return null;

  const whole = match[1].replace(/,/g, '');
  const fraction = match[2] ?? '';
  if (whole === '' && fraction === '') return null; // no digits at all

  const suffix = (match[3] ?? '').toLowerCase();
  const multiplier = suffix === 'k' ? 1_000 : suffix === 'm' ? 1_000_000 : 1;
  const amount = Math.round(Number(`${whole || '0'}.${fraction || '0'}`) * multiplier * 100) / 100;
  return Number.isFinite(amount) ? amount : null;
}

/**
 * Calculate the percentage difference between two numbers
 */
export function calculatePercentageDifference(guess: number, actual: number): number {
  if (actual === 0) return guess === 0 ? 0 : 100;
  return Math.abs((guess - actual) / actual) * 100;
}

/**
 * Get accuracy rating based on percentage difference
 */
export function getAccuracyRating(percentOff: number): {
  rating: string;
  color: string;
  description: string;
} {
  if (percentOff <= 5) {
    return {
      rating: 'Excellent',
      color: 'text-green-600',
      description: '🎯 Spot on!',
    };
  } else if (percentOff <= 15) {
    return {
      rating: 'Good',
      color: 'text-green-500',
      description: '👍 Pretty close!',
    };
  } else if (percentOff <= 30) {
    return {
      rating: 'Fair',
      color: 'text-yellow-500',
      description: '🤔 Not bad',
    };
  } else if (percentOff <= 50) {
    return {
      rating: 'Poor',
      color: 'text-orange-500',
      description: '😬 Way off',
    };
  } else {
    return {
      rating: 'Very Poor',
      color: 'text-red-500',
      description: '🤯 Wildly off',
    };
  }
}

/**
 * Calculate overall accuracy score (0-100)
 */
export function calculateOverallScore(results: Array<{ percentOff: number }>): number {
  if (results.length === 0) return 0;
  
  // Cap individual errors at 100% to make scoring more forgiving
  // Being 200% off isn't much worse than being 100% off for scoring purposes
  const cappedResults = results.map(r => Math.min(r.percentOff, 100));
  const avgPercentOff = cappedResults.reduce((sum, r) => sum + r, 0) / cappedResults.length;
  
  // Convert to a 0-100 score (lower percent off = higher score)
  // 0% off = 100 score, 100% off = 0 score
  return Math.max(0, Math.min(100, 100 - avgPercentOff));
}

/**
 * The small line under an amount: "≈ $85 a month · 14 transactions".
 * The monthly part is left out when there is no monthly average (the period
 * is too short for one). Used by the reveal card and the results page.
 */
export function describeSpending(transactionCount: number, monthlyAverage: number | null): string {
  const count = `${transactionCount.toLocaleString('en-US')} ${transactionCount === 1 ? 'transaction' : 'transactions'}`;
  return monthlyAverage === null ? count : `≈ ${formatCurrency(monthlyAverage)} a month · ${count}`;
}
