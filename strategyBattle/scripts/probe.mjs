import { randomUUID } from 'node:crypto';

const BASE = 'https://api.krexa.xyz/api/v1/partner';
const key = process.env.KREXA_KEY;
if (!key) throw new Error('KREXA_KEY is missing. Pass --env-file=.env.local or --env-file=.env.');
if (!key.startsWith('kxp_test_')) throw new Error('Refusing non-test key: KREXA_KEY must start with kxp_test_.');

const endUser = 'probe_player_1';
const headers = {
  'X-API-Key': key,
  'Krexa-End-User': endUser,
  Accept: 'application/json',
  'Content-Type': 'application/json',
};

async function call(path, init = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, ok: res.ok, body };
}

console.log('=== 1. GET /whoami ===');
const whoami = await call('/whoami');
console.log('status:', whoami.status);
console.log(JSON.stringify(whoami.body, null, 2));

console.log('\n=== 2. POST /decode ===');
const decodeRes = await call('/decode', {
  method: 'POST',
  headers: { 'Idempotency-Key': randomUUID() },
  body: JSON.stringify({
    text: 'On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close.',
  }),
});
console.log('status:', decodeRes.status);
console.log(JSON.stringify(decodeRes.body, null, 2));

if (decodeRes.ok && decodeRes.body?.id) {
  console.log('\n=== 3. POST /backtest ===');
  const btRes = await call('/backtest', {
    method: 'POST',
    headers: { 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({
      decodeId: decodeRes.body.id,
      capital: 1000,
      symbol: 'BTC',
      assumeStandard: true,
    }),
  });
  console.log('status:', btRes.status);
  // Omit huge curve/fills arrays when printing for readability, show exact keys and values.
  if (btRes.body && typeof btRes.body === 'object') {
    const summary = { ...btRes.body };
    if (Array.isArray(summary.curve)) summary.curve = `[array length=${summary.curve.length}]`;
    if (Array.isArray(summary.fills)) summary.fills = `[array length=${summary.fills.length}]`;
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(btRes.body);
  }
}
