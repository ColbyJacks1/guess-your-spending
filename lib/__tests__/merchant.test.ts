import { describe, expect, it } from 'vitest';
import { KNOWN_MERCHANT_NAMES, normalizeMerchant } from '@/lib/merchant';

/** The acceptance table from IMPROVEMENT_PLAN.md section 4.3: [input, output]. */
const ACCEPTANCE: ReadonlyArray<readonly [string, string]> = [
  ['AMAZON MKTPL*AB12CD', 'Amazon'],
  ['Amazon.com*XY99', 'Amazon'],
  ['AMZN Mktp US*ZZ11', 'Amazon'],
  ['AMAZON PRIME*1A2B3C', 'Amazon Prime'],
  ['Amazon', 'Amazon'],
  ['STARBUCKS #1234', 'Starbucks'],
  ['STARBUCKS STORE 05521 SEATTLE WA', 'Starbucks'],
  ['SQ *BLUE BOTTLE COFFEE', 'Blue Bottle Coffee'],
  ['TST* THE LOCAL TAVERN', 'The Local Tavern'],
  ['PAYPAL *SPOTIFY', 'Spotify'],
  ['WHOLEFDS MKT #10234', 'Whole Foods'],
  ['Whole Foods', 'Whole Foods'],
  ['WM SUPERCENTER #4521', 'Walmart'],
  ['WAL-MART #0032', 'Walmart'],
  ['COSTCO WHSE #0123', 'Costco'],
  ['UBER *EATS', 'Uber Eats'],
  ['UBER *TRIP HELP.UBER.COM', 'Uber'],
  ['APPLE.COM/BILL', 'Apple'],
  ['NETFLIX.COM', 'Netflix'],
  ['SHELL OIL 57444861200', 'Shell'],
  ["Trader Joe's", "Trader Joe's"],
  ['TRADER JOE S #123', "Trader Joe's"],
  ["MCDONALD'S F12345", "McDonald's"],
  ['THE HOME DEPOT #4407', 'Home Depot'],
  ['CVS/PHARMACY #08321', 'CVS'],
  ['Checkcard 0105 CHIPOTLE 1234', 'Chipotle'],
  ['JOES PIZZA BROOKLYN NY', 'Joes Pizza Brooklyn'],
  ['LOCAL COFFEE SHOP', 'Local Coffee Shop'],
  ['Blue Bottle', 'Blue Bottle'],
  ['REI', 'REI'],
  ['AT&T', 'AT&T'],
];

/** Names that look like an alias but are a different merchant: [input, output]. */
const NOT_AN_ALIAS: ReadonlyArray<readonly [string, string]> = [
  ["Applebee's", "Applebee's"],
  ['APPLEBEES 1234', 'Applebees'],
  ['Apple Valley Dental', 'Apple Valley Dental'],
  ["Shelly's Bakery", "Shelly's Bakery"],
  ['SHELLYS BAKERY', 'Shellys Bakery'],
  ['Shell Seekers Gifts', 'Shell Seekers Gifts'],
  ['Targeted Ads Inc', 'Targeted Ads Inc'],
  ['TARGETED ADS INC', 'Targeted Ads Inc'],
  ['Target Optical', 'Target Optical'],
  ['Tuber Cafe', 'Tuber Cafe'],
  ['TUBER CAFE', 'Tuber Cafe'],
  ['Uber Cuts Barbershop', 'Uber Cuts Barbershop'],
  ['Amazonia Grill', 'Amazonia Grill'],
  ['Lowes Foods', 'Lowes Foods'],
  ['Disney Store', 'Disney Store'],
  ['Subway Tile Outlet', 'Subway Tile Outlet'],
  ['Googleplex Cafe', 'Googleplex Cafe'],
  ['My Starbucks Fan Club', 'My Starbucks Fan Club'],
];

