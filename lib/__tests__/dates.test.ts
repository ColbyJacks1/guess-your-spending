import { describe, expect, it } from 'vitest';
import {
  addDaysISO,
  addMonthsISO,
  detectDateOrder,
  filterByDayRange,
  formatDayRange,
  getAnchorDay,
  getDataExtent,
  getYearsWithData,
  coveredRange,
  monthsSpanned,
  parseDateToISO,
  parseISODay,
  resolveDateSelection,
  toISODay,
} from '@/lib/dates';
import type { DateSelection, DayRange } from '@/lib/dates';

// This file must pass under TZ=America/Los_Angeles, TZ=Asia/Tokyo and TZ=UTC.

const rows = (...dates: string[]) => dates.map((date) => ({ date }));

describe('parseDateToISO', () => {
  it('keeps an ISO day as it is', () => {
    expect(parseDateToISO('2025-01-01')).toBe('2025-01-01');
    expect(parseDateToISO('  2025-01-01  ')).toBe('2025-01-01');
  });

  it('drops a time without shifting the day', () => {
    expect(parseDateToISO('2025-03-31 14:22')).toBe('2025-03-31');
    expect(parseDateToISO('2025-03-31T14:22:05')).toBe('2025-03-31');
    expect(parseDateToISO('1/5/2025 9:30 PM')).toBe('2025-01-05');
    expect(parseDateToISO('1/5/2025, 9:30 PM')).toBe('2025-01-05');
  });

  it('never applies a time zone: the date is taken as written', () => {
    // Late evening UTC is already the next day in Tokyo.
    expect(parseDateToISO('2025-03-31T23:30:00Z')).toBe('2025-03-31');
    // Just after midnight UTC is still the previous day in Los Angeles.
    expect(parseDateToISO('2025-01-01T00:30:00Z')).toBe('2025-01-01');
    expect(parseDateToISO('2025-01-01T00:30:00.000Z')).toBe('2025-01-01');
    expect(parseDateToISO('2025-03-31T23:30:00-08:00')).toBe('2025-03-31');
    expect(parseDateToISO('2025-03-31T00:30:00+09:00')).toBe('2025-03-31');
  });

  it('reads M/D/YYYY and two-digit years', () => {
    expect(parseDateToISO('1/5/2025')).toBe('2025-01-05');
    expect(parseDateToISO('01/05/25')).toBe('2025-01-05');
    expect(parseDateToISO('1/5/2025', 'MDY')).toBe('2025-01-05');
    expect(parseDateToISO('12/31/2024')).toBe('2024-12-31');
  });

  it('reads M-D-YYYY', () => {
    expect(parseDateToISO('1-5-2025')).toBe('2025-01-05');
    expect(parseDateToISO('01-05-2025')).toBe('2025-01-05');
  });

  it('maps two-digit years: 00 to 69 is 20xx, 70 to 99 is 19xx', () => {
    expect(parseDateToISO('1/5/00')).toBe('2000-01-05');
    expect(parseDateToISO('1/5/69')).toBe('2069-01-05');
    expect(parseDateToISO('1/5/70')).toBe('1970-01-05');
    expect(parseDateToISO('1/5/99')).toBe('1999-01-05');
  });

  it('reads a day above 12 only when the order is DMY', () => {
    expect(parseDateToISO('13/01/2025', 'DMY')).toBe('2025-01-13');
    expect(parseDateToISO('13/01/2025', 'MDY')).toBeNull();
    expect(parseDateToISO('13/01/2025')).toBeNull();
  });

  it('uses the order for ambiguous numeric dates', () => {
    expect(parseDateToISO('05/02/2025', 'DMY')).toBe('2025-02-05');
    expect(parseDateToISO('05/02/2025', 'MDY')).toBe('2025-05-02');
    expect(parseDateToISO('05/02/2025')).toBe('2025-05-02');
  });

  it('reads D.M.YYYY', () => {
    expect(parseDateToISO('31.12.2024', 'DMY')).toBe('2024-12-31');
    // dots are day-first even without a file-wide DMY hint
    expect(parseDateToISO('31.12.2024')).toBe('2024-12-31');
    expect(parseDateToISO('05.02.2025')).toBe('2025-02-05');
    expect(parseDateToISO('05.02.2025', 'MDY')).toBe('2025-02-05');
    expect(parseDateToISO('1.2.2025', 'DMY')).toBe('2025-02-01');
  });

  it('reads YYYY/MM/DD whatever the order', () => {
    expect(parseDateToISO('2025/01/05')).toBe('2025-01-05');
    expect(parseDateToISO('2025/01/05', 'DMY')).toBe('2025-01-05');
    expect(parseDateToISO('2025-01-05', 'DMY')).toBe('2025-01-05');
    expect(parseDateToISO('2025/1/5')).toBe('2025-01-05');
  });

  it('reads month names', () => {
    expect(parseDateToISO('Jan 5, 2025')).toBe('2025-01-05');
    expect(parseDateToISO('5 Jan 2025')).toBe('2025-01-05');
    expect(parseDateToISO('January 5, 2025')).toBe('2025-01-05');
    expect(parseDateToISO('5 January 2025')).toBe('2025-01-05');
    expect(parseDateToISO('jan 5 2025')).toBe('2025-01-05');
    expect(parseDateToISO('Sept 30, 2024')).toBe('2024-09-30');
    expect(parseDateToISO('Dec. 31, 2024')).toBe('2024-12-31');
    expect(parseDateToISO('05-Jan-2025')).toBe('2025-01-05');
    expect(parseDateToISO('5 Jan 2025', 'DMY')).toBe('2025-01-05');
    expect(parseDateToISO('Jan 5, 2025', 'DMY')).toBe('2025-01-05');
  });

  it('accepts Feb 29 only in a leap year', () => {
    expect(parseDateToISO('2/29/2024')).toBe('2024-02-29');
    expect(parseDateToISO('2/29/2025')).toBeNull();
    expect(parseDateToISO('2/29/2000')).toBe('2000-02-29');
    expect(parseDateToISO('2/29/1900')).toBeNull();
    expect(parseDateToISO('Feb 29, 2025')).toBeNull();
  });

  it('returns null for anything that is not a real calendar date', () => {
    expect(parseDateToISO('')).toBeNull();
    expect(parseDateToISO('   ')).toBeNull();
    expect(parseDateToISO('garbage')).toBeNull();
    expect(parseDateToISO('2025-13-40')).toBeNull();
    expect(parseDateToISO('2/30/2025')).toBeNull();
    expect(parseDateToISO('4/31/2025')).toBeNull();
    expect(parseDateToISO('0/5/2025')).toBeNull();
    expect(parseDateToISO('1/0/2025')).toBeNull();
    expect(parseDateToISO('2025-00-10')).toBeNull();
    expect(parseDateToISO('Foo 5, 2025')).toBeNull();
    expect(parseDateToISO('1/5')).toBeNull();
    expect(parseDateToISO('1/5/202')).toBeNull();
    expect(parseDateToISO('12345')).toBeNull();
    expect(parseDateToISO('-42.50')).toBeNull();
  });
});

