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
  'Krexa-End-User': 'strategy_arena_seed',
  'Content-Type': 'application/json',
};

const STRATEGIES = [
  {
    headline: 'SOL RSI Dip & Rebound',
    authorAlias: 'House Desk',
    ruleText:
      'On the 1 day chart, buy SOL when RSI(14) is under 35. Sell when RSI(14) is over 65. Check once per day at close.',
  },
  {
    headline: 'SOL 50-Day Moving Average Trend',
    authorAlias: 'Trend Guild',
    ruleText:
      'On the 1 day chart, buy SOL when price crosses above its 50 day moving average. Sell when price crosses below its 50 day moving average. Check once per day at close.',
  },
  {
    headline: 'SOL 20-Day Breakout Runner',
    authorAlias: 'Breakout Club',
    ruleText:
      'On the 1 day chart, buy SOL when price closes above its 20 day high. Sell when price closes below its 10 day low. Check once per day at close.',
  },
];

function sampleCurve(rawCurve) {
  if (!Array.isArray(rawCurve)) return [];
  const pts = rawCurve.filter(
    (p) => p && typeof p.day === 'string' && typeof p.equity === 'number' && Number.isFinite(p.equity),
  );
  if (pts.length <= 24) return pts;
  const step = (pts.length - 1) / 23;
  return Array.from({ length: 24 }, (_, i) => {
    const p = pts[Math.round(i * step)];
    return { day: p.day, equity: Number(p.equity.toFixed(2)) };
  });
}

const out = [];
for (const s of STRATEGIES) {
  const decRes = await fetch(`${BASE}/decode`, {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({ text: s.ruleText }),
    signal: AbortSignal.timeout(90_000),
  });
  const dec = await decRes.json();
  const btRes = await fetch(`${BASE}/backtest`, {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({
      decodeId: dec.id,
      symbol: 'SOL',
      from: '2025-01-01',
      to: '2025-12-31',
      capital: 1000,
      assumeStandard: true,
    }),
    signal: AbortSignal.timeout(90_000),
  });
  const bt = await btRes.json();
  out.push({
    ...s,
    decodeId: dec.id,
    decodeConfidence: dec.confidence ?? 'clear',
    ruleKind: dec.strategy?.ruleKind ?? null,
    cadence: dec.strategy?.cadence ?? 'daily',
    refused: Boolean(bt.refused),
    refusedReason: bt.reason ?? null,
    btSymbol: bt.symbol ?? 'SOLUSDT',
    btFrom: bt.from ?? '2025-01-01',
    btTo: bt.to ?? '2025-12-31',
    btCapital: 1000,
    netPct: bt.net?.pct ?? null,
    netAnnualisedPct: bt.net?.annualisedPct ?? null,
    trades: bt.trades ?? null,
    maxDrawdownPct: bt.maxDrawdownPct ?? null,
    costDragPct: bt.costDragPct ?? null,
    curve: sampleCurve(bt.curve),
  });
}

console.log(JSON.stringify(out, null, 2));
