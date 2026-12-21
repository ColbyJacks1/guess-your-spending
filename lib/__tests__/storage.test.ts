import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAll,
  clearContinue,
  clearResults,
  ContinueState,
  GameSettings,
  loadContinue,
  loadData,
  loadResults,
  loadSettings,
  saveContinue,
  saveData,
  saveResults,
  saveSettings,
  StoredData,
  StoredResults,
} from '@/lib/storage';

// The test environment is node, so sessionStorage is a small in-memory stand-in.
class MemoryStorage {
  items = new Map<string, string>();
  failWrites = false;

  getItem(key: string): string | null {
    return this.items.has(key) ? (this.items.get(key) as string) : null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    this.items.set(key, String(value));
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }
}

const DATA: StoredData = {
  transactions: [
    { date: '2025-01-05', description: 'AMAZON MKTPL*AB12CD', merchant: 'Amazon', amount: 80, category: 'Shopping' },
    { date: '2025-01-09', description: 'AMAZON MKTPL*RT77', merchant: 'Amazon', amount: -20 },
  ],
  summary: {
    totalRows: 4,
    kept: 1,
    refundsNetted: 1,
    skipped: { income: 1, transfer: 1, zero: 0, badDate: 0, noDescription: 0 },
  },
  source: 'upload',
};

const SETTINGS: GameSettings = {
  mode: 'category',
  dateSelection: { kind: 'months', from: { year: 2024, month: 10 }, to: { year: 2025, month: 1 } },
};

const RESULT = {
  categoryName: 'Amazon',
  guess: 100,
  actual: 60,
  difference: -40,
  percentOff: 66.67,
  transactionCount: 1,
  monthlyAverage: null,
};

const RESULTS: StoredResults = {
  mode: 'retailer',
  results: [RESULT, { ...RESULT, categoryName: 'Target', monthlyAverage: 12.5 }],
  completedNames: ['Amazon', 'Target'],
  nextRoundSize: 10,
  totalSpent: 6790,
  rangeLabel: 'Mar 2, 2024 \u2013 Mar 1, 2025',
  dateSelection: { kind: 'preset', preset: 'last-12-months' },
};

const CONTINUE: ContinueState = {
  mode: 'retailer',
  completedNames: ['Amazon'],
  results: [RESULT],
  dateSelection: { kind: 'year', year: 2024 },
};

let store: MemoryStorage;

