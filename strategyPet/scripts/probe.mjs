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
const END_USER = 'strategy_pet_probe';
const baseHeaders = {
  'X-API-Key': apiKey,
  'Krexa-End-User': END_USER,
  'Content-Type': 'application/json',
};

// 1. POST /decode
const decRes = await fetch(`${BASE}/decode`, {
  method: 'POST',
  headers: { ...baseHeaders, 'Idempotency-Key': randomUUID() },
  body: JSON.stringify({
    text: 'On the 1 day chart, buy SOL when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close.',
  }),
  signal: AbortSignal.timeout(90_000),
});
const decJson = await decRes.json();
console.log('=== POST /decode ===');
console.log('status:', decRes.status);
console.log(JSON.stringify({
  id: decJson.id,
  confidence: decJson.confidence,
  backtestable: decJson.backtestable,
  deployable: decJson.deployable,
  deployRefusal: decJson.deployRefusal,
  symbol: decJson.strategy?.symbol,
  venue: decJson.strategy?.order?.venue,
}, null, 2));

if (!decJson?.id) process.exit(1);

// 2. POST /paper
const paperRes = await fetch(`${BASE}/paper`, {
  method: 'POST',
  headers: { ...baseHeaders, 'Idempotency-Key': randomUUID() },
  body: JSON.stringify({
    decodeId: decJson.id,
    venue: 'solana',
    name: 'Sprout Probe Pet',
    startUsd: 1000,
  }),
  signal: AbortSignal.timeout(90_000),
});
const paperJson = await paperRes.json();
console.log('\n=== POST /paper ===');
console.log('status:', paperRes.status);
console.log(JSON.stringify(paperJson, null, 2));

const agentId = paperJson?.agent?.id ?? paperJson?.id;
if (!agentId) process.exit(0);

// 3. GET /paper/:id/summary
const sumRes = await fetch(`${BASE}/paper/${agentId}/summary`, {
  headers: baseHeaders,
  signal: AbortSignal.timeout(30_000),
});
const sumJson = await sumRes.json();
console.log('\n=== GET /paper/:id/summary ===');
console.log('status:', sumRes.status);
console.log(JSON.stringify(sumJson, null, 2));

// 4. Clean up immediately with POST /paper/:id/stop (free the slot!)
const stopRes = await fetch(`${BASE}/paper/${agentId}/stop`, {
  method: 'POST',
  headers: baseHeaders,
  signal: AbortSignal.timeout(30_000),
});
console.log('\n=== CLEANUP POST /paper/:id/stop ===');
console.log('status:', stopRes.status);
