'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { DollarSign } from 'lucide-react';
import type { GameMode } from '@/lib/types';
import { formatCurrency, parseGuess } from '@/lib/utils';

interface GuessCardProps {
  categoryName: string;
  mode: GameMode;
  periodLabel: string;      // the dates the question covers, e.g. "Dec 21, 2025 – Dec 20, 2026"
  months: number | null;    // whole months in the period, or null when it is too short to say
  currentIndex: number;
  totalCategories: number;
  onGuess: (amount: number) => void;
}

const INVALID_MESSAGE = 'Enter a dollar amount, like 1500 or 1.5k';

export function GuessCard({
  categoryName,
  mode,
  periodLabel,
  months,
  currentIndex,
  totalCategories,
  onGuess,
}: GuessCardProps) {
  const [guess, setGuess] = useState('');
  const [error, setError] = useState('');

  // How the typed text will be read, shown before it is locked in.
  const amount = parseGuess(guess);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (amount === null) {
      setError(INVALID_MESSAGE);
      return;
    }

    onGuess(amount);
    setGuess('');
    setError('');
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    setGuess(e.target.value);
  };

  return (
    <Card className="max-w-lg mx-auto">
      <CardHeader>
        <div className="flex justify-between items-center mb-2">
          <span className="text-sm text-muted-foreground">
            Question {currentIndex + 1} of {totalCategories}
          </span>
          <div className="flex gap-1" aria-hidden="true">
            {Array.from({ length: totalCategories }).map((_, i) => (
              <div
                key={i}
                className={`w-2 h-2 rounded-full ${
                  i <= currentIndex ? 'bg-primary' : 'bg-muted'
                }`}
              />
            ))}
          </div>
        </div>
        <CardTitle className="text-2xl">
          How much did you spend {mode === 'retailer' ? 'at' : 'on'}{' '}
          <span className="text-primary">{categoryName}</span>?
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {periodLabel}
          {months !== null && ` · about ${months} months`}
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <div className="relative">
              <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" aria-hidden="true" />
              <Input
                type="text"
                inputMode="decimal"
                placeholder="Enter your guess"
                aria-label="Your guess in dollars"
                value={guess}
                onChange={handleInputChange}
                className="pl-10 text-lg h-12"
                autoFocus
              />
            </div>
            {/* Always takes up a line, so the button does not jump while typing */}
            <p className="mt-2 min-h-5 text-sm" aria-live="polite">
              {error ? (
                <span className="text-red-500">{error}</span>
              ) : amount !== null ? (
                <span className="text-muted-foreground">
                  Your guess: <span className="font-semibold text-foreground">{formatCurrency(amount)}</span>
                </span>
              ) : null}
            </p>
          </div>
          <Button type="submit" className="w-full" size="lg">
            Lock In Guess
          </Button>
        </form>
        {months !== null && (
          <p className="text-xs text-center text-muted-foreground mt-4">
            Tip: think of a typical month, then multiply by {months}.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
