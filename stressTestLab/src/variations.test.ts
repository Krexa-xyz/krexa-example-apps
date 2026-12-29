import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generateVariations } from './variations.js';

const BASE_IDEA =
  'On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70.';

describe('generateVariations', () => {
  it('is strictly deterministic for the same input and anchorDate', () => {
    const a = generateVariations(BASE_IDEA, { anchorDate: '2026-12-29' });
    const b = generateVariations(BASE_IDEA, { anchorDate: '2026-12-29' });
    assert.deepEqual(a, b);
  });

  it('caps output at 15 variations by default and respects custom max', () => {
    const full = generateVariations(BASE_IDEA, { anchorDate: '2026-12-29' });
    assert.ok(full.length > 0 && full.length <= 15);
    assert.equal(full.length, 15);

    const limited = generateVariations(BASE_IDEA, { max: 5, anchorDate: '2026-12-29' });
    assert.equal(limited.length, 5);

    const clamped = generateVariations(BASE_IDEA, { max: 50, anchorDate: '2026-12-29' });
    assert.equal(clamped.length, 15);
  });

  it('includes baseline, parameter, asset (ETH/SOL), timeframe, and date window variations', () => {
    const vars = generateVariations(BASE_IDEA, { anchorDate: '2026-12-29' });

    assert.equal(vars[0]!.kind, 'baseline');
    assert.equal(vars[0]!.text, BASE_IDEA);

    const params = vars.filter((v) => v.kind === 'parameter');
    assert.ok(params.length >= 4, 'expected RSI threshold & period parameter variations');
    assert.ok(params.some((v) => v.text.includes('under 25') && v.text.includes('over 75')));
    assert.ok(params.some((v) => v.text.includes('RSI(7)')));

    const assets = vars.filter((v) => v.kind === 'asset');
    assert.ok(assets.some((v) => v.symbol === 'ETH' && v.text.includes('ETH')));
    assert.ok(assets.some((v) => v.symbol === 'SOL' && v.text.includes('SOL')));
    assert.ok(!assets.some((v) => v.symbol === 'BTC'), 'should skip already-present BTC');

    const timeframes = vars.filter((v) => v.kind === 'timeframe');
    assert.ok(timeframes.some((v) => v.text.includes('4 hour')));
    assert.ok(timeframes.some((v) => v.text.includes('1 hour')));

    const windows = vars.filter((v) => v.kind === 'window');
    assert.ok(windows.length >= 1, 'expected date window variations');
    for (const w of windows) {
      assert.match(w.from ?? '', /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(w.to, '2026-12-29');
    }
  });

  it('returns no duplicate variations', () => {
    const vars = generateVariations(BASE_IDEA, { anchorDate: '2026-12-29' });
    const keys = vars.map((v) => `${v.text}|${v.symbol ?? ''}|${v.from ?? ''}|${v.to ?? ''}`);
    assert.equal(new Set(keys).size, keys.length);
  });

  it('returns empty array for blank input', () => {
    assert.deepEqual(generateVariations('   '), []);
  });
});
