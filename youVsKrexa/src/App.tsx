'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_ROUND_TIMER_SECONDS,
  STARTING_SCORE,
  createGame,
  getVisibleBars,
  playRound,
  type Call,
  type GameState,
  type PriceBar,
  type RoundResult,
} from './game/engine';
import { sfx } from './sound';

type Screen = 'start' | 'round' | 'reveal' | 'final';

const PRESET_RULES = [
  'On the 1 day chart, buy BTC when RSI(14) is under 35. Sell when RSI(14) is over 65.',
  'On the 1 day chart, buy SOL when the 10 day moving average crosses above the 20 day moving average.',
  'On the 1 day chart, buy ETH when price crosses above its 20 day moving average.',
];

function callStatus(call: Call, movePct: number): { label: string; className: string } {
  if (call === 'hold') return { label: 'Neutral (Hold)', className: 'yvk-outcome-badge yvk-badge-neutral' };
  const isCorrect = (call === 'buy' && movePct >= 0) || (call === 'sell' && movePct <= 0);
  return isCorrect
    ? { label: 'Correct', className: 'yvk-outcome-badge yvk-badge-correct' }
    : { label: 'Incorrect', className: 'yvk-outcome-badge yvk-badge-incorrect' };
}

function deltaClass(delta: number): string {
  if (delta > 0) return 'yvk-delta-pos';
  if (delta < 0) return 'yvk-delta-neg';
  return 'yvk-delta-zero';
}

function fmtSigned(v: number, digits = 2, suffix = ''): string {
  return `${v > 0 ? '+' : ''}${v.toFixed(digits)}${suffix}`;
}

function PrecisionChart({
  visibleBars,
  futureBars,
}: {
  visibleBars: PriceBar[];
  futureBars?: PriceBar[];
}) {
  const w = 780;
  const h = 250;
  const padX = 18;
  const padY = 20;

  const all = futureBars && futureBars.length > 1 ? [...visibleBars, ...futureBars.slice(1)] : visibleBars;
  const values = all.map((b) => b.close);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const totalCount = Math.max(1, all.length - 1);

  const toX = (idx: number) => padX + (idx / totalCount) * (w - padX * 2);
  const toY = (val: number) => h - padY - ((val - min) / span) * (h - padY * 2);

  const visPts = visibleBars.map((b, i) => `${toX(i).toFixed(1)},${toY(b.close).toFixed(1)}`).join(' ');
  const splitIdx = visibleBars.length - 1;
  const splitX = toX(splitIdx);
  const splitY = toY(visibleBars[splitIdx]!.close);

  const futPts =
    futureBars && futureBars.length > 1
      ? futureBars.map((b, i) => `${toX(splitIdx + i).toFixed(1)},${toY(b.close).toFixed(1)}`).join(' ')
      : null;

  const moveUp =
    futureBars && futureBars.length > 1
      ? futureBars[futureBars.length - 1]!.close >= visibleBars[splitIdx]!.close
      : true;

  return (
    <div className="yvk-chart-wrap">
      <svg className="yvk-chart-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Historical price chart">
        {[0.25, 0.5, 0.75].map((t) => (
          <line
            key={t}
            x1={padX}
            y1={padY + t * (h - padY * 2)}
            x2={w - padX}
            y2={padY + t * (h - padY * 2)}
            stroke="rgba(255,255,255,0.05)"
            strokeWidth="1"
          />
        ))}
        <line
          x1={splitX}
          y1={padY}
          x2={splitX}
          y2={h - padY}
          stroke="rgba(255,255,255,0.18)"
          strokeDasharray="4 4"
          strokeWidth="1"
        />
        <polyline
          fill="none"
          stroke="#a78bfa"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={visPts}
        />
        {futPts ? (
          <polyline
            fill="none"
            stroke={moveUp ? '#34d399' : '#f87171'}
            strokeWidth="2.4"
            strokeDasharray="6 4"
            strokeLinecap="round"
            points={futPts}
          />
        ) : null}
        <circle cx={splitX} cy={splitY} r="5" fill="#f4f5f7" stroke="#a78bfa" strokeWidth="2" />
      </svg>
      <div className="yvk-chart-meta">
        <span>Window start: {visibleBars[0]?.day}</span>
        <span>
          Decision close ({visibleBars[splitIdx]?.day}): ${visibleBars[splitIdx]?.close.toLocaleString()}
        </span>
        <span>
          {futureBars
            ? `Outcome (${futureBars[futureBars.length - 1]?.day}): $${futureBars[futureBars.length - 1]?.close.toLocaleString()}`
            : 'Forward window sealed'}
        </span>
      </div>
    </div>
  );
}

