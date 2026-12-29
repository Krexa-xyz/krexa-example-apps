import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { judgeBattle, type FighterResult } from './judge.js';

function fighter(overrides: Partial<FighterResult> & Pick<FighterResult, 'corner' | 'name'>): FighterResult {
  return {
    rule: 'Buy BTC daily when RSI(14) < 30',
    status: 'completed',
    backtestable: true,
    netPct: 0,
    annualisedPct: 0,
    maxDrawdownPct: -10,
    costDragPct: 1,
    trades: 10,
    benchmarkPct: 0,
    refusalReason: null,
    error: null,
    ...overrides,
  };
}

describe('judgeBattle', () => {
  it('crowns higher net.pct winner and scores rounds', () => {
    const red = fighter({ corner: 'red', name: 'Iron RSI', netPct: 24.5, maxDrawdownPct: -12, costDragPct: 1.5, trades: 14 });
    const blue = fighter({ corner: 'blue', name: 'Blue Trend', netPct: 11.2, maxDrawdownPct: -8, costDragPct: 0.9, trades: 6 });

    const j = judgeBattle(red, blue);
    assert.equal(j.winner, 'red');
    assert.equal(j.marginPct, 13.3);
    assert.equal(j.rounds[0]!.winner, 'red');
    assert.equal(j.rounds[1]!.winner, 'blue');
    assert.equal(j.rounds[2]!.winner, 'blue');
    assert.equal(j.rounds[3]!.winner, null);
  });

  it('declares Draw when net.pct is equal', () => {
    const red = fighter({ corner: 'red', name: 'Red', netPct: 5, trades: 8, maxDrawdownPct: -20 });
    const blue = fighter({ corner: 'blue', name: 'Blue', netPct: 5, trades: 12, maxDrawdownPct: -5 });

    const j = judgeBattle(red, blue);
    assert.equal(j.winner, 'draw');
    assert.equal(j.headline, 'Draw');
    assert.equal(j.marginPct, 0);
  });

  it('declares No Contest when either fighter has fewer than 5 trades', () => {
    const red = fighter({ corner: 'red', name: 'Red', netPct: 30, trades: 4 });
    const blue = fighter({ corner: 'blue', name: 'Blue', netPct: 5, trades: 12 });

    const j = judgeBattle(red, blue);
    assert.equal(j.winner, 'no_contest');
    assert.equal(j.headline, 'No Contest');
    assert.match(j.reason, /4 trades/);
  });

  it('declares No Contest when one corner is refused / untestable', () => {
    const red = fighter({ corner: 'red', name: 'Red', status: 'refused', netPct: null, refusalReason: 'missing exit' });
    const blue = fighter({ corner: 'blue', name: 'Blue', netPct: -5, trades: 10 });

    const j = judgeBattle(red, blue);
    assert.equal(j.winner, 'no_contest');
    assert.match(j.reason, /missing exit/);
  });

  it('declares No Contest when both corners fail or are refused', () => {
    const red = fighter({ corner: 'red', name: 'Red', status: 'refused', netPct: null, refusalReason: 'no cadence' });
    const blue = fighter({ corner: 'blue', name: 'Blue', status: 'error', netPct: null, error: 'timeout' });

    const j = judgeBattle(red, blue);
    assert.equal(j.winner, 'no_contest');
    assert.equal(j.headline, 'No Contest');
  });
});