describe('detectDateOrder', () => {
  it('is DMY when any numeric date has a first part above 12', () => {
    expect(detectDateOrder(['01/02/2025', '13/02/2025'])).toBe('DMY');
    expect(detectDateOrder(['01.02.2025', '31.12.2024'])).toBe('DMY');
  });

  it('is MDY when a second part is above 12', () => {
    expect(detectDateOrder(['01/02/2025', '02/13/2025'])).toBe('MDY');
  });

  it('is MDY when every date is ambiguous', () => {
    expect(detectDateOrder(['01/02/2025', '03/04/2025', '12/12/2025'])).toBe('MDY');
  });

  it('is MDY for an empty file and ignores dates that are not numeric day/month dates', () => {
    expect(detectDateOrder([])).toBe('MDY');
    expect(detectDateOrder(['2025-01-13', '2025/12/31', 'Jan 13, 2025', '', 'garbage'])).toBe('MDY');
  });

  it('looks past a time and surrounding spaces', () => {
    expect(detectDateOrder(['01/02/2025 10:00', ' 25/02/2025 14:22 '])).toBe('DMY');
  });
});

describe('toISODay', () => {
  it('is the local calendar day, whatever the time of day', () => {
    expect(toISODay(new Date(2025, 0, 1, 0, 0, 0))).toBe('2025-01-01');
    expect(toISODay(new Date(2025, 0, 1, 0, 30, 0))).toBe('2025-01-01');
    expect(toISODay(new Date(2025, 2, 31, 23, 30, 0))).toBe('2025-03-31');
    expect(toISODay(new Date(2024, 11, 31, 23, 59, 59))).toBe('2024-12-31');
  });

  it('pads the month and the day', () => {
    expect(toISODay(new Date(2025, 8, 9, 12))).toBe('2025-09-09');
  });

  it('throws for an invalid Date', () => {
    expect(() => toISODay(new Date(Number.NaN))).toThrow(RangeError);
  });
});

