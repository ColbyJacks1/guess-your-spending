// All date logic for the app.
//
// A transaction date is an ISO calendar day string, "YYYY-MM-DD". Days are
// compared as plain strings and all arithmetic is done on whole day numbers,
// so nothing here depends on the time zone of the machine. The only two places
// that touch a `Date` are `toISODay` (reads the local calendar day) and
// `parseISODay` (builds local midnight from numbers). No `Date` is ever built
// from a date string.

export type DateOrder = 'MDY' | 'DMY';
export interface DayRange { start: string; end: string }   // ISO days, both inclusive
export type PresetId = 'last-month' | 'last-6-months' | 'last-12-months' | 'all-time';
export type DateSelection =
  | { kind: 'preset'; preset: PresetId }
  | { kind: 'year'; year: number }
  | { kind: 'months'; from: { year: number; month: number }; to: { year: number; month: number } }; // month 0-11

// ---------------------------------------------------------------------------
// Internal calendar helpers (pure integer math, no Date objects)
// ---------------------------------------------------------------------------

interface YMD { y: number; m: number; d: number } // m is 1-12

const ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const DAYS_PER_MONTH = 30.4375; // 365.25 / 12

function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y: number, m: number): number {
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  return m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31;
}

function isRealDate(y: number, m: number, d: number): boolean {
  return (
    Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d) &&
    y >= 1 && y <= 9999 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m)
  );
}

function formatYMD(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Reads a strict "YYYY-MM-DD" string. Returns null when it is not a real calendar day. */
function readISODay(iso: string): YMD | null {
  if (typeof iso !== 'string') return null;
  const match = ISO_DAY_RE.exec(iso);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return isRealDate(y, m, d) ? { y, m, d } : null;
}

function requireISODay(iso: string): YMD {
  const parts = readISODay(iso);
  if (!parts) throw new RangeError(`Not an ISO calendar day (YYYY-MM-DD): ${String(iso)}`);
  return parts;
}

function requireInteger(n: number, name: string): void {
  if (!Number.isInteger(n)) throw new RangeError(`${name} must be a whole number: ${String(n)}`);
}

/** Days since 1970-01-01 in the proleptic Gregorian calendar. */
function toDayNumber({ y, m, d }: YMD): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yearOfEra = yy - era * 400;
  const dayOfYear = Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

function fromDayNumber(n: number): YMD {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const dayOfEra = z - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365,
  );
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const mp = Math.floor((5 * dayOfYear + 2) / 153);
  const d = dayOfYear - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yearOfEra + era * 400 + (m <= 2 ? 1 : 0);
  return { y, m, d };
}

// ---------------------------------------------------------------------------
// Parsing dates as written in a file
// ---------------------------------------------------------------------------

// A date may be followed by a time: "T23:30:00Z", " 14:22", ", 2:22 PM".
const TIME_SUFFIX = /(?:[T\s,]\s*\d.*)?$/.source;

// 2025-01-05, 2025/01/05, 2025.01.05 (year first is never ambiguous)
const YEAR_FIRST_RE = new RegExp(/^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})/.source + TIME_SUFFIX);
// 1/5/2025, 01-05-25 (the order of the first two parts depends on the file), 31.12.2024 (always day first)
const NUMERIC_RE = new RegExp(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})/.source + TIME_SUFFIX);
// Jan 5, 2025 / January 5th 2025
const MONTH_FIRST_RE = new RegExp(
  /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,\s*|\s+)(\d{4}|\d{2})/.source + TIME_SUFFIX,
  'i',
);
// 5 Jan 2025 / 05-Jan-2025 / 5th January, 2025
const DAY_FIRST_NAME_RE = new RegExp(
  /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})\.?,?[\s-]+(\d{4}|\d{2})/.source + TIME_SUFFIX,
  'i',
);

/** Two-digit years: 00 to 69 is 20xx, 70 to 99 is 19xx. Four-digit years pass through. */
function expandYear(text: string): number {
  const n = Number(text);
  if (text.length === 4) return n;
  return n <= 69 ? 2000 + n : 1900 + n;
}

/** "jan", "Sept", "december" → 1-12. Null when the word is not a month. */
function monthFromName(word: string): number | null {
  const w = word.toLowerCase();
  if (w.length < 3) return null;
  const index = MONTH_NAMES.findIndex((name) => name.startsWith(w));
  return index === -1 ? null : index + 1;
}

