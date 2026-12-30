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

const CONFETTI_COLORS = ['#a855f7', '#ff7a18', '#34d399', '#fbbf24', '#38bdf8'];

function MiniChart({
  visibleBars,
  futureBars,
}: {
  visibleBars: PriceBar[];
  futureBars?: PriceBar[];
}) {
  const w = 360;
  const h = 165;
  const pad = 12;

  const all = futureBars && futureBars.length > 1 ? [...visibleBars, ...futureBars.slice(1)] : visibleBars;
  const values = all.map((b) => b.close);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const totalCount = Math.max(1, all.length - 1);

  const toXY = (val: number, idx: number) => {
    const x = pad + (idx / totalCount) * (w - pad * 2);
    const y = h - pad - ((val - min) / span) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };

  const visPts = visibleBars.map((b, i) => toXY(b.close, i)).join(' ');
  const splitIdx = visibleBars.length - 1;
  const splitX = pad + (splitIdx / totalCount) * (w - pad * 2);
  const splitY = h - pad - ((visibleBars[splitIdx]!.close - min) / span) * (h - pad * 2);

  const futPts =
    futureBars && futureBars.length > 1
      ? futureBars.map((b, i) => toXY(b.close, splitIdx + i)).join(' ')
      : null;

  return (
    <div className="chart-box">
      <svg className="chart-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Price chart">
        <line
          x1={splitX}
          y1={pad}
          x2={splitX}
          y2={h - pad}
          stroke="rgba(255,255,255,0.22)"
          strokeDasharray="4 4"
        />
        <polyline
          fill="none"
          stroke="#a855f7"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={visPts}
        />
        {futPts ? (
          <polyline
            fill="none"
            stroke="#ff7a18"
            strokeWidth="3"
            strokeDasharray="6 4"
            strokeLinecap="round"
            points={futPts}
          />
        ) : null}
        <circle cx={splitX} cy={splitY} r="5.5" fill="#fff" stroke="#a855f7" strokeWidth="2.5" />
      </svg>
      <div className="chart-meta">
        <span>{visibleBars[0]?.day}</span>
        <span>Decision: ${visibleBars[splitIdx]?.close.toLocaleString()}</span>
        <span>{futureBars ? futureBars[futureBars.length - 1]?.day : 'Future hidden'}</span>
      </div>
    </div>
  );
}

function CountdownRing({ seconds, total }: { seconds: number; total: number }) {
  const r = 23;
  const c = 2 * Math.PI * r;
  const progress = Math.max(0, Math.min(1, seconds / total));
  const stroke = seconds <= 3 ? '#fb7185' : '#ff7a18';
  return (
    <div className="ring-wrap" aria-label={`${seconds} seconds left`}>
      <svg width="56" height="56" viewBox="0 0 56 56">
        <circle cx="28" cy="28" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - progress)}
          transform="rotate(-90 28 28)"
        />
      </svg>
      <span className="ring-num">{seconds}</span>
    </div>
  );
}