describe('parseISODay', () => {
  it('is local midnight of that day', () => {
    const d = parseISODay('2025-03-31');
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2025, 2, 31]);
    expect([d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()]).toEqual([0, 0, 0, 0]);
  });

  it('round-trips with toISODay on year, leap-day and daylight-saving boundaries', () => {
    const days = [
      '2024-01-01', '2024-02-29', '2024-12-31', '2025-01-01', '2025-02-28',
      '2025-03-08', '2025-03-09', '2025-03-10', // US clocks go forward on Mar 9, 2025
      '2025-03-30', '2025-03-31',
      '2025-11-01', '2025-11-02', '2025-11-03', // US clocks go back on Nov 2, 2025
      '2025-12-31',
    ];
    for (const day of days) {
      expect(toISODay(parseISODay(day))).toBe(day);
    }
  });

  it('round-trips every day of 2024 and 2025', () => {
    let day = '2024-01-01';
    while (day <= '2025-12-31') {
      expect(toISODay(parseISODay(day))).toBe(day);
      day = addDaysISO(day, 1);
    }
  });

  it('throws for a string that is not a real ISO day', () => {
    expect(() => parseISODay('1/5/2025')).toThrow(RangeError);
    expect(() => parseISODay('2025-02-30')).toThrow(RangeError);
    expect(() => parseISODay('')).toThrow(RangeError);
  });
});

