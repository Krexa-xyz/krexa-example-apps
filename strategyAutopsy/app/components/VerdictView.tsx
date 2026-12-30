'use client';

import { useEffect, useState } from 'react';
import {
  HOLDBACK_WINDOW,
  MIN_TRADES_FOR_CONCLUSION,
  fmtPct,
  getActiveCase,
  type AutopsyCase,
} from '../../src/case';

export function VerdictView() {
  const [active, setActive] = useState<AutopsyCase | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setActive(getActiveCase());
    setLoaded(true);
  }, []);

  if (!loaded) return <p className="au-hint">Compiling verdict dossier…</p>;
  if (!active) {
    return (
      <div className="au-folder">
        <span className="au-exhibit-tag">No Active Case</span>
        <p className="au-lead">Open a case to generate its evidence-backed verdict report.</p>
        <a href="/autopsy" className="au-btn au-btn-red">
          Open a case
        </a>
      </div>
    );
  }

  const b = active.baseline;
  const hb = active.holdbackCheck;
  const baseTrain = active.baselineTrain ?? b;
  const bestExp = hb ? active.experiments.find((e) => e.id === hb.experimentId) : undefined;

  const improved: string[] = [];
  const worsened: string[] = [];

  if (bestExp && !bestExp.result.refused) {
    if (typeof bestExp.result.netPct === 'number' && typeof baseTrain.netPct === 'number') {
      if (bestExp.result.netPct > baseTrain.netPct) {
        improved.push(`Net return moved from ${fmtPct(baseTrain.netPct)} to ${fmtPct(bestExp.result.netPct)}`);
      } else if (bestExp.result.netPct < baseTrain.netPct) {
        worsened.push(`Net return fell from ${fmtPct(baseTrain.netPct)} to ${fmtPct(bestExp.result.netPct)}`);
      }
    }
    if (
      typeof bestExp.result.maxDrawdownPct === 'number' &&
      typeof baseTrain.maxDrawdownPct === 'number'
    ) {
      if (bestExp.result.maxDrawdownPct > baseTrain.maxDrawdownPct) {
        improved.push(
          `Max drawdown softened from ${fmtPct(baseTrain.maxDrawdownPct)} to ${fmtPct(bestExp.result.maxDrawdownPct)}`,
        );
      } else if (bestExp.result.maxDrawdownPct < baseTrain.maxDrawdownPct) {
        worsened.push(
          `Max drawdown deepened from ${fmtPct(baseTrain.maxDrawdownPct)} to ${fmtPct(bestExp.result.maxDrawdownPct)}`,
        );
      }
    }
    if (
      typeof bestExp.result.costDragPct === 'number' &&
      typeof baseTrain.costDragPct === 'number'
    ) {
      if (bestExp.result.costDragPct < baseTrain.costDragPct) {
        improved.push(`Cost drag dropped from ${fmtPct(baseTrain.costDragPct)} to ${fmtPct(bestExp.result.costDragPct)}`);
      } else if (bestExp.result.costDragPct > baseTrain.costDragPct) {
        worsened.push(`Cost drag rose from ${fmtPct(baseTrain.costDragPct)} to ${fmtPct(bestExp.result.costDragPct)}`);
      }
    }
  }

  let holdbackVerdict: 'Survived' | 'Did not hold up' | 'Inconclusive' | 'Not tested' = 'Not tested';
  if (hb) {
    const hbTrades = hb.bestHoldback.trades ?? 0;
    const baseNet = hb.baselineHoldback.netPct;
    const bestNet = hb.bestHoldback.netPct;
    if (hb.bestHoldback.refused || hbTrades < MIN_TRADES_FOR_CONCLUSION) {
      holdbackVerdict = 'Inconclusive';
    } else if (typeof bestNet === 'number' && typeof baseNet === 'number' && bestNet >= baseNet) {
      holdbackVerdict = 'Survived';
    } else {
      holdbackVerdict = 'Did not hold up';
    }
  }

  return (
    <>
      <section>
        <span className="au-type">{active.caseNo} · Verdict Report</span>
        <h1 className="au-title">{active.title}</h1>
      </section>

      <article className="au-folder" aria-live="polite">
        <div className="au-folder-head">
          <span className="au-exhibit-tag">Bottom Line &amp; Possible Causes</span>
          <span
            className={`au-stamp ${
              (b.trades ?? 0) < MIN_TRADES_FOR_CONCLUSION
                ? 'au-stamp-muted'
                : b.grade?.worked === 'yes'
                  ? 'au-stamp-ok'
                  : 'au-stamp-red'
            }`}
          >
            {(b.trades ?? 0) < MIN_TRADES_FOR_CONCLUSION
              ? 'Inconclusive (< 5 trades)'
              : `Worked: ${b.grade?.worked ?? 'unknown'} · Score: ${b.grade?.score ?? '—'}`}
          </span>
        </div>

        <p className="au-plain-summary">
          {b.refused
            ? `Backtest refused: ${b.reason}`
            : `Over ${b.from} → ${b.to}, this rule finished at ${fmtPct(b.netPct)} after costs across ${b.trades ?? 0} trades, compared to ${fmtPct(b.benchmarkPct)} for simply holding ${active.symbol}. ${b.grade?.verdict ?? ''}`}
        </p>

        {b.risk.length > 0 ? (
          <div className="au-risk-list">
            {b.risk.slice(0, 4).map((r) => (
              <div key={r.id} className="au-risk-item">
                <div className="au-risk-head">
                  <strong>Possible cause: {r.headline}</strong>
                  <span className={`au-stamp ${r.severity === 'high' ? 'au-stamp-red' : 'au-stamp-muted'}`}>
                    {r.severity}
                  </span>
                </div>
                <p className="au-hint au-wrap">{r.detail}</p>
              </div>
            ))}
          </div>
        ) : null}
      </article>

      {hb && bestExp ? (
        <article className="au-folder">
          <div className="au-folder-head">
            <span className="au-exhibit-tag">
              Held-back {HOLDBACK_WINDOW.from} → {HOLDBACK_WINDOW.to} Survival Check
            </span>
            <span
              className={`au-stamp ${
                holdbackVerdict === 'Survived'
                  ? 'au-stamp-ok'
                  : holdbackVerdict === 'Inconclusive'
                    ? 'au-stamp-muted'
                    : 'au-stamp-red'
              }`}
            >
              {holdbackVerdict}
            </span>
          </div>

          <p className="au-lead">
            Tested <strong>&ldquo;{hb.label}&rdquo;</strong> once on the held-back period: net{' '}
            <strong>{fmtPct(hb.bestHoldback.netPct)}</strong> ({hb.bestHoldback.trades ?? 0} trades)
            vs. baseline <strong>{fmtPct(hb.baselineHoldback.netPct)}</strong> (
            {hb.baselineHoldback.trades ?? 0} trades).
          </p>

          {improved.length > 0 ? (
            <div className="au-risk-item">
              <strong>What improved (training window)</strong>
              <ul className="au-list">
                {improved.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {worsened.length > 0 ? (
            <div className="au-risk-item">
              <strong>What got worse (training window)</strong>
              <ul className="au-list">
                {worsened.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {holdbackVerdict === 'Inconclusive' ? (
            <p className="au-note">
              <strong>Inconclusive:</strong> fewer than {MIN_TRADES_FOR_CONCLUSION} trades occurred
              in the held-back period, so we cannot say whether the change helped or hurt.
            </p>
          ) : null}
        </article>
      ) : (
        <div className="au-note">
          No held-back check run yet. Visit <a href="/autopsy/experiments">Experiments</a> to test up
          to 3 single-change edits and verify the best one once on <strong>2026</strong>.
        </div>
      )}

      <p className="au-note">
        <strong>Evidence, not certainty:</strong> Every finding above is a <em>possible cause</em>{' '}
        supported by the tested window — never a proven cause. Backtests use past prices and
        don&apos;t guarantee future results. Not financial advice.
      </p>

      <div className="au-actions">
        <a href="/autopsy/experiments" className="au-btn au-btn-ghost">
          Experiments
        </a>
        <a href="/autopsy/archive" className="au-btn au-btn-ghost">
          Case archive
        </a>
        <a href="/autopsy" className="au-btn au-btn-red">
          Open a new case
        </a>
      </div>
    </>
  );
}
