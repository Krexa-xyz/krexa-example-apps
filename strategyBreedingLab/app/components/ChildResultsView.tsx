'use client';

import { useEffect, useState } from 'react';
import {
  EXAM_WINDOW,
  MIN_TRADES_FOR_PASS,
  TRAIN_WINDOW,
  fmtPct,
  loadLastChildId,
  loadSpecimens,
  type SpecimenNode,
} from '../../src/genetics';

export function ChildResultsView() {
  const [child, setChild] = useState<SpecimenNode | null>(null);
  const [parentA, setParentA] = useState<SpecimenNode | null>(null);
  const [parentB, setParentB] = useState<SpecimenNode | null>(null);

  useEffect(() => {
    const all = loadSpecimens();
    const lastId = loadLastChildId();
    const found =
      (lastId ? all.find((s) => s.id === lastId) : null) ??
      [...all].reverse().find((s) => s.generation > 0) ??
      null;
    setChild(found);
    if (found) {
      setParentA(all.find((s) => s.id === found.parentAId) ?? null);
      setParentB(all.find((s) => s.id === found.parentBId) ?? null);
    }
  }, []);

  if (!child) {
    return (
      <div className="bl-bench">
        <p className="bl-lead">No bred child specimen yet.</p>
        <a href="/breeding" className="bl-btn bl-btn-teal">
          Start breeding
        </a>
      </div>
    );
  }

  const rows = [parentA, parentB, child].filter(Boolean) as SpecimenNode[];
  const anyTooFew = rows.some(
    (r) => r.result && !r.result.refused && (r.result.trades ?? 0) < MIN_TRADES_FOR_PASS
  );
  const capital = child.result?.capital ?? 1000;
  const from = child.result?.from ?? TRAIN_WINDOW.from;
  const to = child.result?.to ?? TRAIN_WINDOW.to;

  return (
    <>
      <section className="bl-breed-pulse">
        <span className="bl-mono">Step 3 · Child Results · Gen {child.generation}</span>
        <h1 className="bl-title">{child.name}</h1>
        <p className="bl-lead">{child.ruleText}</p>
      </section>

      <div className="bl-settings-bar" aria-label="Identical backtest settings">
        <span><strong>Asset:</strong> {child.symbol}</span>
        <span><strong>Dates:</strong> {from} → {to}</span>
        <span><strong>Capital:</strong> ${capital.toLocaleString()}</span>
        <span><strong>Held back:</strong> {EXAM_WINDOW.from} → {EXAM_WINDOW.to}</span>
      </div>

      <section className="bl-bench bl-breed-pulse">
        <div className="bl-dna-strip">
          <span className="bl-band bl-band-entry" />
          <span className="bl-band bl-band-exit" />
          <span className="bl-band bl-band-filter" />
          <span className={`bl-band ${child.genes.risk ? 'bl-band-risk' : 'bl-band-empty'}`} />
        </div>

        <div className="bl-table-wrap">
          <table className="bl-table">
            <thead>
              <tr>
                <th>Specimen</th>
                <th>Gen</th>
                <th>Net %</th>
                <th>Trades</th>
                <th>Drawdown</th>
                <th>Cost drag</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const tooFew =
                  Boolean(r.result) &&
                  !r.result?.refused &&
                  (r.result?.trades ?? 0) < MIN_TRADES_FOR_PASS;
                const roleLabel =
                  r.id === child.id ? 'Child' : r.id === parentA?.id ? 'Parent A' : 'Parent B';
                return (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.name}</strong>{' '}
                      <span className="bl-badge bl-badge-neutral">{roleLabel}</span>
                    </td>
                    <td className="num">G{r.generation}</td>
                    <td className="num">
                      {r.result?.refused ? 'Refused' : fmtPct(r.result?.netPct)}
                    </td>
                    <td className="num">
                      {r.result?.trades ?? '—'}{' '}
                      {tooFew ? (
                        <span className="bl-badge bl-badge-warn">Too few trades</span>
                      ) : null}
                    </td>
                    <td className="num">{fmtPct(r.result?.maxDrawdownPct)}</td>
                    <td className="num">{fmtPct(r.result?.costDragPct)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {anyTooFew ? (
          <div className="bl-notice">
            At least one result has fewer than {MIN_TRADES_FOR_PASS} trades. Results with too few
            trades are unreliable and often reflect luck rather than a repeatable rule.
          </div>
        ) : null}

        <div className="bl-actions">
          <a href="/breeding/exam" className="bl-btn bl-btn-teal">
            Run 2026 Final Exam →
          </a>
          <a href="/breeding/tree" className="bl-btn bl-btn-ghost">
            View Family Tree
          </a>
          <a href="/breeding" className="bl-btn bl-btn-ghost">
            Breed another generation
          </a>
        </div>
      </section>
    </>
  );
}
