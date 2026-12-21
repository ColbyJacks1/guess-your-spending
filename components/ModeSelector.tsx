'use client';

import type { ReactNode } from 'react';
import { Store, Tags } from 'lucide-react';
import { cn } from '@/lib/utils';

// Same shape as the `GameMode` contract for `@/lib/types`. That export is added
// in a later phase; swap this alias for the import once it exists.
type GameMode = 'retailer' | 'category';

interface ModeSelectorProps {
  mode: GameMode;
  onModeChange: (m: GameMode) => void;
  categoryAvailable?: boolean;
}

interface ModeCardProps {
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  icon: ReactNode;
  title: string;
  description: string;
  note?: string;
}

function ModeCard({
  selected,
  disabled = false,
  onSelect,
  icon,
  title,
  description,
  note,
}: ModeCardProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        // Same box as the Card component these used to be built on.
        'bg-card text-card-foreground flex w-full flex-col gap-3 rounded-xl border-2 p-6 shadow-sm transition-all',
        'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        selected ? 'border-primary bg-primary/5' : 'border-border',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        !selected && !disabled && 'hover:border-primary/50'
      )}
    >
      <span
        className={cn(
          'flex flex-col items-center text-center gap-3',
          disabled && 'opacity-50'
        )}
      >
        <span
          className={cn(
            'w-12 h-12 rounded-full flex items-center justify-center',
            selected
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground'
          )}
        >
          {icon}
        </span>
        <span className="block">
          <span className="block font-semibold mb-1">{title}</span>
          <span className="block text-sm text-muted-foreground">{description}</span>
        </span>
      </span>
      {note && (
        <span className="block text-center text-xs font-medium text-muted-foreground">
          {note}
        </span>
      )}
    </button>
  );
}

export function ModeSelector({
  mode,
  onModeChange,
  categoryAvailable = true,
}: ModeSelectorProps) {
  return (
    <div role="group" aria-label="Game mode" className="grid grid-cols-2 gap-4">
      <ModeCard
        selected={mode === 'retailer'}
        onSelect={() => onModeChange('retailer')}
        icon={<Store className="w-6 h-6" aria-hidden="true" />}
        title="By Retailer"
        description="Guess spending at stores like Amazon, Target, etc."
      />

      <ModeCard
        selected={categoryAvailable && mode === 'category'}
        disabled={!categoryAvailable}
        onSelect={() => onModeChange('category')}
        icon={<Tags className="w-6 h-6" aria-hidden="true" />}
        title="By Category"
        description="Guess spending on categories like Groceries, Gas, etc."
        note={categoryAvailable ? undefined : 'Your file has no Category column'}
      />
    </div>
  );
}
