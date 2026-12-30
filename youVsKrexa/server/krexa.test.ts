import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KrexaGameClient,
  assertTestKeyOnly,
  formatFriendlyKrexaError,
  isRefused,
} from './krexa.ts';

function jsonRes(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

test('assertTestKeyOnly rejects live keys and missing keys', () => {
  assert.throws(() => assertTestKeyOnly(''));
  assert.throws(() => assertTestKeyOnly('kxp_live_secret'));
  assert.equal(assertTestKeyOnly('kxp_test_abc123'), 'kxp_test_abc123');
});

test('retries on 429 rate_limited with Retry-After and succeeds', async () => {
  let calls = 0;
  const mockFetch: typeof fetch = async () => {
    calls += 1;
    if (calls === 1) {
      return jsonRes(
        { error: { code: 'rate_limited', message: 'Slow down' } },
        429,
        { 'Retry-After': '0' },
      );
    }
    return jsonRes({
      id: 'dec-1',
      confidence: 'clear',
      backtestable: true,
      deployable: true,
      deployRefusal: null,
      notStated: [],
    });
  };

  const client = new KrexaGameClient({
    apiKey: 'kxp_test_mock',
    baseDelayMs: 1,
    maxRetries: 2,
    fetch: mockFetch,
  });

  const decoded = await client.decode('player_1', { text: 'buy BTC under RSI 30' });
  assert.equal(decoded.id, 'dec-1');
  assert.equal(calls, 2);
});

test('does NOT retry on 429 daily_limit and formats reset message', async () => {
  let calls = 0;
  const mockFetch: typeof fetch = async () => {
    calls += 1;
    return jsonRes({ error: { code: 'daily_limit', message: 'Daily limit reached' } }, 429);
  };

  const client = new KrexaGameClient({
    apiKey: 'kxp_test_mock',
    baseDelayMs: 1,
    maxRetries: 3,
    fetch: mockFetch,
  });

  let caught: unknown;
  try {
    await client.decode('player_1', { text: 'buy BTC under RSI 30' });
  } catch (err) {
    caught = err;
  }
  assert.equal(calls, 1);
  const friendly = formatFriendlyKrexaError(caught);
  assert.equal(friendly.status, 429);
  assert.match(friendly.message, /00:00 UTC/);
});

test('surfaces refused backtests cleanly via isRefused()', async () => {
  const mockFetch: typeof fetch = async () =>
    jsonRes({ refused: true, reason: 'Missing exit rule.' });

  const client = new KrexaGameClient({
    apiKey: 'kxp_test_mock',
    fetch: mockFetch,
  });

  const result = await client.backtest('player_1', { decodeId: 'dec-1', capital: 1000 });
  assert.equal(isRefused(result), true);
  if (isRefused(result)) {
    assert.equal(result.reason, 'Missing exit rule.');
  }
});
