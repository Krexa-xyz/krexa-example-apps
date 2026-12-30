# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Next.js 16 (App Router) + TypeScript + `@krexa-xyz/sdk`, stored in `strategyBreedingLab/` and mounted at **`/breeding`** inside the unified `krexa-examples` site (one Vercel URL).

## Users
- **Primary users:** Beginner and hobby traders and students exploring how combining parts of two plain-English trading rules changes real backtest results.
- **Situation & job:** Picking two parent strategies, blending their entry, exit, or risk-limit traits into a child rule, testing both parents and the child on identical past prices, and tracking each generation in a visual family tree.

## Product Purpose
Strategy Breeding Lab lets newcomers experiment creatively with strategy design without writing code or risking real money. Users pair two parent rules, choose how to combine them into a child rule, decode and backtest every generation through Krexa under the same coin, dates, and `$1,000` pretend capital, and compare whether the child genuinely outperformed its parents — or was merely noise.

## Positioning
Unlike opaque "AI genetic optimizer" black boxes that output thousands of unexplainable tweaks, Strategy Breeding Lab keeps every trait human-readable in plain English, limits each generation to clear **Parent A + Parent B → Child** lineage, and flags overfitting/low-trade results honestly.

## Operating Context
- Source code and styles live in `strategyBreedingLab/`; served at `/breeding` on `https://krexa-examples.vercel.app` (thin root wrapper routes in `app/breeding/*` and `app/api/breeding/*`).
- Powered server-side by Krexa's Partner API (`POST /decode`, `POST /backtest`).
- Server-side `kxp_test_` key only (`KREXA_KEY`); no live trading, no wallets, no user-supplied API keys in the browser.
- Shared developer limits: `60` req/min (test key), `100` decodes/day, resetting at `00:00 UTC`.

## Capabilities and Constraints
- **Confirmed v1 capabilities:**
  - Select two parent plain-English trading rules (from curated starter pairs or custom rules).
  - Combine traits transparently (e.g., *Entry from A + Exit from B*, *Stop-loss from B*, or custom blended sentence) into a child rule.
  - Decode once per unique rule and backtest under identical settings (`symbol`, `from`, `to`, `$1,000` pretend money, `assumeStandard: true`, server-side cache).
  - Visual lineage / family tree showing every generation (`Gen 0` parents → `Gen 1` child → `Gen 2+`), real `net.pct`, `trades`, `maxDrawdownPct`, and honest `< 5`-trade / `isRefused()` flags.
  - Zero mock results, fake fitness scores, or invented returns.
- **Required honesty framing:** Practice only. More tweaking raises the risk of overfitting past prices. Backtests don't guarantee future results. Not financial advice.
- **Undecided / pending:** Visual identity and screen structure (next step: `/impeccable shape`).

## Brand Commitments
- **Name:** Strategy Breeding Lab
- **Tone:** Inventive, playful, and honest. Always framed as practice only, never financial advice.

## Evidence on Hand
- Krexa Partner API docs (`https://krexa.xyz/docs/partner/endpoints`): `POST /decode`, `POST /backtest`.
- Verified live `POST /decode` and `POST /backtest` schemas from earlier checks in this repo (`BTC`, `ETH`, `SOL`, `DOGE`, `YYYY-MM-DD`, `net`, `trades`, `maxDrawdownPct`, `costDragPct`, `refused`, `reason`, `curve`).

## Product Principles
1. **Readable genetics:** Every child rule is a clear, editable plain-English sentence — never a black-box formula.
2. **Fair comparisons:** Parents and children always test on the exact same coin, date window, and `$1,000` pretend capital.
3. **Honest about overfitting:** Flag low trade counts (`< 5`) and remind users that breeding for past winners can fit noise.
4. **Real data only:** Every metric in the family tree comes from a real Krexa backtest.
5. **Respect API limits:** Cache decodes and backtests so revisiting a family tree never spends daily quota.

## Accessibility & Inclusion
- Keyboard-accessible trait selectors, lineage cards, and forms; readable contrast; clear loading, refused, and error states announced to assistive technologies.
