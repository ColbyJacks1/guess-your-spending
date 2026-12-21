# Guess Your Spending

A hobby web app: upload a CSV of your transactions and guess what you spent at your top retailers or categories, ten at a time. Everything runs in the browser (Next.js 16 static pages, no backend). Live at https://guess-your-spending.vercel.app.

The owner wants AI sessions to make all changes without breaking the app. Stability beats being current.

## Rules

- Run `npm run check` before every commit (type check, lint, tests, build). Do not commit when it fails. Lint must stay at 0 errors and 0 warnings, with no `eslint-disable` comments.
- Pushing to `main` deploys to production on Vercel. Ask the owner before pushing. `npm run build` runs the tests first, so a failing test also stops a deploy.
- Privacy promise: transactions never leave the browser. Do not add network calls, analytics events or third-party scripts that could carry transaction data, file names or guesses. Vercel Analytics counts anonymous page views only; keep it that way.
- Test fixtures are made-up data only. Never add a real export to the repo.
- Dependencies: patch and minor updates within the current majors only. Known blockers for majors, checked 2026-12-20 (re-check before attempting one):
  - TypeScript 7: `eslint-config-next` 16.5.3 supports only TypeScript below 6.1.
  - lucide-react 1.x: no longer ships the `Twitter` and `Linkedin` icons the footer imports.
  - Vitest 5: needs `@types/node` 22 or newer; the project is on 20.
  - ESLint 10 and @vercel/analytics 2.x: nothing here needs them, and neither was tested.

## Where things live

- `lib/csv-parser.ts`: reads the CSV and decides what counts as spending (skips income, transfers and card payments; nets refunds).
- `lib/dates.ts`: all date logic. Dates are ISO day strings (`YYYY-MM-DD`) and compare as strings. Never build a `Date` from a transaction date string.
- `lib/merchant.ts`: cleans merchant names so spellings of one store group together.
- `lib/aggregator.ts`: totals by retailer or category.
- `lib/results.ts`: the wording of the results page (headline, which way the guesses leaned, score verdict, biggest miss).
- `lib/utils.ts`: `parseGuess` reads a typed guess ("2k", "$1,200.50") and returns null for anything it is not sure of.
- `lib/storage.ts`: the only code that touches `sessionStorage`. Pages read it after `useHydrated()` (`lib/hooks.ts`), never with `setState` in an effect.
- `app/page.tsx` (upload), `app/game/page.tsx` (setup and rounds), `app/results/page.tsx`.

## Fixing bugs

- A bug fix in any `lib/` file comes with a test in `lib/__tests__/`.
- A CSV layout that fails to import gets a small made-up fixture in `lib/__tests__/fixtures/` and a failing test before the fix.
- Date changes must also pass `npm run test:tz` (three time zones).
