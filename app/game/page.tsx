'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ModeSelector } from '@/components/ModeSelector';
import { DateRangeSelector } from '@/components/DateRangeSelector';
import { GuessCard } from '@/components/GuessCard';
import { RevealCard } from '@/components/RevealCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Trophy, Play } from 'lucide-react';
import type { GameMode, GameResult, ImportSummary, SpendingCategory, Transaction } from '@/lib/types';
import { aggregateTransactions } from '@/lib/aggregator';
import {
  type DateSelection,
  filterByDayRange,
  formatDayRange,
  getAnchorDay,
  getDataExtent,
  getYearsWithData,
  monthsSpanned,
  resolveDateSelection,
} from '@/lib/dates';
import {
  type ContinueState,
  type GameSettings,
  type StoredData,
  clearContinue,
  loadContinue,
  loadData,
  loadSettings,
  saveResults,
  saveSettings,
} from '@/lib/storage';
import { useHydrated } from '@/lib/hooks';
import { calculatePercentageDifference } from '@/lib/utils';

const ROUND_SIZE = 10;
const MIN_AMOUNT = 50;            // a retailer or category needs at least this much to be asked about
const MIN_MONTHS_FOR_AVERAGE = 1.5;
const DEFAULT_MODE: GameMode = 'retailer';
const DEFAULT_SELECTION: DateSelection = { kind: 'preset', preset: 'last-12-months' };

type GameStage = 'setup' | 'guessing' | 'revealing' | 'round-complete';

// Everything that changes while a game is being played. It is one object so a
// step can be applied only when the game is in the stage that step belongs to.
interface PlayState {
  stage: GameStage;
  round: SpendingCategory[]; // this round's items, in the order they are asked
  currentIndex: number;
  results: GameResult[];     // every guess so far, across rounds
  completedNames: string[];  // names from finished rounds
}

const SETUP_STATE: PlayState = {
  stage: 'setup',
  round: [],
  currentIndex: 0,
  results: [],
  completedNames: [],
};

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function hasAnyCategory(transactions: Transaction[]): boolean {
  return transactions.some((t) => typeof t.category === 'string' && t.category.trim() !== '');
}

/** Category mode only works when the file has categories. */
function toEffectiveMode(mode: GameMode, hasCategories: boolean): GameMode {
  return hasCategories ? mode : 'retailer';
}

/** Everything still worth guessing, biggest first: over the minimum and not guessed yet. */
function getEligible(
  filtered: Transaction[],
  mode: GameMode,
  completedNames: string[]
): SpendingCategory[] {
  return aggregateTransactions(filtered, { mode, minAmount: MIN_AMOUNT, excludeNames: completedNames });
}

/** Small seeded random number generator, so a shuffle gives the same order for the same input. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle driven by the seeded generator. Returns a new array. */
function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const shuffled = items.slice();
  const random = mulberry32(seed);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/** The next round: the biggest ten of what is left, in a shuffled order. */
function buildRound(eligible: SpendingCategory[], completedCount: number): SpendingCategory[] {
  const top = eligible.slice(0, ROUND_SIZE);
  // The seed depends only on the data, so it is the same on every render.
  let seed = (2166136261 ^ completedCount ^ Math.imul(eligible.length, 40503)) >>> 0;
  for (const item of top) {
    for (let i = 0; i < item.name.length; i++) {
      seed = Math.imul(seed ^ item.name.charCodeAt(i), 16777619) >>> 0;
    }
  }
  return seededShuffle(top, seed);
}

function buildResult(item: SpendingCategory, guess: number, months: number): GameResult {
  return {
    categoryName: item.name,
    guess,
    actual: item.amount,
    difference: item.amount - guess,
    percentOff: calculatePercentageDifference(guess, item.amount),
    transactionCount: item.transactionCount,
    monthlyAverage: months >= MIN_MONTHS_FOR_AVERAGE ? item.amount / months : null,
  };
}

/**
 * The date selection to open with. A continue state wins over saved settings.
 * A selection that matches no transactions (for example one saved for an
 * earlier file) falls back to the default.
 */
