# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Next.js 16 (App Router) + TypeScript + `@krexa-xyz/sdk` (deployed on Vercel, matching `researchDigest` and `stressTestLab`).

## Users
- **Primary users:** Friends, college trading/finance clubs, and beginner traders learning how rule-based strategies behave on real historical data.
- **Situation & job:** Running friendly, low-stakes head-to-head matchups between two trading ideas written in plain English to see which rule holds up better under identical market conditions.

## Product Purpose
Strategy Battle is a standalone web app where two plain-English trading rules compete on the exact same coin, date range, and pretend starting capital. Success means users can run a fair, instant comparison, see a clear winner backed by real historical metrics, and understand why a rule won, lost, or could not be tested — without risking real money.

## Positioning
Unlike generic strategy testers or live trading terminals, Strategy Battle puts two plain-English ideas side by side in a head-to-head arena with identical inputs, turning backtesting into a competitive, social, and honest learning exercise for beginners and clubs.

## Operating Context
- Used in browsers during club sessions, group hangouts, and solo practice.
- Powered server-side by the Krexa Partner API (`@krexa-xyz/sdk`: `decode`, `backtest`, `isRefused`).
- Test keys only (`kxp_test_...`) stored server-side in `KREXA_KEY` (`.env` / Vercel env vars); no live trading, no wallets, no user-supplied API keys in the browser.
- Shared developer account limits: 60 requests/minute (test key), 100 decodes/day, 5 deep backtests/day (resets at `00:00 UTC`).

## Capabilities and Constraints
- **Confirmed core workflow:**
  - Enter two competing plain-English trading rules (Corner A vs Corner B) plus shared coin (`symbol`), date window (`from` / `to`), and pretend starting capital (`capital`).
  - Run `decode` → `backtest` for both rules against the exact same parameters.
  - Display a head-to-head scorecard comparing **Net Return**, **Max Drawdown**, **Trades**, and **Cost Drag** with a clear **Winner** badge.
  - If either rule is refused (`isRefused()`), handle it honestly by showing the refusal reason instead of crashing.
  - Enforce a server-side `RequestBudget` stopping before developer rate/daily limits, with retry/backoff, `Retry-After`, and clear error handling for all documented API error codes.
- **Undecided / deferred:** Shareable chat cards/links and preset club matchups are not committed for v1.
- **Required disclaimer:** Backtests use past prices and don't guarantee future results. Not financial advice.

## Brand Commitments
- **Name:** Strategy Battle
- **Tone:** Competitive, playful, and honest. Always framed as practice with pretend money, never financial advice.

## Evidence on Hand
- Krexa Partner API docs (`https://krexa.xyz/developers`, `https://www.krexa.xyz/docs/partner/scripts`, `https://www.krexa.xyz/docs/partner/endpoints`) and verified `@krexa-xyz/sdk@0.1.0` contract.
- Confirmed live `POST /backtest` fields from earlier checks in this workspace: `net: { pct, days, annualisedPct }`, `trades`, `maxDrawdownPct`, `costDragPct`, `benchmarkPct`, `refused`, `reason`.

## Product Principles
1. **Fair matchup by construction:** Both rules always run on the exact same coin, date range, and pretend capital.
2. **Playful rivalry, honest numbers:** Make comparisons fun and decisive while never hiding drawdowns, costs, losing results, or refusals.
3. **Beginner-first clarity:** Plain English in, clear side-by-side verdict out — no jargon or coding required.
4. **Practice only, zero risk:** Server-side `kxp_test_` keys only; no live trading and clear disclaimers on every result.

## Accessibility & Inclusion
- Keyboard-accessible forms and controls, clear readable contrast, descriptive labels, and results communicated with text/badges rather than color alone.