/** Other cases worth pinning down: [input, output]. */
const EXTRA: ReadonlyArray<readonly [string, string]> = [
  // Nothing useful left: the trimmed input comes back.
  ['', ''],
  ['   ', ''],
  ['SQ *', 'SQ *'],
  ['  SQ   *  ', 'SQ *'],
  ['TST*', 'TST*'],
  ['POS', 'POS'],
  ['Checkcard 0105', 'Checkcard 0105'],
  ['ACME GOODS*', 'Acme Goods'],
  // Whitespace.
  ['  STARBUCKS    #1234  ', 'Starbucks'],
  ['blue\tbottle  coffee', 'Blue Bottle Coffee'],
  // Bank and processor prefixes, alone and stacked.
  ['PURCHASE AUTHORIZED ON 01/05 STARBUCKS STORE 1234', 'Starbucks'],
  ['RECURRING PAYMENT NETFLIX.COM', 'Netflix'],
  ['RECURRING PAYMENT AUTHORIZED ON 01/05 SPOTIFY USA', 'Spotify'],
  ['DEBIT CARD PURCHASE - TRADER JOES #552', "Trader Joe's"],
  ['POS DEBIT WALGREENS #1234', 'Walgreens'],
  ['POS LOCAL HARDWARE', 'Local Hardware'],
  ['SQ *SP ACME GOODS', 'Acme Goods'],
  ['PP*ACME GOODS', 'Acme Goods'],
  ['IN *ACME PLUMBING LLC', 'Acme Plumbing LLC'],
  ['CKO*PATREON MEMBERSHIP', 'Patreon Membership'],
  // Prefix look-alikes are not stripped.
  ['SPOTLIGHT CINEMA', 'Spotlight Cinema'],
  ['POSH NAILS', 'Posh Nails'],
  ['INSTANT PRINT SHOP', 'Instant Print Shop'],
  // Aliases: specific before general, and descriptor variants.
  ['Prime Video *AB12', 'Amazon Prime'],
  ['AMAZON WEB SERVICES', 'Amazon Web Services'],
  ['UBER EATS PENDING', 'Uber Eats'],
  ['UBER TRIP', 'Uber'],
  ['DOORDASH*CHIPOTLE', 'DoorDash'],
  ['GOOGLE *YouTube Premium', 'YouTube'],
  ['GOOGLE *Google One', 'Google'],
  ['TARGET 00012345', 'Target'],
  ['TARGET T-1234', 'Target'],
  ['APPLE STORE #R123', 'Apple'],
  ['LOWES #00907', "Lowe's"],
  ['McDonald\u2019s', "McDonald's"],
  ['starbucks', 'Starbucks'],
  ['walmart.com', 'Walmart'],
  // Generic cleanup.
  ['DROPBOX*7XY8Z9QW', 'Dropbox'],
  ['ADOBE *CREATIVE CLOUD', 'Adobe Creative Cloud'],
  ['ACME HARDWARE #12', 'Acme Hardware'],
  ['CORNER BAKERY 4521', 'Corner Bakery'],
  ['PIZZA PLACE 206-555-0100 WA', 'Pizza Place'],
  ['PELOTON*MEMBERSHIP 866-679-9129 NY', 'Peloton Membership'],
  [
    'PURCHASE AUTHORIZED ON 12/01 SQ *CORNER CAFE SEATTLE WA S123456789012345 CARD 1234',
    'Corner Cafe Seattle',
  ],
  ['GIFT CARD 1234', 'Gift Card'],
  ['HARDWARE SUPPLY CO', 'Hardware Supply'],
  ['BREAD AND CO', 'Bread And Co'],
  ['#12 WM SUPERCENTER', '#12 Wm Supercenter'],
  ['CAF\u00c9 R\u00cdO 123', 'Caf\u00e9 R\u00edo'],
  ['CHEWY.COM', 'Chewy'],
  ['WWW.CHEWY.COM', 'Chewy'],
  ['FOO BAR 1234 NY', 'Foo Bar'],
  ['PIZZA NY', 'Pizza Ny'],
  ['SMITH & CO', 'Smith & Co'],
  ['Joes Pizza Brooklyn NY', 'Joes Pizza Brooklyn NY'],
  ['STUDIO 54', 'Studio 54'],
  ['#1 NAILS', '#1 Nails'],
  // Case.
  ["O'REILLY AUTO PARTS 4321", "O'Reilly Auto Parts"],
  ["JOE'S DINER", "Joe's Diner"],
  ['BARNES & NOBLE #2211', 'Barnes & Noble'],
  ['A&W RESTAURANT', 'A&W Restaurant'],
  ['h&m', 'H&M'],
  ['UPS STORE 1234', 'UPS Store'],
  ['BP', 'BP'],
  ['rei', 'Rei'],
  ['Blue BOTTLE Coffee', 'Blue BOTTLE Coffee'],
];

