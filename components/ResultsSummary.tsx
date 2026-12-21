'use client';

import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { describeSpending } from './RevealCard';
import { GameMode, GameResult } from '@/lib/types';
import { formatCurrency, calculateOverallScore, getAccuracyRating } from '@/lib/utils';
import { Trophy, TrendingUp, TrendingDown, Target } from 'lucide-react';

interface ResultsSummaryProps {
  results: GameResult[];
  mode: GameMode;
  totalSpent: number; // all spending in the chosen period, guessed or not
  rangeLabel: string; // e.g. "Mar 2, 2024 – Mar 1, 2025" or "All time"
}

export function ResultsSummary({ results, mode, totalSpent, rangeLabel }: ResultsSummaryProps) {
  // Nothing to summarise (and the reduce calls below need at least one result).
  if (results.length === 0) {
    return null;
  }

  const overallScore = calculateOverallScore(results);
  const totalGuessed = results.reduce((sum, r) => sum + r.guess, 0);
  const totalActual = results.reduce((sum, r) => sum + r.actual, 0);
  const totalDifference = totalActual - totalGuessed;
  // Amounts are shown in whole dollars, so anything that rounds to $0 counts as exact.
  const isExact = Math.round(Math.abs(totalDifference)) === 0;

  // Find biggest surprise (largest percentage off)
  const biggestSurprise = results.reduce((max, r) =>
    r.percentOff > max.percentOff ? r : max
  );

  // Find most accurate (smallest percentage off)
  const mostAccurate = results.reduce((min, r) =>
    r.percentOff < min.percentOff ? r : min
  );

  // Share of all spending in the period that the guessed items cover, capped at 100%.
  const showShare = totalSpent > 0;
  const sharePercent = showShare
    ? Math.min(100, Math.max(0, Math.round((totalActual / totalSpent) * 100)))
    : 0;
  const shareText =
    sharePercent === 0 && totalActual > 0 ? 'less than 1%' : `${sharePercent}%`;
  const isSingle = results.length === 1;
  const itemNoun =
    mode === 'retailer'
      ? isSingle ? 'retailer' : 'retailers'
      : isSingle ? 'category' : 'categories';
  const range = rangeLabel.trim();
  const rangeNote =
    range === '' ? '' : ` (${range.toLowerCase() === 'all time' ? 'all time' : range})`;

  const getScoreRating = (score: number) => {
    if (score >= 90) return { text: 'Amazing!', emoji: '🏆', color: 'text-yellow-600' };
    if (score >= 80) return { text: 'Excellent!', emoji: '⭐', color: 'text-green-600' };
    if (score >= 70) return { text: 'Great!', emoji: '👍', color: 'text-green-500' };
    if (score >= 60) return { text: 'Good!', emoji: '✅', color: 'text-blue-500' };
    if (score >= 50) return { text: 'Not bad!', emoji: '🤔', color: 'text-yellow-500' };
    return { text: 'Room to improve!', emoji: '📊', color: 'text-orange-500' };
  };

  const scoreRating = getScoreRating(overallScore);

  return (
    <div className="space-y-6">
      {/* Overall Score */}
      <Card className="border-primary/20">
        <CardHeader className="text-center">
          <div className="text-6xl mb-4">{scoreRating.emoji}</div>
          <CardTitle className="text-3xl mb-2">
            <span className={scoreRating.color}>{scoreRating.text}</span>
          </CardTitle>
          <p className="text-muted-foreground">
            Your spending awareness score
          </p>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center gap-4 mb-6">
            <Trophy className="w-8 h-8 text-yellow-600" />
            <div className="text-center">
              <p className="text-5xl font-bold text-primary">{overallScore.toFixed(0)}</p>
              <p className="text-sm text-muted-foreground">out of 100</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-4 border-t">
            <div className="text-center">
              <p className="text-2xl font-bold">{formatCurrency(totalGuessed)}</p>
              <p className="text-sm text-muted-foreground">Total Guessed</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-bold">{formatCurrency(totalActual)}</p>
              <p className="text-sm text-muted-foreground">Total Actual</p>
            </div>
          </div>

          <div className="mt-4 text-center">
            <p className="text-lg">
              {isExact ? (
                <>
                  You were <span className="font-bold">exactly right</span> overall
                </>
              ) : (
                <>
                  You were{' '}
                  <span className="font-bold">
                    {formatCurrency(Math.abs(totalDifference))}
                  </span>{' '}
                  {totalDifference > 0 ? 'under' : 'over'} overall
                </>
              )}
            </p>
          </div>

          {/* Share of all spending covered by this game */}
          {showShare && (
            <div className="mt-6 pt-4 border-t">
              <p className="text-sm text-muted-foreground text-center break-words">
                The {results.length} {itemNoun} you guessed {isSingle ? 'adds' : 'add'} up to{' '}
                <span className="font-semibold text-foreground">{formatCurrency(totalActual)}</span>,
                which is{' '}
                <span className="font-semibold text-foreground">{shareText}</span> of the{' '}
                <span className="font-semibold text-foreground">{formatCurrency(totalSpent)}</span>{' '}
                you spent{rangeNote}.
              </p>
              <div
                role="progressbar"
                aria-label="Share of your spending covered by your guesses"
                aria-valuenow={sharePercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuetext={shareText}
                className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${sharePercent}%` }}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Insights */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Target className="w-5 h-5 text-green-600" />
              Most Accurate
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-semibold mb-2 break-words">{mostAccurate.categoryName}</p>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Guessed:</span>
              <span>{formatCurrency(mostAccurate.guess)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Actual:</span>
              <span>{formatCurrency(mostAccurate.actual)}</span>
            </div>
            <p className="text-xs text-green-600 mt-2">
              Only {mostAccurate.percentOff.toFixed(1)}% off! 🎯
            </p>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <TrendingUp className="w-5 h-5 text-orange-600" />
              Biggest Surprise
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-semibold mb-2 break-words">{biggestSurprise.categoryName}</p>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Guessed:</span>
              <span>{formatCurrency(biggestSurprise.guess)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Actual:</span>
              <span>{formatCurrency(biggestSurprise.actual)}</span>
            </div>
            <p className="text-xs text-orange-600 mt-2">
              {biggestSurprise.percentOff.toFixed(1)}% off 😮
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Detailed Results */}
      <Card>
        <CardHeader>
          <CardTitle>Detailed Breakdown</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {results.map((result, index) => {
              const accuracy = getAccuracyRating(result.percentOff);
              const spendingDetail = describeSpending(result.transactionCount, result.monthlyAverage);
              return (
                <div
                  key={`${index}-${result.categoryName}`}
                  className="flex items-center justify-between gap-3 p-3 bg-muted/50 rounded-lg"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words">{result.categoryName}</p>
                    <div className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                      <span>Guessed: {formatCurrency(result.guess)}</span>
                      <span aria-hidden="true">•</span>
                      <span>Actual: {formatCurrency(result.actual)}</span>
                    </div>
                    {spendingDetail && (
                      <p className="text-xs text-muted-foreground">{spendingDetail}</p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="flex items-center gap-2">
                      {result.difference > 0 ? (
                        <TrendingUp className="w-4 h-4 text-orange-500" />
                      ) : result.difference < 0 ? (
                        <TrendingDown className="w-4 h-4 text-green-500" />
                      ) : (
                        <Target className="w-4 h-4 text-green-600" />
                      )}
                      <span className={`text-sm font-medium whitespace-nowrap ${accuracy.color}`}>
                        {result.percentOff.toFixed(0)}% off
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