function CountdownRing({ seconds, total }: { seconds: number; total: number }) {
  const r = 23;
  const c = 2 * Math.PI * r;
  const progress = Math.max(0, Math.min(1, seconds / total));
  const stroke = seconds <= 3 ? '#f87171' : '#eab354';
  return (
    <div className="yvk-ring-wrap" aria-label={`${seconds} seconds remaining`}>
      <svg width="56" height="56" viewBox="0 0 56 56">
        <circle cx="28" cy="28" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3.5" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - progress)}
          transform="rotate(-90 28 28)"
        />
      </svg>
      <span className="yvk-ring-num">{seconds}s</span>
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('start');
  const [ruleText, setRuleText] = useState(PRESET_RULES[0]!);
  const [seed, setSeed] = useState(2026);
  const [game, setGame] = useState<GameState | null>(null);
  const [lastRound, setLastRound] = useState<RoundResult | null>(null);
  const [lastVisible, setLastVisible] = useState<PriceBar[]>([]);
  const [timeLeft, setTimeLeft] = useState(DEFAULT_ROUND_TIMER_SECONDS);
  const [streak, setStreak] = useState(0);
  const [muted, setMuted] = useState(true);
  const [btLoading, setBtLoading] = useState(false);
  const [btError, setBtError] = useState<string | null>(null);
  const [btResult, setBtResult] = useState<{
    refused?: boolean;
    reason?: string;
    netPct?: number | null;
    trades?: number | null;
    maxDrawdownPct?: number | null;
    from?: string | null;
    to?: string | null;
  } | null>(null);

  const submitCall = useCallback(
    (call: Call) => {
      if (!game || screen !== 'round') return;
      const moment = game.moments[game.currentRoundIndex]!;
      const visible = getVisibleBars(moment);
      const { nextState, round } = playRound(game, call);
      setLastVisible(visible);
      setLastRound(round);
      setGame(nextState);
      setScreen('reveal');

      if (round.winner === 'player') {
        setStreak((s) => s + 1);
        sfx.win(muted);
      } else if (round.winner === 'krexa') {
        setStreak(0);
        sfx.lose(muted);
      } else {
        sfx.click(muted);
      }
    },
    [game, screen, muted],
  );

  // Keyboard shortcuts during active round (B / H / S)
  useEffect(() => {
    if (screen !== 'round') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (k === 'b') submitCall('buy');
      else if (k === 'h') submitCall('hold');
      else if (k === 's') submitCall('sell');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, submitCall]);

  // 10-second countdown timer
  useEffect(() => {
    if (screen !== 'round') return;
    if (timeLeft <= 0) {
      submitCall('hold');
      return;
    }
    const id = window.setTimeout(() => {
      if (timeLeft <= 3 && timeLeft > 1) sfx.tick(muted);
      setTimeLeft((t) => t - 1);
    }, 1000);
    return () => window.clearTimeout(id);
  }, [screen, timeLeft, muted, submitCall]);

  function startNewGame() {
    sfx.click(muted);
    const nextSeed = seed + 1;
    setSeed(nextSeed);
    const g = createGame({ seed: nextSeed, strategyText: ruleText, rounds: 5 });
    setGame(g);
    setLastRound(null);
    setBtResult(null);
    setBtError(null);
    setStreak(0);
    setTimeLeft(g.roundTimerSeconds);
    setScreen('round');
  }

  function nextRound() {
    sfx.click(muted);
    if (!game) return;
    if (game.finished) {
      setScreen('final');
      return;
    }
    setTimeLeft(game.roundTimerSeconds);
    setScreen('round');
  }

  async function runFullBacktest() {
    if (!ruleText.trim() || btLoading) return;
    setBtLoading(true);
    setBtError(null);
    setBtResult(null);
    try {
      const res = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strategy: ruleText.trim(), capital: 1000 }),
      });
      const json = (await res.json()) as {
        refused?: boolean;
        reason?: string;
        error?: string;
        result?: {
          netPct?: number | null;
          trades?: number | null;
          maxDrawdownPct?: number | null;
          from?: string | null;
          to?: string | null;
        } | null;
      };
      if (!res.ok) {
        setBtError(json.error ?? `Server returned HTTP ${res.status}.`);
        return;
      }
      if (json.refused) {
        setBtResult({ refused: true, reason: json.reason ?? 'Refused by backtester.' });
        return;
      }
      setBtResult({
        refused: false,
        netPct: json.result?.netPct ?? null,
        trades: json.result?.trades ?? null,
        maxDrawdownPct: json.result?.maxDrawdownPct ?? null,
        from: json.result?.from ?? null,
        to: json.result?.to ?? null,
      });
    } catch {
      setBtError('Could not reach /api/evaluate right now.');
    } finally {
      setBtLoading(false);
    }
  }

  const playerScore = game?.playerScore ?? STARTING_SCORE;
  const krexaScore = game?.strategyScore ?? STARTING_SCORE;
  const maxBar = Math.max(120, playerScore, krexaScore);
  const currentMoment = useMemo(
    () => (game && !game.finished ? game.moments[game.currentRoundIndex] : null),
    [game],
  );

  return (
    <div className="yvk-stage">
      <div className="yvk-shell">
        <header className="yvk-header">
          <div className="yvk-brand-group">
            <a href="/you-vs-krexa" className="yvk-brand">
              You<span className="dot">/</span>Krexa
            </a>
            <a href="/" className="yvk-home-link">
              All Examples
            </a>
          </div>
          <div className="yvk-header-controls">
            {streak > 0 ? (
              <span className="yvk-meta-chip yvk-meta-chip-active">Streak {streak}</span>
            ) : null}
            <span className="yvk-meta-chip">Seed #{seed}</span>
            <button
              type="button"
              className="yvk-icon-btn"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Enable sound cues' : 'Mute sound cues'}
            >
              {muted ? 'SOUND OFF' : 'SOUND ON'}
            </button>
          </div>
        </header>

        {screen !== 'start' ? (
          <section className="yvk-scoreboard" aria-label="Match scoreboard">
            <div className="yvk-sb-side">
              <div className="yvk-sb-top">
                <span className="yvk-sb-label">Player</span>
                <span className="yvk-sb-value yvk-player-text">{playerScore.toFixed(2)}</span>
              </div>
              <div className="yvk-track">
                <div
                  className="yvk-fill-player"
                  style={{ width: `${Math.max(4, (playerScore / maxBar) * 100)}%` }}
                />
              </div>
            </div>
            <span className="yvk-vs-divider">VS</span>
            <div className="yvk-sb-side yvk-sb-right">
              <div className="yvk-sb-top">
                <span className="yvk-sb-label">Krexa Rule</span>
                <span className="yvk-sb-value yvk-krexa-text">{krexaScore.toFixed(2)}</span>
              </div>
              <div className="yvk-track">
                <div
                  className="yvk-fill-krexa"
                  style={{ width: `${Math.max(4, (krexaScore / maxBar) * 100)}%` }}
                />
              </div>
            </div>
          </section>
        ) : null}

        <main className="yvk-main">
          {screen === 'start' ? (
            <section className="yvk-start-grid">
              <div>
                <span className="yvk-eyebrow">Directional Call Benchmark</span>
                <h1 className="yvk-hero-title">
                  Discretion vs. <span>systematic rule.</span>
                </h1>
                <p className="yvk-hero-lead">
                  Five historical decision points with the forward window sealed. Read the chart
                  up to the close, call Buy, Hold, or Sell within ten seconds, and compare your
                  accuracy directly against a plain-English trading rule.
                </p>
                <div className="yvk-specs">
                  <div className="yvk-spec">
                    <span>Format</span>
                    <strong>5 Rounds</strong>
                  </div>
                  <div className="yvk-spec">
                    <span>Decision Clock</span>
                    <strong>10 Seconds</strong>
                  </div>
                  <div className="yvk-spec">
                    <span>Starting Index</span>
                    <strong>100.00 pts</strong>
                  </div>
                </div>
              </div>

              <div className="yvk-panel">
                <label htmlFor="yvk-rule" className="yvk-eyebrow">
                  Systematic Rule Configuration
                </label>
                <textarea
                  id="yvk-rule"
                  className="yvk-textarea"
                  value={ruleText}
                  onChange={(e) => setRuleText(e.target.value)}
                />
                <div className="yvk-chip-row">
                  {PRESET_RULES.map((r, i) => (
                    <button key={i} type="button" className="yvk-chip" onClick={() => setRuleText(r)}>
                      Preset {i + 1}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="yvk-btn-primary"
                  onClick={startNewGame}
                  disabled={!ruleText.trim()}
                >
                  Begin 5-Round Session
                </button>
              </div>
            </section>
          ) : null}

          {screen === 'round' && game && currentMoment ? (
            <section className="yvk-panel">
              <div className="yvk-round-head">
                <div>
                  <span className="yvk-eyebrow">
                    Round {game.currentRoundIndex + 1} of {game.totalRounds} · Forward {game.forwardDays}d hidden
                  </span>
                  <h2 className="yvk-round-title">{currentMoment.symbol} / USD</h2>
                </div>
                <CountdownRing seconds={timeLeft} total={game.roundTimerSeconds} />
              </div>

              <PrecisionChart visibleBars={getVisibleBars(currentMoment)} />

              <div className="yvk-action-bar">
                <button
                  type="button"
                  className="yvk-call-btn yvk-call-buy"
                  onClick={() => submitCall('buy')}
                >
                  <span>Buy</span>
                  <span className="kbd">B</span>
                </button>
                <button
                  type="button"
                  className="yvk-call-btn yvk-call-hold"
                  onClick={() => submitCall('hold')}
                >
                  <span>Hold</span>
                  <span className="kbd">H</span>
                </button>
                <button
                  type="button"
                  className="yvk-call-btn yvk-call-sell"
                  onClick={() => submitCall('sell')}
                >
                  <span>Sell</span>
                  <span className="kbd">S</span>
                </button>
              </div>
            </section>
          ) : null}

          {screen === 'reveal' && game && lastRound ? (
            <section className="yvk-panel" aria-live="polite">
              <div className="yvk-round-head">
                <div>
                  <span className="yvk-eyebrow">
                    Round {lastRound.roundNumber} Assessment · {lastRound.decisionDay} → {lastRound.futureDay}
                  </span>
                  <h2 className="yvk-round-title">
                    {lastRound.symbol}{' '}
                    <span className={deltaClass(lastRound.movePct)}>
                      {fmtSigned(lastRound.movePct, 2, '%')}
                    </span>
                  </h2>
                </div>
                <span className={callStatus(lastRound.playerCall, lastRound.movePct).className}>
                  Your call: {callStatus(lastRound.playerCall, lastRound.movePct).label}
                </span>
              </div>

              <PrecisionChart visibleBars={lastVisible} futureBars={lastRound.futureBars} />

              <div className="yvk-table-wrap">
                <table className="yvk-table">
                  <thead>
                    <tr>
                      <th>Participant</th>
                      <th>Call</th>
                      <th>Evaluation</th>
                      <th>Score Delta</th>
                      <th>Updated Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <strong>Player</strong>
                      </td>
                      <td className="num">{lastRound.playerCall.toUpperCase()}</td>
                      <td>
                        <span className={callStatus(lastRound.playerCall, lastRound.movePct).className}>
                          {callStatus(lastRound.playerCall, lastRound.movePct).label}
                        </span>
                      </td>
                      <td className={`num ${deltaClass(lastRound.playerDelta)}`}>
                        {fmtSigned(lastRound.playerDelta, 2)}
                      </td>
                      <td className="num">{lastRound.playerScoreAfter.toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td>
                        <strong>Krexa Rule</strong>
                      </td>
                      <td className="num">{lastRound.strategyCall.toUpperCase()}</td>
                      <td>
                        <span className={callStatus(lastRound.strategyCall, lastRound.movePct).className}>
                          {callStatus(lastRound.strategyCall, lastRound.movePct).label}
                        </span>
                      </td>
                      <td className={`num ${deltaClass(lastRound.strategyDelta)}`}>
                        {fmtSigned(lastRound.strategyDelta, 2)}
                      </td>
                      <td className="num">{lastRound.strategyScoreAfter.toFixed(2)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="yvk-reveal-actions">
                <span className="yvk-eyebrow">
                  Outcome: ${lastRound.decisionPrice.toLocaleString()} → ${lastRound.futurePrice.toLocaleString()}
                </span>
                <button type="button" className="yvk-btn-primary" onClick={nextRound}>
                  {game.finished ? 'View Session Summary →' : 'Continue to Next Round →'}
                </button>
              </div>
            </section>
          ) : null}

          {screen === 'final' && game ? (
            <section className="yvk-panel">
              <div className="yvk-round-head">
                <div>
                  <span className="yvk-eyebrow">Session Summary</span>
                  <h2 className="yvk-round-title">
                    {playerScore > krexaScore
                      ? 'Player outperformed the rule.'
                      : krexaScore > playerScore
                        ? 'Systematic rule outperformed the player.'
                        : 'Session finished level.'}
                  </h2>
                </div>
                <span className="yvk-meta-chip">
                  {playerScore.toFixed(2)} vs {krexaScore.toFixed(2)}
                </span>
              </div>

              <div className="yvk-table-wrap">
                <table className="yvk-table">
                  <thead>
                    <tr>
                      <th>Round</th>
                      <th>Asset</th>
                      <th>Move</th>
                      <th>Player Call</th>
                      <th>Player Pts</th>
                      <th>Krexa Call</th>
                      <th>Krexa Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {game.history.map((r) => (
                      <tr key={r.roundNumber}>
                        <td className="num">#{r.roundNumber}</td>
                        <td className="num">{r.symbol}</td>
                        <td className={`num ${deltaClass(r.movePct)}`}>{fmtSigned(r.movePct, 2, '%')}</td>
                        <td className="num">{r.playerCall.toUpperCase()}</td>
                        <td className={`num ${deltaClass(r.playerDelta)}`}>{fmtSigned(r.playerDelta, 2)}</td>
                        <td className="num">{r.strategyCall.toUpperCase()}</td>
                        <td className={`num ${deltaClass(r.strategyDelta)}`}>{fmtSigned(r.strategyDelta, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {btError ? (
                <div className="yvk-callout yvk-callout-error" role="alert">
                  {btError}
                </div>
              ) : null}

              {btResult ? (
                <div className="yvk-callout" role="status">
                  {btResult.refused ? (
                    <span>
                      <strong>Backtest refused:</strong> {btResult.reason}
                    </span>
                  ) : (
                    <span>
                      <strong>Full Krexa backtest:</strong>{' '}
                      {typeof btResult.netPct === 'number' ? fmtSigned(btResult.netPct, 2, '%') : '—'}{' '}
                      net · {btResult.trades ?? 0} trades · Max drawdown{' '}
                      {typeof btResult.maxDrawdownPct === 'number'
                        ? `${btResult.maxDrawdownPct.toFixed(2)}%`
                        : '—'}{' '}
                      ({btResult.from} → {btResult.to})
                    </span>
                  )}
                </div>
              ) : null}

              <div className="yvk-reveal-actions">
                <button
                  type="button"
                  className="yvk-chip"
                  disabled={btLoading}
                  onClick={() => void runFullBacktest()}
                >
                  {btLoading ? 'Running full backtest…' : 'Run Full Krexa Backtest (/api/evaluate) →'}
                </button>
                <button type="button" className="yvk-btn-primary" onClick={startNewGame}>
                  Start New Session
                </button>
              </div>
            </section>
          ) : null}
        </main>

        <footer className="yvk-footer">
          <span>Pretend points. Past results don&apos;t guarantee future results. Not financial advice.</span>
          <span>Keyboard shortcuts during round: B (Buy) · H (Hold) · S (Sell)</span>
        </footer>
      </div>
    </div>
  );
}
