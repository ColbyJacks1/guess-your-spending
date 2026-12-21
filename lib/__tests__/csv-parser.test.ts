import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aggregateTransactions } from '@/lib/aggregator';
import { parseAmount, parseTransactionCSV, parseTransactionCSVText, ParseResult } from '@/lib/csv-parser';
import type { ImportSummary, SpendingCategory } from '@/lib/types';

function readFixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
}

function parseFixture(name: string): ParseResult {
  return parseTransactionCSVText(readFixture(name));
}

function summaryOf(result: ParseResult): ImportSummary {
  if (!result.summary) throw new Error('expected a summary');
  return result.summary;
}

/** Net amount and purchase count per cleaned merchant name. */
function retailers(result: ParseResult): Record<string, SpendingCategory> {
  const groups = aggregateTransactions(result.transactions, { mode: 'retailer' });
  return Object.fromEntries(groups.map((group) => [group.name, group]));
}

function descriptions(result: ParseResult): string[] {
  return result.transactions.map((t) => t.description);
}

/** Every row read is either kept, netted or counted under one skip reason. */
function expectRowsToAddUp(summary: ImportSummary): void {
  const { income, transfer, zero, badDate, noDescription } = summary.skipped;
  expect(summary.kept + summary.refundsNetted + income + transfer + zero + badDate + noDescription).toBe(
    summary.totalRows,
  );
}

const NO_SKIPS = { income: 0, transfer: 0, zero: 0, badDate: 0, noDescription: 0 };

describe('parseAmount', () => {
  it.each([
    ['$1,234.56', 1234.56],
    ['1.234,50', 1234.5],
    ['(4.50)', -4.5],
    ['-$4.50', -4.5],
    ['4.50-', -4.5],
    ['\u221212.00', -12], // Unicode minus
    ['4,50', 4.5],
    ['1,234', 1234],
    ['\u20ac 12,00', 12], // "€ 12,00"
    ['', 0],
    ['abc', 0],
  ])('reads %j as %d', (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });

  it('passes numbers through', () => {
    expect(parseAmount(7)).toBe(7);
    expect(parseAmount(-3.25)).toBe(-3.25);
  });

  it.each([
    ['($1,234.56)', -1234.56],
    ['$ -4.50', -4.5],
    ['1,234,567.89', 1234567.89],
    ['1.234.567,89', 1234567.89],
    ['1.234.567', 1234567],
    ['1,234,567', 1234567],
    ['12.5', 12.5],
    ['.75', 0.75],
    ['  42  ', 42],
    ['USD 19.99', 19.99],
    ['0.00', 0],
  ])('also reads %j as %d', (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });

  it('returns 0 for anything that is not a number or a string', () => {
    expect(parseAmount(undefined)).toBe(0);
    expect(parseAmount(null)).toBe(0);
    expect(parseAmount(Number.NaN)).toBe(0);
    expect(parseAmount({})).toBe(0);
  });
});

describe('fixture: ynab-register.csv (Outflow / Inflow with $)', () => {
  const result = parseFixture('ynab-register.csv');
  const summary = summaryOf(result);

  it('nets the $80 Amazon purchase and the $20 refund to $60, counted as one purchase', () => {
    expect(result.success).toBe(true);
    expect(retailers(result).Amazon).toEqual({ name: 'Amazon', amount: 60, transactionCount: 1 });
    expect(summary.refundsNetted).toBe(1);
  });

  it('skips the "Ready to Assign" paycheck as income', () => {
    expect(descriptions(result)).not.toContain('Acme Corp');
    expect(summary.skipped.income).toBe(1);
  });

  it('skips "Transfer : Savings" and the starting balance as transfers', () => {
    expect(descriptions(result)).not.toContain('Transfer : Savings');
    expect(descriptions(result)).not.toContain('Starting Balance');
    expect(summary.skipped.transfer).toBe(2);
  });

  it('keeps the rest, reading "$1,054.20" correctly', () => {
    expect(summary).toEqual({
      totalRows: 7,
      kept: 3,
      refundsNetted: 1,
      skipped: { ...NO_SKIPS, income: 1, transfer: 2 },
    });
    expect(retailers(result)['Whole Foods'].amount).toBe(1054.2);
    expect(result.transactions[0]).toEqual({
      date: '2025-01-05',
      description: 'Amazon',
      merchant: 'Amazon',
      amount: 80,
      category: 'Shopping',
    });
    expectRowsToAddUp(summary);
  });
});

