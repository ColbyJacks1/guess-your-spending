'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { ArrowRight } from 'lucide-react';
import type { GameMode } from '@/lib/types';
import { cn, formatCurrency, calculatePercentageDifference, describeSpending, getAccuracyRating } from '@/lib/utils';
import { getMiss } from '@/lib/results';

interface RevealCardProps {
  categoryName: string;
  mode: GameMode;
  periodLabel: string; // the dates the amounts cover
  guess: number;
  actual: number;
  transactionCount: number;
  monthlyAverage: number | null; // null when the period is too short for a monthly figure
  onNext: () => void;
  isLast: boolean;
}

// Elements that act on Enter themselves. A key press that lands on one of them
// must not also advance the card.
const HANDLES_ENTER = 'button, a, input, select, textarea';

export function RevealCard({
  categoryName,
  mode,
  periodLabel,
  guess,
  actual,
  transactionCount,
  monthlyAverage,
  onNext,
  isLast,
}: RevealCardProps) {
  const [isRevealing, setIsRevealing] = useState(true);
  
  useEffect(() => {
    const timer = setTimeout(() => setIsRevealing(false), 300);
    return () => clearTimeout(timer);
  }, []);

  // Enter anywhere on the page advances. Skipped when the key is being held
  // down, and when it lands on a control that handles Enter itself (the Next
  // button turns it into a click), so one press never advances twice.
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest(HANDLES_ENTER)) return;
      // Advancing mounts the next question and focuses its input. Without this
      // the rest of the same key press lands on that input and submits it empty.
      e.preventDefault();
      onNext();
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [onNext]);

  const difference = actual - guess;
  const percentOff = calculatePercentageDifference(guess, actual);
  const accuracy = getAccuracyRating(percentOff);
  const miss = getMiss({ difference });
  
  // Get reaction based on accuracy
  const getReaction = () => {
    if (percentOff < 5) return { emoji: '🎯', message: 'Nailed it!' };
    if (percentOff < 15) return { emoji: '👏', message: 'So close!' };
    if (percentOff < 30) return { emoji: '😊', message: 'Pretty good!' };
    if (percentOff < 50) return { emoji: '😮', message: 'Whoa, plot twist!' };
    return { emoji: '🤯', message: 'Big surprise!' };
  };
  
  const reaction = getReaction();
  const spendingDetail = describeSpending(transactionCount, monthlyAverage);

  return (
    <Card className={cn(
      'max-w-lg mx-auto transition-all duration-300',
      isRevealing && 'scale-95 opacity-0'
    )}>
      <CardHeader>
        <CardTitle className="min-w-0 text-2xl leading-tight text-center break-words">
          Your spending {mode === 'retailer' ? 'at' : 'on'}{' '}
          <span className="text-primary">{categoryName}</span>
        </CardTitle>
        <p className="text-sm text-muted-foreground text-center">{periodLabel}</p>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* The Reveal */}
        <div className="bg-gradient-to-br from-blue-50 to-purple-50 dark:from-blue-950/20 dark:to-purple-950/20 rounded-lg p-6 text-center">
          <p className="text-sm text-muted-foreground mb-2">You guessed</p>
          <p className="text-3xl font-bold mb-4">{formatCurrency(guess)}</p>
          
          <div className="flex items-center justify-center gap-2 mb-4">
            <div className="h-px bg-border flex-1" />
            <span className="text-xs text-muted-foreground">ACTUAL</span>
            <div className="h-px bg-border flex-1" />
          </div>
          
          <p className="text-4xl font-bold text-primary mb-2">
            {formatCurrency(actual)}
          </p>
          <p className="text-sm text-muted-foreground">{spendingDetail}</p>
        </div>

        {/* Accuracy Feedback */}
        <div className="text-center space-y-2">
          <div className="text-4xl mb-2">
            {reaction.emoji}
          </div>
          
          <p className="text-xl font-semibold text-muted-foreground mb-3">
            {reaction.message}
          </p>
          
          <p className="text-lg">
            {miss === 'exact' ? (
              <>
                You were <span className={cn('font-bold', accuracy.color)}>exactly right</span>
              </>
            ) : (
              <>
                You guessed{' '}
                <span className={cn('font-bold', accuracy.color)}>
                  {formatCurrency(Math.abs(difference))}
                </span>{' '}
                too {miss}
              </>
            )}
          </p>

          {miss !== 'exact' && (
            <p className="text-sm text-muted-foreground">
              Off by {percentOff.toFixed(0)}%
            </p>
          )}
        </div>

        {/* Next Button */}
        <Button onClick={onNext} className="w-full" size="lg">
          {isLast ? 'See My Results' : 'Next'}
          <ArrowRight className="w-5 h-5 ml-2" />
        </Button>
      </CardContent>
    </Card>
  );
}

