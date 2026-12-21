/**
 * Merchant name cleanup.
 *
 * Turns raw statement descriptors ("AMAZON MKTPL*AB12CD", "SQ *BLUE BOTTLE COFFEE")
 * into names a person would recognise ("Amazon", "Blue Bottle Coffee").
 *
 * One pass does, in order:
 *   1. strip leading processor or bank noise ("SQ *", "CHECKCARD 0105", ...)
 *   2. look the text up in the alias table of common merchants
 *   3. otherwise drop generic clutter (store numbers, IDs, phone numbers, ".COM",
 *      a trailing state code)
 *   4. fix the case when the text is all upper or all lower case
 *
 * `normalizeMerchant` repeats that pass until the text stops changing, which is what
 * makes it idempotent: its result is always a value the pass leaves alone.
 */

/** Upper bound on passes. Real inputs settle in one or two. */
const MAX_PASSES = 8;

// ---------------------------------------------------------------------------
// Step 1: leading processor and bank noise
// ---------------------------------------------------------------------------

const NOISE_PREFIXES: readonly RegExp[] = [
  /^sq\s*\*\s*/i, // Square
  /^tst\s*\*\s*/i, // Toast
  /^paypal\s*\*\s*/i,
  /^pp\s*\*\s*/i, // PayPal, short form
  /^sp(?:\s*\*\s*|\s+)/i, // Shopify
  /^in\s*\*\s*/i, // invoices
  /^cko\s*\*\s*/i, // Checkout.com
  /^pos\s+(?:(?:debit|purchase)\s+)?/i,
  /^debit\s+card\s+purchase\b[\s:-]*/i,
  /^check\s?card\b\s*(?:\d{4}\b\s*)?/i, // "CHECKCARD 0105"
  /^purchase\s+authorized\s+on\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*/i,
  /^recurring\s+payment\b(?:\s+authorized\s+on\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)?[\s:-]*/i,
];

function stripNoisePrefixes(text: string): string {
  let current = text;
  let changed = true;
  // Prefixes stack ("SQ *SP ACME"), so keep going until none of them matches.
  while (changed) {
    changed = false;
    for (const prefix of NOISE_PREFIXES) {
      const next = current.replace(prefix, '');
      if (next !== current) {
        current = next;
        changed = true;
      }
    }
  }
  return current;
}

// ---------------------------------------------------------------------------
// Step 2: alias table
// ---------------------------------------------------------------------------

interface Alias {
  name: string;
  pattern: RegExp;
}

/** The brand must not run straight into another letter or digit ("Applebee's"). */
const END = '(?![a-z0-9])';

/**
 * A brand whose name is distinctive enough that anything starting with it is that
 * brand. `body` is a regex source and carries its own END where it needs one.
 * Patterns are anchored at the start of the text and allow a leading "The".
 */
function brand(name: string, body: string): Alias {
  return { name, pattern: new RegExp(`^(?:the\\s+)?(?:${body})`, 'i') };
}

/**
 * A brand whose name is also an ordinary word (Apple, Target, Shell). It only
 * matches when the word stands alone, is followed by a number, `#` or `*`, or is
 * followed by one of the given `followers` (regex source).
 */
function commonWordBrand(name: string, word: string, followers: string): Alias {
  return brand(name, `${word}(?:$|\\s*[#*\\d]|${followers})`);
}