describe('fixture: bank-signed.csv (one Amount column, spending negative)', () => {
  const result = parseFixture('bank-signed.csv');
  const summary = summaryOf(result);

  it('drops the paycheck and the other deposit', () => {
    expect(descriptions(result)).not.toContain('ACME CORP PAYROLL DIRECT DEP');
    expect(descriptions(result)).not.toContain('VENMO CASHOUT');
    expect(summary.skipped.income).toBe(2);
  });

  it('drops the card autopay', () => {
    expect(descriptions(result)).not.toContain('CHASE CREDIT CRD AUTOPAY');
    expect(summary.skipped.transfer).toBe(1);
  });

  it('groups the three Amazon spellings as one retailer and nets the refund', () => {
    const amazonRows = result.transactions.filter((t) => t.merchant === 'Amazon');
    expect(amazonRows.map((t) => t.description)).toEqual([
      'AMAZON MKTPL*AB12CD',
      'Amazon.com*XY99',
      'AMZN Mktp US*ZZ11',
      'AMAZON MKTPL*RT77',
    ]);
    expect(amazonRows.map((t) => t.amount)).toEqual([45.1, 30, 24.9, -20]);
    expect(retailers(result).Amazon).toEqual({ name: 'Amazon', amount: 80, transactionCount: 3 });
    expect(summary.refundsNetted).toBe(1);
  });

  it('keeps spending as positive amounts, including a bill with "payment" in its name', () => {
    expect(result.transactions.filter((t) => t.amount > 0)).toHaveLength(6);
    expect(retailers(result)['Geico Payment'].amount).toBe(120);
    expect(summary).toEqual({
      totalRows: 10,
      kept: 6,
      refundsNetted: 1,
      skipped: { ...NO_SKIPS, income: 2, transfer: 1 },
    });
    expectRowsToAddUp(summary);
  });

  it('has no category on any row', () => {
    expect(result.transactions.every((t) => t.category === undefined)).toBe(true);
  });
});

describe('fixture: card-positive.csv (charges positive)', () => {
  const result = parseFixture('card-positive.csv');
  const summary = summaryOf(result);

  it('drops PAYMENT THANK YOU', () => {
    expect(descriptions(result)).not.toContain('PAYMENT THANK YOU');
    expect(summary.skipped.transfer).toBe(1);
  });

  it('keeps the charges as spending', () => {
    expect(summary.kept).toBe(4);
    expect(retailers(result).Chipotle.amount).toBe(13.85);
    expect(retailers(result).Netflix.amount).toBe(15.49);
    expect(retailers(result)['Local Coffee Shop'].amount).toBe(4.5);
  });

  it('nets the Target refund', () => {
    expect(summary.refundsNetted).toBe(1);
    expect(retailers(result).Target).toEqual({ name: 'Target', amount: 50, transactionCount: 1 });
  });

  it('reads the transaction date, not the posted date', () => {
    expect(result.transactions[0].date).toBe('2025-02-01');
    expectRowsToAddUp(summary);
  });
});

describe('fixture: mint.csv (positive Amount plus Transaction Type)', () => {
  const result = parseFixture('mint.csv');
  const summary = summaryOf(result);

  it('does not count credit rows as spending', () => {
    expect(descriptions(result)).not.toContain('Acme Corp');
    expect(descriptions(result)).not.toContain('Old Friend');
    expect(result.transactions.filter((t) => t.amount > 0).map((t) => t.description)).toEqual([
      'Amazon',
      'Costco',
      "Trader Joe's",
      'Starbucks',
    ]);
  });

  it('nets a credit from a merchant with purchases as a refund', () => {
    expect(retailers(result).Amazon).toEqual({ name: 'Amazon', amount: 40, transactionCount: 1 });
    expect(summary.refundsNetted).toBe(1);
  });

  it('skips the Income category even when the merchant has purchases', () => {
    // Without the category rule the $25 Costco credit would be netted as a refund.
    expect(retailers(result).Costco).toEqual({ name: 'Costco', amount: 120, transactionCount: 1 });
    expect(summary).toEqual({
      totalRows: 8,
      kept: 4,
      refundsNetted: 1,
      skipped: { ...NO_SKIPS, income: 3 },
    });
    expectRowsToAddUp(summary);
  });
});

describe('fixture: monarch.csv', () => {
  const result = parseFixture('monarch.csv');
  const summary = summaryOf(result);

  it('skips the Paychecks, Transfer and Credit Card Payment categories', () => {
    const categories = result.transactions.map((t) => t.category);
    expect(categories).not.toContain('Paychecks');
    expect(categories).not.toContain('Transfer');
    expect(categories).not.toContain('Credit Card Payment');
    expect(summary).toEqual({
      totalRows: 8,
      kept: 4,
      refundsNetted: 0,
      skipped: { ...NO_SKIPS, income: 1, transfer: 3 },
    });
    expectRowsToAddUp(summary);
  });

  it('uses the Merchant column as the description', () => {
    expect(descriptions(result)).toEqual(['Whole Foods', 'Blue Bottle Coffee', 'Uber', 'Whole Foods']);
    expect(retailers(result)['Whole Foods']).toEqual({ name: 'Whole Foods', amount: 124, transactionCount: 2 });
  });

  it('turns negative amounts into positive spending and keeps the category', () => {
    expect(result.transactions[1]).toEqual({
      date: '2025-01-10',
      description: 'Blue Bottle Coffee',
      merchant: 'Blue Bottle Coffee',
      amount: 5.5,
      category: 'Coffee Shops',
    });
  });
});

