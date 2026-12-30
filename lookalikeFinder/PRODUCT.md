# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Next.js 16 (App Router) + TypeScript + `@krexa-xyz/sdk`, stored in `lookalikeFinder/` and mounted at **`/lookalike`** inside the unified `krexa-examples` site (one Vercel URL).

## Users
- **Primary users:** Curious beginner and hobby traders who browse public trading leaderboards and wonder what kind of rule *might* produce a similar return, drawdown, and trade pace.
- **Situation & job:** Comparing well-known trading styles (plus their own plain-English ideas) against real public leaderboard performance — without assuming a match reveals anyone's real strategy.

## Product Purpose
Lookalike Finder backtests a curated set of popular trading styles (and optional custom plain-English rules) on past prices, then compares their net return, max drawdown, and trade frequency against public leaderboard entries to highlight which styles produce the closest profile. Success means users come away understanding the *shape* of a performance profile (return vs. risk vs. activity) and the difference between numerical similarity and proof of how a trader actually trades.

## Positioning
Unlike "copy-trading" dashboards that imply you can reverse-engineer a top trader, Lookalike Finder treats every match strictly as a **statistical lookalike**: same neighborhood of numbers on past prices, never the trader's actual strategy.

## Operating Context
- Source code and data live in `lookalikeFinder/`; served at `/lookalike` on `https://krexa-examples.vercel.app` (thin root wrapper routes in `app/lookalike/*` and `app/api/lookalike/*`).
- Powered server-side by Krexa's Partner API (`GET /leaderboard`, `POST /decode`, `POST /backtest`).
- Server-side `kxp_test_` key only (`KREXA_KEY`); no live trading, no wallets, no user-supplied API keys in the browser.
- Shared developer limits: `60` req/min (test key), `100` decodes/day, resetting at `00:00 UTC`.

## Capabilities and Constraints
- **Confirmed v1 capabilities:**
  - Browse real public leaderboard entries from `GET /leaderboard` (no mock entries or fallback numbers).
  - Curated preset trading styles (e.g., RSI bounce, moving-average trend, breakout, dip-buying) tested via `POST /decode` → `POST /backtest`, plus an option for users to enter a custom plain-English style to test alongside them.
  - Honest similarity comparison across **net return**, **max drawdown**, and **trade frequency**, labeled as **Close match**, **Partial**, or **Distant**, with explicit differences shown side by side.
  - Clear handling for refused backtests (`isRefused()`), rate limits (`429 rate_limited` / `daily_limit`), and real API errors.
- **Required honesty framing:** Every match explicitly states that similar numbers never mean a trader's actual strategy.
- **Required disclaimer:** Backtests use past prices and don't guarantee future results. Not financial advice.
- **Not yet probed live:** exact response shape and fields of `GET /leaderboard` (must be probed with a real call before locking UI types or similarity math).

## Brand Commitments
- **Name:** Lookalike Finder
- **Tone:** Curious, precise, and honest. Always framed as exploration and practice, never financial advice or copy-trading.

## Evidence on Hand
- Krexa Partner API docs (`https://krexa.xyz/docs/partner/endpoints`): `GET /leaderboard`, `POST /decode`, `POST /backtest`.
- Verified live `POST /decode` and `POST /backtest` schemas from earlier checks in this repo (`BTC`, `ETH`, `SOL`, `DOGE`, `YYYY-MM-DD`, `net: { pct, days, annualisedPct }`, `trades`, `maxDrawdownPct`, `costDragPct`, `refused`, `reason`).
- **Absence not to fabricate:** `GET /leaderboard` response shape has not been captured live in this repo yet.

## Product Principles
1. **Numbers, not mind-reading:** A lookalike match compares outcomes (return, drawdown, trade count) — never claim it reveals a trader's real rules.
2. **Honest about differences:** Show where a style *diverges* from the leaderboard entry just as clearly as where it matches.
3. **Real data only:** No mock leaderboard rows, sample backtests, or fallback numbers.
4. **Curated start, room to explore:** Give beginners familiar preset styles right away, plus a custom plain-English slot to test their own hunch.
5. **Respect API limits:** Cache decodes and backtests, avoid redundant calls, and surface clear errors when limits are hit.

## Accessibility & Inclusion
- Keyboard-accessible style picker, leaderboard selector, custom rule input, and comparison controls; readable contrast; clear loading, empty, refused, and error states announced to assistive technologies.