function getInitialSelection(
  transactions: Transaction[],
  settings: GameSettings | null,
  continueState: ContinueState | null
): DateSelection {
  const wanted = continueState?.dateSelection ?? settings?.dateSelection ?? DEFAULT_SELECTION;
  const range = resolveDateSelection(wanted, getAnchorDay(transactions));
  return filterByDayRange(transactions, range).length > 0 ? wanted : DEFAULT_SELECTION;
}

/** With a continue state, start the next round straight away. Otherwise open the setup screen. */
function getInitialPlay(transactions: Transaction[], continueState: ContinueState | null): PlayState {
  if (!continueState) return SETUP_STATE;

  const range = resolveDateSelection(continueState.dateSelection, getAnchorDay(transactions));
  const mode = toEffectiveMode(continueState.mode, hasAnyCategory(transactions));
  const eligible = getEligible(filterByDayRange(transactions, range), mode, continueState.completedNames);
  if (eligible.length === 0) return SETUP_STATE; // nothing left to guess

  return {
    stage: 'guessing',
    round: buildRound(eligible, continueState.completedNames.length),
    currentIndex: 0,
    results: continueState.results,
    completedNames: continueState.completedNames,
  };
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
}

/** "412 purchases imported · skipped 9 income, 14 transfers and payments · 5 refunds netted" */
function formatImportSummary(summary: ImportSummary, source: StoredData['source']): string {
  const { skipped } = summary;
  const skippedParts = [
    skipped.income > 0 ? `${skipped.income.toLocaleString('en-US')} income` : null,
    skipped.transfer > 0 ? plural(skipped.transfer, 'transfer or payment', 'transfers and payments') : null,
    skipped.badDate > 0 ? plural(skipped.badDate, 'unreadable date', 'unreadable dates') : null,
    skipped.zero > 0 ? plural(skipped.zero, 'zero amount', 'zero amounts') : null,
    skipped.noDescription > 0 ? `${skipped.noDescription.toLocaleString('en-US')} without a description` : null,
  ].filter((part): part is string => part !== null);

  const parts = [
    source === 'sample' ? 'Sample data' : null,
    `${plural(summary.kept, 'purchase', 'purchases')} imported`,
    skippedParts.length > 0 ? `skipped ${skippedParts.join(', ')}` : null,
    summary.refundsNetted > 0 ? `${plural(summary.refundsNetted, 'refund', 'refunds')} netted` : null,
  ].filter((part): part is string => part !== null);

  return parts.join(' · ');
}

// ---------------------------------------------------------------------------
// Page: waits for the browser, reads storage once, then hands over to the game
// ---------------------------------------------------------------------------

export default function GamePage() {
  const router = useRouter();
  const hydrated = useHydrated();

  const loaded = useMemo(() => {
    if (!hydrated) return null;
    const data = loadData();
    if (!data || data.transactions.length === 0) return null;
    return { data, settings: loadSettings(), continueState: loadContinue() };
  }, [hydrated]);

  const nothingToPlay = hydrated && loaded === null;

  useEffect(() => {
    if (nothingToPlay) router.replace('/');
  }, [nothingToPlay, router]);

  if (!loaded) return null;

  return (
    <Game
      data={loaded.data}
      settings={loaded.settings}
      continueState={loaded.continueState}
    />
  );
}

// ---------------------------------------------------------------------------
// The game itself
// ---------------------------------------------------------------------------

interface GameProps {
  data: StoredData;
  settings: GameSettings | null;
  continueState: ContinueState | null;
}

