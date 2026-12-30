import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

function loadKey() {
  if (process.env.KREXA_KEY) return process.env.KREXA_KEY.trim();
  const candidates = [
    path.join(process.cwd(), '.env.local'),
    path.join(process.cwd(), 'strategyBattle', '.env'),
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
  'Krexa-End-User': 'arena_schema_probe',
  'Content-Type': 'application/json',
};

// Fixed round settings for probe: SOL, 2025-01-01 to 2025-12-31, $1,000
const ruleText = 'On the 1 day chart, buy SOL when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close.';

const decRes = await fetch(`${BASE}/decode`, {
  method: 'POST',
  headers: { ...headers, 'Idempotency-Key': randomUUID() },
  body: JSON.stringify({ text: ruleText }),
  signal: AbortSignal.timeout(90_000),
});
const decJson = await decRes.json();
console.log('=== POST /decode ===');
console.log('status:', decRes.status);
console.log('rateLimit:', {
  limit: decRes.headers.get('x-ratelimit-limit'),
  remaining: decRes.headers.get('x-ratelimit-remaining'),
  reset: decRes.headers.get('x-ratelimit-reset'),
});
console.log('keys:', Object.keys(decJson));
console.log(JSON.stringify({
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
}, null, 2));

if (!decJson?.id) process.exit(0);

const btRes = await fetch(`${BASE}/backtest`, {
  method: 'POST',
  headers: { ...headers, 'Idempotency-Key': randomUUID() },
  body: JSON.stringify({
    decodeId: decJson.id,
    symbol: 'SOL',
    from: '2025-01-01',
    to: '2025-12-31',
    capital: 1000,
    assumeStandard: true,
  }),
  signal: AbortSignal.timeout(90_000),
});
const btJson = await btRes.json();
console.log('\n=== POST /backtest ===');
console.log('status:', btRes.status);
console.log('keys:', Object.keys(btJson));
console.log(JSON.stringify({
  refused: btJson.refused,
  reason: btJson.reason,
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
  curveLength: Array.isArray(btJson.curve) ? btJson.curve.length : 0,
  curveSample: Array.isArray(btJson.curve) ? [btJson.curve[0], btJson.curve[btJson.curve.length - 1]] : [],
  fillsLength: Array.isArray(btJson.fills) ? btJson.fills.length : 0,
  grade: btJson.grade ? { score: btJson.grade.score, worked: btJson.grade.worked, verdict: btJson.grade.verdict } : null,
}, null, 2));
