'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { BudgetSnapshot } from '../../shared/krexa.js';
import type { StressTestReport } from '../../src/run.js';
import type { VariationRunResult } from '../../src/score.js';

const DISCLAIMER =
  "Backtests use past prices and don't guarantee future results. Not financial advice.";

function fmtPct(v: number | null | undefined): string {
  if (typeof v !== 'number') return '—';
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
}

function labelClass(label: string): string {
  if (label === 'Holds up') return 'label-strong';
  if (label === 'Mixed') return 'label-mixed';
  return 'label-fragile';
}

function LabelIcon({ label }: { label: string }) {
  if (label === 'Holds up') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 14s1.5 2.5 3.5 2.5 3.5-2.5 3.5-2.5" />
        <path d="M9 10h.01M15 10h.01" />
      </svg>
    );
  }
  if (label === 'Mixed') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M9 15h6" />
        <path d="M9 10h.01M15 10h.01" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 16.5s1.5-2.5 3.5-2.5 3.5 2.5 3.5 2.5" />
      <path d="M9 10h.01M15 10h.01" />
    </svg>
  );
}

function VariationBarChart({ results }: { results: VariationRunResult[] }) {
  const visible = results.filter((r) => r.status !== 'error');
  const numeric = visible
    .filter((r) => r.status === 'completed' && typeof r.netPct === 'number')
    .map((r) => Math.abs(r.netPct!));
  const maxAbs = Math.max(10, ...numeric);

  return (
    <div className="chart-wrap" aria-label="Net return per variation bar chart">
      {visible.map((r) => {
        const val = r.status === 'completed' ? r.netPct : null;
        const pctWidth = val === null ? 0 : Math.min(100, (Math.abs(val) / maxAbs) * 100);
        const isPos = val !== null && val >= 0;

        return (
          <div key={r.variation.id} className="chart-row">
            <span className="chart-label" title={r.variation.text}>
              {r.variation.label}
            </span>
            <div className="chart-track">
              <div className="chart-half chart-half-neg">
                {val !== null && !isPos ? (
                  <div className="chart-bar chart-bar-neg" style={{ width: `${pctWidth}%` }} />
                ) : null}
              </div>
              <div className="chart-zero" aria-hidden="true" />
              <div className="chart-half chart-half-pos">
                {val !== null && isPos ? (
                  <div className="chart-bar chart-bar-pos" style={{ width: `${pctWidth}%` }} />
                ) : null}
              </div>
            </div>
            <span
              className={`chart-val ${
                val === null ? 'muted' : isPos ? 'val-pos' : 'val-neg'
              }`}
            >
              {r.status === 'refused'
                ? 'Refused'
                : r.status === 'error'
                  ? 'Error'
                  : fmtPct(val)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function StressTestApp() {
  const [text, setText] = useState(
    'On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70.',
  );
  const [maxVariations, setMaxVariations] = useState(12);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ completed: number; total: number; lastLabel?: string }>({
    completed: 0,
    total: 0,
  });
  const [liveResults, setLiveResults] = useState<VariationRunResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<StressTestReport | null>(null);
  const [budget, setBudget] = useState<BudgetSnapshot | null>(null);

  useEffect(() => {
    fetch('/api/stress-test')
      .then((r) => r.json())
      .then((d: { budget?: BudgetSnapshot }) => {
        if (d.budget) setBudget(d.budget);
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setReport(null);
    setLiveResults([]);
    setProgress({ completed: 0, total: maxVariations });
    setLoading(true);

    try {
      const res = await fetch('/api/stress-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, maxVariations }),
      });

      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: string; budget?: BudgetSnapshot };
        if (data.budget) setBudget(data.budget);
        setError(data.error ?? `Request failed (HTTP ${res.status}).`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as {
            type: 'start' | 'progress' | 'done' | 'error';
            total?: number;
            completed?: number;
            result?: VariationRunResult;
            report?: StressTestReport;
            budget?: BudgetSnapshot;
            error?: string;
          };

          if (ev.budget) setBudget(ev.budget);
          if (ev.type === 'start' && typeof ev.total === 'number') {
            setProgress({ completed: 0, total: ev.total });
          } else if (ev.type === 'progress' && ev.result) {
            setProgress({
              completed: ev.completed ?? 0,
              total: ev.total ?? maxVariations,
              lastLabel: ev.result.variation.label,
            });
            setLiveResults((prev) => [...prev, ev.result!]);
          } else if (ev.type === 'done' && ev.report) {
            setReport(ev.report);
          } else if (ev.type === 'error') {
            setError(ev.error ?? 'Stress test failed.');
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setLoading(false);
    }
  }

  const progressPct =
    progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  return (
    <>
      <section className="hero">
        <h1>
          Stress-test any trading rule on{' '}
          <span className="hero-highlight">real history.</span>
        </h1>
        <p className="lead">
          Enter one strategy idea. We generate deterministic variations across thresholds, assets,
          timeframes, and date windows — then test each with $1,000 of pretend capital.
        </p>
      </section>

      {budget ? (
        <section className="budget-strip" aria-label="Daily limits remaining">
          <div className="budget-item">
            <span>Decodes remaining today (UTC)</span>
            <strong>
              {budget.decodesPerDayRemaining} / {budget.decodesPerDayLimit}
            </strong>
          </div>
          <div className="budget-item">
            <span>Deep backtests remaining today (UTC)</span>
            <strong>
              {budget.deepBacktestsPerDayRemaining} / {budget.deepBacktestsPerDayLimit}
            </strong>
          </div>
          <div className="budget-item">
            <span>Requests remaining (60s window)</span>
            <strong>
              {budget.requestsPerMinuteRemaining} / {budget.requestsPerMinuteLimit}
            </strong>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="strategy-text">Trading strategy idea</label>
            <textarea
              id="strategy-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              required
              disabled={loading}
            />
          </div>

          <div className="controls-row">
            <div className="field" style={{ maxWidth: '220px' }}>
              <label htmlFor="max-vars">Variations to run (max 15)</label>
              <input
                id="max-vars"
                type="number"
                min={1}
                max={15}
                value={maxVariations}
                onChange={(e) => setMaxVariations(Math.min(15, Math.max(1, Number(e.target.value) || 1)))}
                disabled={loading}
              />
            </div>

            <button className="btn-primary" type="submit" disabled={loading}>
              {loading ? `Running ${progress.completed}/${progress.total}…` : 'Run stress test'}
            </button>
          </div>
        </form>

        {loading ? (
          <div className="progress-panel" role="status" aria-live="polite">
            <div className="progress-meta">
              <span>
                Completed {progress.completed} of {progress.total}
                {progress.lastLabel ? ` · last: ${progress.lastLabel}` : ''}
              </span>
              <strong>{progressPct}%</strong>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            {liveResults.length > 0 ? <VariationBarChart results={liveResults} /> : null}
          </div>
        ) : null}

        {error ? (
          <div className="error-box" role="alert">
            {error}
          </div>
        ) : null}
      </section>

      {report ? (
        <section className="panel report-panel" aria-label="Robustness report">
          <div className="result-head">
            <div>
              <h2>Robustness Report</h2>
              <p className="report-sub">
                {report.baseText} · ${report.capital.toLocaleString()} pretend capital per variation
              </p>
            </div>
            <span className={`label-badge ${labelClass(report.score.label)}`}>
              <LabelIcon label={report.score.label} />
              {report.score.label}
            </span>
          </div>

          {report.score.weakWarning ? (
            <div className="warning-box" role="note">
              {report.score.weakWarning}
            </div>
          ) : null}

          <div className="metrics-grid">
            <div className="metric">
              <span>Tested</span>
              <strong>{report.score.tested}</strong>
            </div>
            <div className="metric">
              <span>Profitable</span>
              <strong className={report.score.percentProfitable >= 70 ? 'val-pos' : ''}>
                {report.score.percentProfitable.toFixed(1)}%
              </strong>
            </div>
            <div className="metric">
              <span>Median</span>
              <strong
                className={
                  report.score.median === null
                    ? ''
                    : report.score.median >= 0
                      ? 'val-pos'
                      : 'val-neg'
                }
              >
                {fmtPct(report.score.median)}
              </strong>
            </div>
            <div className="metric">
              <span>Worst</span>
              <strong className={report.score.worst !== null && report.score.worst < 0 ? 'val-neg' : ''}>
                {fmtPct(report.score.worst)}
              </strong>
            </div>
            <div className="metric">
              <span>Best</span>
              <strong className={report.score.best !== null && report.score.best > 0 ? 'val-pos' : ''}>
                {fmtPct(report.score.best)}
              </strong>
            </div>
            <div className="metric">
              <span>Refused</span>
              <strong>{report.score.refused}</strong>
            </div>
          </div>

          <h3 className="subhead">Net return per variation</h3>
          <VariationBarChart results={report.results} />

          <h3 className="subhead">All variations</h3>
          <div className="table-scroll">
            <table className="vars-table">
              <thead>
                <tr>
                  <th>Variation</th>
                  <th>Type</th>
                  <th>Window</th>
                  <th>Status</th>
                  <th className="num">Return</th>
                  <th className="num">Trades</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {report.results
                  .filter((r) => r.status !== 'error')
                  .map((r) => (
                  <tr key={r.variation.id}>
                    <td>{r.variation.label}</td>
                    <td className="muted">{r.variation.kind}</td>
                    <td className="mono muted">
                      {r.variation.from && r.variation.to
                        ? `${r.variation.from} → ${r.variation.to}`
                        : 'default'}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          r.status === 'completed'
                            ? 'badge-ok'
                            : r.status === 'refused'
                              ? 'badge-refused'
                              : 'badge-error'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td
                      className={`num mono ${
                        r.netPct === null ? 'muted' : r.netPct >= 0 ? 'val-pos' : 'val-neg'
                      }`}
                    >
                      {fmtPct(r.netPct)}
                    </td>
                    <td className="num mono">{r.trades ?? '—'}</td>
                    <td className="muted">
                      {r.refusalReason ?? r.error ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="report-disclaimer">{DISCLAIMER}</p>
        </section>
      ) : null}
    </>
  );
}