describe('normalizeMerchant', () => {
  it.each(ACCEPTANCE)('acceptance table: %j -> %j', (input, expected) => {
    expect(normalizeMerchant(input)).toBe(expected);
  });

  it.each(NOT_AN_ALIAS)('does not mistake %j for a known merchant', (input, expected) => {
    expect(normalizeMerchant(input)).toBe(expected);
  });

  it.each(EXTRA)('cleans %j to %j', (input, expected) => {
    expect(normalizeMerchant(input)).toBe(expected);
  });

  it('is deterministic', () => {
    for (const [input] of ACCEPTANCE) {
      expect(normalizeMerchant(input)).toBe(normalizeMerchant(input));
    }
  });
});

describe('normalizeMerchant idempotence', () => {
  const everyValue = [...ACCEPTANCE, ...NOT_AN_ALIAS, ...EXTRA].flat();

  it.each(everyValue)('f(f(x)) === f(x) for %j', (value) => {
    const once = normalizeMerchant(value);
    expect(normalizeMerchant(once)).toBe(once);
  });

  it('holds for every acceptance output, which also maps to itself', () => {
    for (const [, expected] of ACCEPTANCE) {
      expect(normalizeMerchant(expected)).toBe(expected);
    }
  });

  it('holds for random combinations of descriptor fragments', () => {
    const fragments = [
      'SQ', 'TST', 'PAYPAL', 'PP', 'SP', 'IN', 'CKO', 'POS', 'DEBIT', 'CARD', 'PURCHASE',
      'CHECKCARD', '0105', 'AUTHORIZED', 'ON', '01/05', 'RECURRING', 'PAYMENT', '*', '#',
      '#1234', '12', '4521', '57444861200', '206-555-0100', 'NY', 'WA', 'CO', 'IN', 'OR',
      '&', 'AND', 'THE', 'A&B', 'AMAZON', 'amzn', 'Prime', 'UBER', 'EATS', 'apple', 'Target',
      'SHELL', 'OIL', 'WM', 'SUPERCENTER', 'STORE', 'Joe', "JOE'S", 'pizza', 'BLUE', 'Bottle',
      'coffee', 'LLC', 'UPS', 'REI', 'A', 'B', '.COM', 'WWW.', 'FOO.COM/BILL', '-', '/', ',',
    ];
    const joiners = [' ', ' ', ' ', '', '*', ' *', '  '];

    // Small seeded generator so the test is the same on every run.
    let seed = 20261220;
    const next = (limit: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % limit;
    };

    for (let i = 0; i < 5000; i++) {
      let text = '';
      const count = 1 + next(6);
      for (let j = 0; j < count; j++) {
        if (j > 0) text += joiners[next(joiners.length)];
        text += fragments[next(fragments.length)];
      }
      const once = normalizeMerchant(text);
      expect(normalizeMerchant(once), `input ${JSON.stringify(text)}`).toBe(once);
      // Only empty input may come back empty.
      expect(once === '', `input ${JSON.stringify(text)}`).toBe(text.trim() === '');
    }
  });
});

describe('alias table', () => {
  it('has roughly 40 or more merchants', () => {
    expect(KNOWN_MERCHANT_NAMES.length).toBeGreaterThanOrEqual(40);
  });

  it.each([...KNOWN_MERCHANT_NAMES])('%j maps to itself', (name) => {
    expect(normalizeMerchant(name)).toBe(name);
    expect(normalizeMerchant(name.toUpperCase())).toBe(name);
    expect(normalizeMerchant(name.toLowerCase())).toBe(name);
  });

  it.each([...KNOWN_MERCHANT_NAMES])('%j is recognised with a store number', (name) => {
    expect(normalizeMerchant(`${name.toUpperCase()} #1234`)).toBe(name);
    expect(normalizeMerchant(`SQ *${name.toUpperCase()} 00123`)).toBe(name);
  });
});
