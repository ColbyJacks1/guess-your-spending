export type GameMode = 'retailer' | 'category';

// One row of spending, as kept by the CSV parser.
export interface Transaction {
  date: string;        // ISO calendar day "YYYY-MM-DD", normalized at parse time
  description: string; // raw text from the file
  merchant: string;    // cleaned name used for grouping in retailer mode
  amount: number;      // positive = spending, negative = refund netted against the merchant
  category?: string;
}

export interface SpendingCategory {
  name: string;
  amount: number;            // net (purchases minus refunds)
  transactionCount: number;  // purchases only (amount > 0)
}

export interface GameResult {
  categoryName: string;
  guess: number;
  actual: number;
  difference: number;             // actual - guess
  percentOff: number;
  // Optional until the game page fills them in; they become required after that.
  transactionCount?: number;
  monthlyAverage?: number | null; // null when the period is shorter than 1.5 months
}

// What the parser did with the rows of a file.
export interface ImportSummary {
  totalRows: number;      // data rows read
  kept: number;           // purchases kept
  refundsNetted: number;  // refund rows kept with a negative amount
  skipped: { income: number; transfer: number; zero: number; badDate: number; noDescription: number };
}
