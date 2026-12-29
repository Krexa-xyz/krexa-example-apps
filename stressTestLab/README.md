# stress-test-lab

A Next.js 16 (App Router, TypeScript) web app that uses `@krexa-xyz/sdk` to decode plain-English trading rules, generate deterministic strategy variations, and stress-test them with pretend capital.

> **Safety note:** Test keys only (`kxp_test_...`). No live trading. Never print, log, or commit `KREXA_KEY`.

## Setup

Requires **Node.js 20+**.

```bash
npm install
cp .env.example .env
# Add your test key to .env:
# KREXA_KEY=kxp_test_...
npm run dev
```

## Scripts

- `npm run dev` — start the Next.js dev server (`--webpack`)
- `npm run build` — build the Next.js app (`--webpack`)
- `npm run build:cli` — compile `shared/` and `src/` with `tsconfig.cli.json`
- `npm run typecheck` — run strict TypeScript checks
- `npm test` — build CLI modules and run unit tests (`node --test`)

## Developer Limits & Request Budget

`shared/krexa.ts` enforces an in-memory `RequestBudget` that stops **before** hitting the documented [Krexa Partner API developer limits](https://www.krexa.xyz/docs/partner/endpoints) (default safety reserve: `1` under each cap, daily counters reset at `00:00 UTC`):

| Limit | Documented cap | Default safe cap |
| --- | --- | --- |
| Requests per minute (test key) | 60 | 59 |
| Decodes / code tests per day | 100 | 99 |
| Deep backtests per day | 5 | 4 |

## Strategy Variations (`src/variations.ts`)

`generateVariations(baseText, { max = 15, anchorDate })` deterministically generates up to 15 unique variations across:
- **Baseline** (the original prompt)
- **Numeric parameters** (e.g., RSI threshold pairs and indicator periods)
- **Assets** (`BTC`, `ETH`, `SOL`)
- **Chart timeframes** (`1 hour`, `4 hour`, `1 day`, `1 week`)
- **Date windows (`from` / `to`)** — **included** because both the docs (`POST /backtest` → `{ decodeId, capital?, from?, to?, symbol? }`) and `@krexa-xyz/sdk@0.1.0` (`BacktestInput.from?`, `to?`) document date-range support.

## Undocumented Items

- Exact `run` payload schema returned by `GET /deep-backtest/:decodeId?venue=` (typed as `Loose` in `@krexa-xyz/sdk@0.1.0`).
- Allowed `venue` enum values (typed as `string` in the SDK).

## Deploy to Vercel

1. Push `stressTestLab` to GitHub (`.env` and `results/` are gitignored).
2. Import the repo at [vercel.com/new](https://vercel.com/new) and set **Root Directory** to **`stressTestLab`**.
3. Keep Framework Preset as **Next.js**.
4. Add Environment Variable **`KREXA_KEY`** = `kxp_test_...` (server-side only; never prefix with `NEXT_PUBLIC_`).
5. Click **Deploy**.

Notes:
- Vercel's filesystem is read-only, so `POST /api/stress-test` sets `persist: !Boolean(process.env.VERCEL)` and streams results directly to the browser.
- `app/api/stress-test/route.ts` sets `maxDuration = 300` so multi-variation runs have room to finish.

## Disclaimer

Backtests use past prices and don't guarantee future results. Not financial advice.
