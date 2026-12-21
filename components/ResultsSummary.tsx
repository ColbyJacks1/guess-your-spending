'use client';

import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import type { GameMode, GameResult } from '@/lib/types';
import { cn, formatCurrency, describeSpending, getAccuracyRating } from '@/lib/utils';
import { describeMiss, getMiss, sortByBiggestMiss, summarizeResults } from '@/lib/results';
import { Target, Zap } from 'lucide-react';

interface ResultsSummaryProps {
  results: GameResult[];
  mode: GameMode;
  totalSpent: number; // all spending in the chosen period, guessed or not
  rangeLabel: string; // e.g. "Mar 2, 2024 – Mar 1, 2025" or "All time"
}

/** One guess picked out for a closer look: the biggest miss or the closest guess. */
function HighlightCard({
  title,
  icon,
  result,
}: {
  title: string;
  icon: React.ReactNode;
  result: GameResult;
}) {
  const accuracy = getAccuracyRating(result.percentOff);
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="font-semibold mb-2 break-words">{result.categoryName}</p>
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">You guessed</span>
          <span>{formatCurrency(result.guess)}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">You spent</span>
          <span>{formatCurrency(result.actual)}</span>
        </div>
        <p className={cn('text-sm font-medium mt-2', accuracy.color)}>{describeMiss(result)}</p>
        <p className="text-xs text-muted-foreground mt-1">
          {describeSpending(result.transactionCount, result.monthlyAverage)}
        </p>
      </CardContent>
    </Card>
  );
}

/** One of the two totals, drawn as a bar. Both bars share `scale`, the larger total. */
function TotalBar({
  label,
  amount,
  scale,
  barClass,
}: {
  label: string;
  amount: number;
  scale: number;
  barClass: string;
}) {
  // A total of $0 still gets a sliver, so the row does not look broken.
  const width = scale > 0 ? Math.max(1, Math.round((amount / scale) * 100)) : 1;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="text-xl font-bold">{formatCurrency(amount)}</span>
      </div>
      <div className="mt-1 h-3 w-full rounded-full bg-muted" aria-hidden="true">
        <div className={cn('h-full rounded-full', barClass)} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

export function ResultsSummary({ results, mode, totalSpent, rangeLabel }: ResultsSummaryProps) {
  const story = summarizeResults(results, mode);
  if (!story) {
    return null;
  }

  const { totalGuessed, totalActual, biggestMiss, closest } = story;
  const barScale = Math.max(totalGuessed, totalActual);
  const sorted = sortByBiggestMiss(results);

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

  // The two highlight cards only say something when they are different guesses.
  const showHighlights = results.length > 1 && biggestMiss !== closest;

  return (
    <div className="space-y-6">
      {/* The takeaway */}
      <Card className="border-primary/20">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl sm:text-3xl leading-tight">
            {story.headline}
          </CardTitle>
          <p className="text-muted-foreground">{story.detail}</p>
        </CardHeader>
        <CardContent>
          {/* The two totals as bars on one scale, so the gap can be seen */}
          <div className="pt-4 border-t space-y-3 max-w-xl mx-auto">
            <TotalBar label="You guessed" amount={totalGuessed} scale={barScale} barClass="bg-muted-foreground/50" />
            <TotalBar label="You spent" amount={totalActual} scale={barScale} barClass="bg-primary" />
          </div>

          {/* The score, with what it means */}
          <div className="mt-6 pt-4 border-t flex items-center justify-center gap-4">
            <p className="shrink-0">
              <span className="text-4xl font-bold">{story.score}</span>
              <span className="text-sm text-muted-foreground"> / 100</span>
            </p>
            <div className="min-w-0">
              <p className="font-semibold">
                Accuracy score: {story.verdict.text}{' '}
                <span aria-hidden="true">{story.verdict.emoji}</span>
              </p>
              <p className="text-sm text-muted-foreground">
                {story.scoreNote}
                {story.score < 100 && ' 100 means every guess was exact.'}
              </p>
            </div>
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

      {/* Highlights */}
      {showHighlights && (
        <div className="grid md:grid-cols-2 gap-4">
          <HighlightCard
            title="Biggest Surprise"
            icon={<Zap className="w-5 h-5 text-orange-600" aria-hidden="true" />}
            result={biggestMiss}
          />
          <HighlightCard
            title="Closest Guess"
            icon={<Target className="w-5 h-5 text-green-600" aria-hidden="true" />}
            result={closest}
          />
        </div>
      )}

      {/* Every guess */}
      <Card>
        <CardHeader>
          <CardTitle>Every Guess</CardTitle>
          {results.length > 1 && (
            <p className="text-sm text-muted-foreground">Biggest miss first</p>
          )}
        </CardHeader>
        <CardContent>
          <ul className="space-y-3">
            {sorted.map((result) => {
              const accuracy = getAccuracyRating(result.percentOff);
              const spendingDetail = describeSpending(result.transactionCount, result.monthlyAverage);
              const miss = getMiss(result);
              return (
                <li
                  key={result.categoryName}
                  className="flex flex-col gap-1 p-3 bg-muted/50 rounded-lg sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words">{result.categoryName}</p>
                    <p className="text-sm text-muted-foreground">
                      Guessed {formatCurrency(result.guess)} · Spent {formatCurrency(result.actual)}
                    </p>
                    <p className="text-xs text-muted-foreground">{spendingDetail}</p>
                  </div>
                  <div className="shrink-0 sm:text-right">
                    {/* The row already says "Guessed", so the miss is given without it */}
                    <p className={cn('text-sm font-medium', accuracy.color)}>
                      {miss === 'exact'
                        ? 'Exactly right'
                        : `${formatCurrency(Math.abs(result.difference))} too ${miss}`}
                    </p>
                    {miss !== 'exact' && (
                      <p className="text-xs text-muted-foreground">
                        Off by {result.percentOff.toFixed(0)}%
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
