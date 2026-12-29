import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { KrexaClient, KrexaPartnerError } from '../shared/krexa.js';
import {
  PRETEND_CAPITAL_USD,
  assertTestKeyOnly,
  formatKrexaError,
  runDigest,
} from './digest.js';

const TEST_KEY = 'kxp_test_digest_secret_9876';
const LIVE_KEY = 'kxp_live_forbidden_0000';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('digest', () => {
  it('refuses a live key before making any request', async () => {
    assert.throws(() => assertTestKeyOnly(LIVE_KEY), /kxp_test_/);
    await assert.rejects(
      () => runDigest({ topic: 'BTC momentum', venue: 'hyperliquid', apiKey: LIVE_KEY }),
      /kxp_test_/,
    );
  });

  it('runs startResearch -> poll -> decode -> backtest (1000) -> skips refused -> writes YYYY-MM-DD.json', async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'krexa-digest-'));
    const calls: Array<{ method: string; url: string; body: unknown }> = [];
    let pollCount = 0;

    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 0,
      fetch: async (input, init) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
        calls.push({ method, url, body });

        if (method === 'POST' && url.endsWith('/research')) {
          return jsonResponse({ id: 'res_42' });
        }
        if (method === 'GET' && url.endsWith('/research/res_42')) {
          pollCount++;
          if (pollCount === 1) {
            return jsonResponse({ id: 'res_42', status: 'running' });
          }
          return jsonResponse({
            id: 'res_42',
            status: 'completed',
            result: {
              summary: 'First sentence. Second sentence. Third sentence. Fourth sentence dropped.',
              rules: [
                'Buy BTC when RSI(14) < 30, sell when RSI(14) > 70.',
                'Buy when moon is full.',
              ],
            },
          });
        }
        if (method === 'POST' && url.endsWith('/decode')) {
          const text = (body as { text: string }).text;
          return jsonResponse({
            id: text.includes('RSI') ? 'dec_rsi' : 'dec_moon',
            confidence: 'clear',
            notStated: null,
            backtestable: true,
            deployable: false,
            deployRefusal: null,
          });
        }
        if (method === 'POST' && url.endsWith('/backtest')) {
          const { decodeId, capital } = body as { decodeId: string; capital: number };
          assert.equal(capital, PRETEND_CAPITAL_USD);
          if (decodeId === 'dec_rsi') {
            return jsonResponse({
              net: { pct: -30.53, days: 1826, annualisedPct: -7.02 },
              trades: 15,
            });
          }
          return jsonResponse({ refused: true, reason: 'unrecognized indicator' });
        }
        return jsonResponse({ error: { code: 'not_found', message: 'unexpected route' } }, 404);
      },
    });

    const { digest, outputPath } = await runDigest({
      topic: 'BTC mean reversion',
      venue: 'hyperliquid',
      apiKey: TEST_KEY,
      client,
      outputDir: outDir,
      date: '2026-12-29',
      pollIntervalMs: 10,
      maxPolls: 5,
      sleep: async () => {},
    });

    assert.equal(outputPath, path.join(outDir, '2026-12-29.json'));
    assert.equal(pollCount, 2);
    assert.equal(digest.topic, 'BTC mean reversion');
    assert.equal(digest.summary, 'First sentence. Second sentence. Third sentence.');
    assert.equal(digest.rules.length, 2);
    assert.deepEqual(digest.rules[0], {
      description: 'Buy BTC when RSI(14) < 30, sell when RSI(14) > 70.',
      decodeId: 'dec_rsi',
      return: -30.53,
      trades: 15,
      refused: false,
      refusalReason: null,
    });
    assert.deepEqual(digest.rules[1], {
      description: 'Buy when moon is full.',
      decodeId: 'dec_moon',
      return: null,
      trades: null,
      refused: true,
      refusalReason: 'unrecognized indicator',
    });

    const saved = JSON.parse(await readFile(outputPath, 'utf8'));
    assert.deepEqual(saved, digest);
  });

  it('stops when maxPolls is reached', async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'krexa-digest-maxpoll-'));
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 0,
      fetch: async (input, init) => {
        if ((init?.method ?? 'GET') === 'POST') return jsonResponse({ id: 'res_slow' });
        return jsonResponse({ id: 'res_slow', status: 'running' });
      },
    });

    await assert.rejects(
      () =>
        runDigest({
          topic: 'slow topic',
          venue: 'hyperliquid',
          apiKey: TEST_KEY,
          client,
          outputDir: outDir,
          pollIntervalMs: 10,
          maxPolls: 2,
          sleep: async () => {},
        }),
      /did not finish after 2 polls/,
    );
  });

  it('stops when timeoutMs is exceeded', async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'krexa-digest-timeout-'));
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 0,
      fetch: async (_input, init) => {
        if ((init?.method ?? 'GET') === 'POST') return jsonResponse({ id: 'res_to' });
        return jsonResponse({ id: 'res_to', status: 'queued' });
      },
    });

    await assert.rejects(
      () =>
        runDigest({
          topic: 'timeout topic',
          venue: 'hyperliquid',
          apiKey: TEST_KEY,
          client,
          outputDir: outDir,
          pollIntervalMs: 500,
          timeoutMs: 100,
          maxPolls: 10,
          sleep: async () => {},
        }),
      /timed out after 100ms/,
    );
  });

  it('formats every documented error code clearly without leaking the API key', () => {
    const cases: Array<[number, string, RegExp]> = [
      [400, 'invalid_request', /400 invalid_request.*Fix the request body or headers/],
      [401, 'invalid_key', /401 invalid_key.*invalid or revoked/],
      [401, 'invalid_token', /401 invalid_token.*OAuth user token/],
      [403, 'scope_not_allowed', /403 scope_not_allowed.*scope/],
      [404, 'not_found', /404 not_found.*does not exist/],
      [409, 'already_running', /409 already_running.*already running/],
      [422, 'idempotency_mismatch', /422 idempotency_mismatch.*Idempotency-Key/],
      [429, 'rate_limited', /429 rate_limited.*Wait 5s/],
      [429, 'daily_limit', /429 daily_limit.*00:00 UTC/],
      [502, 'internal', /502 internal.*requestId to support/],
    ];

    for (const [status, code, pattern] of cases) {
      const err = new KrexaPartnerError(
        {
          code,
          status,
          message: `boom ${TEST_KEY}`,
          requestId: 'req_123',
          retryAfterMs: code === 'rate_limited' ? 5000 : undefined,
        },
        TEST_KEY,
      );
      const formatted = formatKrexaError(err, TEST_KEY);
      assert.match(formatted, pattern);
      assert.match(formatted, /req_123/);
      assert.ok(!formatted.includes(TEST_KEY), `leaked key in: ${formatted}`);
    }
  });

  it('retries 429 rate_limited with Retry-After during a digest run', async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'krexa-digest-429-'));
    const sleeps: number[] = [];
    const idempotencyKeys: string[] = [];
    let researchCalls = 0;

    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 2,
      generateIdempotencyKey: () => 'idem-429-digest',
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      fetch: async (input, init) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        if (method === 'POST' && url.endsWith('/research')) {
          researchCalls++;
          idempotencyKeys.push(new Headers(init?.headers).get('idempotency-key') ?? '');
          if (researchCalls === 1) {
            return jsonResponse(
              { error: { code: 'rate_limited', message: 'Slow down', requestId: 'req_429' } },
              429,
              { 'Retry-After': '2' },
            );
          }
          return jsonResponse({ id: 'res_after_429' });
        }
        if (method === 'GET' && url.endsWith('/research/res_after_429')) {
          return jsonResponse({
            id: 'res_after_429',
            status: 'completed',
            summary: 'Completed after rate limit retry.',
            rules: [],
          });
        }
        return jsonResponse({ error: { code: 'not_found', message: 'unexpected route' } }, 404);
      },
    });

    const { digest } = await runDigest({
      topic: 'ETH breakout',
      venue: 'hyperliquid',
      apiKey: TEST_KEY,
      client,
      outputDir: outDir,
      date: '2026-12-29',
      sleep: async () => {},
    });

    assert.equal(researchCalls, 2);
    assert.deepEqual(sleeps, [2000]);
    assert.deepEqual(idempotencyKeys, ['idem-429-digest', 'idem-429-digest']);
    assert.equal(digest.researchId, 'res_after_429');
    assert.equal(digest.summary, 'Completed after rate limit retry.');
  });

  it('reports a clear error on 409 already_running', async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'krexa-digest-409-'));
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 0,
      fetch: async () =>
        jsonResponse(
          {
            error: {
              code: 'already_running',
              message: `Job active for ${TEST_KEY}`,
              requestId: 'req_409',
            },
          },
          409,
        ),
    });

    await assert.rejects(
      () =>
        runDigest({
          topic: 'SOL trend',
          venue: 'hyperliquid',
          apiKey: TEST_KEY,
          client,
          outputDir: outDir,
        }),
      (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        assert.match(msg, /\[409 already_running\]/);
        assert.match(msg, /req_409/);
        assert.ok(!msg.includes(TEST_KEY), `leaked key in: ${msg}`);
        return true;
      },
    );
  });

  it('skips writing to disk when persist is false', async () => {
    const outDir = path.join(tmpdir(), `krexa-no-persist-${Date.now()}`);
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 0,
      fetch: async (input, init) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        if (method === 'POST' && url.endsWith('/research')) {
          return jsonResponse({ id: 'res_mem' });
        }
        return jsonResponse({
          id: 'res_mem',
          status: 'done',
          result: { summary: 'In-memory only.', strategies: [] },
        });
      },
    });

    const { digest } = await runDigest({
      topic: 'in-memory run',
      venue: 'hyperliquid',
      apiKey: TEST_KEY,
      client,
      outputDir: outDir,
      persist: false,
      sleep: async () => {},
    });

    assert.equal(digest.researchId, 'res_mem');
    assert.equal(digest.summary, 'In-memory only.');
    await assert.rejects(() => readFile(path.join(outDir, `${digest.date}.json`), 'utf8'));
  });
});
