'use client';

import { useState } from 'react';
import { Card, CardContent } from './ui/card';
import { Calendar } from 'lucide-react';
import { cn, formatCurrency } from '@/lib/utils';
import type { DateSelection, PresetId } from '@/lib/dates';

interface DateRangeSelectorProps {
  value: DateSelection;
  onChange: (sel: DateSelection) => void;
  years: number[];      // years with data, newest first
  rangeLabel: string;   // resolved range, e.g. "Mar 2, 2024 – Mar 1, 2025" or "All time"
  transactionCount: number;
  totalSpent: number;
}

const QUICK_FILTERS: { value: PresetId; label: string }[] = [
  { value: 'last-month', label: 'Last month' },
  { value: 'last-6-months', label: 'Last 6 months' },
  { value: 'last-12-months', label: 'Last 12 months' },
  { value: 'all-time', label: 'All time' },
];

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MAX_YEAR_BUTTONS = 3;

// The from/to months being edited in the custom picker, before "Apply".
interface CustomDraft {
  fromYear: number;
  fromMonth: number; // 0-11
  toYear: number;
  toMonth: number;   // 0-11
}

function initialDraft(value: DateSelection, years: number[]): CustomDraft {
  if (value.kind === 'months') {
    return {
      fromYear: value.from.year,
      fromMonth: value.from.month,
      toYear: value.to.year,
      toMonth: value.to.month,
    };
  }
  const year = value.kind === 'year' ? value.year : years[0] ?? 0;
  return { fromYear: year, fromMonth: 0, toYear: year, toMonth: 11 };
}

const SELECT_CLASS = 'flex-1 min-w-0 px-4 py-2 rounded-lg border bg-background text-sm font-medium';

/**
 * Date range picker for the setup screen. Fully controlled: what is selected
 * comes from `value` alone, and every pick is reported through `onChange`.
 * The only local state is UI drafts (picker open, months being edited).
 */
