# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Next.js 16 (App Router) + TypeScript + `@krexa-xyz/sdk`, mounted at **`/tutor`** inside the unified `krexa-examples` site (one Vercel URL).

## Users
- **Primary users:** People who are new to trading and want to turn a vague hunch into a clear, testable rule without feeling overwhelmed by jargon or risking real money.
- **Situation & job:** Chatting patiently through a trading idea until every essential detail (coin, timeframe/cadence, entry trigger, exit trigger) is clear enough to test on historical prices.

## Product Purpose
Strategy Tutor guides beginners step by step through a trading idea using conversation, a live readiness checklist, and a one-click historical paper test. Success means a newcomer finishes a session understanding *why* their rule worked, didn't work, or needed more detail — with zero real money at risk.

## Positioning
Unlike complex charting terminals or silent one-shot strategy testers, Strategy Tutor acts as a calm, plain-spoken coach that asks one helpful question at a time, shows exactly what pieces of the rule are ready vs. missing, and tests the finished idea with `$1,000` of pretend money.

## Operating Context
- Accessed at `/tutor` on `https://krexa-examples.vercel.app`.
- Powered server-side by Krexa's Partner API (`POST /chat/stream` SSE, `POST /decode`, `POST /backtest`).
- Server-side `kxp_test_` key only (`KREXA_KEY`); no live trading, no wallets, no user-supplied API keys in the browser.
- Shared developer limits: `60` req/min (test key), `100` decodes/day, `100` chat turns/end user/day (`100` chat turns/org/day on developer accounts), resetting at `00:00 UTC`.

## Capabilities and Constraints
- **Confirmed v1 capabilities:**
  - Guided chat powered by Krexa `POST /chat/stream` (Server-Sent Events) that gently clarifies missing details (asset, timeframe/cadence, entry, exit).
  - Live **Readiness Checklist** beside the chat showing which rule pieces are clear vs. still missing.
  - One-click **Test on Past Prices** action once ready (`POST /decode` → `POST /backtest` with `$1,000` pretend money), displaying real historical results or honest `isRefused()` reasons.
  - Real error states for all documented API error codes (`400`, `401`, `403`, `404`, `409`, `422`, `429 rate_limited`/`daily_limit`, `5xx`).
- **Undecided / deferred:** Plain-English glossary tooltips (RSI, SMA, drawdown, etc.) are not committed for v1.
- **Required disclaimer:** Backtests use past prices and don't guarantee future results. Not financial advice.

## Brand Commitments
- **Name:** Strategy Tutor
- **Tone:** Patient, plain-spoken, encouraging, and honest. Always framed as practice only, never financial advice.

## Evidence on Hand
- Krexa Partner API docs (`https://krexa.xyz/docs/partner/endpoints`): `POST /chat/stream` (SSE), `GET / DELETE /chat/sessions[/:id]`, `POST /decode`, `POST /backtest`.
- Verified live `POST /decode` and `POST /backtest` schemas from earlier checks in this repo (`BTC`, `ETH`, `SOL`, `DOGE`, `YYYY-MM-DD`, `net: { pct, days, annualisedPct }`, `trades`, `maxDrawdownPct`, `costDragPct`, `refused`, `reason`).
- **Not yet probed live:** exact SSE event names and payload shape of `POST /chat/stream` (must be probed before locking UI parsing).

## Product Principles
1. **One gentle question at a time:** Never overwhelm beginners with walls of jargon or forms.
2. **Show progress openly:** The Readiness Checklist always reflects what is clear and what still needs an answer.
3. **Honest about limits and refusals:** Never guess missing rules, hide losing results, or invent mock numbers.
4. **Practice only, zero risk:** Server-side `kxp_test_` key only, pretend capital only, and clear disclaimers on every result.

## Accessibility & Inclusion
- Keyboard-accessible chat input, controls, and checklist; readable contrast; clear loading, streaming, empty, and error states announced to assistive technologies.