describe('fixture: empower.csv (same behaviour as bank-signed)', () => {
  const result = parseFixture('empower.csv');
  const summary = summaryOf(result);

  it('drops the paycheck and the card autopay', () => {
    expect(descriptions(result)).not.toContain('ACME CORP PAYROLL');
    expect(descriptions(result)).not.toContain('CHASE CREDIT CRD AUTOPAY');
    expect(summary.skipped).toEqual({ ...NO_SKIPS, income: 1, transfer: 1 });
  });

  it('groups the three Amazon spellings and nets the refund', () => {
    expect(retailers(result).Amazon).toEqual({ name: 'Amazon', amount: 80, transactionCount: 3 });
    expect(summary.refundsNetted).toBe(1);
    expect(summary.kept).toBe(5);
    expectRowsToAddUp(summary);
  });

  it('keeps the category for category mode', () => {
    const groups = aggregateTransactions(result.transactions, { mode: 'category' });
    expect(groups).toEqual([
      { name: 'Groceries', amount: 200.4, transactionCount: 2 },
      { name: 'General Merchandise', amount: 80, transactionCount: 3 },
    ]);
  });
});

describe('fixture: debit-credit.csv (Debit and Credit columns)', () => {
  const result = parseFixture('debit-credit.csv');
  const summary = summaryOf(result);

  it('keeps the debits', () => {
    expect(result.transactions.filter((t) => t.amount > 0).map((t) => [t.merchant, t.amount])).toEqual([
      ['Costco', 142.33],
      ['Starbucks', 6.75],
      ['Home Depot', 89.9],
    ]);
  });

  it('treats a credit as a refund when the merchant has purchases, otherwise as income', () => {
    expect(retailers(result).Costco).toEqual({ name: 'Costco', amount: 110, transactionCount: 1 });
    expect(descriptions(result)).not.toContain('DIRECT DEPOSIT ACME CORP');
    expect(descriptions(result)).not.toContain('MOBILE CHECK DEPOSIT');
    expect(summary).toEqual({
      totalRows: 6,
      kept: 3,
      refundsNetted: 1,
      skipped: { ...NO_SKIPS, income: 2 },
    });
    expectRowsToAddUp(summary);
  });
});

describe('fixture: outflow-only.csv (no Inflow, no Category)', () => {
  const result = parseFixture('outflow-only.csv');

  it('keeps every row', () => {
    expect(result.success).toBe(true);
    expect(summaryOf(result)).toEqual({ totalRows: 5, kept: 5, refundsNetted: 0, skipped: NO_SKIPS });
    expect(result.transactions.map((t) => t.amount)).toEqual([12.5, 49, 180.25, 9.75, 23.1]);
    expect(result.transactions.every((t) => t.category === undefined)).toBe(true);
    expect(result.warnings).toEqual([]);
  });
});

describe('fixture: uk-dates.csv (day first)', () => {
  const result = parseFixture('uk-dates.csv');

  it('reads 13/01/2025 and 05/02/2025 day first', () => {
    expect(result.transactions.map((t) => t.date)).toEqual(['2025-01-13', '2025-02-05', '2025-02-28', '2025-03-03']);
    expect(summaryOf(result).kept).toBe(4);
    expect(summaryOf(result).skipped.badDate).toBe(0);
  });
});

describe('fixture: bad-dates.csv (2 unreadable dates in 10 rows)', () => {
  const result = parseFixture('bad-dates.csv');
  const summary = summaryOf(result);

  it('keeps 8 rows and counts 2 bad dates', () => {
    expect(result.success).toBe(true);
    expect(summary.kept).toBe(8);
    expect(result.transactions).toHaveLength(8);
    expect(summary.skipped.badDate).toBe(2);
    expectRowsToAddUp(summary);
  });

  it('warns about the skipped rows', () => {
    expect(result.warnings).toEqual(["2 rows had dates we couldn't read and were skipped."]);
  });
});

