import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

function loadKeyFromEnvLocal() {
  if (process.env.KREXA_KEY) return process.env.KREXA_KEY.trim();
  const envLocal = path.join(process.cwd(), '.env.local');
  if (existsSync(envLocal)) {
    const raw = readFileSync(envLocal, 'utf8');
    const line = raw.split(/\r?\n/).find((l) => l.startsWith('KREXA_KEY='));
    if (line) return line.slice('KREXA_KEY='.length).trim().replace(/^['"]|['"]$/g, '');
  }
  const fallback = path.join(process.cwd(), 'strategyBattle', '.env');
  if (existsSync(fallback)) {
    const raw = readFileSync(fallback, 'utf8');
    const line = raw.split(/\r?\n/).find((l) => l.startsWith('KREXA_KEY='));
    if (line) return line.slice('KREXA_KEY='.length).trim().replace(/^['"]|['"]$/g, '');
  }
  return '';
}

const apiKey = loadKeyFromEnvLocal();
if (!apiKey) {
  console.error('No KREXA_KEY found in .env.local or environment.');
  process.exit(1);
}

const BASE = 'https://api.krexa.xyz/api/v1/partner';
const headers = {
  'X-API-Key': apiKey,
  'Krexa-End-User': 'lookalike_compare_probe',
  'Content-Type': 'application/json',
};

// 1. GET /leaderboard
const lbRes = await fetch(`${BASE}/leaderboard`, {
  headers,
  signal: AbortSignal.timeout(30_000),
});
const lbJson = await lbRes.json();
console.log('=== GET /leaderboard ===');
console.log('status:', lbRes.status);
console.log('topKeys:', Object.keys(lbJson));
console.log('total:', lbJson.total, 'generatedAt:', lbJson.generatedAt, 'poolDegraded:', lbJson.poolDegraded);
const sample = Array.isArray(lbJson.leaderboard) ? lbJson.leaderboard.slice(0, 2) : [];
console.log('sampleEntries:', JSON.stringify(sample, null, 2));

// 2. POST /decode
const ruleText = 'On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close.';
const decRes = await fetch(`${BASE}/decode`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ text: ruleText }),
  signal: AbortSignal.timeout(90_000),
});
const decJson = await decRes.json();
console.log('\n=== POST /decode ===');
console.log('status:', decRes.status);
console.log(JSON.stringify(decJson, null, 2));

if (!decJson?.id) {
  console.error('No decode id returned; stopping.');
  process.exit(0);
}

// 3. POST /backtest
const btRes = await fetch(`${BASE}/backtest`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ decodeId: decJson.id, capital: 1000, symbol: 'BTC' }),
  signal: AbortSignal.timeout(90_000),
});
const btJson = await btRes.json();
console.log('\n=== POST /backtest ===');
console.log('status:', btRes.status);
// Truncate long arrays like curve/fills/bars so output is readable
const summaryBt = { ...btJson };
if (Array.isArray(summaryBt.curve)) {
  summaryBt.curve = { length: summaryBt.curve.length, first: summaryBt.curve[0], last: summaryBt.curve[summaryBt.curve.length - 1] };
}
if (Array.isArray(summaryBt.fills)) {
  summaryBt.fills = { length: summaryBt.fills.length, first: summaryBt.fills[0] };
}
if (Array.isArray(summaryBt.bars)) {
  summaryBt.bars = { length: summaryBt.bars.length, first: summaryBt.bars[0], last: summaryBt.bars[summaryBt.bars.length - 1] };
}
console.log(JSON.stringify(summaryBt, null, 2));
