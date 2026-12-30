# Krexa Examples

Ten example web apps powered by the **Krexa Partner API** — unified under one Next.js (App Router + TypeScript) site and deployed to **`https://krexa-examples.vercel.app`**.

All apps use test keys (`kxp_test_` server-side only) and pretend/paper capital. There is no live trading.

## Included Websites

| # | App | Route | Folder | What it does |
| --- | --- | --- | --- | --- |
| 1 | **Digest Lab** | [`/digest`](https://krexa-examples.vercel.app/digest) | `researchDigest/` | Enter any market topic. Runs deep research, extracts testable trading rules, and backtests every idea with `$1,000` of pretend capital. Exports HTML, Markdown, and JSON reports. |
| 2 | **Stress Test Lab** | [`/stress-test`](https://krexa-examples.vercel.app/stress-test) | `stressTestLab/` | Turns one plain-English strategy into up to 15 deterministic variations across thresholds, assets, timeframes, and date windows with live streaming progress. |
| 3 | **Strategy Battle** | [`/battle`](https://krexa-examples.vercel.app/battle) | `strategyBattle/` | Two plain-English trading rules compete head-to-head on the same coin, dates, and pretend capital. Includes invite links, Tinker Lab with cached reruns, and optional paper-money rematch. |
| 4 | **Strategy Tutor** | [`/tutor`](https://krexa-examples.vercel.app/tutor) | `strategyTutor/` | Chat patiently through a trading idea using streaming SSE responses until it is clear enough to decode and test on past prices with `$1,000` of pretend money. |
| 5 | **Lookalike Finder** | [`/lookalike`](https://krexa-examples.vercel.app/lookalike) | `lookalikeFinder/` | A naturalist's field guide that backtests trading styles and compares their numbers against real public leaderboard entries with honest similarity labels (`Close` / `Loose` / `None`). |
| 6 | **Strategy Arena** | [`/arena`](https://krexa-examples.vercel.app/arena) | `strategyArena/` | A weekly editorial contest where plain-English rules run under identical settings, readers vote blindly, and winners run on paper trading (up to 5 agents). |
| 7 | **Strategy Pet** | [`/pet`](https://krexa-examples.vercel.app/pet) | `strategyPet/` | A storybook terrarium where your plain-English trading rule becomes a hand-drawn creature whose mood follows its real paper-agent P&L, with diary entries and a 5-pet cap. |
| 8 | **You vs Krexa** | [`/you-vs-krexa`](https://krexa-examples.vercel.app/you-vs-krexa) | `youVsKrexa/` | A kinetic arcade game where you race a 10-second clock to call Buy, Hold, or Sell before the hidden 5-day future move is revealed, then optionally run the full Krexa backtest. |
| 9 | **Strategy Autopsy** | [`/autopsy`](https://krexa-examples.vercel.app/autopsy) | `strategyAutopsy/` | A forensic broadsheet that investigates why a trading rule struggled using real risk flags, cost drag, drawdowns, monthly P&L, up to 3 single-change experiments, and a held-back 2026 check. |
| 10 | **Strategy Breeding Lab** | [`/breeding`](https://krexa-examples.vercel.app/breeding) | `strategyBreedingLab/` | A bright genetics lab where you write rules in separate parts (entry, exit, filter, risk), reject conflicts or missing parts, combine and decode a child rule, backtest child and parents identically, grow a zoomable family tree, and run one held-back 2026 Final Exam per family tree. |

## Links

- **Live Site:** https://krexa-examples.vercel.app
- **Krexa:** https://krexa.xyz
- **Developer API:** https://krexa.xyz/developers
- **API Docs:** https://krexa.xyz/docs/partner/endpoints

## Local Development

1. Configure your server-side Krexa test key in `.env.local`:
   ```bash
   KREXA_KEY=kxp_test_...
   ```
   Never expose `KREXA_KEY` to client-side code or commit `.env.local`.

2. Install dependencies and run the dev server:
   ```bash
   npm install
   npm run dev
   ```

3. Build for production:
   ```bash
   npm run build
   ```

## Disclaimer

Backtests use past prices and don't guarantee future results. Not financial advice.