describe('the shipped template, public/example-transactions.csv', () => {
  const text = readFileSync(new URL('../../public/example-transactions.csv', import.meta.url), 'utf8');
  const result = parseTransactionCSVText(text);

  it('keeps all 20 rows', () => {
    expect(result.success).toBe(true);
    expect(summaryOf(result)).toEqual({ totalRows: 20, kept: 20, refundsNetted: 0, skipped: NO_SKIPS });
    expect(result.transactions).toHaveLength(20);
    expect(result.warnings).toEqual([]);
  });

  it('totals Amazon at 226.19', () => {
    expect(retailers(result).Amazon).toEqual({ name: 'Amazon', amount: 226.19, transactionCount: 2 });
  });

  it('keeps ISO dates and categories as written', () => {
    expect(result.transactions[0]).toEqual({
      date: '2025-01-05',
      description: 'Amazon',
      merchant: 'Amazon',
      amount: 127.43,
      category: 'Shopping',
    });
    expect(result.transactions[19].date).toBe('2025-03-01');
  });
});

describe('column mapping', () => {
  it('matches headers whatever their case and surrounding spaces', () => {
    const result = parseTransactionCSVText(' POSTING DATE ,  Name , AMT \n2025-01-05,Corner Bakery,12.50\n');
    expect(result.success).toBe(true);
    expect(result.transactions).toEqual([
      { date: '2025-01-05', description: 'Corner Bakery', merchant: 'Corner Bakery', amount: 12.5 },
    ]);
  });

  it('prefers Payee over Description, and Date over Posted Date', () => {
    const result = parseTransactionCSVText(
      'Posted Date,Date,Description,Payee,Amount\n2025-01-09,2025-01-05,CARD PURCHASE 123,Corner Bakery,12.50\n',
    );
    expect(result.transactions[0].description).toBe('Corner Bakery');
    expect(result.transactions[0].date).toBe('2025-01-05');
  });

  it('accepts the other outflow and inflow names', () => {
    const result = parseTransactionCSVText(
      'Date,Description,Paid Out,Paid In\n2025-01-05,Corner Bakery,12.50,\n2025-01-06,Corner Bakery,,2.50\n',
    );
    expect(result.transactions.map((t) => t.amount)).toEqual([12.5, -2.5]);
    expect(summaryOf(result).refundsNetted).toBe(1);
  });

  it('strips a leading byte order mark', () => {
    const result = parseTransactionCSVText('\uFEFFDate,Description,Amount\n2025-01-05,Corner Bakery,12.50\n');
    expect(result.success).toBe(true);
    expect(result.transactions).toHaveLength(1);
  });

  it('ignores blank and whitespace-only lines', () => {
    const result = parseTransactionCSVText(
      'Date,Description,Amount\n\n2025-01-05,Corner Bakery,12.50\n , , \n\n2025-01-06,City Fitness,49.00\n\n',
    );
    expect(summaryOf(result).totalRows).toBe(2);
    expect(summaryOf(result).kept).toBe(2);
  });

  it('handles Windows line endings and quoted fields with commas', () => {
    const result = parseTransactionCSVText(
      'Date,Description,Amount\r\n2025-01-05,"Smith, Jones & Co","1,250.00"\r\n',
    );
    expect(result.transactions).toEqual([
      { date: '2025-01-05', description: 'Smith, Jones & Co', merchant: 'Smith, Jones & Co', amount: 1250 },
    ]);
  });

  it('says which column is missing and which names it accepts', () => {
    const noDate = parseTransactionCSVText('When,Description,Amount\n2025-01-05,Corner Bakery,12.50\n');
    expect(noDate.success).toBe(false);
    expect(noDate.transactions).toEqual([]);
    expect(noDate.error).toBe(
      'Could not find a date column (expected one of: Date, Transaction Date, Trans Date, Trans. Date, Posted Date, Posting Date, Post Date)',
    );

    const noDescription = parseTransactionCSVText('Date,Details,Amount\n2025-01-05,Corner Bakery,12.50\n');
    expect(noDescription.success).toBe(false);
    expect(noDescription.error).toBe(
      'Could not find a description column (expected one of: Payee, Merchant, Name, Description, Memo Description)',
    );

    const noAmount = parseTransactionCSVText('Date,Description,Value\n2025-01-05,Corner Bakery,12.50\n');
    expect(noAmount.success).toBe(false);
    expect(noAmount.error).toBe(
      'Could not find an amount column (expected one of: Amount, Transaction Amount, Amt, Outflow, Debit, Debits, Withdrawal, Withdrawals, Money Out, Paid Out)',
    );
  });

  it('an Inflow column alone is not an amount', () => {
    const result = parseTransactionCSVText('Date,Description,Credit\n2025-01-05,Corner Bakery,12.50\n');
    expect(result.success).toBe(false);
    expect(result.error).toContain('Could not find an amount column');
  });

  it('reports an empty file', () => {
    expect(parseTransactionCSVText('')).toEqual({ success: false, transactions: [], error: 'CSV file is empty' });
    expect(parseTransactionCSVText('Date,Description,Amount\n').error).toBe('CSV file is empty');
  });
});

