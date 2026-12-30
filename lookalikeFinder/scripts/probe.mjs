import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

function loadKey() {
  if (process.env.KREXA_KEY) return process.env.KREXA_KEY.trim();
  const candidates = [
    path.join(process.cwd(), '.env.local'),
    path.join(process.cwd(), 'strategyBattle', '.env'),
    path.join(process.cwd(), 'researchDigest', '.env'),
    path.join(process.cwd(), 'stressTestLab', '.env'),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, 'utf8');
    const line = raw.split(/\r?\n/).find((l) => l.startsWith('KREXA_KEY='));
    if (line) {
      return line.slice('KREXA_KEY='.length).trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return '';
}

const apiKey = loadKey();
if (!apiKey) {
  console.error('No KREXA_KEY found in environment or .env files.');
  process.exit(1);
}

const res = await fetch('https://api.krexa.xyz/api/v1/partner/leaderboard', {
  headers: {
    'X-API-Key': apiKey,
    'Krexa-End-User': 'lookalike_probe',
  },
  signal: AbortSignal.timeout(30_000),
});

console.log('STATUS:', res.status);
console.log('RATE_LIMIT:', {
  limit: res.headers.get('x-ratelimit-limit'),
  remaining: res.headers.get('x-ratelimit-remaining'),
  reset: res.headers.get('x-ratelimit-reset'),
});

const text = await res.text();
try {
  const json = JSON.parse(text);
  console.log('TOP_KEYS:', Object.keys(json));
  const arr = Array.isArray(json)
    ? json
    : Object.values(json).find((v) => Array.isArray(v));
  if (Array.isArray(arr)) {
    console.log('ITEM_COUNT:', arr.length);
    console.log('SAMPLE_ITEMS:', JSON.stringify(arr.slice(0, 3), null, 2));
  } else {
    console.log('BODY:', JSON.stringify(json, null, 2).slice(0, 2000));
  }
} catch {
  console.log('RAW_BODY:', text.slice(0, 1000));
}
