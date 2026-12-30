# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Next.js 16 (App Router) + TypeScript + `@krexa-xyz/sdk`, stored in `strategyPet/` and mounted at **`/pet`** inside the unified `krexa-examples` site (one Vercel URL).

## Users
- **Primary users:** Beginners and students who want an approachable, memorable way to watch how a plain-English trading rule behaves over time without staring at intimidating charts or risking real money.
- **Situation & job:** Turning a trading idea into a living virtual pet whose mood reflects its real Krexa paper agent's profit, loss, drawdown, and trade activity.

## Product Purpose
Strategy Pet makes paper trading tangible and intuitive for newcomers. A user writes a trading rule in plain English, Krexa decodes and launches a paper agent (`$1,000` pretend money), and an expressive creature reflects the agent's real P&L state — celebrating steady gains, looking thoughtful while waiting for a signal, and looking bruised/sleepy during losses — while explaining every mood honestly in plain words.

## Positioning
Unlike dry paper-trading dashboards that hide risk behind tiny percentages, Strategy Pet translates real P&L, trades, and pauses into a warm, readable companion that **never sugarcoats losses** or disguises pretend money as real returns.

## Operating Context
- Source code and data live in `strategyPet/`; served at `/pet` on `https://krexa-examples.vercel.app` (thin root wrapper routes in `app/pet/*` and `app/api/pet/*`).
- Powered server-side by Krexa's Partner API (`POST /decode`, `POST /backtest`, `POST /paper`, `GET /paper`, `GET /paper/:id/summary`, `POST /paper/:id/pause`, `POST /paper/:id/resume`, `POST /paper/:id/stop`, `DELETE /paper/:id`).
- Server-side `kxp_test_` key only (`KREXA_KEY`); no live trading, no wallets, no user-supplied API keys in the browser.
- Shared developer limits: `60` req/min (test key), `100` decodes/day, `20` paper agents made/day, `5` paper agents running or paused at once, resetting at `00:00 UTC`.

## Capabilities and Constraints
- **Confirmed v1 capabilities:**
  - Create a pet from a plain-English trading rule (`POST /decode` → optional quick `POST /backtest` check → `POST /paper` with `$1,000` pretend money).
  - Creature mood driven **strictly** by real `GET /paper/:id/summary` numbers (no fake P&L or simulated moods).
  - Full pet care controls mapped directly to Krexa endpoints: **Check in / Refresh**, **Pause**, **Resume**, **Stop / Retire**, and **Release (Delete)** while respecting the 5 running/paused agent limit.
  - Honest `isRefused()` reasons, low-trade notes, and clear error states for `429 rate_limited`/`daily_limit`, `401`, `403`, `404`, `409`, and timeouts.
- **Required disclaimer:** Pretend money only. Backtests and paper trading use past or simulated prices and don't guarantee future results. Not financial advice.
- **Undecided / pending:** Visual identity and screen layout (next step: `/impeccable shape`).

## Brand Commitments
- **Name:** Strategy Pet
- **Tone:** Warm, playful, and honest. Always framed as pretend money only, never financial advice.

## Evidence on Hand
- Krexa Partner API docs (`https://krexa.xyz/docs/partner/endpoints`): `POST /decode`, `POST /backtest`, `POST /paper`, `GET /paper`, `GET /paper/:id/summary`, `POST /paper/:id/pause`, `/resume`, `/stop`, `DELETE /paper/:id`.
- Verified live `POST /decode` and `POST /backtest` schemas from earlier checks in this repo.
- **To be verified live before locking mood mapping:** exact `GET /paper/:id/summary` field names when starting a real paper agent.

## Product Principles
1. **Real mood only:** Creature emotions mirror real paper-agent P&L, status, and trade activity — never fake animations pretending to make money.
2. **Playful, never reckless:** Cute framing never hides losses, drawdowns, or refusals.
3. **Respect the 5-pet limit:** Show active/paused count clearly (`X/5`) and let users pause, stop, or retire pets cleanly.
4. **Pretend money only:** Server-side `kxp_test_` key only; zero live trading.
5. **Accessible & gentle:** Respect `prefers-reduced-motion`, readable contrast, and plain-English explanations for every state.

## Accessibility & Inclusion
- Keyboard-accessible creation form, pet selector, and care controls; `aria-label` descriptions for every SVG creature state; `aria-live="polite"` mood announcements; `prefers-reduced-motion` support.