describe('sign convention for a single Amount column', () => {
  const header = 'Date,Description,Amount\n';

  it('with no negatives at all, every amount is spending', () => {
    const result = parseTransactionCSVText(`${header}2025-01-05,Corner Bakery,12.50\n2025-01-06,City Fitness,49\n`);
    expect(result.transactions.map((t) => t.amount)).toEqual([12.5, 49]);
  });

  it('with negatives at least as common as positives, negatives are spending', () => {
    const result = parseTransactionCSVText(
      `${header}2025-01-05,Corner Bakery,-12.50\n2025-01-06,Corner Bakery,2.50\n`,
    );
    expect(result.transactions.map((t) => t.amount)).toEqual([12.5, -2.5]);
    expect(summaryOf(result)).toMatchObject({ kept: 1, refundsNetted: 1 });
  });

  it('with positives more common, positives are spending', () => {
    const result = parseTransactionCSVText(
      `${header}2025-01-05,Corner Bakery,12.50\n2025-01-06,City Fitness,49\n2025-01-07,Corner Bakery,-2.50\n`,
    );
    expect(result.transactions.map((t) => t.amount)).toEqual([12.5, 49, -2.5]);
  });

  it('decides from the non-zero rows only', () => {
    // Two zero rows must not tip the balance: one negative against one positive is still bank style.
    const result = parseTransactionCSVText(
      `${header}2025-01-04,Pending Hold,0.00\n2025-01-04,Pending Hold,0\n2025-01-05,Corner Bakery,-12.50\n2025-01-06,Corner Bakery,2.50\n`,
    );
    expect(result.transactions.map((t) => t.amount)).toEqual([12.5, -2.5]);
    expect(summaryOf(result).skipped.zero).toBe(2);
  });

  it('decides once for the whole file, before any row is skipped', () => {
    // The three payments are skipped as transfers, but they still show that negative means money out here.
    const result = parseTransactionCSVText(
      `${header}2025-01-03,ONLINE PAYMENT TO CARD,-300\n2025-01-04,ONLINE PAYMENT TO CARD,-300\n` +
        `2025-01-05,Corner Bakery,-12.50\n2025-01-06,ACME CORP PAYROLL,3200\n2025-01-07,ACME CORP PAYROLL,3200\n`,
    );
    expect(result.transactions).toEqual([
      { date: '2025-01-05', description: 'Corner Bakery', merchant: 'Corner Bakery', amount: 12.5 },
    ]);
    expect(summaryOf(result).skipped).toEqual({ ...NO_SKIPS, income: 2, transfer: 2 });
  });
});

describe('type column', () => {
  it('uses debit/credit flags when at least 90% of the values are flags', () => {
    const rows = Array.from({ length: 9 }, (_, i) => `2025-01-${String(i + 1).padStart(2, '0')},Corner Bakery,5.00,DR`);
    const text = ['Date,Description,Amount,Type', ...rows, '2025-01-20,Corner Bakery,1.00,CR', ''].join('\n');
    const result = parseTransactionCSVText(text);
    expect(summaryOf(result)).toMatchObject({ kept: 9, refundsNetted: 1 });
    expect(result.transactions[9].amount).toBe(-1);
  });

  it('reads the flag whatever the sign of the amount', () => {
    const result = parseTransactionCSVText(
      'Date,Description,Amount,Credit Debit Indicator\n2025-01-05,Corner Bakery,-12.50,Debit\n2025-01-06,Corner Bakery,-2.50,Credit\n',
    );
    expect(result.transactions.map((t) => t.amount)).toEqual([12.5, -2.5]);
  });

  it('falls back to the sign of the amount when the column is not debit/credit flags', () => {
    const result = parseTransactionCSVText(
      'Date,Description,Amount,Type\n' +
        '2025-01-05,Corner Bakery,-12.50,Card\n' +
        '2025-01-06,City Fitness,-49.00,Direct Debit\n' +
        '2025-01-07,Savings Pot,-200.00,Transfer\n' +
        '2025-01-08,Acme Corp,3200.00,Income\n' +
        '2025-01-09,Corner Bakery,-4.00,Income\n',
    );
    expect(result.transactions.map((t) => [t.description, t.amount])).toEqual([
      ['Corner Bakery', 12.5],
      ['City Fitness', 49],
    ]);
    expect(summaryOf(result).skipped).toEqual({ ...NO_SKIPS, income: 2, transfer: 1 });
  });
});