function ConfettiBurst() {
  return (
    <div className="confetti-layer" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <span
          key={i}
          className="confetti-piece"
          style={{
            left: `${(i * 19) % 94}%`,
            background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            animationDelay: `${(i % 6) * 80}ms`,
          }}
        />
      ))}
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
  const [shake, setShake] = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [muted, setMuted] = useState(false);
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
      setBtError('Could not reach server endpoint (start it with `npm run dev:server`).');
    } finally {
      setBtLoading(false);
    }
  }

  const triggerShake = useCallback(() => {
    setShake(false);
    setTimeout(() => setShake(true), 10);
    setTimeout(() => setShake(false), 450);
  }, []);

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
        setConfettiKey((k) => k + 1);
        sfx.win(muted);
      } else if (round.winner === 'krexa') {
        setStreak(0);
        triggerShake();
        sfx.lose(muted);
      } else {
        sfx.click(muted);
      }
    },
    [game, screen, muted, triggerShake],
  );

  // 10-second countdown timer during active round
  useEffect(() => {
    if (screen !== 'round') return;
    if (timeLeft <= 0) {
      submitCall('hold');
      return;
    }
    const id = window.setTimeout(() => {
      if (timeLeft <= 4 && timeLeft > 1) sfx.tick(muted);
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
    setStreak(0);
    setTimeLeft(g.roundTimerSeconds);
    setScreen('round');
  }

  function nextRound() {
    sfx.click(muted);
    if (!game) return;
    if (game.finished) {
      setScreen('final');
      if (game.playerScore > game.strategyScore) {
        setConfettiKey((k) => k + 1);
        sfx.win(muted);
      }
      return;
    }
    setTimeLeft(game.roundTimerSeconds);
    setScreen('round');
  }

  const playerScore = game?.playerScore ?? STARTING_SCORE;
  const krexaScore = game?.strategyScore ?? STARTING_SCORE;
  const maxBar = Math.max(120, playerScore, krexaScore);
  const currentMoment = useMemo(
    () => (game && !game.finished ? game.moments[game.currentRoundIndex] : null),
    [game],
  );

  return (
    <div className="arcade-stage">
      <div className={`cabinet ${shake ? 'cabinet-shake' : ''}`}>
        {confettiKey > 0 && (screen === 'reveal' || screen === 'final') && (
          lastRound?.winner === 'player' || (screen === 'final' && playerScore > krexaScore)
        ) ? (
          <ConfettiBurst key={confettiKey} />
        ) : null}

        <header className="top-bar">
          <div className="brand">
            <span className="v">YOU</span> vs <span className="o">KREXA</span>
          </div>
          <div className="top-right">
            {streak > 0 ? <span className="pill streak-pill">Streak x{streak}</span> : null}
            <button
              type="button"
              className="mute-btn"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            >
              {muted ? 'OFF' : 'SFX'}
            </button>
          </div>
        </header>

        <section className="vs-banner" aria-label="Scoreboard">
          <div className="vs-side">
            <span className="vs-label">You</span>
            <span className="vs-score vs-you">{playerScore.toFixed(1)}</span>
            <div className="bar-track">
              <div
                className="bar-fill-you"
                style={{ width: `${Math.max(5, (playerScore / maxBar) * 100)}%` }}
              />
            </div>
          </div>
          <div className="vs-badge">VS</div>
          <div className="vs-side vs-side-right">
            <span className="vs-label">Krexa</span>
            <span className="vs-score vs-krexa">{krexaScore.toFixed(1)}</span>
            <div className="bar-track">
              <div
                className="bar-fill-krexa"
                style={{ width: `${Math.max(5, (krexaScore / maxBar) * 100)}%` }}
              />
            </div>
          </div>
        </section>

        {screen === 'start' ? (
          <section className="panel">
            <h1 className="title-big">Can you out-call a trading rule?</h1>
            <p className="sub">
              5 fast rounds. 10 seconds each. The chart stops right before the move — call{' '}
              <strong>Buy</strong>, <strong>Hold</strong>, or <strong>Sell</strong>!
            </p>
            <label htmlFor="rule" className="vs-label">
              Strategy rule for Krexa
            </label>
            <textarea
              id="rule"
              className="textarea"
              value={ruleText}
              onChange={(e) => setRuleText(e.target.value)}
            />
            <div className="preset-row">
              {PRESET_RULES.map((r, i) => (
                <button key={i} type="button" className="chip" onClick={() => setRuleText(r)}>
                  Preset {i + 1}
                </button>
              ))}
            </div>
            <button type="button" className="cta-btn" onClick={startNewGame} disabled={!ruleText.trim()}>
              Start 5-Round Match
            </button>
          </section>
        ) : null}

        {screen === 'round' && game && currentMoment ? (
          <section className="panel">
            <div className="round-head">
              <div>
                <span className="vs-label">
                  Round {game.currentRoundIndex + 1} / {game.totalRounds}
                </span>
                <h2 className="title-big" style={{ fontSize: '1.55rem' }}>
                  {currentMoment.symbol}
                </h2>
              </div>
              <CountdownRing seconds={timeLeft} total={game.roundTimerSeconds} />
            </div>

            <MiniChart visibleBars={getVisibleBars(currentMoment)} />
            <p className="sub">Next {game.forwardDays} days are hidden. What&apos;s your call?</p>

            <div className="thumb-grid">
              <button type="button" className="thumb-btn btn-buy" onClick={() => submitCall('buy')}>
                BUY
              </button>
              <button type="button" className="thumb-btn btn-hold" onClick={() => submitCall('hold')}>
                HOLD
              </button>
              <button type="button" className="thumb-btn btn-sell" onClick={() => submitCall('sell')}>
                SELL
              </button>
            </div>
          </section>
        ) : null}

        {screen === 'reveal' && game && lastRound ? (
          <section className="panel">
            <div className="round-head">
              <div>
                <span className="vs-label">Round {lastRound.roundNumber} Reveal</span>
                <h2 className="title-big" style={{ fontSize: '1.55rem' }}>
                  {lastRound.symbol}: {lastRound.movePct > 0 ? '+' : ''}
                  {lastRound.movePct.toFixed(2)}%
                </h2>
              </div>
              <span className="pill">
                {lastRound.winner === 'player'
                  ? 'You won!'
                  : lastRound.winner === 'krexa'
                    ? 'Krexa won'
                    : 'Tie'}
              </span>
            </div>

            <MiniChart visibleBars={lastVisible} futureBars={lastRound.futureBars} />

            <div
              className={`reveal-box ${
                lastRound.winner === 'player'
                  ? 'reveal-win'
                  : lastRound.winner === 'krexa'
                    ? 'reveal-lose'
                    : ''
              }`}
            >
              <div style={{ fontSize: '0.82rem', color: '#b1a7cc' }}>
                What happened: ${lastRound.decisionPrice.toLocaleString()} ({lastRound.decisionDay}) →{' '}
                <strong>${lastRound.futurePrice.toLocaleString()}</strong> ({lastRound.futureDay})
              </div>
              <div className="reveal-grid">
                <div className="stat">
                  <span>Your call</span>
                  <strong>
                    {lastRound.playerCall.toUpperCase()} ({lastRound.playerDelta >= 0 ? '+' : ''}
                    {lastRound.playerDelta.toFixed(2)})
                  </strong>
                </div>
                <div className="stat">
                  <span>Krexa call</span>
                  <strong>
                    {lastRound.strategyCall.toUpperCase()} ({lastRound.strategyDelta >= 0 ? '+' : ''}
                    {lastRound.strategyDelta.toFixed(2)})
                  </strong>
                </div>
              </div>
            </div>

            <button type="button" className="cta-btn" onClick={nextRound}>
              {game.finished ? 'See Final Score' : 'Next Round →'}
            </button>
          </section>
        ) : null}

        {screen === 'final' && game ? (
          <section className="panel">
            <span className="vs-label">Match Complete</span>
            <h1 className="title-big">
              {playerScore > krexaScore
                ? 'Victory!'
                : krexaScore > playerScore
                  ? 'Krexa Wins!'
                  : 'Dead Heat!'}
            </h1>
            <p className="sub">
              Final score: You <strong>{playerScore.toFixed(2)}</strong> vs Krexa{' '}
              <strong>{krexaScore.toFixed(2)}</strong>.
            </p>
            <div className="reveal-box">
              {game.history.map((r) => (
                <div key={r.roundNumber} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem' }}>
                  <span>
                    R{r.roundNumber} {r.symbol} ({r.movePct > 0 ? '+' : ''}
                    {r.movePct.toFixed(1)}%)
                  </span>
                  <span>
                    {r.playerCall.toUpperCase()} vs {r.strategyCall.toUpperCase()}
                  </span>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="chip"
              style={{ width: '100%', minHeight: '44px' }}
              disabled={btLoading}
              onClick={runFullBacktest}
            >
              {btLoading ? 'Running full backtest…' : 'Run full Krexa backtest via /api/evaluate →'}
            </button>
            {btError ? (
              <div className="reveal-box reveal-lose" role="alert">
                {btError}
              </div>
            ) : null}
            {btResult ? (
              <div className="reveal-box" role="status">
                {btResult.refused ? (
                  <span>Refused: {btResult.reason}</span>
                ) : (
                  <span>
                    Full backtest: <strong>{btResult.netPct !== null && btResult.netPct !== undefined ? `${btResult.netPct > 0 ? '+' : ''}${btResult.netPct.toFixed(2)}%` : '—'}</strong> ·{' '}
                    {btResult.trades ?? 0} trades · Max DD{' '}
                    {btResult.maxDrawdownPct !== null && btResult.maxDrawdownPct !== undefined ? `${btResult.maxDrawdownPct.toFixed(2)}%` : '—'} ({btResult.from} → {btResult.to})
                  </span>
                )}
              </div>
            ) : null}
            <button type="button" className="cta-btn" onClick={startNewGame}>
              Play Again
            </button>
          </section>
        ) : null}

        <footer className="footer-note">
          Pretend points. Past results don&apos;t guarantee future results. Not financial advice.
        </footer>
      </div>
    </div>
  );
}
