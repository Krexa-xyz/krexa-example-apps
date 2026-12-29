'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import gsap from 'gsap';
import type { DigestOutput, DigestRule } from '../../src/digest.js';

const PRESET_TOPICS = [
  'BTC daily RSI mean reversion strategies',
  'ETH breakout rules with volume confirmation',
  'SOL funding rate squeeze setups',
  'Major crypto volatility compression plays',
];

const VENUE_PRESETS = ['hyperliquid', 'jupiter', 'solana'];

const CUTE_QUIPS = [
  "Pleasing the agent using skill: 'flirts'",
  'Whispering sweet nothings to the orderbook...',
  "Casting skill: 'charm_market_makers'",
  'Bribing the daily candles with iced matcha',
  'Politely asking RSI(14) not to ghost us',
  'Negotiating extra alpha with a tiny wink',
  'Checking if this idea is signal or pure vibes',
  'Untangling wick spaghetti on the daily chart',
  'Complimenting the backtest engine on its Sharpe',
  'Reading 40+ research steps so you do not have to',
];

const PIPELINE_STEPS = [
  {
    title: 'Ask a market question',
    body: 'Type any trading idea in plain English — no coding, charts, or spreadsheets required.',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  {
    title: 'Deep market research',
    body: 'Our research agent reviews recent price action, volatility, and market regime to find practical setups.',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.35-4.35" />
      </svg>
    ),
  },
  {
    title: 'Clear, readable rules',
    body: 'Every idea is distilled into concise entry and exit rules you can read and judge in seconds.',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6M16 13H8M16 17H8" />
      </svg>
    ),
  },
  {
    title: 'Tested on real history',
    body: 'Each rule runs with $1,000 of pretend money on past prices. Untestable ideas are flagged with the reason.',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M3 3v18h18" />
        <path d="m7 14 4-4 4 3 5-6" />
      </svg>
    ),
  },
];

