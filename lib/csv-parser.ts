// Reads a transaction CSV (YNAB, Monarch, Empower, old Mint, bank and card
// exports) and keeps only real spending.
//
// The work happens in two passes:
//   1. give every row a signed "spend" number, where positive means money out
//   2. classify every row: skip it (and count why), keep it as a purchase, or
//      keep it as a refund netted against a merchant that has purchases
//
// Nothing here touches the network or the DOM; `parseTransactionCSVText` is
// pure and synchronous.

import Papa from 'papaparse';
import { detectDateOrder, parseDateToISO } from './dates';
import { normalizeMerchant } from './merchant';
import { ImportSummary, Transaction } from './types';

export interface ParseResult {
  success: boolean;
  transactions: Transaction[];
  error?: string;
  summary?: ImportSummary;
  warnings?: string[];
}

type CsvRow = Record<string, unknown>;

interface ColumnMapping {
  date?: string;
  description?: string;
  amount?: string;
  outflow?: string;
  inflow?: string;
  type?: string;
  category?: string;
}

// ---------------------------------------------------------------------------
// Column mapping
// ---------------------------------------------------------------------------

// Accepted header names per field, in order of preference. Headers are trimmed
// and lower-cased before the comparison, and the match is exact.
const COLUMN_NAMES: Record<keyof ColumnMapping, readonly string[]> = {
  date: ['date', 'transaction date', 'trans date', 'trans. date', 'posted date', 'posting date', 'post date'],
  description: ['payee', 'merchant', 'name', 'description', 'memo description'],
  amount: ['amount', 'transaction amount', 'amt'],
  outflow: ['outflow', 'debit', 'debits', 'withdrawal', 'withdrawals', 'money out', 'paid out'],
  inflow: ['inflow', 'credit', 'credits', 'deposit', 'deposits', 'money in', 'paid in'],
  type: ['transaction type', 'type', 'credit debit indicator'],
  category: ['category', 'categories'],
};

