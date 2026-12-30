'use client';

import { useEffect, useState } from 'react';
import {
  MIN_TRADES_FOR_CONCLUSION,
  fmtPct,
  fmtUsd,
  getActiveCase,
  type AutopsyCase,
} from '../../src/case';

export function EvidenceView() {
  const [active, setActive] = useState<AutopsyCase | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setActive(getActiveCase());
    setLoaded(true);
  }, []);

  if (!loaded) return <p className="au-hint">Opening evidence folder…</p>;
  if (!active) {
    return (
      <div className="au-folder">
        <span className="au-exhibit-tag">No Active Case</span>
        <p className="au-lead">Open a case first to examine real backtest exhibits.</p>
        <a href="/autopsy" className="au-btn au-btn-red">
          Open a case
        </a>
      </div>
    );
  }

  const b = active.baseline;
  const w = 640;
  const h = 140;
  const pad = 10;
  const vals = b.curve.map((p) => p.equity);
  const min = vals.length ? Math.min(...vals) : 0;
  const max = vals.length ? Math.max(...vals) : 1;
  const span = max - min || 1;
  const pts = b.curve
    .map((p, i) => {
      const x = pad + (i / Math.max(1, b.curve.length - 1)) * (w - pad * 2);
      const y = h - pad - ((p.equity - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const benchmarkGap =
    typeof b.netPct === 'number' && typeof b.benchmarkPct === 'number'
      ? b.netPct - b.benchmarkPct
      : null;
  const isLowSample = (b.trades ?? 0) < MIN_TRADES_FOR_CONCLUSION;

  return (
    <>
      <section>
        <span className="au-type">
          {active.caseNo} · Evidence Board · {active.symbol}
        </span>
        <h1 className="au-title">{active.title}</h1>
        <p className="au-note">
          <strong>Pinned rule:</strong> {active.rule}
        </p>
      </section>

      {b.refused ? (
        <div className="au-error" role="alert">
          <strong>STAMPED REFUSED:</strong> {b.reason}
        </div>
      ) : (
        <div className="au-risk-list" aria-live="polite">
          <article className="au-folder">
            <div className="au-folder-head">
              <span className="au-exhibit-tag">Exhibit A &amp; B — Outcome &amp; Cost Drag</span>
              <span className="au-stamp au-stamp-red">
                {b.from} → {b.to}
              </span>
            </div>

            <p className="au-plain-summary">
              {benchmarkGap !== null
                ? benchmarkGap < 0
                  ? `In plain words: this rule trailed simply holding ${active.symbol} by ${Math.abs(benchmarkGap).toFixed(1)} percentage points. `
                  : `In plain words: this rule beat simply holding ${active.symbol} by ${benchmarkGap.toFixed(1)} percentage points. `
                : ''}
              {typeof b.costPaidUsd === 'number'
                ? `Trading fees and slippage took ${fmtUsd(b.costPaidUsd)} (${fmtPct(b.costDragPct)}) from the $1,000 test.`
                : ''}
            </p>

            <div className="au-ledger">
              <div className="au-metric">
                <span>Net return</span>
                <strong className={b.netPct !== null && b.netPct < 0 ? 'au-red-text' : ''}>
                  {fmtPct(b.netPct)}
                </strong>
                <small>After trading costs</small>
              </div>
              <div className="au-metric">
                <span>Buy &amp; hold</span>
                <strong>{fmtPct(b.benchmarkPct)}</strong>
                <small>Doing nothing on {active.symbol}</small>
              </div>
              <div className="au-metric">
                <span>Gross return</span>
                <strong>{fmtPct(b.grossPct)}</strong>
                <small>Before trading costs</small>
              </div>
              <div className="au-metric">
                <span>Cost drag</span>
                <strong>{fmtPct(b.costDragPct)}</strong>
                <small>{fmtUsd(b.costPaidUsd)} paid in fees</small>
              </div>
            </div>
          </article>

          <article className="au-folder">
            <div className="au-folder-head">
              <span className="au-exhibit-tag">Exhibit C — Drawdown &amp; Window Spread</span>
              <span className={`au-stamp ${isLowSample ? 'au-stamp-red' : 'au-stamp-muted'}`}>
                {b.trades ?? 0} trades{isLowSample ? ' · Inconclusive' : ''}
              </span>
            </div>

            <div className="au-ledger">
              <div className="au-metric">
                <span>Max drawdown</span>
                <strong className="au-red-text">{fmtPct(b.maxDrawdownPct)}</strong>
                <small>Deepest drop from a peak</small>
              </div>
              <div className="au-metric">
                <span>Worst 30 days</span>
                <strong className="au-red-text">{fmtPct(b.worstWindowPct)}</strong>
                <small>Hardest single month</small>
              </div>
              <div className="au-metric">
                <span>Best 30 days</span>
                <strong>{fmtPct(b.bestWindowPct)}</strong>
                <small>Strongest single month</small>
              </div>
              <div className="au-metric">
                <span>Annualised</span>
                <strong>{fmtPct(b.netAnnualisedPct)}</strong>
                <small>Average pace per year</small>
              </div>
            </div>

            {b.curve.length >= 2 ? (
              <div>
                <svg
                  className="au-curve-svg"
                  viewBox={`0 0 ${w} ${h}`}
                  role="img"
                  aria-label={`Equity curve from ${b.from} to ${b.to}`}
                >
                  <polyline className="au-curve-line" points={pts} />
                </svg>
                <p className="au-curve-caption">
                  Equity curve · {b.from} → {b.to} · Range {fmtUsd(min)}–{fmtUsd(max)}
                </p>
              </div>
            ) : null}
          </article>

          {b.risk.length > 0 ? (
            <article className="au-folder">
              <div className="au-folder-head">
                <span className="au-exhibit-tag">Exhibit D — Possible Causes (Risk Flags)</span>
                <span className="au-stamp au-stamp-red">{b.risk.length} flags</span>
              </div>
              <div className="au-risk-list">
                {b.risk.map((r) => (
                  <div key={r.id} className="au-risk-item">
                    <div className="au-risk-head">
                      <strong>Possible cause: {r.headline}</strong>
                      <span
                        className={`au-stamp ${
                          r.severity === 'high' ? 'au-stamp-red' : 'au-stamp-muted'
                        }`}
                      >
                        {r.severity}
                      </span>
                    </div>
                    <p className="au-hint au-wrap">{r.detail}</p>
                  </div>
                ))}
              </div>
            </article>
          ) : null}

          {b.months.length > 0 ? (
            <article className="au-folder">
              <div className="au-folder-head">
                <span className="au-exhibit-tag">Exhibit E — Monthly Returns (recent 24)</span>
                <span className="au-stamp au-stamp-muted">{b.months.length} total months</span>
              </div>
              <p className="au-hint">
                Red boxes lost money in that month; green boxes gained money; plain boxes held flat.
              </p>
              <div className="au-months">
                {b.months.slice(-24).map((m) => (
                  <div
                    key={m.month}
                    className={`au-month-cell ${
                      m.pct < 0 ? 'au-month-neg' : m.pct > 0 ? 'au-month-pos' : ''
                    }`}
                  >
                    <div>{m.month}</div>
                    <strong>{fmtPct(m.pct)}</strong>
                  </div>
                ))}
              </div>
            </article>
          ) : null}
        </div>
      )}

      <div className="au-actions">
        <a href="/autopsy/experiments" className="au-btn au-btn-red">
          Run experiments →
        </a>
        <a href="/autopsy/verdict" className="au-btn au-btn-ghost">
          Verdict report
        </a>
      </div>
    </>
  );
}
