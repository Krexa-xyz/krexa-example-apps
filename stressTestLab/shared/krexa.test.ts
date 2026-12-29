import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BudgetExceededError,
  KrexaClient,
  KrexaPartnerError,
  RequestBudget,
  assertTestKeyOnly,
  formatKrexaError,
  isRefused,
} from './krexa.js';

const TEST_KEY = 'kxp_test_stress_secret_4321';
const LIVE_KEY = 'kxp_live_forbidden_9999';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('RequestBudget', () => {
  it('stops BEFORE hitting 60 requests per minute (default reserve 1 => 59 max)', () => {
    const budget = new RequestBudget({ now: () => 1_700_000_000_000 });
    for (let i = 0; i < 59; i++) {
      budget.consume('GET', '/whoami');
    }
    assert.throws(
      () => budget.consume('GET', '/whoami'),
      (err: unknown) => {
        assert.ok(err instanceof BudgetExceededError);
        assert.equal(err.kind, 'request_per_minute');
        assert.equal(err.used, 59);
        assert.equal(err.rawLimit, 60);
        return true;
      },
    );
  });

  it('stops BEFORE hitting 100 decodes per UTC day (default reserve 1 => 99 max)', () => {
    let t = Date.parse('2026-12-29T10:00:00Z');
    const budget = new RequestBudget({
      maxRequestsPerMinute: 500,
      now: () => t,
    });
    for (let i = 0; i < 99; i++) {
      budget.consume('POST', '/decode');
      t += 2000;
    }
    assert.throws(
      () => budget.consume('POST', '/decode'),
      (err: unknown) => {
        assert.ok(err instanceof BudgetExceededError);
        assert.equal(err.kind, 'decode_daily');
        assert.equal(err.used, 99);
        assert.equal(err.rawLimit, 100);
        return true;
      },
    );
  });

  it('stops BEFORE hitting 5 deep backtests per UTC day (default reserve 1 => 4 max)', () => {
    const budget = new RequestBudget({ now: () => Date.parse('2026-12-29T10:00:00Z') });
    for (let i = 0; i < 4; i++) {
      budget.consume('POST', '/deep-backtest');
    }
    assert.throws(
      () => budget.consume('POST', '/deep-backtest'),
      (err: unknown) => {
        assert.ok(err instanceof BudgetExceededError);
        assert.equal(err.kind, 'deep_backtest_daily');
        assert.equal(err.used, 4);
        assert.equal(err.rawLimit, 5);
        return true;
      },
    );
  });

  it('resets daily counters at 00:00 UTC', () => {
    let t = Date.parse('2026-12-29T23:59:00Z');
    const budget = new RequestBudget({ now: () => t });
    for (let i = 0; i < 4; i++) budget.consume('POST', '/deep-backtest');
    assert.equal(budget.snapshot().deepBacktestsPerDayRemaining, 0);

    t = Date.parse('2026-12-30T00:00:01Z');
    assert.equal(budget.snapshot().deepBacktestsPerDayRemaining, 4);
  });
});

describe('KrexaClient', () => {
  it('enforces kxp_test_ keys only', () => {
    assert.throws(() => assertTestKeyOnly(undefined), /missing/);
    assert.throws(() => assertTestKeyOnly(LIVE_KEY), /kxp_test_/);
    assert.throws(() => new KrexaClient({ apiKey: LIVE_KEY }), /kxp_test_/);
  });

  it('honors Retry-After on 429 rate_limited and keeps the same Idempotency-Key', async () => {
    const sleeps: number[] = [];
    const keys: string[] = [];
    let calls = 0;

    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 2,
      generateIdempotencyKey: () => 'idem-stress-1',
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      fetch: async (_input, init) => {
        calls++;
        keys.push(new Headers(init?.headers).get('idempotency-key') ?? '');
        if (calls === 1) {
          return jsonResponse(
            { error: { code: 'rate_limited', message: 'Slow down', requestId: 'req_rl' } },
            429,
            { 'Retry-After': '2' },
          );
        }
        return jsonResponse({
          id: 'dec_1',
          confidence: 'clear',
          notStated: null,
          backtestable: true,
          deployable: false,
          deployRefusal: null,
        });
      },
    });

    const out = await client.decode(
      'me',
      { text: 'Buy BTC when RSI(14) < 30' },
      { idempotencyKey: 'idem-stress-1' },
    );
    assert.equal(out.id, 'dec_1');
    assert.equal(calls, 2);
    assert.deepEqual(sleeps, [2000]);
    assert.deepEqual(keys, ['idem-stress-1', 'idem-stress-1']);
  });

  it('does NOT retry on 429 daily_limit', async () => {
    let calls = 0;
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 3,
      sleep: async () => {},
      fetch: async () => {
        calls++;
        return jsonResponse(
          { error: { code: 'daily_limit', message: 'Daily limit hit', requestId: 'req_dl' } },
          429,
          { 'Retry-After': '30' },
        );
      },
    });

    await assert.rejects(
      () => client.decode('me', { text: 'Buy BTC' }),
      (err: unknown) => {
        assert.ok(err instanceof KrexaPartnerError);
        assert.equal(err.code, 'daily_limit');
        return true;
      },
    );
    assert.equal(calls, 1);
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
        if (calls <= 2) return jsonResponse({ error: { code: 'internal', message: 'boom' } }, 503);
        return jsonResponse({
          refused: false,
          net: { pct: 12.4, days: 365, annualisedPct: 12.4 },
          trades: 9,
        });
      },
    });

    const out = await client.backtest('me', { decodeId: 'dec_1', capital: 1000 });
    assert.equal(isRefused(out), false);
    assert.equal(calls, 3);
    assert.equal(sleeps.length, 2);
    assert.ok(sleeps[0]! >= 50 && sleeps[0]! <= 100);
    assert.ok(sleeps[1]! >= 100 && sleeps[1]! <= 200);
  });

  it('returns refused backtest without throwing', async () => {
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      fetch: async () => jsonResponse({ refused: true, reason: 'missing exit condition' }),
    });

    const out = await client.backtest('me', { decodeId: 'dec_bad', capital: 1000 });
    assert.equal(isRefused(out), true);
    if (isRefused(out)) {
      assert.equal(out.reason, 'missing exit condition');
    }
  });

  it('formats all 10 documented error codes clearly without leaking the API key', () => {
    const cases: Array<[number, string, RegExp]> = [
      [400, 'invalid_request', /400 invalid_request/],
      [401, 'invalid_key', /401 invalid_key/],
      [401, 'invalid_token', /401 invalid_token/],
      [403, 'scope_not_allowed', /403 scope_not_allowed/],
      [404, 'not_found', /404 not_found/],
      [409, 'already_running', /409 already_running/],
      [422, 'idempotency_mismatch', /422 idempotency_mismatch/],
      [429, 'rate_limited', /429 rate_limited.*Wait 4s/],
      [429, 'daily_limit', /429 daily_limit.*00:00 UTC/],
      [500, 'internal', /500 internal.*requestId/],
    ];

    for (const [status, code, pattern] of cases) {
      const err = new KrexaPartnerError(
        {
          code,
          status,
          message: `Secret leaked? ${TEST_KEY}`,
          requestId: 'req_xyz',
          retryAfterMs: code === 'rate_limited' ? 4000 : undefined,
        },
        TEST_KEY,
      );
      const formatted = formatKrexaError(err, TEST_KEY);
      assert.match(formatted, pattern);
      assert.match(formatted, /req_xyz/);
      assert.ok(!formatted.includes(TEST_KEY), `leaked key in ${formatted}`);
    }
  });
});