function titleCase(name: string): string {
  return name.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function listNames(...fields: (keyof ColumnMapping)[]): string {
  return fields.flatMap((field) => COLUMN_NAMES[field]).map(titleCase).join(', ');
}

function detectColumnMapping(headers: string[]): ColumnMapping {
  // normalized header -> header as written (the first one wins when two normalize alike)
  const byNormalizedName = new Map<string, string>();
  for (const header of headers) {
    const normalized = header.trim().toLowerCase();
    if (!byNormalizedName.has(normalized)) byNormalizedName.set(normalized, header);
  }

  const mapping: ColumnMapping = {};
  for (const field of Object.keys(COLUMN_NAMES) as (keyof ColumnMapping)[]) {
    for (const name of COLUMN_NAMES[field]) {
      const header = byNormalizedName.get(name);
      if (header !== undefined) {
        mapping[field] = header;
        break;
      }
    }
  }
  return mapping;
}

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------

const MINUS_SIGNS = /[-\u2212]/; // hyphen-minus and the Unicode minus sign

/**
 * Turns an amount as written in a file into a number.
 *
 * Numbers pass through. In a string, parentheses, a leading or trailing minus,
 * or a Unicode minus mean negative; currency symbols and spaces are ignored.
 * "1,234.56" and "1.234,56" both work: with both separators present, the one
 * that appears last is the decimal mark. A lone comma is a decimal mark only
 * when one or two digits follow it at the end ("4,50"); a lone period is a
 * decimal mark unless there are several ("1.234.567"). Anything unreadable is 0.
 */
export function parseAmount(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;

  const text = value.trim();
  const firstDigit = text.search(/\d/);
  if (firstDigit === -1) return 0;
  let lastDigit = text.length - 1;
  while (!/\d/.test(text[lastDigit])) lastDigit--;

  const before = text.slice(0, firstDigit);
  const after = text.slice(lastDigit + 1);
  const negative =
    MINUS_SIGNS.test(before) || MINUS_SIGNS.test(after) || (before.includes('(') && after.includes(')'));

  let digits = text.replace(/[^\d.,]/g, '');
  const lastComma = digits.lastIndexOf(',');
  const lastPeriod = digits.lastIndexOf('.');

  if (lastComma !== -1 && lastPeriod !== -1) {
    // Both present: whichever comes last is the decimal mark.
    const decimalAt = Math.max(lastComma, lastPeriod);
    digits = `${digits.slice(0, decimalAt).replace(/[.,]/g, '')}.${digits.slice(decimalAt + 1)}`;
  } else if (lastComma !== -1) {
    if (/,\d{1,2}$/.test(digits)) {
      digits = `${digits.slice(0, lastComma).replace(/,/g, '')}.${digits.slice(lastComma + 1)}`;
    } else {
      digits = digits.replace(/,/g, '');
    }
  } else if (lastPeriod !== -1 && digits.indexOf('.') !== lastPeriod) {
    // Several periods: they separate thousands.
    digits = digits.replace(/\./g, '');
  }

  const parsed = Number.parseFloat(digits);
  if (!Number.isFinite(parsed)) return 0;
  return negative ? -parsed : parsed;
}

// ---------------------------------------------------------------------------
// Pass 1: a signed spend number per row
// ---------------------------------------------------------------------------

const DEBIT_CREDIT_WORDS = new Set(['debit', 'credit', 'dr', 'cr']);

function cell(row: CsvRow, column: string | undefined): string {
  if (column === undefined) return '';
  const value = row[column];
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  return '';
}

/** True when the type column is a debit/credit flag (old Mint): at least 90% of its non-empty values say so. */
function isDebitCreditColumn(typeValues: string[]): boolean {
  const filled = typeValues.filter((value) => value !== '');
  if (filled.length === 0) return false;
  const flagged = filled.filter((value) => DEBIT_CREDIT_WORDS.has(value)).length;
  return flagged / filled.length >= 0.9;
}

/**
 * Decides, once for the whole file, whether a single Amount column writes
 * spending as positive (+1) or negative (-1), from its non-zero rows.
 * No negatives at all, or more positives than negatives: spending is positive
 * (card statement style). Negatives at least as common as positives: spending
 * is negative (bank, Monarch, Empower style).
 */
function detectAmountSign(amounts: number[]): 1 | -1 {
  let positives = 0;
  let negatives = 0;
  for (const amount of amounts) {
    if (amount > 0) positives++;
    else if (amount < 0) negatives++;
  }
  if (negatives === 0) return 1;
  return negatives >= positives ? -1 : 1;
}

function computeSpend(rows: CsvRow[], mapping: ColumnMapping, typeValues: string[], typeIsDebitCredit: boolean): number[] {
  const { outflow: outflowColumn, inflow: inflowColumn, amount: amountColumn } = mapping;

  if (outflowColumn !== undefined) {
    // Separate columns (YNAB, debit/credit bank exports). The inflow column is optional.
    return rows.map((row) => {
      const outflow = Math.abs(parseAmount(row[outflowColumn]));
      const inflow = inflowColumn !== undefined ? Math.abs(parseAmount(row[inflowColumn])) : 0;
      return outflow - inflow;
    });
  }

  const amounts = rows.map((row) => (amountColumn !== undefined ? parseAmount(row[amountColumn]) : 0));
  const sign = detectAmountSign(amounts);
  return amounts.map((amount, index) => {
    if (typeIsDebitCredit) {
      const type = typeValues[index];
      if (type === 'debit' || type === 'dr') return Math.abs(amount);
      if (type === 'credit' || type === 'cr') return -Math.abs(amount);
      // A stray value in a debit/credit column: fall back to the file's sign convention.
    }
    return amount === 0 ? 0 : sign * amount;
  });
}

// ---------------------------------------------------------------------------
// Pass 2: classify each row
// ---------------------------------------------------------------------------

// Always a transfer, whichever way the money went. Whole words and phrases
// only, so "transfer" does not match "TRANSFERWISE".
const TRANSFER_PHRASES = new RegExp(
  '\\b(?:' +
    [
      'transfer',
      'payment thank you',
      'payment - thank you',
      'payment received',
      'credit card payment',
      'cc payment',
      'crcardpmt',
      'payment to \\w+ card',
      'starting balance',
    ].join('|') +
    ')\\b',
);
// Ways of paying, used by card payments and ordinary bills alike: "CHASE
// CREDIT CRD AUTOPAY" pays off a card, "VERIZON WIRELESS AUTOPAY" is a phone
// bill. Whole words only, so "auto pay" does not match "AUTO PAYMENT" (a car
// loan) and "epayment" does not match "PREPAYMENT" or "REPAYMENT".
const PAYMENT_METHODS = 'auto[- ]?pay|online (?:payment|pymt|pmt)|e[- ]?pay(?:ment)?';
const PAYMENT_METHOD = new RegExp(`\\b(?:${PAYMENT_METHODS})\\b`);
const PAYMENT_METHOD_ALL = new RegExp(`\\b(?:${PAYMENT_METHODS})\\b`, 'g');
// A card, or a company best known for issuing them.
const CARD_WORDS =
  /\b(?:card|crd|visa|mastercard|amex|american express|discover|capital one|chase|citi|citibank|citicards?|barclays?|barclaycard|synchrony|bank of america|bofa|wells fargo|usaa|us bank)\b/;
// The same companies also lend: "CHASE AUTO LOAN AUTOPAY" is spending.
const LOAN_WORDS = /\b(?:mortgage|mtg|loan|lease|auto finance)\b/;
// What is left of a description that names no one: "ONLINE PAYMENT REF 88213".
const PAYMENT_FILLER =
  /\b(?:payment|pymt|pmt|thank|you|ref|id|web|ppd|des|to|from|mobile|online|automatic|ach|debit|conf|confirmation)\b|[^a-z]/g;
// Money coming in that calls itself pay, a deposit or a payout is income, even
// when the payer shares a name with a store: an Amazon employee's
// "AMAZON.COM SVCS PAYROLL" cleans up to the merchant "Amazon" and would
// otherwise be netted against their Amazon shopping as a refund.
const INCOME_WORDS =
  /\b(?:payroll|paycheck|salary|wages|direct dep(?:osit)?|dir dep|deposit|payout|cashout|cash out|xfer|dividends?|interest)\b/;
const TRANSFER_CATEGORIES = new Set([
  'transfer',
  'transfers',
  'internal transfer',
  'credit card payment',
  'credit card payments',
]);
const TRANSFER_TYPES = new Set(['transfer', 'internal transfer']);
const INCOME_CATEGORY_PREFIXES = ['income', 'inflow'];
const INCOME_CATEGORIES = new Set(['paycheck', 'paychecks', 'salary', 'wages', 'interest', 'dividends', 'ready to assign']);

/** Lower case with runs of whitespace collapsed, for matching phrases. */
function searchable(description: string): string {
  return description.toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Whether a row that says "autopay", "online payment" or "epay" is a payment
 * to a credit card. A bill paid that way is spending, so this is true only
 * when the money came in (the payment arriving on a card statement), when the
 * description names a card or a card issuer, or when it names no one at all.
 */
function isCardPayment(text: string, amount: number): boolean {
  if (!PAYMENT_METHOD.test(text)) return false;
  if (amount < 0) return true;
  if (CARD_WORDS.test(text)) return !LOAN_WORDS.test(text);
  return text.replace(PAYMENT_METHOD_ALL, ' ').replace(PAYMENT_FILLER, '') === '';
}

function isTransfer(
  description: string,
  amount: number,
  category: string,
  type: string,
  typeIsDebitCredit: boolean,
): boolean {
  const text = searchable(description);
  if (TRANSFER_PHRASES.test(text) || isCardPayment(text, amount)) return true;
  if (TRANSFER_CATEGORIES.has(category)) return true;
  return !typeIsDebitCredit && TRANSFER_TYPES.has(type);
}

function isIncome(category: string, type: string): boolean {
  if (INCOME_CATEGORY_PREFIXES.some((prefix) => category.startsWith(prefix))) return true;
  if (INCOME_CATEGORIES.has(category)) return true;
  return type === 'income';
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function describeSkipped(summary: ImportSummary): string {
  const { income, transfer, zero, badDate, noDescription } = summary.skipped;
  const parts: string[] = [];
  if (income > 0) parts.push(`${income} income or deposits`);
  if (transfer > 0) parts.push(`${transfer} transfers and payments`);
  if (badDate > 0) parts.push(plural(badDate, 'unreadable date', 'unreadable dates'));
  if (zero > 0) parts.push(plural(zero, 'zero amount', 'zero amounts'));
  if (noDescription > 0) parts.push(`${noDescription} with no description`);
  return parts.join(', ');
}

function fail(error: string, extra: Pick<ParseResult, 'summary' | 'warnings'> = {}): ParseResult {
  return { success: false, transactions: [], error, ...extra };
}

function parseRows(rows: CsvRow[], mapping: ColumnMapping): ParseResult {
  const typeValues = rows.map((row) => cell(row, mapping.type).toLowerCase());
  const typeIsDebitCredit = isDebitCreditColumn(typeValues);
  const spend = computeSpend(rows, mapping, typeValues, typeIsDebitCredit);
  const dateOrder = detectDateOrder(rows.map((row) => cell(row, mapping.date)));

  const summary: ImportSummary = {
    totalRows: rows.length,
    kept: 0,
    refundsNetted: 0,
    skipped: { income: 0, transfer: 0, zero: 0, badDate: 0, noDescription: 0 },
  };

  // Rows that are spending or a possible refund, in file order. Whether a
  // negative row is a refund depends on purchases anywhere in the file, so
  // refunds are settled after every row has been looked at.
  const candidates: Transaction[] = [];
  const merchantsWithPurchases = new Set<string>();

  rows.forEach((row, index) => {
    const description = cell(row, mapping.description);
    if (!description) {
      summary.skipped.noDescription++;
      return;
    }
    const date = parseDateToISO(cell(row, mapping.date), dateOrder);
    if (date === null) {
      summary.skipped.badDate++;
      return;
    }
    const amount = spend[index];
    if (amount === 0) {
      summary.skipped.zero++;
      return;
    }

    const category = cell(row, mapping.category);
    const categoryKey = category.toLowerCase();
    const type = typeValues[index];
    if (isTransfer(description, amount, categoryKey, type, typeIsDebitCredit)) {
      summary.skipped.transfer++;
      return;
    }
    if (isIncome(categoryKey, type)) {
      summary.skipped.income++;
      return;
    }

    if (amount < 0 && INCOME_WORDS.test(searchable(description))) {
      summary.skipped.income++;
      return;
    }

    const merchant = normalizeMerchant(description) || description;
    const transaction: Transaction = { date, description, merchant, amount };
    if (category) transaction.category = category;
    if (amount > 0) merchantsWithPurchases.add(merchant);
    candidates.push(transaction);
  });

  const transactions = candidates.filter((transaction) => {
    if (transaction.amount > 0) {
      summary.kept++;
      return true;
    }
    if (merchantsWithPurchases.has(transaction.merchant)) {
      summary.refundsNetted++;
      return true;
    }
    // Money in from somewhere we never spent: a paycheck or a deposit, not a refund.
    summary.skipped.income++;
    return false;
  });

  const warnings: string[] = [];
  const { badDate } = summary.skipped;
  if (badDate > summary.totalRows * 0.05) {
    warnings.push(
      badDate === 1
        ? "1 row had a date we couldn't read and was skipped."
        : `${badDate} rows had dates we couldn't read and were skipped.`,
    );
  }

  if (summary.kept === 0) {
    const skipped = describeSkipped(summary);
    const counts = `Read ${plural(summary.totalRows, 'row', 'rows')}${skipped ? `: ${skipped}` : ''}.`;
    return fail(`No spending found in this file. ${counts}`, { summary, warnings });
  }

  return { success: true, transactions, summary, warnings };
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

/**
 * Parse the text of a transaction CSV. Pure and synchronous; never throws.
 */
export function parseTransactionCSVText(text: string): ParseResult {
  try {
    const withoutBOM = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    const parsed = Papa.parse<CsvRow>(withoutBOM, { header: true, skipEmptyLines: 'greedy' });
    const rows = parsed.data ?? [];
    if (rows.length === 0) return fail('CSV file is empty');

    const mapping = detectColumnMapping(parsed.meta.fields ?? []);
    if (!mapping.date) {
      return fail(`Could not find a date column (expected one of: ${listNames('date')})`);
    }
    if (!mapping.description) {
      return fail(`Could not find a description column (expected one of: ${listNames('description')})`);
    }
    if (!mapping.amount && !mapping.outflow) {
      return fail(`Could not find an amount column (expected one of: ${listNames('amount', 'outflow')})`);
    }

    return parseRows(rows, mapping);
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Unknown error parsing CSV');
  }
}

/**
 * Parse a transaction CSV file chosen by the user. Never rejects.
 */
export async function parseTransactionCSV(file: File): Promise<ParseResult> {
  try {
    return parseTransactionCSVText(await file.text());
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Unknown error reading the file');
  }
}