/** More specific aliases first: the first match wins. */
const ALIASES: readonly Alias[] = [
  // Amazon
  brand('Amazon Prime', String.raw`(?:amazon|amzn)\s*prime${END}|prime\s+video${END}`),
  brand('Amazon Web Services', String.raw`amazon\s+web\s+services${END}`),
  brand('Amazon', String.raw`(?:amazon|amzn)${END}`),

  // Big-box and grocery
  brand('Walmart', String.raw`wal[\s-]?mart${END}|wm\s+supercenter${END}`),
  brand("Sam's Club", String.raw`sam'?s\s?club${END}`),
  commonWordBrand('Target', 'target', String.raw`\.com${END}|\s+t-?\d|\s+(?:stores?|debit)${END}`),
  brand('Costco', String.raw`costco${END}`),
  brand('Whole Foods', String.raw`(?:whole\s?foods|whole\s?fds)${END}`),
  brand("Trader Joe's", String.raw`trader\s+joe(?:'\s?|\s)?s${END}`),
  brand('Safeway', String.raw`safeway${END}`),
  brand('Kroger', String.raw`kroger${END}`),

  // Pharmacy, home, electronics
  brand('CVS', String.raw`cvs(?:\s?pharmacy)?${END}`),
  brand('Walgreens', String.raw`walgreens?${END}`),
  brand('Home Depot', String.raw`home\s?depot${END}`),
  brand("Lowe's", String.raw`lowe'?s${END}(?!\s+foods)`),
  brand('Best Buy', String.raw`best\s?buy(?:${END}|\.?com)`),

  // Rides and delivery
  brand('Uber Eats', String.raw`uber\s*\*?\s*eats${END}`),
  commonWordBrand('Uber', 'uber', String.raw`\.com${END}|\s+(?:trip|one|rides?|technologies|pending)${END}`),
  brand('Lyft', String.raw`lyft${END}`),
  brand('DoorDash', String.raw`(?:dd\s*\*?\s*)?doordash`),
  brand('Instacart', String.raw`instacart${END}`),
  brand('Grubhub', String.raw`grubhub${END}`),

  // Subscriptions and tech
  brand('Netflix', String.raw`netflix${END}`),
  brand('Spotify', String.raw`spotify${END}`),
  brand('Hulu', String.raw`(?:hlu\s*\*\s*)?hulu${END}`),
  brand('Disney+', String.raw`disney\s?(?:\+|plus)${END}`),
  brand('YouTube', String.raw`(?:google\s*\*\s*)?youtube`),
  commonWordBrand('Apple', 'apple', String.raw`\.com${END}|\s+(?:store|online|cash|music|tv|services)${END}`),
  brand('Apple', String.raw`apl\s*\*|itunes${END}`),
  brand('Google', String.raw`google${END}`),

  // Fuel
  commonWordBrand('Shell', 'shell', String.raw`\s+(?:oil|gas|service|station)${END}`),
  brand('Chevron', String.raw`chevron${END}`),
  brand('Exxon', String.raw`exxon(?:\s?mobil)?${END}`),
  brand('7-Eleven', String.raw`7[\s-]?eleven${END}|7-11${END}`),

  // Food and coffee
  brand('Starbucks', String.raw`starbucks${END}`),
  brand("McDonald's", String.raw`mcdonald'?s${END}`),
  brand('Chipotle', String.raw`chipotle${END}`),
  brand('Chick-fil-A', String.raw`chick[\s-]?fil[\s-]?a${END}`),
  brand('Taco Bell', String.raw`taco\s?bell${END}`),
  brand("Dunkin'", String.raw`dunkin${END}`),
  commonWordBrand('Subway', 'subway', String.raw`\s+(?:restaurants?|sandwich(?:es)?)${END}`),
  brand('Panera Bread', String.raw`panera${END}`),
  brand("Wendy's", String.raw`wendy'?s${END}`),
  brand('Burger King', String.raw`burger\s?king${END}`),
  brand("Domino's", String.raw`domino'?s${END}`),

  // Marketplaces and phone carriers
  brand('Etsy', String.raw`etsy${END}`),
  brand('eBay', String.raw`ebay${END}`),
  brand('AT&T', String.raw`at\s?&\s?t${END}|att\s*\*`),
  brand('Verizon', String.raw`verizon${END}|vzw`),
  brand('T-Mobile', String.raw`t-?\s?mobile${END}`),
];

/**
 * Every name the alias table can produce. Exported so the tests can check that each
 * one maps to itself; app code should only need `normalizeMerchant`.
 */
export const KNOWN_MERCHANT_NAMES: readonly string[] = Array.from(
  new Set(ALIASES.map((alias) => alias.name)),
);

// ---------------------------------------------------------------------------
// Step 3: generic clutter
// ---------------------------------------------------------------------------

const US_STATE_CODES: ReadonlySet<string> = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID',
  'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO',
  'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA',
  'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
]);

/** "SMITH & CO" and "BREAD AND CO" end in a word, not in Colorado. */
const WORDS_BEFORE_A_NON_STATE: ReadonlySet<string> = new Set(['&', '+', 'AND', 'OF', 'THE']);