describe('addDaysISO', () => {
  it('moves within a month', () => {
    expect(addDaysISO('2025-01-05', 1)).toBe('2025-01-06');
    expect(addDaysISO('2025-01-05', -1)).toBe('2025-01-04');
    expect(addDaysISO('2025-01-05', 0)).toBe('2025-01-05');
  });

  it('crosses month ends', () => {
    expect(addDaysISO('2025-01-31', 1)).toBe('2025-02-01');
    expect(addDaysISO('2025-02-01', -1)).toBe('2025-01-31');
    expect(addDaysISO('2025-04-30', 1)).toBe('2025-05-01');
    expect(addDaysISO('2025-02-28', 1)).toBe('2025-03-01');
    expect(addDaysISO('2025-03-01', -1)).toBe('2025-02-28');
  });

  it('handles leap years', () => {
    expect(addDaysISO('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDaysISO('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDaysISO('2024-03-01', -1)).toBe('2024-02-29');
    expect(addDaysISO('2024-01-01', 365)).toBe('2024-12-31');
    expect(addDaysISO('2025-01-01', 365)).toBe('2026-01-01');
  });

  it('crosses year ends', () => {
    expect(addDaysISO('2024-12-31', 1)).toBe('2025-01-01');
    expect(addDaysISO('2025-01-01', -1)).toBe('2024-12-31');
    expect(addDaysISO('1999-12-31', 1)).toBe('2000-01-01');
  });

  it('does not lose or repeat a day when the clocks change', () => {
    // US: forward on Mar 9, 2025, back on Nov 2, 2025.
    expect(addDaysISO('2025-03-08', 1)).toBe('2025-03-09');
    expect(addDaysISO('2025-03-09', 1)).toBe('2025-03-10');
    expect(addDaysISO('2025-03-10', -1)).toBe('2025-03-09');
    expect(addDaysISO('2025-03-08', 2)).toBe('2025-03-10');
    expect(addDaysISO('2025-11-01', 1)).toBe('2025-11-02');
    expect(addDaysISO('2025-11-02', 1)).toBe('2025-11-03');
    expect(addDaysISO('2025-11-03', -1)).toBe('2025-11-02');
    expect(addDaysISO('2025-11-01', 2)).toBe('2025-11-03');
    // Europe: forward on Mar 30, 2025, back on Oct 26, 2025.
    expect(addDaysISO('2025-03-29', 2)).toBe('2025-03-31');
    expect(addDaysISO('2025-10-25', 2)).toBe('2025-10-27');
  });

  it('agrees with UTC calendar arithmetic over 30 years, forwards and backwards', () => {
    // Reference built from numbers with Date.UTC (never from a string), so it has no time zone in it.
    const reference = (offset: number) => new Date(Date.UTC(2000, 0, 1 + offset)).toISOString().slice(0, 10);
    for (let offset = -5500; offset <= 5500; offset += 1) {
      expect(addDaysISO('2000-01-01', offset)).toBe(reference(offset));
    }
    let day = '2000-01-01';
    for (let i = 1; i <= 5500; i += 1) {
      day = addDaysISO(day, 1);
      expect(day).toBe(reference(i));
    }
  });

  it('throws on a bad day string or a fractional count', () => {
    expect(() => addDaysISO('01/05/2025', 1)).toThrow(RangeError);
    expect(() => addDaysISO('2025-01-05', 1.5)).toThrow(RangeError);
    expect(() => addDaysISO('2025-01-05', Number.NaN)).toThrow(RangeError);
  });
});

describe('addMonthsISO', () => {
  it('clamps the day to the end of a shorter month', () => {
    expect(addMonthsISO('2025-03-31', -1)).toBe('2025-02-28');
    expect(addMonthsISO('2024-03-31', -1)).toBe('2024-02-29');
    expect(addMonthsISO('2025-01-31', 1)).toBe('2025-02-28');
    expect(addMonthsISO('2025-05-31', -1)).toBe('2025-04-30');
    expect(addMonthsISO('2024-02-29', 12)).toBe('2025-02-28');
    expect(addMonthsISO('2024-02-29', -12)).toBe('2023-02-28');
  });

  it('keeps the day when the target month is long enough', () => {
    expect(addMonthsISO('2025-01-15', -12)).toBe('2024-01-15');
    expect(addMonthsISO('2025-01-15', 0)).toBe('2025-01-15');
    expect(addMonthsISO('2025-01-15', 1)).toBe('2025-02-15');
    expect(addMonthsISO('2025-02-28', 1)).toBe('2025-03-28');
  });

  it('crosses year ends in both directions', () => {
    expect(addMonthsISO('2025-01-15', -1)).toBe('2024-12-15');
    expect(addMonthsISO('2024-12-15', 1)).toBe('2025-01-15');
    expect(addMonthsISO('2025-03-01', -6)).toBe('2024-09-01');
    expect(addMonthsISO('2025-03-01', -12)).toBe('2024-03-01');
    expect(addMonthsISO('2025-03-01', 25)).toBe('2027-04-01');
    expect(addMonthsISO('2025-03-01', -27)).toBe('2022-12-01');
  });

  it('throws on a bad day string or a fractional count', () => {
    expect(() => addMonthsISO('garbage', 1)).toThrow(RangeError);
    expect(() => addMonthsISO('2025-01-05', 0.5)).toThrow(RangeError);
  });
});

describe('resolveDateSelection', () => {
  const anchor = '2025-03-01';
  const preset = (id: 'last-month' | 'last-6-months' | 'last-12-months' | 'all-time'): DateSelection => ({
    kind: 'preset',
    preset: id,
  });

  it('last-12-months counts back from the anchor', () => {
    expect(resolveDateSelection(preset('last-12-months'), anchor)).toEqual({ start: '2024-03-02', end: '2025-03-01' });
  });

  it('last-month counts back from the anchor', () => {
    expect(resolveDateSelection(preset('last-month'), anchor)).toEqual({ start: '2025-02-02', end: '2025-03-01' });
  });

  it('last-6-months counts back from the anchor', () => {
    expect(resolveDateSelection(preset('last-6-months'), anchor)).toEqual({ start: '2024-09-02', end: '2025-03-01' });
  });

  it('presets follow the documented formula for any anchor', () => {
    const cases: Array<['last-month' | 'last-6-months' | 'last-12-months', number]> = [
      ['last-month', 1],
      ['last-6-months', 6],
      ['last-12-months', 12],
    ];
    for (const a of ['2025-03-31', '2024-02-29', '2025-12-31', '2025-01-01', '2025-08-30']) {
      for (const [id, months] of cases) {
        expect(resolveDateSelection(preset(id), a)).toEqual({
          start: addDaysISO(addMonthsISO(a, -months), 1),
          end: a,
        });
      }
    }
  });

  it('presets on a month-end anchor start on the first of a month', () => {
    expect(resolveDateSelection(preset('last-month'), '2025-03-31')).toEqual({ start: '2025-03-01', end: '2025-03-31' });
    expect(resolveDateSelection(preset('last-12-months'), '2025-12-31')).toEqual({
      start: '2025-01-01',
      end: '2025-12-31',
    });
  });

  it('all-time is null', () => {
    expect(resolveDateSelection(preset('all-time'), anchor)).toBeNull();
  });

  it('a year runs from Jan 1 to Dec 31 and ignores the anchor', () => {
    expect(resolveDateSelection({ kind: 'year', year: 2025 }, anchor)).toEqual({ start: '2025-01-01', end: '2025-12-31' });
    expect(resolveDateSelection({ kind: 'year', year: 2023 }, anchor)).toEqual({ start: '2023-01-01', end: '2023-12-31' });
  });

  it('months run from the first day of the from-month to the last day of the to-month', () => {
    const sel: DateSelection = { kind: 'months', from: { year: 2024, month: 10 }, to: { year: 2025, month: 1 } };
    expect(resolveDateSelection(sel, anchor)).toEqual({ start: '2024-11-01', end: '2025-02-28' });
  });

  it('months end on Feb 29 in a leap year and handle a single month', () => {
    const leap: DateSelection = { kind: 'months', from: { year: 2024, month: 0 }, to: { year: 2024, month: 1 } };
    expect(resolveDateSelection(leap, anchor)).toEqual({ start: '2024-01-01', end: '2024-02-29' });
    const single: DateSelection = { kind: 'months', from: { year: 2025, month: 11 }, to: { year: 2025, month: 11 } };
    expect(resolveDateSelection(single, anchor)).toEqual({ start: '2025-12-01', end: '2025-12-31' });
  });

  it('swaps a reversed from/to', () => {
    const reversed: DateSelection = { kind: 'months', from: { year: 2025, month: 1 }, to: { year: 2024, month: 10 } };
    expect(resolveDateSelection(reversed, anchor)).toEqual({ start: '2024-11-01', end: '2025-02-28' });
    const sameYear: DateSelection = { kind: 'months', from: { year: 2025, month: 5 }, to: { year: 2025, month: 2 } };
    expect(resolveDateSelection(sameYear, anchor)).toEqual({ start: '2025-03-01', end: '2025-06-30' });
  });
});

describe('filterByDayRange', () => {
  const txs = [
    { date: '2024-12-31', id: 'a' },
    { date: '2025-01-01', id: 'b' },
    { date: '2025-03-01', id: 'c' },
    { date: '2025-03-31', id: 'd' },
    { date: '2025-04-01', id: 'e' },
  ];
  const ids = (range: DayRange | null) => filterByDayRange(txs, range).map((t) => t.id);
  const year = (y: number) => resolveDateSelection({ kind: 'year', year: y }, '2025-03-01');
  const month = (y: number, m: number) =>
    resolveDateSelection({ kind: 'months', from: { year: y, month: m }, to: { year: y, month: m } }, '2025-03-01');

  it('puts a Jan 1 row in its own year and not the year before', () => {
    expect(ids(year(2025))).toContain('b');
    expect(ids(year(2024))).not.toContain('b');
    expect(ids(year(2024))).toEqual(['a']);
    expect(ids(year(2025))).toEqual(['b', 'c', 'd', 'e']);
  });

  it('puts a Mar 31 row in March', () => {
    expect(ids(month(2025, 2))).toEqual(['c', 'd']);
    expect(ids(month(2025, 3))).toEqual(['e']);
  });

  it('includes both ends of the range', () => {
    expect(ids({ start: '2025-01-01', end: '2025-03-01' })).toEqual(['b', 'c']);
    expect(ids({ start: '2025-03-31', end: '2025-03-31' })).toEqual(['d']);
  });

  it('keeps everything for a null range, as a new array', () => {
    const all = filterByDayRange(txs, null);
    expect(all).toEqual(txs);
    expect(all).not.toBe(txs);
  });

  it('returns nothing when no row is inside the range', () => {
    expect(ids({ start: '2026-01-01', end: '2026-12-31' })).toEqual([]);
    expect(filterByDayRange([], { start: '2025-01-01', end: '2025-12-31' })).toEqual([]);
  });

  it('keeps the other fields of each row', () => {
    expect(filterByDayRange(txs, { start: '2025-04-01', end: '2025-04-30' })).toEqual([{ date: '2025-04-01', id: 'e' }]);
  });
});

describe('getDataExtent', () => {
  it('is null with no transactions', () => {
    expect(getDataExtent([])).toBeNull();
  });

  it('finds the oldest and newest day in any order', () => {
    expect(getDataExtent(rows('2025-02-10', '2024-11-03', '2025-03-01', '2025-01-05'))).toEqual({
      first: '2024-11-03',
      last: '2025-03-01',
    });
  });

  it('is one day wide for a single row', () => {
    expect(getDataExtent(rows('2025-01-05'))).toEqual({ first: '2025-01-05', last: '2025-01-05' });
  });

  it('ignores rows that are not ISO days', () => {
    expect(getDataExtent(rows('9/9/2099', '2025-01-05', '', '2025-02-30'))).toEqual({
      first: '2025-01-05',
      last: '2025-01-05',
    });
    expect(getDataExtent(rows('garbage'))).toBeNull();
  });
});

describe('getAnchorDay', () => {
  const today = new Date(2026, 11, 20, 15, 0, 0); // Dec 20, 2026, local time

  it('is the newest transaction day when that is in the past', () => {
    expect(getAnchorDay(rows('2024-06-01', '2025-03-01', '2025-01-15'), today)).toBe('2025-03-01');
  });

  it('is today when the newest transaction is in the future', () => {
    expect(getAnchorDay(rows('2025-03-01', '2027-01-15'), today)).toBe('2026-12-20');
  });

  it('is today when the newest transaction is today', () => {
    expect(getAnchorDay(rows('2026-12-20'), today)).toBe('2026-12-20');
  });

  it('is today with no transactions', () => {
    expect(getAnchorDay([], today)).toBe('2026-12-20');
  });

  it('reads today as a local calendar day at either end of the day', () => {
    expect(getAnchorDay(rows('2027-01-15'), new Date(2026, 11, 20, 0, 5, 0))).toBe('2026-12-20');
    expect(getAnchorDay(rows('2027-01-15'), new Date(2026, 11, 20, 23, 55, 0))).toBe('2026-12-20');
  });

  it('defaults today to now', () => {
    expect(getAnchorDay([])).toBe(toISODay(new Date()));
    expect(getAnchorDay(rows('2001-09-09'))).toBe('2001-09-09');
  });
});

describe('getYearsWithData', () => {
  it('lists each year once, newest first', () => {
    expect(getYearsWithData(rows('2023-05-01', '2025-01-01', '2024-12-31', '2025-03-01', '2023-01-01'))).toEqual([
      2025, 2024, 2023,
    ]);
  });

  it('files a Jan 1 row and a Dec 31 row under their own years', () => {
    expect(getYearsWithData(rows('2025-01-01'))).toEqual([2025]);
    expect(getYearsWithData(rows('2024-12-31'))).toEqual([2024]);
  });

  it('skips years with no data and is empty with no transactions', () => {
    expect(getYearsWithData(rows('2021-07-04', '2025-07-04'))).toEqual([2025, 2021]);
    expect(getYearsWithData([])).toEqual([]);
  });
});

describe('coveredRange', () => {
  const extent = { first: '2025-01-05', last: '2025-03-01' };

  it('cuts a wider range down to the days the data has', () => {
    // "Last 12 months" on a file that only holds two months.
    expect(coveredRange({ start: '2024-03-02', end: '2025-03-01' }, extent)).toEqual({
      start: '2025-01-05',
      end: '2025-03-01',
    });
  });

  it('is the whole extent for a null range (all time)', () => {
    expect(coveredRange(null, extent)).toEqual({ start: '2025-01-05', end: '2025-03-01' });
  });

  it('leaves a range inside the extent alone', () => {
    expect(coveredRange({ start: '2025-02-01', end: '2025-02-28' }, extent)).toEqual({
      start: '2025-02-01',
      end: '2025-02-28',
    });
  });

  it('clips a range that overlaps one end of the extent', () => {
    expect(coveredRange({ start: '2024-06-01', end: '2025-01-10' }, extent)).toEqual({
      start: '2025-01-05',
      end: '2025-01-10',
    });
    expect(coveredRange({ start: '2025-02-20', end: '2025-06-30' }, extent)).toEqual({
      start: '2025-02-20',
      end: '2025-03-01',
    });
  });

  it('keeps a single shared day', () => {
    expect(coveredRange({ start: '2025-03-01', end: '2025-03-31' }, extent)).toEqual({
      start: '2025-03-01',
      end: '2025-03-01',
    });
  });

  it('is null when the range and the data do not overlap', () => {
    expect(coveredRange({ start: '2024-01-01', end: '2024-12-31' }, extent)).toBeNull();
    expect(coveredRange({ start: '2025-04-01', end: '2025-04-30' }, extent)).toBeNull();
  });
});

describe('monthsSpanned', () => {
  const extent = { first: '2025-01-05', last: '2025-03-01' };

  it('counts only the days where the range and the data overlap', () => {
    // Jan 5 to Mar 1, 2025 inclusive: 27 + 28 + 1 = 56 days
    expect(monthsSpanned({ start: '2025-01-01', end: '2025-12-31' }, extent)).toBeCloseTo(56 / 30.4375, 10);
  });

  it('uses the extent for a null range', () => {
    expect(monthsSpanned(null, extent)).toBeCloseTo(56 / 30.4375, 10);
  });

  it('uses the range when it sits inside the extent', () => {
    expect(monthsSpanned({ start: '2025-02-01', end: '2025-02-28' }, extent)).toBeCloseTo(28 / 30.4375, 10);
  });

  it('clips a range that overlaps one end of the extent', () => {
    expect(monthsSpanned({ start: '2024-06-01', end: '2025-01-10' }, extent)).toBeCloseTo(6 / 30.4375, 10);
    expect(monthsSpanned({ start: '2025-02-20', end: '2025-06-30' }, extent)).toBeCloseTo(10 / 30.4375, 10);
  });

  it('counts a single shared day as one day', () => {
    expect(monthsSpanned({ start: '2025-03-01', end: '2025-03-31' }, extent)).toBeCloseTo(1 / 30.4375, 10);
    expect(monthsSpanned(null, { first: '2025-01-05', last: '2025-01-05' })).toBeCloseTo(1 / 30.4375, 10);
  });

  it('is 0 when the range and the data do not overlap', () => {
    expect(monthsSpanned({ start: '2024-01-01', end: '2024-12-31' }, extent)).toBe(0);
    expect(monthsSpanned({ start: '2025-03-02', end: '2025-12-31' }, extent)).toBe(0);
  });

  it('is about 12 for a full year of data', () => {
    const full = { first: '2025-01-01', last: '2025-12-31' };
    expect(monthsSpanned(null, full)).toBeCloseTo(365 / 30.4375, 10);
    expect(monthsSpanned({ start: '2024-01-01', end: '2024-12-31' }, { first: '2020-01-01', last: '2026-01-01' })).toBeCloseTo(
      366 / 30.4375,
      10,
    );
  });

  it('counts whole days across a clock change', () => {
    // Mar 8 to Mar 10, 2025 spans the US spring-forward: still 3 days.
    expect(monthsSpanned(null, { first: '2025-03-08', last: '2025-03-10' })).toBeCloseTo(3 / 30.4375, 10);
    expect(monthsSpanned(null, { first: '2025-11-01', last: '2025-11-03' })).toBeCloseTo(3 / 30.4375, 10);
  });
});

describe('formatDayRange', () => {
  it('writes both days with an en dash between them', () => {
    expect(formatDayRange({ start: '2025-01-05', end: '2025-03-01' })).toBe('Jan 5, 2025 \u2013 Mar 1, 2025');
    expect(formatDayRange({ start: '2025-01-05', end: '2025-03-01' })).toBe('Jan 5, 2025 – Mar 1, 2025');
  });

  it('does not drift a day at year or month ends', () => {
    expect(formatDayRange({ start: '2025-01-01', end: '2025-12-31' })).toBe('Jan 1, 2025 – Dec 31, 2025');
    expect(formatDayRange({ start: '2024-03-02', end: '2025-03-01' })).toBe('Mar 2, 2024 – Mar 1, 2025');
    expect(formatDayRange({ start: '2024-02-29', end: '2024-03-31' })).toBe('Feb 29, 2024 – Mar 31, 2024');
  });

  it('names every month', () => {
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    names.forEach((name, i) => {
      const day = `2025-${String(i + 1).padStart(2, '0')}-10`;
      expect(formatDayRange({ start: day, end: day })).toBe(`${name} 10, 2025 – ${name} 10, 2025`);
    });
  });

  it('formats a resolved selection', () => {
    const range = resolveDateSelection({ kind: 'preset', preset: 'last-12-months' }, '2025-03-01');
    expect(range).not.toBeNull();
    if (range) expect(formatDayRange(range)).toBe('Mar 2, 2024 – Mar 1, 2025');
  });
});