function formatReturn(value: number | null): string {
  if (value === null) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function RuleCard({ rule, index }: { rule: DigestRule; index: number }) {
  const badgeClass = rule.refused ? 'badge-refused' : rule.error ? 'badge-error' : 'badge-ok';
  const badgeLabel = rule.refused ? 'Refused' : rule.error ? 'Error' : 'Backtested';
  const returnClass = rule.return === null ? '' : rule.return >= 0 ? 'val-orange' : 'val-neg';

  return (
    <article className="rule-card">
      <div className="rule-head">
        <span className="rule-label">Rule {index + 1}</span>
        <span className={`badge ${badgeClass}`}>{badgeLabel}</span>
      </div>
      <p className="rule-desc">{rule.description}</p>
      {rule.refused ? (
        <p className="rule-reason">
          <strong>Skipped:</strong> {rule.refusalReason ?? 'Reason not provided'}
        </p>
      ) : rule.error ? (
        <p className="rule-reason">
          <strong>Error:</strong> {rule.error}
        </p>
      ) : (
        <dl className="rule-metrics">
          <div>
            <dt>Net return ($1k paper)</dt>
            <dd className={returnClass}>{formatReturn(rule.return)}</dd>
          </div>
          <div>
            <dt>Trades</dt>
            <dd>{rule.trades ?? '—'}</dd>
          </div>
        </dl>
      )}
    </article>
  );
}

function CuteLoader({
  topic,
  elapsedSec,
  quipIndex,
}: {
  topic: string;
  elapsedSec: number;
  quipIndex: number;
}) {
  const quip = CUTE_QUIPS[quipIndex % CUTE_QUIPS.length];
  return (
    <div className="loader-backdrop" role="dialog" aria-modal="true" aria-label="Research running">
      <div className="loader-stage">
        <div className="mascot-wrap" aria-hidden="true">
          <div className="orbit-ring" />
          <div className="cute-bot">
            <div className="bot-antenna" />
            <div className="bot-eyes">
              <span className="bot-eye" />
              <span className="bot-eye" />
            </div>
            <div className="bot-cheeks">
              <span className="bot-cheek" />
              <span className="bot-cheek" />
            </div>
            <div className="bot-smile" />
          </div>
        </div>

        <span className="loader-status">Research in progress</span>
        <h2 className="loader-title">{topic}</h2>
        <p key={quipIndex} className="loader-quip">
          {quip}
        </p>

        <div className="progress-track" aria-hidden="true">
          <div className="progress-shimmer" />
        </div>
        <div className="loader-timer">Elapsed {formatElapsed(elapsedSec)} · usually 1–2 min</div>
      </div>
    </div>
  );
}

export function DigestApp({ initialDigests }: { initialDigests: DigestOutput[] }) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [digests, setDigests] = useState<DigestOutput[]>(initialDigests);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [topic, setTopic] = useState(PRESET_TOPICS[0]!);
  const [venue, setVenue] = useState('hyperliquid');
  const [loading, setLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [quipIndex, setQuipIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Single authored motion moment: exponential ease-out hero entrance
  useEffect(() => {
    if (!rootRef.current) return;
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        gsap.from('.hero > *', {
          y: 22,
          opacity: 0,
          duration: 0.7,
          stagger: 0.08,
          ease: 'expo.out',
          clearProps: 'transform',
        });
      }, rootRef);
      return () => ctx.revert();
    });
    return () => mm.revert();
  }, []);

  useEffect(() => {
    if (!rootRef.current || digests.length === 0) return;
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const ctx = gsap.context(() => {
        gsap.from('.rules-grid .rule-card', {
          y: 16,
          opacity: 0,
          duration: 0.45,
          stagger: 0.06,
          ease: 'expo.out',
          clearProps: 'transform',
        });
      }, rootRef);
      return () => ctx.revert();
    });
    return () => mm.revert();
  }, [selectedIndex, digests.length]);

  useEffect(() => {
    if (!loading) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    const quipTimer = setInterval(() => setQuipIndex((i) => i + 1), 3200);
    return () => {
      clearInterval(timer);
      clearInterval(quipTimer);
    };
  }, [loading]);

  const selected = digests[selectedIndex];
  const backtestedCount = selected ? selected.rules.filter((r) => !r.refused && !r.error).length : 0;
  const refusedCount = selected ? selected.rules.filter((r) => r.refused).length : 0;
  const numericReturns = selected
    ? selected.rules.map((r) => r.return).filter((v): v is number => typeof v === 'number')
    : [];
  const bestReturn = numericReturns.length > 0 ? Math.max(...numericReturns) : null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setQuipIndex(0);
    setLoading(true);

    try {
      const res = await fetch('/api/digest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, venue }),
      });
      const data = (await res.json()) as { digest?: DigestOutput; error?: string };
      if (!res.ok || !data.digest) {
        setError(data.error ?? `Request failed (HTTP ${res.status}).`);
        return;
      }

      const nextDigest = data.digest;
      setDigests((prev) => {
        const filtered = prev.filter((d) => d.date !== nextDigest.date);
        return [nextDigest, ...filtered];
      });
      setSelectedIndex(0);
      document.getElementById('digests')?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div ref={rootRef} style={{ display: 'contents' }}>
      {loading ? <CuteLoader topic={topic} elapsedSec={elapsedSec} quipIndex={quipIndex} /> : null}

      <section className="hero">
        <h1 className="hero-title">
          Test any trading idea on <span>real history.</span>
        </h1>
        <p className="hero-copy">
          Ask a market question in plain English. Digest Lab researches the setup, writes out clear
          rules, and simulates every idea with <strong>$1,000 of pretend money</strong> — before
          you ever risk a cent.
        </p>
        <div className="hero-actions">
          <a href="#studio" className="btn-primary">
            Run a digest
          </a>
          <a href="#how-it-works" className="btn-secondary">
            How it works
          </a>
        </div>

        <div className="facts-strip">
          <div className="fact">
            <strong>$1,000</strong>
            <span>Pretend capital per rule</span>
          </div>
          <div className="fact">
            <strong className="accent">$0 risk</strong>
            <span>Simulation only, no wallet</span>
          </div>
          <div className="fact">
            <strong>Real data</strong>
            <span>Tested on historical prices</span>
          </div>
          <div className="fact">
            <strong>Honest flags</strong>
            <span>Refused rules show why</span>
          </div>
        </div>
      </section>

      <section id="how-it-works">
        <h2 className="section-title">
          From curiosity to clarity in <span>four steps.</span>
        </h2>
        <div className="steps-list">
          {PIPELINE_STEPS.map((step) => (
            <div key={step.title} className="step-item">
              <span className="step-icon">{step.icon}</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="studio" className="studio-section">
        <h2 className="section-title">
          Explore a <span>market idea.</span>
        </h2>

        <div className="chips-row" aria-label="Topic presets">
          {PRESET_TOPICS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`chip ${topic === preset ? 'chip-active' : ''}`}
              disabled={loading}
              onClick={() => setTopic(preset)}
            >
              {preset}
            </button>
          ))}
        </div>

        <form className="studio-form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="topic">Market idea or question</label>
            <input
              id="topic"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. BTC daily RSI mean reversion strategies"
              required
              disabled={loading}
            />
          </div>
          <div className="field">
            <label htmlFor="venue">Market venue</label>
            <input
              id="venue"
              type="text"
              list="venue-options"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="hyperliquid"
              required
              disabled={loading}
            />
            <datalist id="venue-options">
              {VENUE_PRESETS.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </div>
          <button className="btn-primary" type="submit" disabled={loading}>
            {loading ? 'Working...' : 'Run digest'}
          </button>
        </form>

        <p className="studio-hint">
          Pick a preset above or write your own idea. Each run takes about 1–2 minutes and only uses
          pretend money to show historical results.
        </p>

        {error ? (
          <div className="error-box" role="alert">
            {error}
          </div>
        ) : null}
      </section>

      <section id="digests" className="digest-section">
        <div className="digest-topbar">
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            {selected ? selected.topic : 'Results'}
          </h2>

          {digests.length > 0 ? (
            <div className="field">
              <label htmlFor="digest-select">Saved run</label>
              <select
                id="digest-select"
                value={selectedIndex}
                onChange={(e) => setSelectedIndex(Number(e.target.value))}
              >
                {digests.map((d, idx) => (
                  <option key={`${d.date}-${d.researchId}`} value={idx}>
                    {d.date} · {d.venue}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        {selected ? (
          <>
            <div className="digest-meta">
              {selected.date} · {selected.venue} · {selected.researchId}
            </div>

            <div className="kpi-row">
              <div className="kpi">
                <span>Total rules</span>
                <strong>{selected.rules.length}</strong>
              </div>
              <div className="kpi">
                <span>Backtested</span>
                <strong className="val-orange">{backtestedCount}</strong>
              </div>
              <div className="kpi">
                <span>Refused</span>
                <strong>{refusedCount}</strong>
              </div>
              <div className="kpi">
                <span>Best return</span>
                <strong className={bestReturn === null ? '' : bestReturn >= 0 ? 'val-orange' : 'val-neg'}>
                  {formatReturn(bestReturn)}
                </strong>
              </div>
            </div>

            <p className="summary-text">{selected.summary}</p>

            {selected.rules.length > 0 ? (
              <div className="rules-grid">
                {selected.rules.map((rule, idx) => (
                  <RuleCard key={`${rule.decodeId ?? 'r'}-${idx}`} rule={rule} index={idx} />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                No trading rules were extracted from this research run.
              </div>
            )}
          </>
        ) : (
          <div className="empty-state">
            No digests yet. Pick a preset or enter your own idea above to run your first digest.
          </div>
        )}
      </section>
    </div>
  );
}
