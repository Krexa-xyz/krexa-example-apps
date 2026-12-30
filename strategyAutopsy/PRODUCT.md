# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Next.js 16 (App Router) + TypeScript + `@krexa-xyz/sdk`, stored in `strategyAutopsy/` and mounted at **`/autopsy`** inside the unified `krexa-examples` site (completing the **3×3 grid** of 9 apps on one Vercel URL).

## Users
- **Primary users:** Beginner and hobby traders who ran a plain-English trading rule, saw it lose money or underperform buy-and-hold, and want to know *why* instead of guessing.
- **Situation & job:** Submitting a trading rule to inspect **real historical evidence** — fee drag, drawdown, worst 30-day window, low trade count, benchmark gap, missing stop-loss, and optional stop/threshold retests.

## Product Purpose
Strategy Autopsy investigates why a trading rule struggled on past prices by retesting it through Krexa's real `/decode` and `/backtest` endpoints and laying out the evidence honestly. Success means a trader leaves with specific, testable hypotheses (not false certainty) about what dragged the rule down.

## Positioning
Unlike pass/fail backtest badges that only show one final percentage, Strategy Autopsy surfaces Krexa's real **risk flags**, **cost drag**, **benchmark comparison**, **monthly P&L distribution**, and **worst/best windows** — reporting evidence clearly while never claiming certainty about the future.

## Operating Context
- Source code and styles live in `strategyAutopsy/`; served at `/autopsy` on `https://krexa-examples.vercel.app` (thin root wrapper routes in `app/autopsy/*` and `app/api/autopsy/*`).
- Powered server-side by Krexa's Partner API (`POST /decode`, `POST /backtest`).
- Server-side `kxp_test_` key only (`KREXA_KEY`); no live trading, no wallets, no user-supplied API keys in the browser.
- Shared developer limits: `60` req/min (test key), `100` decodes/day, resetting at `00:00 UTC`.

## Capabilities and Constraints
- **Confirmed v1 capabilities:**
  - Plain-English rule intake (`POST /decode` → `POST /backtest` with `$1,000` pretend money, `assumeStandard: true`, cached server-side).
  - Evidence breakdown pulled strictly from real Krexa response fields: `net`, `gross`, `costDragPct`, `costPaidUsd`, `trades`, `maxDrawdownPct`, `benchmarkPct`, `worstWindowPct`, `bestWindowPct`, `risk[]`, `months[]`, `curve[]`, `grade`.
  - Clear handling for `isRefused()`, `< 5`-trade low-sample cautions, `429 rate_limited`/`daily_limit`, and real API errors.
  - Zero mock data, fake forensic scores, or invented causes.
- **Required honesty framing:** Reports **evidence, not certainty**. Not financial advice.
- **Required disclaimer:** Backtests use past prices and don't guarantee future results. Not financial advice.
- **Undecided / pending:** Visual identity and screen layout (next step: `/impeccable shape`).

## Brand Commitments
- **Name:** Strategy Autopsy
- **Tone:** Sharp, curious, and honest. Always framed as evidence (not certainty) and never financial advice.

## Evidence on Hand
- Verified live `POST /decode` and `POST /backtest` schemas from earlier checks in this repo (including `risk[]` with `id`/`headline`/`detail`/`severity`, `months[]`, `worstWindowPct`, `bestWindowPct`, `benchmarkPct`, `costDragPct`, `costPaidUsd`, `maxDrawdownPct`, `grade`, `curve`).

## Product Principles
1. **Evidence, not certainty:** Point to real fees, drawdowns, windows, and risk flags — never pretend one backtest proves a rule is permanently broken or fixed.
2. **Real API fields only:** Never invent forensic scores or synthetic causes.
3. **Explain the damage plainly:** Translate `costDragPct`, `benchmarkPct`, and `maxDrawdownPct` into clear cause-and-effect findings.
4. **Respect API limits:** Decode once per rule and cache backtests so inspections never waste daily quota.

## Accessibility & Inclusion
- Keyboard-accessible form, findings, and comparison controls; readable contrast; clear loading, refused, and error states announced to assistive technologies.
