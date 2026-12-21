'use client';

import { useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { ResultsSummary } from '@/components/ResultsSummary';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/lib/hooks';
import {
  clearAll,
  loadData,
  loadResults,
  saveContinue,
  saveSettings,
  type StoredResults,
} from '@/lib/storage';
import { RotateCcw, Home, Play } from 'lucide-react';

export default function ResultsPage() {
  const router = useRouter();
  const hydrated = useHydrated();

  // Session storage can only be read in the browser, after hydration.
  const stored = useMemo(() => (hydrated ? loadResults() : null), [hydrated]);
  const hasResults = stored !== null && stored.results.length > 0;

  // Nothing to show (opened directly, or the tab's storage was cleared): go home.
  useEffect(() => {
    if (hydrated && !hasResults) {
      router.replace('/');
    }
  }, [hydrated, hasResults, router]);

  if (!hydrated || stored === null || stored.results.length === 0) {
    return null;
  }

  return <ResultsView stored={stored} />;
}

function ResultsView({ stored }: { stored: StoredResults }) {
  const router = useRouter();
  const { mode, results, completedNames, hasMore, totalSpent, rangeLabel, dateSelection } = stored;
  const otherMode = mode === 'retailer' ? 'category' : 'retailer';

  const handlePlayAgain = () => {
    // Forget the uploaded data and everything else, then start over.
    clearAll();
    router.push('/');
  };

  // Category mode needs a Category column, so it is only offered when the
  // file has one. (Retailer mode always works.)
  const canTryOtherMode = useMemo(
    () =>
      otherMode === 'retailer' ||
      (loadData()?.transactions.some((t) => typeof t.category === 'string' && t.category.trim() !== '') ?? false),
    [otherMode]
  );

  const handleTryOtherMode = () => {
    // Keep the transactions and the date range; the game opens its setup
    // screen with the other mode selected. These results stay stored until a
    // new game replaces them, so the browser's Back button still shows them.
    saveSettings({ mode: otherMode, dateSelection });
    router.push('/game');
  };

  const handleTestMore = () => {
    // The game page picks this up and starts the next round straight away,
    // skipping what was already guessed and keeping the results so far.
    saveContinue({ mode, completedNames, results, dateSelection });
    router.push('/game');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <div className="container mx-auto px-4 py-8">
        <div className="max-w-4xl mx-auto">
          {/* Header */}
          <div className="text-center mb-8">
            <h1 className="text-4xl font-bold mb-2">Your Results</h1>
            <p className="text-muted-foreground">
              Here&apos;s how well you know your {mode === 'retailer' ? 'retailer' : 'category'} spending
            </p>
          </div>

          {/* Results */}
          <ResultsSummary
            results={results}
            mode={mode}
            totalSpent={totalSpent}
            rangeLabel={rangeLabel}
          />

          {/* Actions */}
          <div className="mt-8 flex flex-col sm:flex-row gap-4 justify-center flex-wrap">
            {hasMore && (
              <Button onClick={handleTestMore} size="lg" className="bg-primary">
                <Play className="w-4 h-4 mr-2" />
                Test 10 More
              </Button>
            )}
            {canTryOtherMode && (
              <Button onClick={handleTryOtherMode} variant="outline" size="lg">
                <RotateCcw className="w-4 h-4 mr-2" />
                Try {mode === 'retailer' ? 'Category' : 'Retailer'} Mode
              </Button>
            )}
            <Button onClick={handlePlayAgain} variant="outline" size="lg">
              <Home className="w-4 h-4 mr-2" />
              Upload New Data
            </Button>
          </div>

          {/* Share Suggestion */}
          <div className="mt-8 text-center">
            <p className="text-sm text-muted-foreground">
              💡 Challenge your friends to see if they know their spending better than you!
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
