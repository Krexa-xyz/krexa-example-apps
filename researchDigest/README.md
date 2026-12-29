# research-digest

Generates a daily trading-strategy research digest using Krexa's Partner API:

1. Starts a research run (`POST /research`).
2. Polls `GET /research/:id` until finished (with timeout and max-poll guardrails).
3. Extracts trading rules, runs `decode` → `backtest` with `$1,000` of pretend capital, and records any `isRefused()` reasons.
4. Saves `digests/YYYY-MM-DD.json` and renders:
   - `digests/YYYY-MM-DD.html` — static HTML page with one card per rule.
   - `digests/YYYY-MM-DD.md` — concise Markdown for Discord or Telegram.

> **Safety note: Test keys only, no live trading.**
> `src/digest.ts` enforces that `KREXA_KEY` starts with `kxp_test_` and refuses to run with a `kxp_live_` key. Never print, log, or commit your API key.

## Setup

Requires **Node.js 20+**.

```bash
npm install
cp .env.example .env
# Edit .env and add your test key:
# KREXA_KEY=kxp_test_...
```

Build, typecheck, and run unit tests:

```bash
npm run typecheck
npm test
```

Run a digest manually and render HTML + Markdown:

```bash
KREXA_KEY="kxp_test_..." npm run digest -- "BTC mean reversion strategies" hyperliquid
npm run render -- digests/YYYY-MM-DD.json
```

## Developer Account Daily Limits

From [Krexa Partner API Endpoints, Limits and Errors](https://krexa.xyz/docs/partner/endpoints) (daily limits reset at `00:00 UTC`):

| Limit | Developer account | Partner org |
| --- | --- | --- |
| Requests per minute, test key | 60 | 60 |
| Requests per minute, live key | 300 | 300 |
| Decodes and code tests per org per day | 100 | 500 |
| Deep backtests per org per day | 5 | 50 |
| Research runs per org per day | 5 | 50 |
| Paper agents made per org per day | 20 | 100 |
| Paper agents per org, running or paused | 5 | 50 |
| Chat turns per end user per day | 100 | 100 |
| Chat turns per org per day | 100 | 5,000 |

Developer accounts also share one large daily limit and do not include webhooks or AI exits.

## Automated Daily Run (GitHub Actions)

[.github/workflows/daily-digest.yml](.github/workflows/daily-digest.yml) runs every day at **06:00 UTC** (`0 6 * * *`) and supports manual runs via `workflow_dispatch`.

To enable it:
1. Make sure this directory is the root of your GitHub repository (GitHub Actions only runs workflows at `<repo-root>/.github/workflows/`).
2. Add a repository secret named `KREXA_KEY` containing a **test key** (`kxp_test_...`).
3. Ensure Actions has write permission to push the generated `digests/` files.

## Disclaimer

Backtests use past prices and don't guarantee future results. Not financial advice.
