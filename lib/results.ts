// What the results page says about a finished game, in plain words.
//
// Everything here is worked out from the list of guesses alone, so it can be
// tested without a page.

import type { GameMode, GameResult } from './types';
import { calculateOverallScore, formatCurrency } from './utils';

export type Miss = 'low' | 'high' | 'exact';

export interface ScoreVerdict {
  emoji: string;
  text: string;
}

export interface ResultsStory {
  headline: string;      // the one thing to take away, e.g. "You spent $1,200 more than you guessed"
  detail: string;        // which way the guesses leaned, e.g. "You guessed too low on all 10 retailers."
  totalGuessed: number;
  totalActual: number;
  score: number;         // 0 to 100, whole number
  scoreNote: string;     // what the score means for these guesses, e.g. "Your guesses were off by 35% on average."
  verdict: ScoreVerdict;
  biggestMiss: GameResult; // furthest off in dollars
  closest: GameResult;     // smallest miss as a share of the real amount
}

// A total within this share of the real amount is called close rather than more or less.
const CLOSE_TOTAL_SHARE = 0.05;

/** Amounts are shown in whole dollars, so a gap that rounds to $0 counts as exact. */
export function getMiss(result: Pick<GameResult, 'difference'>): Miss {
  if (Math.round(Math.abs(result.difference)) === 0) return 'exact';
  return result.difference > 0 ? 'low' : 'high';
}

/** "Guessed $3,439 too low", "Guessed $206 too high" or "Exactly right". */
export function describeMiss(result: Pick<GameResult, 'difference'>): string {
  const miss = getMiss(result);
  if (miss === 'exact') return 'Exactly right';
  return `Guessed ${formatCurrency(Math.abs(result.difference))} too ${miss}`;
}

/** The words that go with a score. The emoji are the ones the reveal card uses. */
export function getScoreVerdict(score: number): ScoreVerdict {
  if (score >= 90) return { emoji: '🎯', text: 'Spot on' };
  if (score >= 75) return { emoji: '👏', text: 'Very close' };
  if (score >= 60) return { emoji: '😊', text: 'In the right ballpark' };
  if (score >= 40) return { emoji: '😮', text: 'Some real surprises' };
  return { emoji: '🤯', text: 'Full of surprises' };
}

/** A copy of the results with the largest dollar miss first. Equal misses keep the order they were asked in. */
export function sortByBiggestMiss(results: GameResult[]): GameResult[] {
  return results
    .map((result, index) => ({ result, index }))
    .sort((a, b) => Math.abs(b.result.difference) - Math.abs(a.result.difference) || a.index - b.index)
    .map(({ result }) => result);
}

function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function describeLean(low: number, high: number, exact: number, mode: GameMode): string {
  const count = low + high + exact;
  if (count === 1) {
    return low === 1
      ? 'Your one guess was too low.'
      : high === 1
        ? 'Your one guess was too high.'
        : 'Your one guess was exactly right.';
  }

  const nouns = mode === 'retailer' ? 'retailers' : 'categories';
  if (low === count) return `You guessed too low on all ${count} ${nouns}.`;
  if (high === count) return `You guessed too high on all ${count} ${nouns}.`;
  if (exact === count) return `You got all ${count} ${nouns} exactly right.`;

  const parts: string[] = [];
  if (low > 0) parts.push(`guessed too low on ${low}`);
  if (high > 0) parts.push(`${low > 0 ? '' : 'guessed '}too high on ${high}`);
  if (exact > 0) parts.push(`got ${exact} exactly right`);
  return `Of ${count} ${nouns}, you ${joinList(parts)}.`;
}

function describeTotal(totalGuessed: number, totalActual: number): string {
  const gap = totalActual - totalGuessed;
  const amount = formatCurrency(Math.abs(gap));
  if (Math.round(Math.abs(gap)) === 0) return 'You guessed your total exactly';
  if (Math.abs(gap) <= totalActual * CLOSE_TOTAL_SHARE) return `Your total was only ${amount} off`;
  return gap > 0 ? `You spent ${amount} more than you guessed` : `You spent ${amount} less than you guessed`;
}

// The score is 100 minus the average miss, with each miss counted as 100% at
// most. So when a guess was more than 100% off, the true average is higher
// than the score lets on, and the note says "at least".
function describeScore(results: GameResult[], score: number): string {
  if (score === 100) return results.length === 1 ? 'Your guess was exact.' : 'Every guess was exact.';
  const subject = results.length === 1 ? 'Your guess was' : 'Your guesses were';
  const capped = results.some((r) => r.percentOff > 100);
  const amount = `${capped ? 'at least ' : ''}${100 - score}%`;
  return results.length === 1
    ? `${subject} off by ${amount}.`
    : `${subject} off by ${amount} on average.`;
}

/** Everything the results page says about a game. Null when there are no guesses. */
export function summarizeResults(results: GameResult[], mode: GameMode): ResultsStory | null {
  if (results.length === 0) return null;

  const totalGuessed = results.reduce((sum, r) => sum + r.guess, 0);
  const totalActual = results.reduce((sum, r) => sum + r.actual, 0);

  let low = 0;
  let high = 0;
  let exact = 0;
  for (const result of results) {
    const miss = getMiss(result);
    if (miss === 'low') low++;
    else if (miss === 'high') high++;
    else exact++;
  }

  const score = Math.round(calculateOverallScore(results));

  return {
    headline: describeTotal(totalGuessed, totalActual),
    detail: describeLean(low, high, exact, mode),
    totalGuessed,
    totalActual,
    score,
    scoreNote: describeScore(results, score),
    verdict: getScoreVerdict(score),
    biggestMiss: sortByBiggestMiss(results)[0],
    closest: results.reduce((best, r) => (r.percentOff < best.percentOff ? r : best)),
  };
}
