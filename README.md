# Guess Your Spending 💸

A small web app that tests how well you know your own spending. Upload a CSV of your transactions from YNAB, Monarch, Copilot, Empower, Rocket Money or your bank, then guess how much you spent at your top retailers or in your top categories.

Live site: [https://guess-your-spending.vercel.app](https://guess-your-spending.vercel.app)

## Features

- 🎮 **Guessing Game** - Guess your total for each of your top retailers or categories, ten at a time
- 🏪 **Two Game Modes** - Play by retailer (Amazon, Target, etc.) or by category (Groceries, Gas, etc.)
- 📅 **Date Ranges** - Pick a preset (last month, last 6 months, last 12 months, all time), a specific year, or a custom month range. Presets count back from the newest transaction in your file. The default is the last 12 months
- 📊 **Results** - See your accuracy score, biggest surprises, and most accurate guesses
- 📁 **Common CSV Formats** - Works with exports from YNAB, Monarch, Copilot, Empower, Rocket Money and most banks, or any CSV with a date, a description and an amount
- 🧪 **Sample Data** - The "Try with sample data" button on the home page loads made-up transactions, so you can play without a file
- 🔒 **Private** - Your transactions never leave your browser. See [Privacy](#privacy) below
- 🌓 **Dark Mode** - Follows your system setting
- 📱 **Mobile Friendly** - Works on phones and tablets

## How It Works

1. **Get your transaction data** - Export a CSV from your budgeting app or bank, fill in the template, or click "Try with sample data"
2. **Upload the CSV file** - Drop it into the app
3. **Choose your game mode** - Retailer or Category
4. **Select your date range** - Defaults to the last 12 months in your file
5. **Make your guesses** - One for each of your top retailers or categories
6. **See the results** - Find out how close you were

## Tech Stack

- **Framework**: Next.js 16 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS 4
- **UI Components**: shadcn/ui
- **CSV Parsing**: Papa Parse
- **Tests**: Vitest
- **Deployment**: Vercel

## Getting Started

### Prerequisites

- Node.js 20.9 or newer
- npm

### Installation

```bash
# Clone the repository
git clone https://github.com/ColbyJacks1/guess-your-spending.git

# Navigate to the project
cd guess-your-spending

# Install dependencies
npm install

# Run the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the app.

### Tests

```bash
npm test
```

## Deployment

The app is deployed on Vercel at [https://guess-your-spending.vercel.app](https://guess-your-spending.vercel.app). A push to `main` deploys to production.

To deploy your own copy:

1. Push the code to your own GitHub repository
2. Import the project in Vercel
3. Deploy

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/ColbyJacks1/guess-your-spending)

See [DEPLOYMENT.md](DEPLOYMENT.md) for the longer version.

## Supported Data Formats

The parser reads the column names in your file, so several layouts work.

### YNAB (You Need A Budget)
1. Open YNAB and select your budget
2. Click on your budget name (top-left corner)
3. Select "Export Budget Data"
4. Download and extract the ZIP file
5. Upload the `Register.csv` file to the app

### Monarch, Copilot, Empower, Rocket Money and bank exports
Most apps and banks offer a CSV export on the transactions page. Any CSV with these columns works:
- **Date** - Transaction date (accepts: Date, Transaction Date, Posted Date, Posting Date, etc.)
- **Description** - Merchant or payee name (accepts: Payee, Merchant, Name, Description)
- **Amount** - Transaction amount (accepts: Amount, Transaction Amount), or separate Outflow/Inflow, Debit/Credit or Withdrawal/Deposit columns
- **Category** - Optional, but needed for category mode (accepts: Category, Categories)

Old Mint exports still load.

### Custom CSV
No budgeting app? Download the [example template](public/example-transactions.csv) and fill it in with your own data. The columns are:
- `Date` - Common formats work, such as `2025-01-05`, `1/5/2025` or `Jan 5, 2025`. Day-first dates such as `13/01/2025` are detected from the file as a whole
- `Description` - Merchant or payee name
- `Amount` - Spending amount. Positive or negative numbers both work; the app works out which sign means spending from the file as a whole
- `Category` - Optional, for category mode

### What counts as spending

- Income, transfers and credit card payments are skipped.
- Refunds are subtracted from the merchant they came from, so an $80 purchase and a $20 refund count as $60.
- Merchant names are tidied up so that different spellings of the same store (for example `AMAZON MKTPL*AB12CD` and `Amazon.com`) are counted together.
- Only retailers or categories with at least $50 of spending in the chosen period appear in the game.

## Privacy

- **Your transactions never leave your browser**: The CSV is read and processed on your device. It is not uploaded to a server.
- **Session only**: Your transactions are kept in the browser tab's session storage while you play. Closing the tab clears them.
- **Anonymous page views only**: The site uses Vercel Analytics, which records anonymous page-view counts. It does not receive your transactions, file names or guesses.
- **Open source**: You can read the code to check these claims.

## Contributing

Contributions are welcome. Feel free to open an issue or submit a pull request.

## License

MIT License - feel free to use this project however you'd like.

## Acknowledgments

- Inspired by the "Guess Your Spend" feature in Monarch Money
- Built with the shadcn/ui component library
- CSV parsing by Papa Parse

---

Made with ❤️ for anyone who wants to test their spending awareness.
