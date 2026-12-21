import { describe, expect, it } from 'vitest';
import { describeMiss, getMiss, getScoreVerdict, sortByBiggestMiss, summarizeResults } from '@/lib/results';
import { calculatePercentageDifference } from '@/lib/utils';
import type { GameResult } from '@/lib/types';

function result(categoryName: string, guess: number, actual: number): GameResult {
  return {
    categoryName,
    guess,
    actual,
    difference: actual - guess,
    percentOff: calculatePercentageDifference(guess, actual),
    transactionCount: 3,
    monthlyAverage: null,
  };
}

describe('getMiss and describeMiss', () => {
  it('a guess below the real amount is low', () => {
    expect(getMiss(result('Amazon', 1100, 4539))).toBe('low');
    expect(describeMiss(result('Amazon', 1100, 4539))).toBe('Guessed $3,439 too low');
  });

  it('a guess above the real amount is high', () => {
    expect(getMiss(result('Shell', 1500, 1294))).toBe('high');
    expect(describeMiss(result('Shell', 1500, 1294))).toBe('Guessed $206 too high');
  });

  it('a gap that rounds to $0 is exact', () => {
    expect(getMiss(result('Netflix', 216, 215.88))).toBe('exact');
    expect(describeMiss(result('Netflix', 216, 215.88))).toBe('Exactly right');
  });
});

describe('getScoreVerdict', () => {
  it.each([
    [100, 'Spot on'],
    [90, 'Spot on'],
    [89, 'Very close'],
    [75, 'Very close'],
    [74, 'In the right ballpark'],
    [60, 'In the right ballpark'],
    [59, 'Some real surprises'],
    [40, 'Some real surprises'],
    [39, 'Full of surprises'],
    [0, 'Full of surprises'],
  ])('a score of %i reads "%s"', (score, text) => {
    expect(getScoreVerdict(score).text).toBe(text);
  });
});

describe('sortByBiggestMiss', () => {
  it('puts the largest dollar miss first, whichever way it went', () => {
    const sorted = sortByBiggestMiss([
      result('Shell', 1500, 1294),   // $206 high
      result('Amazon', 1100, 4539),  // $3,439 low
      result('Costco', 4000, 3010),  // $990 high
    ]);
    expect(sorted.map((r) => r.categoryName)).toEqual(['Amazon', 'Costco', 'Shell']);
  });

  it('keeps the asked order for equal misses and leaves the input alone', () => {
    const input = [result('A', 100, 200), result('B', 300, 200), result('C', 0, 500)];
    expect(sortByBiggestMiss(input).map((r) => r.categoryName)).toEqual(['C', 'A', 'B']);
    expect(input.map((r) => r.categoryName)).toEqual(['A', 'B', 'C']);
  });
});

describe('summarizeResults', () => {
  it('is null with no guesses', () => {
    expect(summarizeResults([], 'retailer')).toBeNull();
  });

  it('says how much more was spent than guessed, and that every guess was low', () => {
    const story = summarizeResults([result('Amazon', 1000, 4000), result('Target', 500, 2000)], 'retailer');
    expect(story?.headline).toBe('You spent $4,500 more than you guessed');
    expect(story?.detail).toBe('You guessed too low on all 2 retailers.');
    expect(story?.totalGuessed).toBe(1500);
    expect(story?.totalActual).toBe(6000);
  });

  it('says how much less was spent than guessed', () => {
    const story = summarizeResults([result('Groceries', 9000, 6000), result('Gas', 2000, 1000)], 'category');
    expect(story?.headline).toBe('You spent $4,000 less than you guessed');
    expect(story?.detail).toBe('You guessed too high on all 2 categories.');
  });

  it('calls a total within 5% close, even when the single guesses were far off', () => {
    const story = summarizeResults([result('Amazon', 1000, 2000), result('Target', 2950, 2000)], 'retailer');
    expect(story?.headline).toBe('Your total was only $50 off');
    expect(story?.detail).toBe('Of 2 retailers, you guessed too low on 1 and too high on 1.');
    expect(story?.score).toBe(51);
    expect(story?.scoreNote).toBe('Your guesses were off by 49% on average.');
    expect(story?.verdict.text).toBe('Some real surprises');
  });

  it('recognises an exact total and exact guesses', () => {
    const story = summarizeResults([result('Netflix', 216, 215.88), result('Spotify', 144, 143.88)], 'retailer');
    expect(story?.headline).toBe('You guessed your total exactly');
    expect(story?.detail).toBe('You got all 2 retailers exactly right.');
    expect(story?.score).toBe(100);
    expect(story?.scoreNote).toBe('Every guess was exact.');
  });

  it('says "at least" when a guess was more than 100% off, because the score counts it as 100%', () => {
    const story = summarizeResults([result('Entertainment', 9000, 735), result('Gas', 900, 1000)], 'category');
    expect(story?.score).toBe(45);
    expect(story?.scoreNote).toBe('Your guesses were off by at least 55% on average.');
  });

  it('words the score note for a single guess', () => {
    expect(summarizeResults([result('A', 150, 200)], 'retailer')?.scoreNote).toBe('Your guess was off by 25%.');
    expect(summarizeResults([result('A', 9000, 735)], 'retailer')?.scoreNote).toBe('Your guess was off by at least 100%.');
    expect(summarizeResults([result('A', 200, 200)], 'retailer')?.scoreNote).toBe('Your guess was exact.');
  });

  it('lists low, high and exact guesses together', () => {
    const story = summarizeResults(
      [result('A', 100, 200), result('B', 100, 300), result('C', 500, 400), result('D', 250, 250)],
      'category'
    );
    expect(story?.detail).toBe('Of 4 categories, you guessed too low on 2, too high on 1 and got 1 exactly right.');
  });

  it('leaves out the low part when no guess was low', () => {
    const story = summarizeResults([result('A', 300, 200), result('B', 250, 250)], 'retailer');
    expect(story?.detail).toBe('Of 2 retailers, you guessed too high on 1 and got 1 exactly right.');
  });

  it('talks about one guess as one guess', () => {
    expect(summarizeResults([result('A', 100, 200)], 'retailer')?.detail).toBe('Your one guess was too low.');
    expect(summarizeResults([result('A', 300, 200)], 'retailer')?.detail).toBe('Your one guess was too high.');
    expect(summarizeResults([result('A', 200, 200)], 'retailer')?.detail).toBe('Your one guess was exactly right.');
  });

  it('picks the biggest miss by dollars and the closest guess by percent', () => {
    const story = summarizeResults(
      [
        result('Corner Cafe', 20, 60),   // $40 low, 67% off
        result('Amazon', 1100, 4539),    // $3,439 low, 76% off
        result('Whole Foods', 4700, 4816), // $116 low, 2% off
      ],
      'retailer'
    );
    expect(story?.biggestMiss.categoryName).toBe('Amazon');
    expect(story?.closest.categoryName).toBe('Whole Foods');
  });

  it('picks the biggest dollar miss even when a small item was further off in percent', () => {
    const story = summarizeResults([result('Corner Cafe', 2, 60), result('Amazon', 3000, 4539)], 'retailer');
    expect(story?.biggestMiss.categoryName).toBe('Amazon');
  });
});
