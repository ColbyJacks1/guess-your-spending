// Everything the app keeps between pages lives in sessionStorage, under
// versioned keys, and goes through these helpers.
//
// No helper here ever throws: not when sessionStorage is missing (server
// render, tests), blocked by the browser, full, or holding something
// unexpected. A loader returns null for a missing key, bad JSON or the wrong
// shape, so callers only have to handle "nothing there".

import type { DateSelection } from './dates';
import type { GameMode, GameResult, ImportSummary, Transaction } from './types';

export interface StoredData { transactions: Transaction[]; summary: ImportSummary; source: 'upload' | 'sample' }
export interface GameSettings { mode: GameMode; dateSelection: DateSelection }
export interface StoredResults {
  mode: GameMode; results: GameResult[]; completedNames: string[];
  nextRoundSize: number; // how many more can be guessed in the next round; 0 when nothing is left
  totalSpent: number; rangeLabel: string; dateSelection: DateSelection;
}
export interface ContinueState { mode: GameMode; completedNames: string[]; results: GameResult[]; dateSelection: DateSelection }

const DATA_KEY = 'gys:data:v2';
const SETTINGS_KEY = 'gys:settings:v2';
const RESULTS_KEY = 'gys:results:v2';
const CONTINUE_KEY = 'gys:continue:v2';

// Keys written by the app before the versioned ones. Never read; only cleaned up.
const LEGACY_KEYS = ['transactions', 'game-results', 'continue-game'];

// ---------------------------------------------------------------------------
// Raw access
// ---------------------------------------------------------------------------

function getStore(): Storage | null {
  try {
    // Reading the global can itself throw when the browser blocks storage.
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    const store = getStore();
    if (!store) return false;
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // usually the quota
  }
}

function read<T>(key: string, isValid: (value: unknown) => value is T): T | null {
  try {
    const store = getStore();
    if (!store) return null;
    const text = store.getItem(key);
    if (text === null) return null;
    const value: unknown = JSON.parse(text);
    return isValid(value) ? value : null;
  } catch {
    return null;
  }
}

function remove(keys: readonly string[]): void {
  const store = getStore();
  if (!store) return;
  for (const key of keys) {
    try {
      store.removeItem(key);
    } catch {
      // keep going: one key failing must not stop the others
    }
  }
}

// ---------------------------------------------------------------------------
// Shape checks
// ---------------------------------------------------------------------------

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const PRESETS: readonly string[] = ['last-month', 'last-6-months', 'last-12-months', 'all-time'];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function isArrayOf<T>(value: unknown, isItem: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(isItem);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isGameMode(value: unknown): value is GameMode {
  return value === 'retailer' || value === 'category';
}

function isYearMonth(value: unknown): value is { year: number; month: number } {
  return isObject(value) && isInteger(value.year) && isInteger(value.month) && value.month >= 0 && value.month <= 11;
}

function isDateSelection(value: unknown): value is DateSelection {
  if (!isObject(value)) return false;
  switch (value.kind) {
    case 'preset':
      return isString(value.preset) && PRESETS.includes(value.preset);
    case 'year':
      return isInteger(value.year);
    case 'months':
      return isYearMonth(value.from) && isYearMonth(value.to);
    default:
      return false;
  }
}

function isTransaction(value: unknown): value is Transaction {
  return (
    isObject(value) &&
    isString(value.date) &&
    ISO_DAY.test(value.date) &&
    isString(value.description) &&
    isString(value.merchant) &&
    isNumber(value.amount) &&
    (value.category === undefined || isString(value.category))
  );
}

function isImportSummary(value: unknown): value is ImportSummary {
  if (!isObject(value) || !isObject(value.skipped)) return false;
  const { skipped } = value;
  return (
    isNumber(value.totalRows) &&
    isNumber(value.kept) &&
    isNumber(value.refundsNetted) &&
    isNumber(skipped.income) &&
    isNumber(skipped.transfer) &&
    isNumber(skipped.zero) &&
    isNumber(skipped.badDate) &&
    isNumber(skipped.noDescription)
  );
}

// A stored result must carry the transaction count and the monthly average
// (null when the period is too short), because the results page shows both.
function isGameResult(value: unknown): value is GameResult {
  return (
    isObject(value) &&
    isString(value.categoryName) &&
    isNumber(value.guess) &&
    isNumber(value.actual) &&
    isNumber(value.difference) &&
    isNumber(value.percentOff) &&
    isNumber(value.transactionCount) &&
    (value.monthlyAverage === null || isNumber(value.monthlyAverage))
  );
}

function isStoredData(value: unknown): value is StoredData {
  return (
    isObject(value) &&
    isArrayOf(value.transactions, isTransaction) &&
    isImportSummary(value.summary) &&
    (value.source === 'upload' || value.source === 'sample')
  );
}

function isGameSettings(value: unknown): value is GameSettings {
  return isObject(value) && isGameMode(value.mode) && isDateSelection(value.dateSelection);
}

function isStoredResults(value: unknown): value is StoredResults {
  return (
    isObject(value) &&
    isGameMode(value.mode) &&
    isArrayOf(value.results, isGameResult) &&
    isArrayOf(value.completedNames, isString) &&
    isInteger(value.nextRoundSize) &&
    value.nextRoundSize >= 0 &&
    isNumber(value.totalSpent) &&
    isString(value.rangeLabel) &&
    isDateSelection(value.dateSelection)
  );
}

function isContinueState(value: unknown): value is ContinueState {
  return (
    isObject(value) &&
    isGameMode(value.mode) &&
    isArrayOf(value.completedNames, isString) &&
    isArrayOf(value.results, isGameResult) &&
    isDateSelection(value.dateSelection)
  );
}

// ---------------------------------------------------------------------------
// Public helpers
// ---------------------------------------------------------------------------

/** Saves the imported transactions. Returns false when the browser refuses (usually the quota). */
export function saveData(d: StoredData): boolean {
  return write(DATA_KEY, d);
}

export function loadData(): StoredData | null {
  return read(DATA_KEY, isStoredData);
}

export function saveSettings(s: GameSettings): void {
  write(SETTINGS_KEY, s);
}

export function loadSettings(): GameSettings | null {
  return read(SETTINGS_KEY, isGameSettings);
}

export function saveResults(r: StoredResults): void {
  write(RESULTS_KEY, r);
}

export function loadResults(): StoredResults | null {
  return read(RESULTS_KEY, isStoredResults);
}

export function saveContinue(c: ContinueState): void {
  write(CONTINUE_KEY, c);
}

/** A pure read: it does not delete the saved state. Call `clearContinue` once it has been used. */
export function loadContinue(): ContinueState | null {
  return read(CONTINUE_KEY, isContinueState);
}

export function clearContinue(): void {
  remove([CONTINUE_KEY]);
}

export function clearResults(): void {
  remove([RESULTS_KEY]);
}

/** Forgets everything the app has stored, including the keys older versions wrote. */
export function clearAll(): void {
  remove([DATA_KEY, SETTINGS_KEY, RESULTS_KEY, CONTINUE_KEY, ...LEGACY_KEYS]);
}
