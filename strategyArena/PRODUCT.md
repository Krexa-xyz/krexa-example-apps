# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Next.js 16 (App Router) + TypeScript + `@krexa-xyz/sdk`, stored in `strategyArena/` and mounted at **`/arena`** inside the unified `krexa-examples` site (one Vercel URL).

## Users
- **Primary users:** Beginner and hobby traders, college trading clubs, and students participating in fair, weekly plain-English strategy contests.
- **Situation & job:** Submitting a trading rule in plain English, seeing every entry backtested under identical settings (same coin, dates, and pretend capital), and voting anonymously on the strongest idea.

## Product Purpose
Strategy Arena turns trading-rule comparison into a lively, fair, editorial weekly contest. Every participant writes a plain-English rule; Krexa decodes and backtests all entries under identical conditions; and users browse anonymized entries and cast anonymous votes. Success means entrants learn why one rule outperformed or survived drawdowns better than another — with zero real money at risk.

## Positioning
Unlike leaderboards that hide starting dates, capital, or fees, Strategy Arena locks every weekly entry to the **same coin, same date window, and same `$1,000` pretend capital**, while hiding entrant identity until voting closes so ideas are judged on merit and honest results.

## Operating Context
- Source code and data live in `strategyArena/`; served at `/arena` on `https://krexa-examples.vercel.app` (thin root wrapper routes in `app/arena/*` and `app/api/arena/*`).
- Powered server-side by Krexa's Partner API (`POST /decode`, `POST /backtest`).
- Server-side `kxp_test_` key only (`KREXA_KEY`); no live trading, no wallets, no user-supplied API keys in the browser.
- Shared developer limits: `60` req/min (test key), `100` decodes/day, resetting at `00:00 UTC`.

## Capabilities and Constraints
- **Confirmed v1 capabilities:**
  - Weekly contest metadata (locked coin, `YYYY-MM-DD` date window, `$1,000` pretend capital).
  - Plain-English rule submission (`POST /decode` → `POST /backtest` with `assumeStandard: true`, identical settings for every entry, cached to protect daily quota).
  - Anonymous browsing and anonymous voting (duplicate-vote guard per browser/user ID without revealing entrant identity).
  - Clear handling for refused backtests (`isRefused()`), `< 5`-trade low-sample warnings, `429 rate_limited` / `daily_limit`, and real API errors.
  - Real data only — no mock submissions, sample returns, or fake vote counts.
- **Required disclaimer:** Practice only. Backtests use past prices and don't guarantee future results. Not financial advice.
- **Undecided / pending:** Visual identity and screen structure (next step: `/impeccable shape`); long-term database persistence across serverless cold starts (file store in `/tmp` is ephemeral on Vercel).

## Brand Commitments
- **Name:** Strategy Arena
- **Tone:** Lively, fair, and editorial. Always framed as practice only, never financial advice.

## Evidence on Hand
- Krexa Partner API docs (`https://krexa.xyz/docs/partner/endpoints`): `POST /decode`, `POST /backtest`.
- Verified live `POST /decode` and `POST /backtest` schemas from earlier checks in this repo (`BTC`, `ETH`, `SOL`, `DOGE`, `YYYY-MM-DD`, `net: { pct, days, annualisedPct }`, `trades`, `maxDrawdownPct`, `costDragPct`, `refused`, `reason`, `curve`).

## Product Principles
1. **Identical test conditions:** Every entry in a weekly contest runs on the exact same coin, date window, and pretend capital.
2. **Blind, anonymous judging:** Hide author identity during voting so entries are judged on rule clarity and real backtest results.
3. **Honest about sample size and refusals:** Flag `< 5`-trade results clearly and show real `isRefused()` reasons instead of hiding them.
4. **Real data only:** Never invent entries, fake votes, or mock returns.
5. **Respect API limits:** Cache decodes and backtests so repeated views never spend daily quota.

## Accessibility & Inclusion
- Keyboard-accessible submission form, entry cards, and voting controls; readable contrast; clear loading, empty, refused, voted, and error states announced to assistive technologies.
