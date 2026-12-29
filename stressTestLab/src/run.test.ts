import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { KrexaClient, RequestBudget } from '../shared/krexa.js';
import { PRETEND_CAPITAL_USD, runStressTest } from './run.js';

const TEST_KEY = 'kxp_test_run_secret_1111';
const LIVE_KEY = 'kxp_live_bad_key_0000';
const BASE_IDEA =
  'On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70.';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('runStressTest', () => {
  it('refuses a live key before making any call', async () => {
    await assert.rejects(
      () => runStressTest({ baseText: BASE_IDEA, apiKey: LIVE_KEY, persist: false }),
      /kxp_test_/,
    );
  });

  it('limits concurrency to 2, uses 1000 capital, excludes refused runs, and saves JSON', async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'stress-run-'));
    let inFlight = 0;
    let peakInFlight = 0;
    let decodeSeq = 0;
    const seenCapitals: number[] = [];

    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 0,
      fetch: async (input, init) => {
        const url = String(input);
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
        inFlight++;
        peakInFlight = Math.max(peakInFlight, inFlight);

        try {
          // Yield briefly so concurrent workers overlap if concurrency > 1.
          await new Promise((r) => setTimeout(r, 10));

          if (url.endsWith('/decode')) {
            decodeSeq++;
            return jsonResponse({
              id: `dec_${decodeSeq}`,
              confidence: 'clear',
              notStated: null,
              backtestable: true,
              deployable: false,
              deployRefusal: null,
            });
          }
          if (url.endsWith('/backtest')) {
            seenCapitals.push(body.capital);
            if (body.decodeId === 'dec_2') {
              return jsonResponse({ refused: true, reason: 'threshold invalid' });
            }
            const idx = Number(String(body.decodeId).replace('dec_', ''));
            return jsonResponse({
              refused: false,
              net: { pct: idx % 2 === 0 ? -4.5 : 9.25, days: 365, annualisedPct: 5 },
              trades: 12,
            });
          }
          return jsonResponse({ error: { code: 'not_found', message: 'nope' } }, 404);
        } finally {
          inFlight--;
        }
      },
    });

    const { report, outputPath } = await runStressTest({
      baseText: BASE_IDEA,
      apiKey: TEST_KEY,
      client,
      maxVariations: 6,
      concurrency: 2,
      anchorDate: '2026-12-29',
      outputDir: outDir,
    });

    assert.ok(peakInFlight <= 2, `peak concurrency exceeded 2: ${peakInFlight}`);
    assert.ok(seenCapitals.every((c) => c === PRETEND_CAPITAL_USD));
    assert.equal(report.results.length, 6);
    assert.equal(report.score.refused, 1);
    assert.equal(report.score.tested, 5);
    assert.match(report.score.weakWarning ?? '', /fewer than 8/);

    const refusedItem = report.results.find((r) => r.status === 'refused');
    assert.equal(refusedItem?.refusalReason, 'threshold invalid');

    assert.ok(outputPath);
    const saved = JSON.parse(await readFile(outputPath, 'utf8'));
    assert.equal(saved.score.tested, 5);
    assert.equal(saved.score.refused, 1);
  });

  it('scores "Holds up" (100% profitable, no weak warning) when all 8 variations are profitable', async () => {
    let seq = 0;
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 0,
      fetch: async (input) => {
        if (String(input).endsWith('/decode')) {
          seq++;
          return jsonResponse({
            id: `dec_win_${seq}`,
            confidence: 'clear',
            notStated: null,
            backtestable: true,
            deployable: false,
            deployRefusal: null,
          });
        }
        return jsonResponse({
          refused: false,
          net: { pct: 8.5, days: 365, annualisedPct: 8.5 },
          trades: 11,
        });
      },
    });

    const { report } = await runStressTest({
      baseText: BASE_IDEA,
      apiKey: TEST_KEY,
      client,
      maxVariations: 8,
      persist: false,
    });

    assert.equal(report.score.tested, 8);
    assert.equal(report.score.profitableCount, 8);
    assert.equal(report.score.percentProfitable, 100);
    assert.equal(report.score.label, 'Holds up');
    assert.equal(report.score.weakWarning, null);
    assert.equal(report.score.median, 8.5);
    assert.equal(report.score.worst, 8.5);
    assert.equal(report.score.best, 8.5);
  });

  it('scores "Mixed" for a 50/50 mix of profitable and losing variations', async () => {
    let seq = 0;
    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 0,
      fetch: async (input, init) => {
        if (String(input).endsWith('/decode')) {
          seq++;
          return jsonResponse({
            id: `dec_mix_${seq}`,
            confidence: 'clear',
            notStated: null,
            backtestable: true,
            deployable: false,
            deployRefusal: null,
          });
        }
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
        const idx = Number(String(body.decodeId).replace('dec_mix_', ''));
        return jsonResponse({
          refused: false,
          net: { pct: idx % 2 === 0 ? 12 : -6, days: 365, annualisedPct: idx % 2 === 0 ? 12 : -6 },
          trades: 10,
        });
      },
    });

    const { report } = await runStressTest({
      baseText: BASE_IDEA,
      apiKey: TEST_KEY,
      client,
      maxVariations: 8,
      persist: false,
    });

    assert.equal(report.score.tested, 8);
    assert.equal(report.score.profitableCount, 4);
    assert.equal(report.score.percentProfitable, 50);
    assert.equal(report.score.label, 'Mixed');
    assert.equal(report.score.weakWarning, null);
    assert.equal(report.score.worst, -6);
    assert.equal(report.score.best, 12);
    assert.equal(report.score.median, 3);
  });

  it('retries 429 rate_limited with Retry-After during a stress test run', async () => {
    const sleeps: number[] = [];
    let decodeCalls = 0;

    const client = new KrexaClient({
      apiKey: TEST_KEY,
      maxRetries: 2,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      fetch: async (input) => {
        if (String(input).endsWith('/decode')) {
          decodeCalls++;
          if (decodeCalls === 1) {
            return jsonResponse(
              { error: { code: 'rate_limited', message: 'Slow down', requestId: 'req_429' } },
              429,
              { 'Retry-After': '2' },
            );
          }
          return jsonResponse({
            id: 'dec_after_429',
            confidence: 'clear',
            notStated: null,
            backtestable: true,
            deployable: false,
            deployRefusal: null,
          });
        }
        return jsonResponse({
          refused: false,
          net: { pct: 5.5, days: 365, annualisedPct: 5.5 },
          trades: 7,
        });
      },
    });

    const { report } = await runStressTest({
      baseText: BASE_IDEA,
      apiKey: TEST_KEY,
      client,
      maxVariations: 1,
      persist: false,
    });

    assert.equal(decodeCalls, 2);
    assert.deepEqual(sleeps, [2000]);
    assert.equal(report.score.tested, 1);
    assert.equal(report.score.errors, 0);
    assert.equal(report.results[0]?.netPct, 5.5);
  });

  it('stops before hitting the request budget and records budget_exceeded errors', async () => {
    const budget = new RequestBudget({
      maxDecodesPerDay: 2,
      reserve: 1, // effective safe cap = 1 decode
    });
    let seq = 0;

    const client = new KrexaClient({
      apiKey: TEST_KEY,
      budget,
      maxRetries: 0,
      fetch: async (input) => {
        if (String(input).endsWith('/decode')) {
          seq++;
          return jsonResponse({
            id: `dec_b_${seq}`,
            confidence: 'clear',
            notStated: null,
            backtestable: true,
            deployable: false,
            deployRefusal: null,
          });
        }
        return jsonResponse({
          refused: false,
          net: { pct: 4.2, days: 365, annualisedPct: 4.2 },
          trades: 6,
        });
      },
    });

    const { report } = await runStressTest({
      baseText: BASE_IDEA,
      apiKey: TEST_KEY,
      client,
      maxVariations: 3,
      concurrency: 1,
      persist: false,
    });

    assert.equal(seq, 1, 'should only send 1 decode before hitting safe cap');
    assert.equal(report.score.tested, 1);
    assert.equal(report.score.errors, 2);
    assert.match(report.results[1]?.error ?? '', /\[budget_exceeded\]/);
    assert.match(report.results[2]?.error ?? '', /\[budget_exceeded\]/);
    assert.equal(report.budget.decodesPerDayRemaining, 0);
  });
});
