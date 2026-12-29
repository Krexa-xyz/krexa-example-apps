'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { saveBattleToHistory } from '../../src/history.js';
import type { BattleRecord, FighterResult } from '../../src/judge.js';
import { EquityChart } from './EquityChart';
import { PaperRematchPanel } from './PaperRematchPanel';

/** Verified working symbols from live POST /backtest checks. */
const VERIFIED_SYMBOLS = ['BTC', 'ETH', 'SOL', 'DOGE'] as const;

interface TinkerVersion {
  version: number;
  record: BattleRecord;
  meta?: {
    redReusedDecode: boolean;
    blueReusedDecode: boolean;
    redCachedBacktest: boolean;
    blueCachedBacktest: boolean;
  };
}

function fmtMetric(metric: string, val: number | null): string {
  if (val === null) return '—';
  if (metric === 'trades') return String(val);
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

function fmtDelta(nextVal: number | null, prevVal: number | null): string {
  if (nextVal === null || prevVal === null) return '—';
  const d = nextVal - prevVal;
  return `${d > 0 ? '+' : ''}${d.toFixed(2)} pp`;
}

function normalizeSymbol(sym: string): (typeof VERIFIED_SYMBOLS)[number] {
  const upper = sym.toUpperCase().replace(/USDT$/, '');
  return (VERIFIED_SYMBOLS as readonly string[]).includes(upper)
    ? (upper as (typeof VERIFIED_SYMBOLS)[number])
    : 'BTC';
}

function FighterStatusLine({ fighter }: { fighter: FighterResult }) {
  if (fighter.status === 'refused') {
    return (
      <p style={{ margin: '0.25rem 0 0', fontSize: '0.88rem' }}>
        <strong>Refused:</strong> {fighter.refusalReason ?? 'Untestable'}
      </p>
    );
  }
  if (fighter.status === 'error') {
    return (
      <p style={{ margin: '0.25rem 0 0', fontSize: '0.88rem' }}>
        <strong>Error:</strong> {fighter.error ?? 'Request failed'}
      </p>
    );
  }
  return null;
}

export function ResultsView({ record: initialRecord }: { record: BattleRecord }) {
  const [versions, setVersions] = useState<TinkerVersion[]>([
    { version: 1, record: initialRecord },
  ]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  // Tinker form state (initialized from initial record; both fighters share symbol/dates/capital)
  const [redRule, setRedRule] = useState(initialRecord.red.rule);
  const [blueRule, setBlueRule] = useState(initialRecord.blue.rule);
  const [symbol, setSymbol] = useState<string>(normalizeSymbol(initialRecord.symbol));
  const [capital, setCapital] = useState(String(initialRecord.capital));
  const [from, setFrom] = useState(initialRecord.from ?? '');
  const [to, setTo] = useState(initialRecord.to ?? '');
  const [running, setRunning] = useState(false);
  const [tinkerError, setTinkerError] = useState<string | null>(null);

  const currentVersion = versions[activeIdx] ?? versions[versions.length - 1]!;
  const previousVersion = activeIdx > 0 ? versions[activeIdx - 1] : versions.length > 1 ? versions[0] : null;
  const record = currentVersion.record;
  const { red, blue, judgement } = record;

  // Reuse decodeId only when the rule text matches an already-decoded version in this session.
  const redMatch = [...versions].reverse().find((v) => v.record.red.rule.trim() === redRule.trim() && v.record.red.decodeId);
  const blueMatch = [...versions].reverse().find((v) => v.record.blue.rule.trim() === blueRule.trim() && v.record.blue.decodeId);

  const bannerClass =
    judgement.winner === 'red'
      ? 'winner-red'
      : judgement.winner === 'blue'
        ? 'winner-blue'
        : 'winner-neutral';

  const stampText =
    judgement.winner === 'red'
      ? 'Red Corner Victory'
      : judgement.winner === 'blue'
        ? 'Blue Corner Victory'
        : judgement.winner === 'draw'
          ? 'Official Draw'
          : 'No Contest';

  async function copySummary() {
    const line = [
      `STRATEGY BATTLE v${currentVersion.version} — ${record.symbol} ($${record.capital.toLocaleString()} pretend)`,
      `${red.name} vs ${blue.name}`,
      `Result: ${judgement.headline} — ${judgement.reason}`,
      `Red Net: ${fmtMetric('netPct', red.netPct)} | Blue Net: ${fmtMetric('netPct', blue.netPct)}`,
      "Backtests use past prices and don't guarantee future results. Not financial advice.",
    ].join('\n');
    try {
      await navigator.clipboard.writeText(line);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard denial
    }
  }

  async function handleTinkerRun(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTinkerError(null);
    setRunning(true);

    try {
      const res = await fetch('/api/tinker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          red: {
            name: record.red.name,
            rule: redRule.trim(),
            decodeId: redMatch?.record.red.decodeId,
            confidence: redMatch?.record.red.confidence,
            endUserId: record.red.endUserId,
          },
          blue: {
            name: record.blue.name,
            rule: blueRule.trim(),
            decodeId: blueMatch?.record.blue.decodeId,
            confidence: blueMatch?.record.blue.confidence,
            endUserId: record.blue.endUserId,
          },
          symbol,
          capital: Math.max(1, Number(capital) || 1000),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        }),
      });

      const data = (await res.json()) as {
        record?: BattleRecord;
        meta?: TinkerVersion['meta'];
        error?: string;
        code?: string;
        retryAfterSec?: number;
        resetAtUtc?: string;
      };

      if (!res.ok || !data.record) {
        if (data.code === 'rate_limited' && data.retryAfterSec) {
          setTinkerError(`Rate limited — please wait ${data.retryAfterSec}s before running again.`);
        } else if (data.code === 'daily_limit' && data.resetAtUtc) {
          setTinkerError(`Daily limit reached — resets at ${data.resetAtUtc} (00:00 UTC).`);
        } else {
          setTinkerError(data.error ?? `Tinker rerun failed (HTTP ${res.status}).`);
        }
        return;
      }

      const nextVer: TinkerVersion = {
        version: versions.length + 1,
        record: data.record,
        meta: data.meta,
      };
      saveBattleToHistory(data.record);
      setVersions((prev) => [...prev, nextVer]);
      setActiveIdx(versions.length);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setTinkerError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <section
        key={`banner-v${currentVersion.version}`}
        className={`winner-banner ${bannerClass}`}
        aria-label="Winner reveal"
      >
        <span className="winner-stamp">
          v{currentVersion.version} · {stampText}
        </span>
        <h1 className="winner-title">{judgement.headline}</h1>
        <p className="winner-reason">{judgement.reason}</p>
      </section>

      <div className="arena-meta" style={{ borderTop: '4px solid var(--rule)' }}>
        <span>{record.symbol}</span>
        <span>${record.capital.toLocaleString()} Pretend</span>
        <span>
          {record.from && record.to ? `${record.from} → ${record.to}` : 'Default historical window'}
        </span>
      </div>

      <section className="arena" aria-label="Fighters">
        <div className="corner corner-red">
          <span className="corner-tag">Red Corner</span>
          <h2 className="corner-name">{red.name}</h2>
          <p className="corner-rule">{red.rule}</p>
          <FighterStatusLine fighter={red} />
        </div>
        <div className="vs-badge" aria-hidden="true">
          VS
        </div>
        <div className="corner corner-blue">
          <span className="corner-tag">Blue Corner</span>
          <h2 className="corner-name">{blue.name}</h2>
          <p className="corner-rule">{blue.rule}</p>
          <FighterStatusLine fighter={blue} />
        </div>
      </section>

      <EquityChart
        redName={red.name}
        blueName={blue.name}
        redCurve={red.curve}
        blueCurve={blue.curve}
        capital={record.capital}
      />

      <section>
        <h2 className="section-heading">Official Round Cards</h2>
        <div className="rounds-grid">
          {judgement.rounds.map((r) => (
            <article key={r.round} className="round-card">
              <div className="round-head">
                <span>
                  Round {r.round} · {r.title}
                </span>
                {r.winner ? (
                  <span
                    className={`round-winner-tag ${
                      r.winner === 'red'
                        ? 'tag-red'
                        : r.winner === 'blue'
                          ? 'tag-blue'
                          : 'tag-draw'
                    }`}
                  >
                    {r.winner === 'red' ? 'Red' : r.winner === 'blue' ? 'Blue' : 'Even'}
                  </span>
                ) : null}
              </div>
              <div className="round-body">
                <div className="round-side round-side-red">
                  <span className="round-side-name">{red.name}</span>
                  <strong className="round-val round-val-red">
                    {fmtMetric(r.metric, r.redValue)}
                  </strong>
                </div>
                <div className="round-side">
                  <span className="round-side-name">{blue.name}</span>
                  <strong className="round-val round-val-blue">
                    {fmtMetric(r.metric, r.blueValue)}
                  </strong>
                </div>
              </div>
              <div className="round-note">{r.note}</div>
            </article>
          ))}
        </div>
      </section>

      {/* Tinker Panel */}
      <section className="tinker-panel" aria-label="Tinker panel">
        <div className="tinker-head">
          <h2 className="section-heading" style={{ marginBottom: 0 }}>
            Tinker Lab
          </h2>
          {versions.length > 1 ? (
            <div className="version-tabs" role="tablist" aria-label="Battle versions">
              {versions.map((v, i) => (
                <button
                  key={v.version}
                  type="button"
                  role="tab"
                  aria-selected={i === activeIdx}
                  className={`version-tab ${i === activeIdx ? 'version-tab-active' : ''}`}
                  onClick={() => setActiveIdx(i)}
                >
                  v{v.version}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <p style={{ margin: '0 0 1rem', fontSize: '0.92rem', color: 'var(--ink-muted)' }}>
          Edit either rule or change shared ring settings, then press <strong>Run</strong>. Unchanged
          rules reuse their existing decode ID, and identical backtests are served from cache.
        </p>

        <form onSubmit={handleTinkerRun}>
          <div className="split-form">
            <div className="corner-form corner-form-red">
              <div className="tinker-corner-row">
                <span className="corner-form-header">Red</span>
                <span className="decode-hint">
                  {redMatch ? 'Reuses decodeId' : 'Will re-decode'}
                </span>
              </div>
              <div className="field">
                <label htmlFor="tinker-red">Rule</label>
                <textarea
                  id="tinker-red"
                  value={redRule}
                  onChange={(e) => setRedRule(e.target.value)}
                  required
                  disabled={running}
                />
              </div>
            </div>

            <div className="corner-form corner-form-blue">
              <div className="tinker-corner-row">
                <span className="corner-form-header">Blue</span>
                <span className="decode-hint">
                  {blueMatch ? 'Reuses decodeId' : 'Will re-decode'}
                </span>
              </div>
              <div className="field">
                <label htmlFor="tinker-blue">Rule</label>
                <textarea
                  id="tinker-blue"
                  value={blueRule}
                  onChange={(e) => setBlueRule(e.target.value)}
                  required
                  disabled={running}
                />
              </div>
            </div>
          </div>

          <div className="ring-rules">
            <div className="field">
              <label htmlFor="tinker-symbol">Verified Symbol</label>
              <select
                id="tinker-symbol"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                disabled={running}
              >
                {VERIFIED_SYMBOLS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="tinker-capital">Pretend Capital ($)</label>
              <input
                id="tinker-capital"
                type="number"
                min="1"
                step="any"
                value={capital}
                onChange={(e) => setCapital(e.target.value)}
                disabled={running}
              />
            </div>
            <div className="field">
              <label htmlFor="tinker-from">From (YYYY-MM-DD)</label>
              <input
                id="tinker-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                disabled={running}
              />
            </div>
            <div className="field">
              <label htmlFor="tinker-to">To (YYYY-MM-DD)</label>
              <input
                id="tinker-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                disabled={running}
              />
            </div>
          </div>

          <div className="action-row" style={{ marginTop: '1rem' }}>
            <button type="submit" className="btn btn-red" disabled={running}>
              {running ? 'Running…' : 'Run'}
            </button>
            {currentVersion.meta ? (
              <span className="bout-meta">
                Red: {currentVersion.meta.redCachedBacktest ? 'cached backtest' : currentVersion.meta.redReusedDecode ? 'reused decode' : 'fresh decode'}
                {' · '}
                Blue: {currentVersion.meta.blueCachedBacktest ? 'cached backtest' : currentVersion.meta.blueReusedDecode ? 'reused decode' : 'fresh decode'}
              </span>
            ) : null}
          </div>
        </form>

        {tinkerError ? (
          <div className="error-banner" role="alert" style={{ marginTop: '1rem' }}>
            {tinkerError}
          </div>
        ) : null}

        {previousVersion ? (
          <div className="compare-wrap">
            <h3 className="compare-title">
              Side-by-Side: v{previousVersion.version} vs v{currentVersion.version}
            </h3>
            <table className="compare-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>v{previousVersion.version}</th>
                  <th>v{currentVersion.version}</th>
                  <th>Delta</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Red Net Return</td>
                  <td>{fmtMetric('netPct', previousVersion.record.red.netPct)}</td>
                  <td>{fmtMetric('netPct', currentVersion.record.red.netPct)}</td>
                  <td>{fmtDelta(currentVersion.record.red.netPct, previousVersion.record.red.netPct)}</td>
                </tr>
                <tr>
                  <td>Blue Net Return</td>
                  <td>{fmtMetric('netPct', previousVersion.record.blue.netPct)}</td>
                  <td>{fmtMetric('netPct', currentVersion.record.blue.netPct)}</td>
                  <td>{fmtDelta(currentVersion.record.blue.netPct, previousVersion.record.blue.netPct)}</td>
                </tr>
                <tr>
                  <td>Winner</td>
                  <td>{previousVersion.record.judgement.headline}</td>
                  <td>{currentVersion.record.judgement.headline}</td>
                  <td>—</td>
                </tr>
                <tr>
                  <td>Red / Blue Trades</td>
                  <td>
                    {previousVersion.record.red.trades ?? '—'} / {previousVersion.record.blue.trades ?? '—'}
                  </td>
                  <td>
                    {currentVersion.record.red.trades ?? '—'} / {currentVersion.record.blue.trades ?? '—'}
                  </td>
                  <td>—</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <PaperRematchPanel record={record} />

      <div className="action-row">
        <Link href="/setup" className="btn btn-red">
          New Battle
        </Link>
        <button type="button" className="btn btn-outline" onClick={copySummary}>
          {copied ? 'Copied' : 'Copy Result'}
        </button>
        <Link href="/history" className="btn btn-outline">
          Battle History
        </Link>
      </div>

      <p className="disclaimer-line">
        Backtests use past prices and don&apos;t guarantee future results. Not financial advice.
      </p>
    </>
  );
}
