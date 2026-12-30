import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

function loadKey() {
  if (process.env.KREXA_KEY) return process.env.KREXA_KEY.trim();
  const candidates = [
    path.join(process.cwd(), '.env.local'),
    path.join(process.cwd(), 'strategyBattle', '.env'),
    path.join(process.cwd(), 'researchDigest', '.env'),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, 'utf8');
    const line = raw.split(/\r?\n/).find((l) => l.startsWith('KREXA_KEY='));
    if (line) return line.slice('KREXA_KEY='.length).trim().replace(/^['"]|['"]$/g, '');
  }
  return '';
}

const apiKey = loadKey();
if (!apiKey) {
  console.error('No KREXA_KEY found.');
  process.exit(1);
}

const BASE = 'https://api.krexa.xyz/api/v1/partner';
const headers = {
  'X-API-Key': apiKey,
  'Krexa-End-User': 'strategy_autopsy_probe',
  'Content-Type': 'application/json',
};

const ruleText =
  'On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close.';

const decRes = await fetch(`${BASE}/decode`, {
  method: 'POST',
  headers: { ...headers, 'Idempotency-Key': randomUUID() },
  body: JSON.stringify({ text: ruleText }),
  signal: AbortSignal.timeout(90_000),
});
const decJson = await decRes.json();
console.log('=== POST /decode ===');
console.log('status:', decRes.status);
console.log('topKeys:', Object.keys(decJson));
console.log(
  JSON.stringify(
    {
      id: decJson.id,
      status: decJson.status,
      cached: decJson.cached,
      confidence: decJson.confidence,
      backtestable: decJson.backtestable,
      notBacktestable: decJson.notBacktestable,
      deployable: decJson.deployable,
      notStated: decJson.notStated,
      ruleKind: decJson.strategy?.ruleKind,
      symbol: decJson.strategy?.symbol,
      cadence: decJson.strategy?.cadence,
    },
    null,
    2,
  ),
);

if (!decJson?.id) process.exit(1);

const btRes = await fetch(`${BASE}/backtest`, {
  method: 'POST',
  headers: { ...headers, 'Idempotency-Key': randomUUID() },
  body: JSON.stringify({
    decodeId: decJson.id,
    symbol: 'BTC',
    capital: 1000,
    assumeStandard: true,
  }),
  signal: AbortSignal.timeout(90_000),
});
const btJson = await btRes.json();
console.log('\n=== POST /backtest ===');
console.log('status:', btRes.status);
console.log('topKeys:', Object.keys(btJson));
console.log(
  JSON.stringify(
    {
      refused: btJson.refused,
      symbol: btJson.symbol,
      ruleKind: btJson.ruleKind,
      from: btJson.from,
      to: btJson.to,
      capital: btJson.capital,
      net: btJson.net,
      gross: btJson.gross,
      costDragPct: btJson.costDragPct,
      costPaidUsd: btJson.costPaidUsd,
      trades: btJson.trades,
      maxDrawdownPct: btJson.maxDrawdownPct,
      benchmarkPct: btJson.benchmarkPct,
      worstWindowPct: btJson.worstWindowPct,
      bestWindowPct: btJson.bestWindowPct,
      grade: btJson.grade,
      riskCount: Array.isArray(btJson.risk) ? btJson.risk.length : 0,
      riskSample: Array.isArray(btJson.risk) ? btJson.risk.slice(0, 3) : [],
      monthsCount: Array.isArray(btJson.months) ? btJson.months.length : 0,
      monthsSample: Array.isArray(btJson.months) ? btJson.months.slice(-3) : [],
      curveCount: Array.isArray(btJson.curve) ? btJson.curve.length : 0,
    },
    null,
    2,
  ),
);