describe('what counts as spending', () => {
  const header = 'Date,Description,Amount,Category\n';

  it.each([
    'Transfer to Savings',
    'ONLINE TRANSFER REF 1234',
    'PAYMENT THANK YOU',
    'Payment - Thank You',
    'PAYMENT   THANK YOU-MOBILE',
    'PAYMENT RECEIVED',
    'CARD AUTOPAY 0042',
    'AUTO PAY CARD',
    'ONLINE PAYMENT 5521',
    'CREDIT CARD PAYMENT',
    'CC PAYMENT',
    'EPAYMENT CARD',
    'Starting Balance',
  ])('skips %j as a transfer, whichever way the money went', (description) => {
    for (const amount of ['-25.00', '25.00']) {
      const result = parseTransactionCSVText(
        `${header}2025-01-05,Corner Bakery,-12.50,Dining\n2025-01-06,Corner Bakery,-3.50,Dining\n2025-01-07,${description},${amount},\n`,
      );
      expect(descriptions(result)).toEqual(['Corner Bakery', 'Corner Bakery']);
      expect(summaryOf(result).skipped.transfer).toBe(1);
    }
  });

  it.each(['GEICO PAYMENT', 'Mortgage Payment', 'ZELLE TO LANDLORD', 'VENMO PAYMENT 1234', 'TRANSFERWISE LTD', 'Security Deposit'])(
    'keeps %j when it is money out',
    (description) => {
      const result = parseTransactionCSVText(
        `${header}2025-01-05,Corner Bakery,-12.50,Dining\n2025-01-07,${description},-25.00,\n`,
      );
      expect(descriptions(result)).toEqual(['Corner Bakery', description]);
      expect(summaryOf(result).skipped).toEqual(NO_SKIPS);
    },
  );

  // A transfer phrase only counts as a whole phrase: "auto pay" is not "AUTO PAYMENT".
  it.each(['TOYOTA AUTO PAYMENT', 'PROGRESSIVE AUTO PAYMENT', 'RENT PREPAYMENT', 'STUDENT LOAN REPAYMENT'])(
    'keeps %j: a transfer phrase inside a longer word does not count',
    (description) => {
      const result = parseTransactionCSVText(
        `${header}2025-01-05,Corner Bakery,-12.50,Dining\n2025-01-07,${description},-25.00,\n`,
      );
      expect(descriptions(result)).toEqual(['Corner Bakery', description]);
      expect(summaryOf(result).skipped).toEqual(NO_SKIPS);
    },
  );

  it.each(['DISCOVER E-PAYMENT', 'CITI AUTO-PAY 0042'])('skips %j: the hyphenated spelling of a transfer phrase', (description) => {
    const result = parseTransactionCSVText(
      `${header}2025-01-05,Corner Bakery,-12.50,Dining\n2025-01-07,${description},-25.00,\n`,
    );
    expect(descriptions(result)).toEqual(['Corner Bakery']);
    expect(summaryOf(result).skipped.transfer).toBe(1);
  });

  // Autopay and online payment are ways of paying, not a kind of row. A phone
  // bill on autopay is spending; only a payment to a credit card is skipped.
  it.each([
    'VERIZON WIRELESS AUTOPAY',
    'COMCAST ONLINE PAYMENT',
    'TMOBILE*AUTO PAY',
    'DUKE ENERGY E-PAYMENT',
    'STATE FARM AUTO-PAY 0042',
    'CITY WATER EPAY',
    'SPECTRUM ONLINE PMT',
    'WELLS FARGO MORTGAGE AUTOPAY',
    'CHASE AUTO LOAN AUTOPAY',
  ])('keeps %j: a bill paid by autopay or online is spending', (description) => {
    const result = parseTransactionCSVText(
      `${header}2025-01-05,Corner Bakery,-12.50,Dining\n2025-01-07,${description},-25.00,\n`,
    );
    expect(descriptions(result)).toEqual(['Corner Bakery', description]);
    expect(summaryOf(result).skipped).toEqual(NO_SKIPS);
  });

  it.each([
    'CHASE CREDIT CRD AUTOPAY',
    'CHASE CREDIT CRD EPAY',
    'AMEX EPAYMENT',
    'CAPITAL ONE ONLINE PMT',
    'CAPITAL ONE CRCARDPMT',
    'BARCLAYCARD US AUTOPAY',
    'Payment to Chase card ending in 1234',
    'AUTOPAY PAYMENT',
    'ONLINE PAYMENT REF 88213',
  ])('skips %j: a payment to a credit card', (description) => {
    const result = parseTransactionCSVText(
      `${header}2025-01-05,Corner Bakery,-12.50,Dining\n2025-01-07,${description},-25.00,\n`,
    );
    expect(descriptions(result)).toEqual(['Corner Bakery']);
    expect(summaryOf(result).skipped.transfer).toBe(1);
  });

  it('skips an autopay or online payment that is money in: the payment arriving on a card statement', () => {
    const result = parseTransactionCSVText(
      `${header}2025-01-05,Corner Bakery,-12.50,Dining\n2025-01-06,Corner Bakery,-3.50,Dining\n` +
        '2025-01-07,MOBILE ONLINE PAYMENT FROM CHK 1234,25.00,\n2025-01-08,AUTOPAY 250108 CHK 1234,40.00,\n',
    );
    expect(descriptions(result)).toEqual(['Corner Bakery', 'Corner Bakery']);
    expect(summaryOf(result).skipped).toEqual({ ...NO_SKIPS, transfer: 2 });
  });

  it('counts an autopay bill toward its retailer', () => {
    const result = parseTransactionCSVText(
      `${header}2025-01-05,VERIZON WIRELESS AUTOPAY,-85.00,\n2025-02-05,VERIZON WIRELESS AUTOPAY,-85.00,\n2025-02-20,CHASE CREDIT CRD AUTOPAY,-850.00,\n`,
    );
    const summary = summaryOf(result);
    expect(summary.kept).toBe(2);
    expect(summary.skipped).toEqual({ ...NO_SKIPS, transfer: 1 });
    expect(result.transactions.reduce((sum, t) => sum + t.amount, 0)).toBe(170);
    expect(new Set(result.transactions.map((t) => t.merchant)).size).toBe(1);
  });

  // An Amazon employee's paycheck cleans up to the merchant "Amazon". It must
  // not be netted against their Amazon shopping as if it were a refund.
  it('skips pay and deposits from an employer that shares a name with a store', () => {
    const result = parseTransactionCSVText(
      [
        'Date,Description,Amount',
        '01/03/2025,WAL-MART ASSOCS. PAYROLL,2100.00',
        '01/04/2025,WAL-MART #0032,-145.10',
        '01/10/2025,AMAZON.COM SVCS PAYROLL,1500.00',
        '01/11/2025,AMAZON MKTPL*AB12CD,-25.00',
        '01/12/2025,"DOORDASH, INC. DES:PAYOUT",300.00',
        '01/13/2025,DD *DOORDASH THAIHOUSE,-30.00',
        '01/14/2025,APPLE CASH INST XFER,200.00',
        '01/15/2025,APPLE.COM/BILL,-9.99',
        '01/16/2025,TARGET DIRECT DEP,900.00',
        '01/17/2025,TARGET 00012345,-60.00',
      ].join('\n'),
    );
    const summary = summaryOf(result);
    expect(summary.kept).toBe(5);
    expect(summary.refundsNetted).toBe(0);
    expect(summary.skipped.income).toBe(5);
    expectRowsToAddUp(summary);
    const groups = retailers(result);
    expect(groups.Walmart.amount).toBe(145.1);
    expect(groups.Amazon.amount).toBe(25);
    expect(groups.DoorDash.amount).toBe(30);
    expect(groups.Apple.amount).toBe(9.99);
    expect(groups.Target.amount).toBe(60);
  });

  it('still nets a plain refund from a store against that store', () => {
    const result = parseTransactionCSVText(
      [
        'Date,Description,Amount',
        '01/04/2025,AMAZON MKTPL*AB12CD,-45.00',
        '01/05/2025,Corner Bakery,-12.50',
        '01/06/2025,Corner Bakery,-3.50',
        '01/11/2025,AMAZON MKTPL*RT77,20.00',
        '01/12/2025,Amazon.com refund,5.00',
      ].join('\n'),
    );
    expect(summaryOf(result).refundsNetted).toBe(2);
    expect(retailers(result).Amazon.amount).toBe(20);
  });

  it.each(['Transfer', 'Transfers', 'Internal Transfer', 'Credit Card Payment', 'credit card payments'])(
    'skips the %j category as a transfer',
    (category) => {
      const result = parseTransactionCSVText(
        `${header}2025-01-05,Corner Bakery,-12.50,Dining\n2025-01-07,Savings Pot,-25.00,${category}\n`,
      );
      expect(descriptions(result)).toEqual(['Corner Bakery']);
      expect(summaryOf(result).skipped.transfer).toBe(1);
    },
  );

  it.each(['Income', 'Income: Salary', 'Inflow: Ready to Assign', 'Paycheck', 'Paychecks', 'Salary', 'Wages', 'Interest', 'Dividends', 'Ready to Assign'])(
    'skips the %j category as income, whichever way the money went',
    (category) => {
      for (const amount of ['-25.00', '25.00']) {
        const result = parseTransactionCSVText(
          `${header}2025-01-05,Corner Bakery,-12.50,Dining\n2025-01-06,Corner Bakery,-3.50,Dining\n2025-01-07,Corner Bakery,${amount},${category}\n`,
        );
        expect(result.transactions).toHaveLength(2);
        expect(summaryOf(result).skipped.income).toBe(1);
      }
    },
  );

  it('does not treat a category that merely mentions a label as income or a transfer', () => {
    const result = parseTransactionCSVText(
      `${header}2025-01-05,Corner Bakery,-12.50,Interest Charges\n2025-01-06,City Fitness,-49.00,Money Transfer Fees\n`,
    );
    expect(result.transactions).toHaveLength(2);
  });

  it('nets a refund that comes before the purchase in the file', () => {
    const result = parseTransactionCSVText(
      `${header}2025-01-09,TARGET 00012345,15.00,Shopping\n2025-01-05,TARGET T-1234,-60.00,Shopping\n2025-01-04,Corner Bakery,-5.00,Dining\n`,
    );
    expect(result.transactions.map((t) => [t.merchant, t.amount])).toEqual([
      ['Target', -15],
      ['Target', 60],
      ['Corner Bakery', 5],
    ]);
    expect(summaryOf(result)).toMatchObject({ kept: 2, refundsNetted: 1 });
  });

  it('a purchase that was itself skipped does not make a credit a refund', () => {
    // The only "purchase" from this merchant has an unreadable date, so the credit is not netted against anything.
    const result = parseTransactionCSVText(
      `${header}someday,City Fitness,-49.00,Health\n2025-01-06,City Fitness,49.00,Health\n2025-01-07,Corner Bakery,-5.00,Dining\n2025-01-08,Corner Bakery,-6.00,Dining\n`,
    );
    expect(descriptions(result)).toEqual(['Corner Bakery', 'Corner Bakery']);
    expect(summaryOf(result).skipped).toEqual({ ...NO_SKIPS, income: 1, badDate: 1 });
  });

  it('counts rows with no description, an unreadable date or a zero amount, in that order of checks', () => {
    const result = parseTransactionCSVText(
      `${header}` +
        '2025-01-05,Corner Bakery,-12.50,Dining\n' +
        'not a date,,0,\n' + // no description wins
        'not a date,City Fitness,0,\n' + // then the date
        '2025-01-08,City Fitness,0.00,\n' + // then the zero amount
        '2025-01-09,City Fitness,n/a,\n', // unreadable amount is zero
    );
    expect(summaryOf(result)).toEqual({
      totalRows: 5,
      kept: 1,
      refundsNetted: 0,
      skipped: { ...NO_SKIPS, noDescription: 1, badDate: 1, zero: 2 },
    });
  });

  it('falls back to the description when the cleaned merchant name would be empty', () => {
    const result = parseTransactionCSVText('Date,Description,Amount\n2025-01-05,SQ *,12.50\n');
    expect(result.transactions[0].merchant).not.toBe('');
    expect(result.transactions[0].description).toBe('SQ *');
  });
});

