import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scoreVariations, type VariationRunResult } from './score.js';

function makeResult(
  index: number,
  status: 'completed' | 'refused' | 'error',
  netPct: number | null,
): VariationRunResult {
  return {
    variation: {
      id: `var-${index}`,
      label: `Var ${index}`,
      kind: 'parameter',
      text: `Rule ${index}`,
    },
    status,
    netPct,
    annualisedPct: null,
    days: null,
    trades: status === 'completed' ? 10 : null,
    refusalReason: status === 'refused' ? 'unsupported' : null,
    error: status === 'error' ? 'boom' : null,
  };
}

describe('scoreVariations', () => {
  it('labels "Holds up" at 70%+ profitable and shows no weak warning when >= 8 completed', () => {
    const results = [
      makeResult(1, 'completed', 10),
      makeResult(2, 'completed', 5),
      makeResult(3, 'completed', 2),
      makeResult(4, 'completed', 8),
      makeResult(5, 'completed', 12),
      makeResult(6, 'completed', 4),
      makeResult(7, 'completed', 1),
      makeResult(8, 'completed', -3),
      makeResult(9, 'completed', -1),
      makeResult(10, 'completed', 6),
    ];

    const score = scoreVariations(results);
    assert.equal(score.tested, 10);
    assert.equal(score.profitableCount, 8);
    assert.equal(score.percentProfitable, 80);
    assert.equal(score.label, 'Holds up');
    assert.equal(score.median, 4.5);
    assert.equal(score.worst, -3);
    assert.equal(score.best, 12);
    assert.equal(score.weakWarning, null);
  });

  it('labels "Mixed" between 40% and 70% profitable and warns when fewer than 8 completed', () => {
    const results = [
      makeResult(1, 'completed', 10),
      makeResult(2, 'completed', 2),
      makeResult(3, 'completed', -5),
      makeResult(4, 'completed', -1),
      makeResult(5, 'completed', 3),
    ];

    const score = scoreVariations(results);
    assert.equal(score.tested, 5);
    assert.equal(score.percentProfitable, 60);
    assert.equal(score.label, 'Mixed');
    assert.equal(score.median, 2);
    assert.equal(score.worst, -5);
    assert.equal(score.best, 10);
    assert.match(score.weakWarning ?? '', /fewer than 8/);
  });

  it('labels "Fragile" below 40% profitable and excludes refused/error runs', () => {
    const results = [
      makeResult(1, 'completed', -10),
      makeResult(2, 'completed', -4),
      makeResult(3, 'completed', 6),
      makeResult(4, 'refused', null),
      makeResult(5, 'refused', null),
      makeResult(6, 'error', null),
    ];

    const score = scoreVariations(results);
    assert.equal(score.tested, 3);
    assert.equal(score.refused, 2);
    assert.equal(score.errors, 1);
    assert.equal(score.percentProfitable, 33.33);
    assert.equal(score.label, 'Fragile');
    assert.equal(score.median, -4);
    assert.equal(score.worst, -10);
    assert.equal(score.best, 6);
    assert.match(score.weakWarning ?? '', /only 3 variations/);
  });

  it('handles 0 completed variations cleanly', () => {
    const score = scoreVariations([makeResult(1, 'refused', null)]);
    assert.equal(score.tested, 0);
    assert.equal(score.refused, 1);
    assert.equal(score.label, 'Fragile');
    assert.equal(score.median, null);
    assert.equal(score.worst, null);
    assert.equal(score.best, null);
    assert.match(score.weakWarning ?? '', /only 0 variations/);
  });
});
