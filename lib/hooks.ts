'use client';

import { useSyncExternalStore } from 'react';

function noopSubscribe(): () => void {
  return () => {};
}

/**
 * False during the server render and the first client render (hydration), true
 * after that. Lets a page wait until it can read sessionStorage without a
 * hydration mismatch and without setting state in an effect.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}