describe('warnings and failures', () => {
  it('does not warn when 5% or fewer of the rows have bad dates', () => {
    const good = Array.from({ length: 19 }, (_, i) => `2025-01-${String(i + 1).padStart(2, '0')},Corner Bakery,5.00`);
    const result = parseTransactionCSVText(['Date,Description,Amount', ...good, 'soon,Corner Bakery,5.00', ''].join('\n'));
    expect(summaryOf(result).skipped.badDate).toBe(1); // exactly 5% of 20 rows
    expect(result.warnings).toEqual([]);
  });

  it('uses the singular for one bad row', () => {
    const result = parseTransactionCSVText('Date,Description,Amount\n2025-01-05,Corner Bakery,5.00\nsoon,Corner Bakery,5.00\n');
    expect(result.warnings).toEqual(["1 row had a date we couldn't read and was skipped."]);
  });

  it('fails with the counts when no purchase survives', () => {
    const result = parseTransactionCSVText(
      'Date,Description,Amount,Category\n' +
        '2025-01-03,Acme Corp,3200.00,Paycheck\n' +
        '2025-01-04,Transfer to Savings,-500.00,\n' +
        '2025-01-05,Savings Interest,1.25,\n' +
        'soon,Corner Bakery,-5.00,\n',
    );
    expect(result.success).toBe(false);
    expect(result.transactions).toEqual([]);
    expect(result.error).toBe(
      'No spending found in this file. Read 4 rows: 2 income or deposits, 1 transfers and payments, 1 unreadable date.',
    );
    expect(result.summary).toEqual({
      totalRows: 4,
      kept: 0,
      refundsNetted: 0,
      skipped: { ...NO_SKIPS, income: 2, transfer: 1, badDate: 1 },
    });
    expect(result.warnings).toEqual(["1 row had a date we couldn't read and was skipped."]);
  });
});

describe('parseTransactionCSV (file)', () => {
  it('parses the text of a File', async () => {
    const file = new File([readFixture('bank-signed.csv')], 'bank.csv', { type: 'text/csv' });
    const result = await parseTransactionCSV(file);
    expect(result).toEqual(parseFixture('bank-signed.csv'));
    expect(result.success).toBe(true);
  });

  it('never rejects, even when the file cannot be read', async () => {
    const broken = {
      text: () => Promise.reject(new Error('The file could not be read')),
    } as unknown as File;
    await expect(parseTransactionCSV(broken)).resolves.toEqual({
      success: false,
      transactions: [],
      error: 'The file could not be read',
    });
  });
});
