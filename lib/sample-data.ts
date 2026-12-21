// Made-up transactions for the "Try with sample data" button.
//
// `generateSampleCSV` returns the text of a bank-style export (spending is
// negative, money in is positive), about 13 months long and ending today. The
// caller runs it through `parseTransactionCSVText`, so the sample goes through
// exactly the same pipeline as an uploaded file: messy merchant spellings get
// cleaned, the paycheck and the card payment get skipped, refunds get netted.
//
// The output depends only on `today`: the same day always gives the same text.

import { addDaysISO, addMonthsISO, toISODay } from './dates';

interface SampleMerchant {
  spellings: readonly string[]; // descriptions as a statement would print them
  category: string;
  min: number;                  // dollars per purchase
  max: number;
  everyDays?: number;           // a purchase roughly this often, or...
  dayOfMonth?: number;          // ...a bill on this day of every month (1 to 28)
}

const MERCHANTS: readonly SampleMerchant[] = [
  // Groceries
  { spellings: ['WHOLEFDS MKT #10234', 'Whole Foods'], category: 'Groceries', everyDays: 7, min: 38, max: 145 },
  { spellings: ['TRADER JOE S #123'], category: 'Groceries', everyDays: 10, min: 28, max: 92 },
  { spellings: ['COSTCO WHSE #0123'], category: 'Groceries', everyDays: 24, min: 110, max: 310 },
  { spellings: ['SAFEWAY #1876'], category: 'Groceries', everyDays: 16, min: 18, max: 85 },
  // Shopping
  { spellings: ['AMAZON MKTPL*AB12CD', 'Amazon.com*XY99', 'AMZN Mktp US*ZZ11'], category: 'Shopping', everyDays: 6, min: 9, max: 130 },
  { spellings: ['TARGET 00012345', 'TARGET T-1234'], category: 'Shopping', everyDays: 15, min: 22, max: 160 },
  { spellings: ['BEST BUY 00004561'], category: 'Shopping', everyDays: 75, min: 35, max: 420 },
  { spellings: ['REI #112'], category: 'Shopping', everyDays: 90, min: 40, max: 260 },
  // Dining
  { spellings: ['STARBUCKS #1234', 'STARBUCKS STORE 05521 SEATTLE WA'], category: 'Dining', everyDays: 5, min: 4.25, max: 11.8 },
  { spellings: ['CHIPOTLE 1234'], category: 'Dining', everyDays: 12, min: 11, max: 27 },
  { spellings: ['SQ *BLUE BOTTLE COFFEE'], category: 'Dining', everyDays: 9, min: 4.5, max: 13 },
  { spellings: ['TST* THE LOCAL TAVERN'], category: 'Dining', everyDays: 19, min: 32, max: 96 },
  { spellings: ['DD *DOORDASH THAIHOUSE'], category: 'Dining', everyDays: 11, min: 21, max: 58 },
  { spellings: ["MCDONALD'S F12345"], category: 'Dining', everyDays: 20, min: 6, max: 19 },
  // Transportation
  { spellings: ['UBER *TRIP HELP.UBER.COM'], category: 'Transportation', everyDays: 13, min: 8, max: 41 },
  { spellings: ['SHELL OIL 57444861200'], category: 'Transportation', everyDays: 14, min: 34, max: 63 },
  { spellings: ['CHEVRON 0091234'], category: 'Transportation', everyDays: 23, min: 36, max: 66 },
  // Entertainment
  { spellings: ['NETFLIX.COM'], category: 'Entertainment', dayOfMonth: 14, min: 17.99, max: 17.99 },
  { spellings: ['PAYPAL *SPOTIFY'], category: 'Entertainment', dayOfMonth: 3, min: 11.99, max: 11.99 },
  { spellings: ['APPLE.COM/BILL'], category: 'Entertainment', dayOfMonth: 22, min: 9.99, max: 9.99 },
  { spellings: ['AMC THEATRES 0432'], category: 'Entertainment', everyDays: 45, min: 14, max: 48 },
  // Home
  { spellings: ['THE HOME DEPOT #4407'], category: 'Home', everyDays: 33, min: 18, max: 240 },
  // Health
  { spellings: ['CVS/PHARMACY #08321'], category: 'Health', everyDays: 17, min: 7, max: 52 },
  { spellings: ['CITY FITNESS'], category: 'Health', dayOfMonth: 5, min: 49, max: 49 },
  // Utilities
  { spellings: ['COMCAST CABLE COMM'], category: 'Utilities', dayOfMonth: 9, min: 79.99, max: 79.99 },
  { spellings: ['CITY POWER & LIGHT'], category: 'Utilities', dayOfMonth: 18, min: 62, max: 148 },
  { spellings: ['VERIZON WIRELESS'], category: 'Utilities', dayOfMonth: 25, min: 85, max: 85 },
  // Pets
  { spellings: ['PETCO 1234'], category: 'Pets', everyDays: 28, min: 24, max: 88 },
];