function Game({ data, settings, continueState }: GameProps) {
  const router = useRouter();
  const { transactions, summary, source } = data;

  const [mode, setMode] = useState<GameMode>(
    () => continueState?.mode ?? settings?.mode ?? DEFAULT_MODE
  );
  const [dateSelection, setDateSelection] = useState<DateSelection>(
    () => getInitialSelection(transactions, settings, continueState)
  );
  const [play, setPlay] = useState<PlayState>(
    () => getInitialPlay(transactions, continueState)
  );

  // The continue state has been read (by the page above) and used (in the
  // initializers), so it can go. Doing it here, after mount, means a second
  // render in React strict mode still sees it.
  useEffect(() => {
    clearContinue();
  }, []);

  // --- Derived from the data and the current choices -----------------------

  const anchor = useMemo(() => getAnchorDay(transactions), [transactions]);
  const extent = useMemo(() => getDataExtent(transactions), [transactions]);
  const years = useMemo(() => getYearsWithData(transactions), [transactions]);
  const hasCategories = useMemo(() => hasAnyCategory(transactions), [transactions]);

  const range = useMemo(() => resolveDateSelection(dateSelection, anchor), [dateSelection, anchor]);
  const filtered = useMemo(() => filterByDayRange(transactions, range), [transactions, range]);
  const purchaseCount = useMemo(
    () => filtered.reduce((count, t) => count + (t.amount > 0 ? 1 : 0), 0),
    [filtered]
  );
  // Refunds are negative, so the plain sum is the net. Rounded to cents.
  const totalSpent = useMemo(
    () => Math.round(filtered.reduce((sum, t) => sum + t.amount, 0) * 100) / 100,
    [filtered]
  );
  const months = useMemo(() => (extent ? monthsSpanned(range, extent) : 0), [range, extent]);

  const effectiveMode = toEffectiveMode(mode, hasCategories);
  const completedNames = play.completedNames;

  // Not guessed yet, biggest first. On the setup screen this is everything; on
  // the round-complete screen it is what is left after the rounds so far.
  const eligible = useMemo(
    () => getEligible(filtered, effectiveMode, completedNames),
    [filtered, effectiveMode, completedNames]
  );

  const rangeLabel = range ? formatDayRange(range) : 'All time';
  const nextRoundSize = Math.min(ROUND_SIZE, eligible.length);
  const hasMore = eligible.length > 0;
  const noun = effectiveMode === 'retailer' ? 'retailer' : 'category';
  const nouns = effectiveMode === 'retailer' ? 'retailers' : 'categories';
  const importLine = useMemo(() => formatImportSummary(summary, source), [summary, source]);

  const currentItem = play.round[play.currentIndex];
  // The reveal always shows the guess that was just made: the newest result.
  // (Indexing results by the position in the round is wrong from round 2 on.)
  const lastResult = play.results[play.results.length - 1];

  // --- Handlers -------------------------------------------------------------
  // Each step checks the stage inside the state update, so a second call in
  // quick succession (a key press and a click, a double click) does nothing.

  const handleModeChange = (next: GameMode) => {
    if (play.stage !== 'setup') return;
    setMode(next);
    saveSettings({ mode: next, dateSelection });
  };

  const handleDateSelectionChange = (next: DateSelection) => {
    if (play.stage !== 'setup') return;
    setDateSelection(next);
    saveSettings({ mode: effectiveMode, dateSelection: next });
  };

  const handleStart = () => {
    if (eligible.length === 0) return;
    const round = buildRound(eligible, 0);
    setPlay((prev) =>
      prev.stage === 'setup'
        ? { stage: 'guessing', round, currentIndex: 0, results: [], completedNames: [] }
        : prev
    );
  };

  const handleGuess = (amount: number) => {
    if (!Number.isFinite(amount) || amount < 0) return;
    setPlay((prev) => {
      if (prev.stage !== 'guessing') return prev;
      const item = prev.round[prev.currentIndex];
      if (!item) return prev;
      return {
        ...prev,
        stage: 'revealing',
        results: [...prev.results, buildResult(item, amount, months)],
      };
    });
  };

  const handleNext = useCallback(() => {
    setPlay((prev) => {
      if (prev.stage !== 'revealing') return prev;
      if (prev.currentIndex < prev.round.length - 1) {
        return { ...prev, stage: 'guessing', currentIndex: prev.currentIndex + 1 };
      }
      return {
        ...prev,
        stage: 'round-complete',
        completedNames: [...prev.completedNames, ...prev.round.map((item) => item.name)],
      };
    });
  }, []);

  const handleKeepGoing = () => {
    if (eligible.length === 0) return;
    const round = buildRound(eligible, completedNames.length);
    setPlay((prev) =>
      prev.stage === 'round-complete'
        ? { ...prev, stage: 'guessing', round, currentIndex: 0 }
        : prev
    );
  };

  const handleSeeResults = () => {
    if (play.stage !== 'round-complete') return;
    saveResults({
      mode: effectiveMode,
      results: play.results,
      completedNames,
      hasMore,
      totalSpent,
      rangeLabel,
      dateSelection,
    });
    router.push('/results');
  };

  const handleBack = () => {
    router.push('/');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8 max-w-4xl mx-auto">
          <Button variant="ghost" onClick={handleBack}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back
          </Button>
          <h1 className="text-2xl font-bold">Guess Your Spending</h1>
          <div className="w-20" /> {/* Spacer for alignment */}
        </div>

        {/* Main Content */}
        <div className="max-w-4xl mx-auto">
          {play.stage === 'setup' && (
            <div className="space-y-8">
              <div className="text-center">
                <h2 className="text-3xl font-bold mb-4">Choose Your Challenge</h2>
                <p className="text-muted-foreground">
                  How do you want to test your spending awareness?
                </p>
              </div>

              <ModeSelector
                mode={effectiveMode}
                onModeChange={handleModeChange}
                categoryAvailable={hasCategories}
              />

              <DateRangeSelector
                value={dateSelection}
                onChange={handleDateSelectionChange}
                years={years}
                rangeLabel={rangeLabel}
                transactionCount={purchaseCount}
                totalSpent={totalSpent}
              />

              <div className="text-center pt-4">
                <Button
                  onClick={handleStart}
                  size="lg"
                  className="px-16 py-6 text-xl font-bold shadow-lg hover:shadow-xl transition-shadow"
                  disabled={nextRoundSize === 0}
                >
                  Start Game
                </Button>
                <p className="text-sm text-muted-foreground mt-4">
                  {nextRoundSize === 0
                    ? 'Nothing over $50 in this period. Try a wider date range.'
                    : nextRoundSize === 1
                      ? `You'll guess your top ${noun}`
                      : `You'll guess your top ${nextRoundSize} ${nouns}`}
                </p>
                <p className="text-xs text-muted-foreground mt-3">
                  {importLine}
                </p>
              </div>
            </div>
          )}

          {/* Long names wrap instead of pushing the card wider than the screen */}
          {play.stage === 'guessing' && currentItem && (
            <div className="min-w-0 wrap-anywhere">
              <GuessCard
                categoryName={currentItem.name}
                currentIndex={play.currentIndex}
                totalCategories={play.round.length}
                onGuess={handleGuess}
              />
            </div>
          )}

          {play.stage === 'revealing' && lastResult && (
            <div className="min-w-0 wrap-anywhere">
              <RevealCard
                categoryName={lastResult.categoryName}
                guess={lastResult.guess}
                actual={lastResult.actual}
                transactionCount={lastResult.transactionCount ?? 0}
                monthlyAverage={lastResult.monthlyAverage ?? null}
                onNext={handleNext}
                isLast={play.currentIndex === play.round.length - 1}
              />
            </div>
          )}

          {play.stage === 'round-complete' && (
            <Card className="border-none shadow-lg">
              <CardHeader className="text-center pb-2">
                <CardTitle className="text-2xl">Round Complete!</CardTitle>
                <p className="text-lg text-muted-foreground mt-2">
                  {play.results.length >= 30 ? "You're unstoppable! 🔥" :
                   play.results.length >= 20 ? "On a roll! 🎲" :
                   play.results.length >= 10 ? "Nice work! 🎯" :
                   "Great start! 🚀"}
                </p>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="text-center">
                  <p className="text-5xl font-bold text-primary mb-2">
                    {play.results.length}
                  </p>
                  <p className="text-muted-foreground">
                    {play.results.length === 1 ? noun : nouns} guessed
                  </p>
                </div>

                <div className="flex flex-col gap-4 max-w-md mx-auto">
                  <Button
                    onClick={handleSeeResults}
                    size="lg"
                    className="w-full py-6 text-lg"
                  >
                    <Trophy className="w-5 h-5 mr-2" />
                    See My Results
                  </Button>

                  {hasMore && (
                    <Button
                      onClick={handleKeepGoing}
                      variant="outline"
                      size="lg"
                      className="w-full py-6 text-lg"
                    >
                      <Play className="w-5 h-5 mr-2" />
                      Keep Going (+{nextRoundSize} more)
                    </Button>
                  )}
                </div>

                {!hasMore && (
                  <p className="text-center text-sm text-muted-foreground">
                    You&apos;ve guessed all available {nouns}!
                  </p>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