beforeEach(() => {
  store = new MemoryStorage();
  vi.stubGlobal('sessionStorage', store);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('storage round trips', () => {
  it('saves and loads the imported data', () => {
    expect(saveData(DATA)).toBe(true);
    expect(loadData()).toEqual(DATA);
    expect(saveData({ ...DATA, source: 'sample' })).toBe(true);
    expect(loadData()?.source).toBe('sample');
  });

  it('saves and loads the settings, for every kind of date selection', () => {
    saveSettings(SETTINGS);
    expect(loadSettings()).toEqual(SETTINGS);

    for (const dateSelection of [
      { kind: 'preset', preset: 'last-month' },
      { kind: 'preset', preset: 'last-6-months' },
      { kind: 'preset', preset: 'last-12-months' },
      { kind: 'preset', preset: 'all-time' },
      { kind: 'year', year: 2025 },
      { kind: 'months', from: { year: 2025, month: 0 }, to: { year: 2025, month: 11 } },
    ] satisfies GameSettings['dateSelection'][]) {
      saveSettings({ mode: 'retailer', dateSelection });
      expect(loadSettings()).toEqual({ mode: 'retailer', dateSelection });
    }
  });

  it('saves and loads the results', () => {
    saveResults(RESULTS);
    expect(loadResults()).toEqual(RESULTS);
  });

  it('saves and loads the continue state', () => {
    saveContinue(CONTINUE);
    expect(loadContinue()).toEqual(CONTINUE);
  });

  it('uses the versioned keys', () => {
    saveData(DATA);
    saveSettings(SETTINGS);
    saveResults(RESULTS);
    saveContinue(CONTINUE);
    expect(Array.from(store.items.keys()).sort()).toEqual([
      'gys:continue:v2',
      'gys:data:v2',
      'gys:results:v2',
      'gys:settings:v2',
    ]);
  });
});

describe('loaders', () => {
  it('return null when nothing is stored', () => {
    expect(loadData()).toBeNull();
    expect(loadSettings()).toBeNull();
    expect(loadResults()).toBeNull();
    expect(loadContinue()).toBeNull();
  });

  it('return null for bad JSON', () => {
    for (const key of ['gys:data:v2', 'gys:settings:v2', 'gys:results:v2', 'gys:continue:v2']) {
      store.items.set(key, '{"transactions": [');
    }
    expect(loadData()).toBeNull();
    expect(loadSettings()).toBeNull();
    expect(loadResults()).toBeNull();
    expect(loadContinue()).toBeNull();
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['a string', 'hello'],
    ['no transactions', { summary: DATA.summary, source: 'upload' }],
    ['transactions that are not a list', { ...DATA, transactions: {} }],
    ['the old transaction shape (no merchant)', { ...DATA, transactions: [{ date: '2025-01-05', description: 'Amazon', amount: 80 }] }],
    ['a date that is not an ISO day', { ...DATA, transactions: [{ ...DATA.transactions[0], date: '1/5/2025' }] }],
    ['an amount that is not a number', { ...DATA, transactions: [{ ...DATA.transactions[0], amount: '80' }] }],
    ['a category that is not text', { ...DATA, transactions: [{ ...DATA.transactions[0], category: 7 }] }],
    ['no summary', { transactions: DATA.transactions, source: 'upload' }],
    ['a summary without skip counts', { ...DATA, summary: { totalRows: 4, kept: 1, refundsNetted: 1 } }],
    ['an unknown source', { ...DATA, source: 'download' }],
  ])('loadData returns null for %s', (_label, value) => {
    store.items.set('gys:data:v2', JSON.stringify(value));
    expect(loadData()).toBeNull();
  });

  it.each([
    ['an unknown mode', { ...SETTINGS, mode: 'merchant' }],
    ['no date selection', { mode: 'retailer' }],
    ['an unknown kind', { mode: 'retailer', dateSelection: { kind: 'week' } }],
    ['an unknown preset', { mode: 'retailer', dateSelection: { kind: 'preset', preset: 'last-3-months' } }],
    ['a year that is not a whole number', { mode: 'retailer', dateSelection: { kind: 'year', year: '2025' } }],
    ['a month out of range', { mode: 'retailer', dateSelection: { kind: 'months', from: { year: 2025, month: 12 }, to: { year: 2025, month: 0 } } }],
    ['a months range with no end', { mode: 'retailer', dateSelection: { kind: 'months', from: { year: 2025, month: 1 } } }],
  ])('loadSettings returns null for %s', (_label, value) => {
    store.items.set('gys:settings:v2', JSON.stringify(value));
    expect(loadSettings()).toBeNull();
  });

  it.each([
    ['the old results shape', { mode: 'retailer', results: [], categories: [], completedNames: [] }],
    ['a result without a transaction count', { ...RESULTS, results: [{ ...RESULT, transactionCount: undefined }] }],
    ['a result without a monthly average', { ...RESULTS, results: [{ ...RESULT, monthlyAverage: undefined }] }],
    ['a number that did not survive JSON (NaN becomes null)', { ...RESULTS, results: [{ ...RESULT, percentOff: Number.NaN }] }],
    ['completed names that are not text', { ...RESULTS, completedNames: [1, 2] }],
    ['the old hasMore flag instead of a next round size', { ...RESULTS, nextRoundSize: undefined, hasMore: true }],
    ['a next round size that is not a whole number', { ...RESULTS, nextRoundSize: 2.5 }],
    ['a negative next round size', { ...RESULTS, nextRoundSize: -1 }],
    ['no total', { ...RESULTS, totalSpent: undefined }],
    ['no range label', { ...RESULTS, rangeLabel: undefined }],
    ['no date selection', { ...RESULTS, dateSelection: undefined }],
  ])('loadResults returns null for %s', (_label, value) => {
    store.items.set('gys:results:v2', JSON.stringify(value));
    expect(loadResults()).toBeNull();
  });

  it.each([
    ['the old continue shape (no date selection)', { mode: 'retailer', completedNames: ['Amazon'], results: [RESULT] }],
    ['results that are not a list', { ...CONTINUE, results: 'none' }],
    ['an unknown mode', { ...CONTINUE, mode: 'both' }],
  ])('loadContinue returns null for %s', (_label, value) => {
    store.items.set('gys:continue:v2', JSON.stringify(value));
    expect(loadContinue()).toBeNull();
  });

  it('ignore the old unversioned keys', () => {
    store.items.set('transactions', JSON.stringify(DATA.transactions));
    store.items.set('game-results', JSON.stringify(RESULTS));
    store.items.set('continue-game', JSON.stringify(CONTINUE));
    expect(loadData()).toBeNull();
    expect(loadResults()).toBeNull();
    expect(loadContinue()).toBeNull();
  });

  it('loadContinue is a pure read: it does not delete what it read', () => {
    saveContinue(CONTINUE);
    expect(loadContinue()).toEqual(CONTINUE);
    expect(loadContinue()).toEqual(CONTINUE);
    expect(store.items.has('gys:continue:v2')).toBe(true);
  });
});

describe('clearing', () => {
  beforeEach(() => {
    saveData(DATA);
    saveSettings(SETTINGS);
    saveResults(RESULTS);
    saveContinue(CONTINUE);
  });

  it('clearContinue removes only the continue state', () => {
    clearContinue();
    expect(loadContinue()).toBeNull();
    expect(loadData()).toEqual(DATA);
    expect(loadSettings()).toEqual(SETTINGS);
    expect(loadResults()).toEqual(RESULTS);
  });

  it('clearResults removes only the results', () => {
    clearResults();
    expect(loadResults()).toBeNull();
    expect(loadData()).toEqual(DATA);
    expect(loadSettings()).toEqual(SETTINGS);
    expect(loadContinue()).toEqual(CONTINUE);
  });

  it('clearAll removes the four current keys and the three legacy keys, and nothing else', () => {
    store.items.set('transactions', '[]');
    store.items.set('game-results', '{}');
    store.items.set('continue-game', '{}');
    store.items.set('someone-elses-key', 'keep me');
    clearAll();
    expect(Array.from(store.items.keys())).toEqual(['someone-elses-key']);
  });
});

describe('when the browser refuses', () => {
  it('saveData returns false when the quota is exceeded, and keeps what was there', () => {
    saveData(DATA);
    store.failWrites = true;
    expect(saveData({ ...DATA, source: 'sample' })).toBe(false);
    expect(loadData()).toEqual(DATA);
  });

  it('the other savers swallow the error', () => {
    store.failWrites = true;
    expect(() => saveSettings(SETTINGS)).not.toThrow();
    expect(() => saveResults(RESULTS)).not.toThrow();
    expect(() => saveContinue(CONTINUE)).not.toThrow();
    expect(loadSettings()).toBeNull();
  });

  it('nothing throws when sessionStorage does not exist (server render)', () => {
    vi.stubGlobal('sessionStorage', undefined);
    expect(saveData(DATA)).toBe(false);
    expect(() => saveSettings(SETTINGS)).not.toThrow();
    expect(() => saveResults(RESULTS)).not.toThrow();
    expect(() => saveContinue(CONTINUE)).not.toThrow();
    expect(loadData()).toBeNull();
    expect(loadSettings()).toBeNull();
    expect(loadResults()).toBeNull();
    expect(loadContinue()).toBeNull();
    expect(() => clearContinue()).not.toThrow();
    expect(() => clearResults()).not.toThrow();
    expect(() => clearAll()).not.toThrow();
  });

  it('nothing throws when every storage call throws (storage blocked)', () => {
    const blocked = {
      getItem: () => {
        throw new DOMException('Access is denied.', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('Access is denied.', 'SecurityError');
      },
      removeItem: () => {
        throw new DOMException('Access is denied.', 'SecurityError');
      },
    };
    vi.stubGlobal('sessionStorage', blocked);
    expect(saveData(DATA)).toBe(false);
    expect(() => saveSettings(SETTINGS)).not.toThrow();
    expect(loadData()).toBeNull();
    expect(loadSettings()).toBeNull();
    expect(loadResults()).toBeNull();
    expect(loadContinue()).toBeNull();
    expect(() => clearAll()).not.toThrow();
  });

  it('nothing throws when even reading the sessionStorage global throws', () => {
    vi.unstubAllGlobals();
    const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      get() {
        throw new DOMException('Access is denied.', 'SecurityError');
      },
    });
    try {
      expect(saveData(DATA)).toBe(false);
      expect(loadData()).toBeNull();
      expect(() => clearAll()).not.toThrow();
    } finally {
      if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
      else Reflect.deleteProperty(globalThis, 'sessionStorage');
    }
  });

  it('saveData returns false for data that cannot be turned into JSON', () => {
    const circular = { ...DATA } as StoredData & { self?: unknown };
    circular.self = circular;
    expect(saveData(circular)).toBe(false);
  });
});