function buildISO(y: number, m: number, d: number): string | null {
  return isRealDate(y, m, d) ? formatYMD(y, m, d) : null;
}

/**
 * Decides how to read numeric dates like 01/02/2025 for a whole file.
 * If any of them has a first part above 12 (so it can only be a day), the file is DMY.
 * Otherwise MDY.
 */
export function detectDateOrder(samples: string[]): DateOrder {
  for (const sample of samples) {
    if (typeof sample !== 'string') continue;
    const match = NUMERIC_RE.exec(sample.trim());
    if (!match) continue;
    const first = Number(match[1]);
    const second = Number(match[3]);
    if (first > 12 && first <= 31 && second >= 1 && second <= 12) return 'DMY';
  }
  return 'MDY';
}

/**
 * Turns a date as written in a file into an ISO day, "YYYY-MM-DD".
 * The calendar date is taken exactly as written: a time or time-zone suffix is
 * ignored, never applied. Returns null for anything that is not a real date.
 * `order` only matters for slash- or dash-separated numeric dates that do not start with
 * the year. Dot-separated dates (31.12.2024) are always read day first.
 */
export function parseDateToISO(raw: string, order: DateOrder = 'MDY'): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;

  let match = YEAR_FIRST_RE.exec(text);
  if (match) return buildISO(Number(match[1]), Number(match[3]), Number(match[4]));

  match = NUMERIC_RE.exec(text);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[3]);
    const year = expandYear(match[4]);
    // A dot separator (5.2.2025) is the day-first convention wherever it is used,
    // so it is read as D.M.YYYY whatever the rest of the file looks like.
    const dayFirst = order === 'DMY' || match[2] === '.';
    return dayFirst ? buildISO(year, second, first) : buildISO(year, first, second);
  }

  match = MONTH_FIRST_RE.exec(text);
  if (match) {
    const month = monthFromName(match[1]);
    return month === null ? null : buildISO(expandYear(match[3]), month, Number(match[2]));
  }

  match = DAY_FIRST_NAME_RE.exec(text);
  if (match) {
    const month = monthFromName(match[2]);
    return month === null ? null : buildISO(expandYear(match[3]), month, Number(match[1]));
  }

  return null;
}

// ---------------------------------------------------------------------------
// ISO day <-> Date, and day arithmetic
// ---------------------------------------------------------------------------

