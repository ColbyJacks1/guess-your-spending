'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileUpload } from '@/components/FileUpload';
import { ExportGuideAccordion } from '@/components/ExportGuide';
import { Button } from '@/components/ui/button';
import { parseTransactionCSV, parseTransactionCSVText, type ParseResult } from '@/lib/csv-parser';
import { generateSampleCSV } from '@/lib/sample-data';
import { clearAll, loadData, saveData, type StoredData } from '@/lib/storage';
import { useHydrated } from '@/lib/hooks';
import { ArrowRight, Loader2 } from 'lucide-react';

const PARSE_FAILED_MESSAGE = 'Failed to parse CSV file';
const TOO_LARGE_MESSAGE =
  'This file is too large to keep in this browser tab. Try exporting a shorter date range.';

/**
 * Keeps a parsed file for the game page. Returns the message to show when it
 * could not be kept, or null when the data is saved and the game can start.
 */
function storeParsedData(result: ParseResult, source: StoredData['source']): string | null {
  // A successful parse always carries a summary. If it somehow does not,
  // treat the file as unreadable instead of making one up.
  if (!result.success || !result.summary) {
    return result.error || PARSE_FAILED_MESSAGE;
  }

  // A new file must not inherit the previous file's settings, results or
  // half-finished round.
  clearAll();

  const saved = saveData({ transactions: result.transactions, summary: result.summary, source });
  return saved ? null : TOO_LARGE_MESSAGE;
}

export default function Home() {
  const router = useRouter();
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A file loaded earlier in this tab (the game's Back button leads here).
  // Session storage can only be read in the browser, after hydration.
  const hydrated = useHydrated();
  const loaded = useMemo(() => (hydrated ? loadData() : null), [hydrated]);

  // On success `isProcessing` stays true so nothing can be clicked while the
  // game page loads. On failure the page goes back to its ready state.
  const startGameWith = (result: ParseResult, source: StoredData['source']) => {
    const problem = storeParsedData(result, source);
    if (problem) {
      setError(problem);
      setIsProcessing(false);
      return;
    }
    router.push('/game');
  };

  const handleFileSelect = async (file: File) => {
    setIsProcessing(true);
    setError(null);
    startGameWith(await parseTransactionCSV(file), 'upload');
  };

  const handleSampleData = () => {
    setIsProcessing(true);
    setError(null);
    startGameWith(parseTransactionCSVText(generateSampleCSV()), 'sample');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      <div className="container mx-auto px-4 py-16">
        <div className="max-w-2xl mx-auto">
          {/* Header */}
          <div className="text-center mb-12">
            <h1 className="text-5xl font-bold mb-4 bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
              Guess Your Spending
            </h1>
            <p className="text-xl text-muted-foreground">
              Think you know where your money goes? Let&apos;s find out! 💸
            </p>
          </div>

          {/* Carry on with the file that is already loaded */}
          {loaded && !isProcessing && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 p-4 bg-white dark:bg-gray-800 rounded-lg border">
              <p className="text-sm">
                <span className="font-semibold">
                  {loaded.source === 'sample' ? 'Sample data is loaded' : 'Your file is still loaded'}
                </span>
                <span className="text-muted-foreground">
                  {' '}· {loaded.summary.kept.toLocaleString('en-US')}{' '}
                  {loaded.summary.kept === 1 ? 'purchase' : 'purchases'}
                </span>
              </p>
              <Button type="button" size="sm" onClick={() => router.push('/game')}>
                Continue
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
          )}

          {/* Upload Area */}
          <div className="mb-4">
            <FileUpload onFileSelect={handleFileSelect} disabled={isProcessing} />
          </div>

          {/* Sample Data */}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 mb-4">
            <span className="text-sm text-muted-foreground">No file handy?</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSampleData}
              disabled={isProcessing}
            >
              Try with sample data
            </Button>
          </div>

          {/* Export Help Link */}
          <div className="text-center mb-8">
            <ExportGuideAccordion />
          </div>

          {/* Processing State */}
          {isProcessing && (
            <div className="flex items-center justify-center gap-3 p-4 bg-blue-50 dark:bg-blue-950 rounded-lg border border-blue-200 dark:border-blue-800">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" aria-hidden="true" />
              <p className="text-sm text-blue-600 dark:text-blue-400">
                Processing your spending data...
              </p>
            </div>
          )}

          {/* Error State */}
          {error && (
            <div
              role="alert"
              className="p-4 bg-red-50 dark:bg-red-950 rounded-lg border border-red-200 dark:border-red-800"
            >
              <p className="text-sm text-red-600 dark:text-red-400">
                <strong>Error:</strong> {error}
              </p>
            </div>
          )}

          {/* How It Works */}
          {!isProcessing && (
            <div className="mt-12 space-y-6">
              <h2 className="text-2xl font-semibold text-center mb-6">How It Works</h2>
              <div className="grid gap-4">
                <div className="flex gap-4 items-start p-4 bg-white dark:bg-gray-800 rounded-lg border">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center text-blue-600 dark:text-blue-400 font-semibold">
                    1
                  </div>
                  <div>
                    <h3 className="font-semibold mb-1">Upload Your Transaction Data</h3>
                    <p className="text-sm text-muted-foreground">
                      Upload a CSV from YNAB, Monarch, Copilot, Empower, Rocket Money or your bank.
                      No export handy? Fill in our template or try the sample data.
                    </p>
                  </div>
                </div>

                <div className="flex gap-4 items-start p-4 bg-white dark:bg-gray-800 rounded-lg border">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-purple-100 dark:bg-purple-900 flex items-center justify-center text-purple-600 dark:text-purple-400 font-semibold">
                    2
                  </div>
                  <div>
                    <h3 className="font-semibold mb-1">Choose What to Guess</h3>
                    <p className="text-sm text-muted-foreground">
                      Guess by retailer (Amazon, Target, etc.) or by category (Groceries, Gas, etc.),
                      for the last year or any period you pick
                    </p>
                  </div>
                </div>

                <div className="flex gap-4 items-start p-4 bg-white dark:bg-gray-800 rounded-lg border">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-green-100 dark:bg-green-900 flex items-center justify-center text-green-600 dark:text-green-400 font-semibold">
                    3
                  </div>
                  <div>
                    <h3 className="font-semibold mb-1">Make Your Guesses</h3>
                    <p className="text-sm text-muted-foreground">
                      Guess what you spent at each of your top ten, then see the real number
                    </p>
                  </div>
                </div>

                <div className="flex gap-4 items-start p-4 bg-white dark:bg-gray-800 rounded-lg border">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-orange-100 dark:bg-orange-900 flex items-center justify-center text-orange-600 dark:text-orange-400 font-semibold">
                    4
                  </div>
                  <div>
                    <h3 className="font-semibold mb-1">See Your Results</h3>
                    <p className="text-sm text-muted-foreground">
                      See how far off you were overall, your biggest surprise and every guess side by side
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