// Money in and money moved, which the parser must leave out of the game.
const PAYCHECK = { description: 'ACME CORP PAYROLL', category: 'Income', dayOfMonth: 1, cents: 415000 };
const CARD_PAYMENT = { description: 'CHASE CREDIT CRD AUTOPAY', category: 'Credit Card Payment', dayOfMonth: 20 };

// Two refunds, each from a merchant that also has purchases, so they get netted.
const REFUNDS = [
  { description: 'AMAZON MKTPL*AB12CD', category: 'Shopping', daysAgo: 37, cents: 3499 },
  { description: 'TARGET 00012345', category: 'Shopping', daysAgo: 128, cents: 2500 },
];

const MONTHS_OF_HISTORY = 13;
const SEED = 20250101;

interface SampleRow {
  date: string;   // ISO day
  description: string;
  cents: number;  // signed, bank style: negative is money out
  category: string;
}

/** A small seeded generator (mulberry32). Returns numbers in [0, 1). */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The given day of each month in the window, newest first. */
function monthlyDays(dayOfMonth: number, start: string, end: string): string[] {
  const firstOfEndMonth = `${end.slice(0, 8)}01`;
  const days: string[] = [];
  for (let monthsBack = 0; monthsBack <= MONTHS_OF_HISTORY; monthsBack++) {
    const day = addDaysISO(addMonthsISO(firstOfEndMonth, -monthsBack), dayOfMonth - 1);
    if (day >= start && day <= end) days.push(day);
  }
  return days;
}

/** Days roughly `everyDays` apart, walking back from the end of the window. */
function scatteredDays(everyDays: number, start: string, end: string, random: () => number): string[] {
  const wobble = Math.max(1, Math.floor(everyDays / 4));
  const days: string[] = [];
  let day = addDaysISO(end, -Math.floor(random() * everyDays));
  while (day >= start) {
    days.push(day);
    const step = everyDays + Math.floor(random() * (2 * wobble + 1)) - wobble;
    day = addDaysISO(day, -Math.max(1, step));
  }
  return days;
}

function formatUSDate(iso: string): string {
  return `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;
}

function formatCents(cents: number): string {
  const whole = Math.floor(Math.abs(cents) / 100);
  const fraction = String(Math.abs(cents) % 100).padStart(2, '0');
  return `${cents < 0 ? '-' : ''}${whole}.${fraction}`;
}

function csvField(text: string): string {
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * CSV text for a made-up year of spending: `Date,Description,Amount,Category`,
 * bank style (spending negative), newest row first, no date after `today`.
 */
export function generateSampleCSV(today: Date = new Date()): string {
  const end = toISODay(today);
  const start = addDaysISO(addMonthsISO(end, -MONTHS_OF_HISTORY), 1);
  const rows: SampleRow[] = [];

  MERCHANTS.forEach((merchant, index) => {
    // One generator per merchant, so adding a merchant does not reshuffle the others.
    const random = seededRandom(SEED + index * 7919);
    const days =
      merchant.dayOfMonth !== undefined
        ? monthlyDays(merchant.dayOfMonth, start, end)
        : scatteredDays(merchant.everyDays ?? 30, start, end, random);

    for (const date of days) {
      const dollars = merchant.min + random() * (merchant.max - merchant.min);
      const description = merchant.spellings[Math.floor(random() * merchant.spellings.length)];
      rows.push({ date, description, cents: -Math.round(dollars * 100), category: merchant.category });
    }
  });

  for (const date of monthlyDays(PAYCHECK.dayOfMonth, start, end)) {
    rows.push({ date, description: PAYCHECK.description, cents: PAYCHECK.cents, category: PAYCHECK.category });
  }

  const paymentRandom = seededRandom(SEED - 1);
  for (const date of monthlyDays(CARD_PAYMENT.dayOfMonth, start, end)) {
    const cents = -Math.round((900 + paymentRandom() * 700) * 100);
    rows.push({ date, description: CARD_PAYMENT.description, cents, category: CARD_PAYMENT.category });
  }

  for (const refund of REFUNDS) {
    rows.push({
      date: addDaysISO(end, -refund.daysAgo),
      description: refund.description,
      cents: refund.cents,
      category: refund.category,
    });
  }

  // Newest first, as a bank export would be. The sort is stable, so rows on
  // the same day keep the order they were generated in.
  rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const lines = rows.map((row) =>
    [formatUSDate(row.date), csvField(row.description), formatCents(row.cents), csvField(row.category)].join(','),
  );
  return ['Date,Description,Amount,Category', ...lines].join('\n') + '\n';
}
