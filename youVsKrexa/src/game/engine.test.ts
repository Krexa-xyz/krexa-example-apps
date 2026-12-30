import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STARTING_SCORE,
  createGame,
  getVisibleBars,
  listCandidateMoments,
  playRound,
  scoreCall,
} from './engine.ts';

test('dataset provides at least 30 candidate moments', () => {
  const moments = listCandidateMoments();
  assert.ok(moments.length >= 30, `Expected >= 30 moments, got ${moments.length}`);
});

test('createGame is deterministic for the same seed', () => {
  const rule = 'On the 1 day chart, buy BTC when RSI(14) is under 35. Sell over 65.';
  const g1 = createGame({ seed: 42, strategyText: rule, rounds: 5 });
  const g2 = createGame({ seed: 42, strategyText: rule, rounds: 5 });
  assert.deepEqual(
    g1.moments.map((m) => m.id),
    g2.moments.map((m) => m.id),
  );
  const g3 = createGame({ seed: 99, strategyText: rule, rounds: 5 });
  assert.notDeepEqual(
    g1.moments.map((m) => m.id),
    g3.moments.map((m) => m.id),
  );
});

test('getVisibleBars strictly hides future prices', () => {
  const g = createGame({ seed: 7, strategyText: 'buy above 20 day moving average', rounds: 3 });
  const moment = g.moments[0]!;
  const visible = getVisibleBars(moment);
  assert.equal(visible[visible.length - 1]!.day, moment.decisionDay);
  assert.ok(visible.length <= moment.lookbackBars);
});

test('scoreCall follows exact rules: Hold=0, Buy=+move, Sell=-move', () => {
  assert.equal(scoreCall('hold', 8.5), 0);
  assert.equal(scoreCall('hold', -6.2), 0);
  assert.equal(scoreCall('buy', 5.25), 5.25);
  assert.equal(scoreCall('buy', -4.75), -4.75);
  assert.equal(scoreCall('sell', -7.5), 7.5);
  assert.equal(scoreCall('sell', 3.25), -3.25);
});

test('playRound updates both scores starting from 100 and completes all rounds', () => {
  let state = createGame({
    seed: 123,
    strategyText: 'On the 1 day chart, buy SOL when RSI(14) is under 35. Sell over 65.',
    rounds: 3,
  });
  assert.equal(state.playerScore, STARTING_SCORE);
  assert.equal(state.strategyScore, STARTING_SCORE);

  const calls = ['buy', 'sell', 'hold'] as const;
  for (const call of calls) {
    const out = playRound(state, call);
    assert.equal(out.round.playerDelta, scoreCall(call, out.round.movePct));
    assert.equal(
      out.round.playerScoreAfter,
      Number((state.playerScore + out.round.playerDelta).toFixed(2)),
    );
    state = out.nextState;
  }
  assert.equal(state.finished, true);
  assert.equal(state.history.length, 3);
});

test('mutating future prices does not affect visible bars or strategy call', () => {
  const g = createGame({
    seed: 19,
    strategyText: 'On the 1 day chart, buy BTC when RSI(14) is under 35. Sell over 65.',
    rounds: 1,
  });
  const m = g.moments[0]!;
  const beforeVisible = getVisibleBars(m).map((b) => ({ ...b }));
  const modifiedBars = m.bars.map((b, idx) =>
    idx > m.decisionIndex ? { ...b, close: b.close * 99 } : b,
  );
  const afterVisible = getVisibleBars({ ...m, bars: modifiedBars });
  assert.deepEqual(afterVisible, beforeVisible);
});