/** The local calendar day of a Date, as "YYYY-MM-DD". Throws RangeError for an invalid Date. */
export function toISODay(d: Date): string {
  if (Number.isNaN(d.getTime())) throw new RangeError('Invalid Date');
  return formatYMD(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** Local midnight at the start of an ISO day. Throws RangeError when `iso` is not a real ISO day. */
export function parseISODay(iso: string): Date {
  const { y, m, d } = requireISODay(iso);
  const date = new Date(2000, 0, 1);
  date.setFullYear(y, m - 1, d); // setFullYear, so years below 100 are not read as 19xx
  date.setHours(0, 0, 0, 0);
  return date;
}

/** Moves an ISO day by `n` whole days (negative goes back). Throws RangeError on bad input. */
export function addDaysISO(iso: string, n: number): string {
  requireInteger(n, 'n');
  const next = fromDayNumber(toDayNumber(requireISODay(iso)) + n);
  return formatYMD(next.y, next.m, next.d);
}

/**
 * Moves an ISO day by `n` whole months (negative goes back), keeping the day of
 * the month and clamping it to the length of the target month:
 * Mar 31 minus 1 month is Feb 28 (or Feb 29 in a leap year).
 * Throws RangeError on bad input.
 */
export function addMonthsISO(iso: string, n: number): string {
  requireInteger(n, 'n');
  const { y, m, d } = requireISODay(iso);
  const monthIndex = y * 12 + (m - 1) + n;
  const year = Math.floor(monthIndex / 12);
  const month = monthIndex - year * 12 + 1;
  return formatYMD(year, month, Math.min(d, daysInMonth(year, month)));
}

// ---------------------------------------------------------------------------
// Ranges
// ---------------------------------------------------------------------------

const PRESET_MONTHS: Record<Exclude<PresetId, 'all-time'>, number> = {
  'last-month': 1,
  'last-6-months': 6,
  'last-12-months': 12,
};

/**
 * Turns what the user picked into a concrete range of days. Null means all time.
 * Rolling presets count back from `anchorISO` (see `getAnchorDay`), not from today:
 * "last 12 months" with anchor A is the day after (A minus 12 months) through A.
 */
export function resolveDateSelection(sel: DateSelection, anchorISO: string): DayRange | null {
  switch (sel.kind) {
    case 'preset': {
      if (sel.preset === 'all-time') return null;
      const months = PRESET_MONTHS[sel.preset];
      return { start: addDaysISO(addMonthsISO(anchorISO, -months), 1), end: anchorISO };
    }
    case 'year':
      return { start: formatYMD(sel.year, 1, 1), end: formatYMD(sel.year, 12, 31) };
    case 'months': {
      // Work in "months since year 0" so a reversed or out-of-range month still lands somewhere sensible.
      const a = sel.from.year * 12 + sel.from.month;
      const b = sel.to.year * 12 + sel.to.month;
      const first = Math.min(a, b);
      const last = Math.max(a, b);
      const startYear = Math.floor(first / 12);
      const startMonth = first - startYear * 12 + 1;
      const endYear = Math.floor(last / 12);
      const endMonth = last - endYear * 12 + 1;
      return {
        start: formatYMD(startYear, startMonth, 1),
        end: formatYMD(endYear, endMonth, daysInMonth(endYear, endMonth)),
      };
    }
  }
}

/** Keeps the rows whose day falls inside the range (both ends inclusive). A null range keeps everything. */
export function filterByDayRange<T extends { date: string }>(txs: T[], range: DayRange | null): T[] {
  if (!range) return txs.slice();
  const { start, end } = range;
  return txs.filter((t) => t.date >= start && t.date <= end);
}

/** The oldest and newest transaction days, or null when there are none. Rows without a real ISO day are ignored. */
export function getDataExtent(txs: { date: string }[]): { first: string; last: string } | null {
  let first: string | null = null;
  let last: string | null = null;
  for (const t of txs) {
    if (!readISODay(t.date)) continue;
    if (first === null || t.date < first) first = t.date;
    if (last === null || t.date > last) last = t.date;
  }
  return first !== null && last !== null ? { first, last } : null;
}

/**
 * The day rolling presets count back from: the newest transaction day, capped at
 * today (as a local calendar day). With no transactions it is today.
 */
export function getAnchorDay(txs: { date: string }[], today: Date = new Date()): string {
  const todayISO = toISODay(today);
  const extent = getDataExtent(txs);
  if (!extent) return todayISO;
  return extent.last < todayISO ? extent.last : todayISO;
}

/** Calendar years that have at least one transaction, newest first. */
export function getYearsWithData(txs: { date: string }[]): number[] {
  const years = new Set<number>();
  for (const t of txs) {
    const parts = readISODay(t.date);
    if (parts) years.add(parts.y);
  }
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * How many months of data a range really covers: the inclusive number of days
 * in (range ∩ extent) divided by 30.4375. A null range means the whole extent.
 * Returns 0 when the two do not overlap.
 */
export function monthsSpanned(range: DayRange | null, extent: { first: string; last: string }): number {
  const rangeStart = range ? range.start : extent.first;
  const rangeEnd = range ? range.end : extent.last;
  const start = readISODay(rangeStart > extent.first ? rangeStart : extent.first);
  const end = readISODay(rangeEnd < extent.last ? rangeEnd : extent.last);
  if (!start || !end) return 0;
  const days = toDayNumber(end) - toDayNumber(start) + 1;
  return days > 0 ? days / DAYS_PER_MONTH : 0;
}

/**
 * The days a range really has data for: the part of the range that falls
 * inside the extent. A null range means the whole extent. Null when the two
 * do not overlap. `monthsSpanned` measures the same stretch.
 */
export function coveredRange(range: DayRange | null, extent: { first: string; last: string }): DayRange | null {
  const start = range && range.start > extent.first ? range.start : extent.first;
  const end = range && range.end < extent.last ? range.end : extent.last;
  return start <= end ? { start, end } : null;
}

function formatDay(iso: string): string {
  const parts = readISODay(iso);
  return parts ? `${MONTH_ABBR[parts.m - 1]} ${parts.d}, ${parts.y}` : iso;
}

/** "Jan 5, 2025 – Mar 1, 2025" (en dash with a space either side). */
export function formatDayRange(range: DayRange): string {
  return `${formatDay(range.start)} \u2013 ${formatDay(range.end)}`;
}