export function DateRangeSelector({
  value,
  onChange,
  years,
  rangeLabel,
  transactionCount,
  totalSpent,
}: DateRangeSelectorProps) {
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [draft, setDraft] = useState<CustomDraft>(() => initialDraft(value, years));

  // At most the three newest years with data, oldest on the left.
  const yearButtons = years.slice(0, MAX_YEAR_BUTTONS).reverse();

  // The large button is the newest complete year (earlier than this calendar
  // year), or the newest year with data when there is none.
  const currentYear = new Date().getFullYear();
  const heroYear = years.slice(0, MAX_YEAR_BUTTONS).find((year) => year < currentYear) ?? years[0];

  // A draft year always has to be one the picker can show.
  const fromYear = years.includes(draft.fromYear) ? draft.fromYear : years[0];
  const toYear = years.includes(draft.toYear) ? draft.toYear : years[0];

  const selectedYear = value.kind === 'year' ? value.year : null;
  const selectedPreset = value.kind === 'preset' ? value.preset : null;
  const customActive = showCustomPicker || value.kind === 'months';

  const handleYearSelect = (year: number) => {
    setShowCustomPicker(false);
    onChange({ kind: 'year', year });
  };

  const handlePresetSelect = (preset: PresetId) => {
    setShowCustomPicker(false);
    onChange({ kind: 'preset', preset });
  };

  const handleCustomApply = () => {
    if (fromYear === undefined || toYear === undefined) return;
    onChange({
      kind: 'months',
      from: { year: fromYear, month: draft.fromMonth },
      to: { year: toYear, month: draft.toMonth },
    });
  };

  return (
    <Card className="border border-border/50 shadow-sm bg-muted/20 rounded-2xl">
      <CardContent className="p-6 space-y-5">
        {/* Year Selection Row */}
        {years.length > 0 && (
          <div className="flex items-center justify-center gap-2">
            {yearButtons.map((year) => {
              const selected = selectedYear === year;
              return year === heroYear ? (
                <button
                  key={year}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleYearSelect(year)}
                  className={cn(
                    'px-8 py-3 rounded-2xl text-xl font-bold transition-all shadow-md',
                    selected
                      ? 'bg-foreground text-background scale-100'
                      : 'bg-muted/70 text-muted-foreground hover:bg-muted scale-95 opacity-70 hover:opacity-100'
                  )}
                >
                  {year}
                </button>
              ) : (
                <button
                  key={year}
                  type="button"
                  aria-pressed={selected}
                  aria-label={String(year)}
                  onClick={() => handleYearSelect(year)}
                  className={cn(
                    'w-12 h-12 shrink-0 rounded-full text-xs font-medium transition-all flex items-center justify-center',
                    selected
                      ? 'bg-foreground text-background'
                      : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  &apos;{String(year).slice(-2)}
                </button>
              );
            })}

            {/* Custom Date Picker Button */}
            <button
              type="button"
              aria-label="Custom date range"
              aria-expanded={showCustomPicker}
              title="Custom date range"
              onClick={() => setShowCustomPicker((open) => !open)}
              className={cn(
                'w-12 h-12 shrink-0 rounded-full text-xs font-medium transition-all flex items-center justify-center',
                customActive
                  ? 'bg-foreground text-background'
                  : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <Calendar className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Custom Date Range Picker */}
        {showCustomPicker && years.length > 0 && (
          <div className="flex flex-col items-center gap-4 p-6 bg-muted/30 rounded-2xl">
            <p className="text-sm font-medium text-muted-foreground">Select a custom date range</p>

            {/* From Date */}
            <div className="flex flex-col gap-2 w-full max-w-md">
              <span className="text-xs font-medium text-muted-foreground uppercase">From</span>
              <div className="flex items-center gap-2">
                <select
                  aria-label="From year"
                  value={fromYear}
                  onChange={(e) => setDraft((d) => ({ ...d, fromYear: Number(e.target.value) }))}
                  className={SELECT_CLASS}
                >
                  {years.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="From month"
                  value={draft.fromMonth}
                  onChange={(e) => setDraft((d) => ({ ...d, fromMonth: Number(e.target.value) }))}
                  className={SELECT_CLASS}
                >
                  {MONTHS.map((month, index) => (
                    <option key={month} value={index}>
                      {month}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* To Date */}
            <div className="flex flex-col gap-2 w-full max-w-md">
              <span className="text-xs font-medium text-muted-foreground uppercase">To</span>
              <div className="flex items-center gap-2">
                <select
                  aria-label="To year"
                  value={toYear}
                  onChange={(e) => setDraft((d) => ({ ...d, toYear: Number(e.target.value) }))}
                  className={SELECT_CLASS}
                >
                  {years.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="To month"
                  value={draft.toMonth}
                  onChange={(e) => setDraft((d) => ({ ...d, toMonth: Number(e.target.value) }))}
                  className={SELECT_CLASS}
                >
                  {MONTHS.map((month, index) => (
                    <option key={month} value={index}>
                      {month}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Apply Button */}
            <button
              type="button"
              onClick={handleCustomApply}
              className="px-6 py-2 bg-foreground text-background rounded-lg font-medium text-sm hover:opacity-90 transition-opacity"
            >
              Apply Date Range
            </button>
          </div>
        )}

        {/* Quick Filters */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-center gap-3">
            {QUICK_FILTERS.map((filter) => {
              const selected = selectedPreset === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handlePresetSelect(filter.value)}
                  className={cn(
                    'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                    selected
                      ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                  )}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          {/* The real dates behind the selection */}
          <p className="text-center text-xs text-muted-foreground">{rangeLabel}</p>
        </div>

        {/* Stats Display */}
        <div className="flex items-center justify-center gap-6 pt-2">
          <div className="text-center">
            <p className="text-2xl font-bold">{transactionCount.toLocaleString('en-US')}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {transactionCount === 1 ? 'transaction' : 'transactions'}
            </p>
          </div>
          <div className="h-10 w-px bg-border" />
          <div className="text-center">
            <p className="text-2xl font-bold">{formatCurrency(totalSpent)}</p>
            <p className="text-xs text-muted-foreground mt-0.5">total spent</p>
          </div>
        </div>

        {/* Warning if no transactions */}
        {transactionCount === 0 && (
          <div className="text-center p-3 bg-yellow-50 dark:bg-yellow-950/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
            <p className="text-sm text-yellow-800 dark:text-yellow-200">
              ⚠️ No transactions found in this period. Try selecting a different date range.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
