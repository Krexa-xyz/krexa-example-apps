import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  KrexaClient,
  KrexaPartnerError,
  isRefused,
  maskApiKey,
  parseRetryAfterMs,
} from './krexa.js';

const TEST_KEY = 'kxp_test_fake_secret_1234';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('KrexaClient', () => {
  it('sends X-API-Key, Krexa-End-User, and Idempotency-Key on creating POSTs', async () => {
    const seen: Array<{ url: string; method: string; headers: Headers; body: string | null }> = [];
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      generateIdempotencyKey: () => 'idem-fixed-1',
      fetch: async (input, init) => {
        seen.push({
          url: String(input),
          method: init?.method ?? 'GET',
          headers: new Headers(init?.headers),
          body: typeof init?.body === 'string' ? init.body : null,
        });
        return jsonResponse({ id: 'res_1' }, 200, {
          'X-RateLimit-Limit': '60',
          'X-RateLimit-Remaining': '59',
          'X-RateLimit-Reset': '1700000000',
        });
      },
    });

    const out = await client.startResearch('user_1', {
      prompt: 'Find momentum strategies',
      venue: 'hyperliquid',
    });

    assert.equal(out.id, 'res_1');
    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.url, 'https://api.krexa.xyz/api/v1/partner/research');
    assert.equal(seen[0]!.method, 'POST');
    assert.equal(seen[0]!.headers.get('x-api-key'), TEST_KEY);
    assert.equal(seen[0]!.headers.get('krexa-end-user'), 'user_1');
    assert.equal(seen[0]!.headers.get('idempotency-key'), 'idem-fixed-1');
    assert.deepEqual(JSON.parse(seen[0]!.body!), {
      prompt: 'Find momentum strategies',
      venue: 'hyperliquid',
    });
    assert.deepEqual(client.getLastRateLimit(), {
      limit: 60,
      remaining: 59,
      reset: '1700000000',
    });
  });

  it('reuses a caller-supplied Idempotency-Key for startResearch and decode', async () => {
    const keys: string[] = [];
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      fetch: async (_input, init) => {
        keys.push(new Headers(init?.headers).get('idempotency-key') ?? '');
        return jsonResponse({ id: 'id_1', confidence: 'clear', notStated: null, backtestable: true, deployable: false, deployRefusal: null });
      },
    });

    await client.startResearch('user_1', { prompt: 'p', venue: 'v' }, { idempotencyKey: 'my-key-research' });
    await client.decode('user_1', { text: 'Buy BTC when RSI(14) < 30' }, { idempotencyKey: 'my-key-decode' });

    assert.deepEqual(keys, ['my-key-research', 'my-key-decode']);
  });

  it('honors Retry-After on 429 rate_limited and keeps the same Idempotency-Key across retries', async () => {
    const sleeps: number[] = [];
    const keys: string[] = [];
    let calls = 0;

    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 2,
      generateIdempotencyKey: () => 'idem-retry-1',
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      fetch: async (_input, init) => {
        calls++;
        keys.push(new Headers(init?.headers).get('idempotency-key') ?? '');
        if (calls === 1) {
          return jsonResponse(
            { error: { code: 'rate_limited', message: 'Slow down', requestId: 'req_1' } },
            429,
            { 'Retry-After': '3' },
          );
        }
        return jsonResponse({ id: 'res_ok' });
      },
    });

    const out = await client.startResearch('user_1', { prompt: 'p', venue: 'v' });
    assert.equal(out.id, 'res_ok');
    assert.equal(calls, 2);
    assert.deepEqual(sleeps, [3000]);
    assert.deepEqual(keys, ['idem-retry-1', 'idem-retry-1']);
  });

  it('does NOT retry on 429 daily_limit', async () => {
    const sleeps: number[] = [];
    let calls = 0;

    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 3,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      fetch: async () => {
        calls++;
        return jsonResponse(
          { error: { code: 'daily_limit', message: 'Daily limit reached', requestId: 'req_dl' } },
          429,
          { 'Retry-After': '60' },
        );
      },
    });

    await assert.rejects(
      () => client.startResearch('user_1', { prompt: 'p', venue: 'v' }),
      (err: unknown) => {
        assert.ok(err instanceof KrexaPartnerError);
        assert.equal(err.code, 'daily_limit');
        assert.equal(err.status, 429);
        assert.equal(err.requestId, 'req_dl');
        return true;
      },
    );

    assert.equal(calls, 1);
    assert.deepEqual(sleeps, []);
  });

  it('retries 5xx with exponential backoff', async () => {
    const sleeps: number[] = [];
    let calls = 0;

    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 3,
      baseDelayMs: 100,
      maxDelayMs: 1000,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      fetch: async () => {
        calls++;
        if (calls <= 2) {
          return jsonResponse({ error: { code: 'internal', message: 'boom', requestId: 'r' } }, 502);
        }
        return jsonResponse({ id: 'res_after_502', status: 'pending' });
      },
    });

    const out = await client.getResearch('user_1', 'res_after_502');
    assert.equal(out.id, 'res_after_502');
    assert.equal(calls, 3);
    assert.equal(sleeps.length, 2);
    // Jittered range for attempt 0: [50, 100], attempt 1: [100, 200]
    assert.ok(sleeps[0]! >= 50 && sleeps[0]! <= 100, `unexpected delay[0]: ${sleeps[0]}`);
    assert.ok(sleeps[1]! >= 100 && sleeps[1]! <= 200, `unexpected delay[1]: ${sleeps[1]}`);
  });

  it('supports isRefused on backtest responses without throwing', async () => {
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      fetch: async () =>
        jsonResponse({ refused: true, reason: 'missing timeframe' }, 200),
    });

    const result = await client.backtest('user_1', { decodeId: 'dec_1', capital: 1000 });
    assert.equal(isRefused(result), true);
    if (isRefused(result)) {
      assert.equal(result.reason, 'missing timeframe');
    }
  });

  it('redacts the API key from thrown error messages', async () => {
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      fetch: async () =>
        jsonResponse(
          { error: { code: 'invalid_key', message: `Bad key: ${TEST_KEY}`, requestId: 'req_k' } },
          401,
        ),
    });

    await assert.rejects(
      () => client.whoami(),
      (err: unknown) => {
        assert.ok(err instanceof KrexaPartnerError);
        assert.ok(!err.message.includes(TEST_KEY));
        assert.ok(err.message.includes(maskApiKey(TEST_KEY)));
        return true;
      },
    );
  });

  it('parses numeric Retry-After headers and clamps to maxRetryAfterMs', () => {
    assert.equal(parseRetryAfterMs('5'), 5000);
    assert.equal(parseRetryAfterMs('120', 60_000), 60_000);
    assert.equal(parseRetryAfterMs('-2'), 0);
    assert.equal(parseRetryAfterMs(null), undefined);
  });
});