/** Collapse whitespace and trim stray separators from both ends. */
function tidy(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^[\s*/,.:;-]+/, '')
    .replace(/[\s*/,.:;#-]+$/, '');
}

function stripClutterOnce(text: string): string {
  let current = text;
  // "*AB12CD" at the end: a reference ID (one token with a digit in it).
  current = tidy(current.replace(/\s*\*\s*[a-z0-9-]*\d[a-z0-9-]*$/i, ''));
  // "#1234" store numbers, but not a leading "#1 Nails".
  current = tidy(current.replace(/(\S)\s*#\s?\d+[a-z]?(?![a-z0-9])/gi, '$1 '));
  // Phone numbers: 206-555-0100, (206) 555-0100, 8005550100.
  current = tidy(
    current.replace(/(?:^|\s)(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g, ' '),
  );
  // "WWW." and ".COM" (with any path after it).
  current = tidy(current.replace(/(^|\s)www\./gi, '$1').replace(/\.com(?![a-z0-9])(?:\/\S*)?/gi, ' '));
  // The reference and card tail some banks append: "S123456789012345 CARD 1234".
  current = tidy(current.replace(/\s[sp]\d{9,}\s+card\s+\d{4}$/i, ''));
  // Trailing store numbers of three or more digits.
  current = tidy(current.replace(/\s\d{3,}$/, ''));
  return current;
}

function stripClutter(text: string): string {
  let current = tidy(text);
  // Each change shortens the text, so this ends.
  for (;;) {
    const next = stripClutterOnce(current);
    if (next === current) return current;
    current = next;
  }
}

function hasLetters(text: string): boolean {
  return text.toUpperCase() !== text.toLowerCase();
}

function isAllUpper(text: string): boolean {
  return hasLetters(text) && text === text.toUpperCase();
}

function isAllLower(text: string): boolean {
  return hasLetters(text) && text === text.toLowerCase();
}

/** Drop a trailing state code from all-capital text of three or more words. */
function stripTrailingState(text: string): string {
  if (!isAllUpper(text)) return text;
  const words = text.split(' ');
  if (words.length < 3) return text;
  const last = words[words.length - 1] ?? '';
  const beforeLast = words[words.length - 2] ?? '';
  if (!US_STATE_CODES.has(last) || WORDS_BEFORE_A_NON_STATE.has(beforeLast)) return text;
  return words.slice(0, -1).join(' ');
}

// ---------------------------------------------------------------------------
// Step 4: case
// ---------------------------------------------------------------------------

/** Abbreviations that stay in capitals when all-capital text is title-cased. */
const ACRONYMS: ReadonlySet<string> = new Set([
  'LLC', 'USA', 'BBQ', 'NYC', 'ATM', 'YMCA', 'UPS', 'USPS', 'KFC', 'IHOP', 'AMC', 'DMV', 'HBO',
]);

const SHORT_NAME_MAX_LENGTH = 4;

function isLetter(char: string): boolean {
  return char.toUpperCase() !== char.toLowerCase();
}

/** "JOE'S" -> "Joe's", "O'REILLY" -> "O'Reilly", "T.J." -> "T.J.", "1ST" -> "1st". */
function titleCaseWord(word: string): string {
  const lower = word.toLowerCase();
  let result = '';
  for (let i = 0; i < lower.length; i++) {
    const char = lower.charAt(i);
    const previous = lower.charAt(i - 1);
    const startsSegment =
      i === 0 ||
      (previous === "'" ? i === 2 : !isLetter(previous) && !/\d/.test(previous));
    result += startsSegment ? char.toUpperCase() : char;
  }
  return result;
}

function fixCaseOfWord(word: string, sourceIsUpper: boolean): string {
  if (word.includes('&')) {
    // "AT&T", "H&M", "A&W" keep their capitals.
    if (sourceIsUpper) return word;
    return word.length <= SHORT_NAME_MAX_LENGTH + 1 ? word.toUpperCase() : titleCaseWord(word);
  }
  if (sourceIsUpper && ACRONYMS.has(word)) return word;
  return titleCaseWord(word);
}

/** Title-case text that is all upper or all lower case; leave mixed case alone. */
function fixCase(text: string): string {
  const sourceIsUpper = isAllUpper(text);
  if (!sourceIsUpper && !isAllLower(text)) return text;
  const words = text.split(' ');
  // Short all-capital names stay as they are: "REI", "BP".
  if (sourceIsUpper && words.length === 1 && text.length <= SHORT_NAME_MAX_LENGTH) return text;
  return words.map((word) => fixCaseOfWord(word, sourceIsUpper)).join(' ');
}

// ---------------------------------------------------------------------------
// The pass, and the public function
// ---------------------------------------------------------------------------

/** One cleanup pass. Returns `input` unchanged when cleanup would leave nothing. */
function cleanOnce(input: string): string {
  const withoutNoise = stripNoisePrefixes(input);
  if (withoutNoise === '') return input;

  for (const alias of ALIASES) {
    if (alias.pattern.test(withoutNoise)) return alias.name;
  }

  let text = stripClutter(withoutNoise);
  // Any "*" still here is a separator, not an ID: "ADOBE *CREATIVE CLOUD".
  text = tidy(text.replace(/\*/g, ' '));
  text = stripClutter(stripTrailingState(text));
  if (text === '') return input;

  return fixCase(text);
}

/**
 * Clean a raw merchant descriptor into a display name.
 *
 * Pure, deterministic and idempotent. Returns the trimmed input (whitespace
 * collapsed) when cleanup would leave nothing, for example "SQ *".
 */
export function normalizeMerchant(raw: string): string {
  let current = raw
    .replace(/[\u2018\u2019\u02BC]/g, "'") // typographic apostrophes
    .replace(/\s+/g, ' ')
    .trim();

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const next = cleanOnce(current);
    if (next === current) break;
    current = next;
  }
  return current;
}
