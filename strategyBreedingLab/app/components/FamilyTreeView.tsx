'use client';

import { useEffect, useState } from 'react';
import { fmtPct, loadSpecimens, saveSpecimens, STARTER_PARENTS, type SpecimenNode } from '../../src/genetics';

export function FamilyTreeView() {
  const [specimens, setSpecimens] = useState<SpecimenNode[]>([]);
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const all = loadSpecimens();
    setSpecimens(all);
    setSelectedId(all[all.length - 1]?.id ?? null);
  }, []);

  const selected = specimens.find((s) => s.id === selectedId) ?? null;
  const generations = Array.from(new Set(specimens.map((s) => s.generation))).sort((a, b) => a - b);

  function codeFor(id: string | null): string | null {
    if (!id) return null;
    return specimens.find((s) => s.id === id)?.code ?? null;
  }

  function isRelated(sp: SpecimenNode): boolean {
    if (!selected) return false;
    if (sp.id === selected.id) return false;
    if (selected.parentAId === sp.id || selected.parentBId === sp.id) return true;
    if (sp.parentAId === selected.id || sp.parentBId === selected.id) return true;
    return false;
  }

  function resetTree() {
    saveSpecimens(STARTER_PARENTS);
    setSpecimens(STARTER_PARENTS);
    setSelectedId(STARTER_PARENTS[0]?.id ?? null);
    setConfirmReset(false);
  }

  return (
    <>
      <section>
        <h1 className="bl-title">Family Tree</h1>
        <p className="bl-lead">
          Each petri dish is one strategy. Tap any dish to highlight its parents and children and
          inspect its genes and real backtest result.
        </p>
      </section>

      <div className="bl-row-between">
        <div className="bl-actions">
          <button
            type="button"
            className="bl-btn bl-btn-ghost"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
          >
            Zoom −
          </button>
          <span className="bl-mono" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="bl-btn bl-btn-ghost"
            onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.15).toFixed(2))))}
          >
            Zoom +
          </button>
          <button type="button" className="bl-btn bl-btn-ghost" onClick={() => setZoom(1)}>
            Reset view
          </button>
        </div>

        <div className="bl-actions">
          {confirmReset ? (
            <>
              <span className="bl-hint">Clear all bred descendants?</span>
              <button type="button" className="bl-btn bl-btn-danger" onClick={resetTree}>
                Confirm reset
              </button>
              <button
                type="button"
                className="bl-btn bl-btn-ghost"
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              className="bl-btn bl-btn-ghost"
              onClick={() => setConfirmReset(true)}
            >
              Start fresh tree
            </button>
          )}
        </div>
      </div>

      <div className="bl-tree-viewport">
        <div className="bl-tree-canvas" style={{ transform: `scale(${zoom})` }}>
          {generations.map((gen, idx) => (
            <div key={gen} className={`bl-gen-block ${idx > 0 ? 'bl-gen-divider' : ''}`}>
              <span className="bl-mono">Generation {gen}</span>
              <div className="bl-gen-row">
                {specimens
                  .filter((s) => s.generation === gen)
                  .map((sp, spIdx) => {
                    const isNeg = sp.result && !sp.result.refused && (sp.result.netPct ?? 0) < 0;
                    const isSelected = selected?.id === sp.id;
                    const related = isRelated(sp);
                    const dim = Boolean(selected) && !isSelected && !related;
                    const pA = codeFor(sp.parentAId);
                    const pB = codeFor(sp.parentBId);
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        aria-pressed={isSelected}
                        style={{ animationDelay: `${Math.min(spIdx * 60, 300)}ms` }}
                        className={[
                          'bl-petri-dish',
                          !sp.result ? 'bl-petri-untested' : isNeg ? 'bl-petri-bad' : '',
                          isSelected ? 'bl-petri-selected' : '',
                          related ? 'bl-petri-related' : '',
                          dim ? 'bl-petri-dim' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => setSelectedId(sp.id)}
                      >
                        <span className="bl-mono">{sp.code}</span>
                        <strong className="bl-petri-name">{sp.name}</strong>
                        <span className="bl-petri-return">
                          {sp.result
                            ? sp.result.refused
                              ? 'Refused'
                              : fmtPct(sp.result.netPct)
                            : 'Untested'}
                        </span>
                        {pA && pB ? (
                          <span className="bl-petri-lineage">
                            {pA} × {pB}
                          </span>
                        ) : null}
                        {sp.examResult ? (
                          <span className="bl-badge bl-badge-ok">Exam taken</span>
                        ) : null}
                        <div className="bl-dna-strip bl-dna-strip-compact" aria-hidden="true">
                          <span className="bl-band bl-band-entry" />
                          <span className="bl-band bl-band-exit" />
                          <span className="bl-band bl-band-filter" />
                          <span className={`bl-band ${sp.genes.risk ? 'bl-band-risk' : 'bl-band-empty'}`} />
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {selected ? (
        <article className="bl-bench" aria-live="polite">
          <div className="bl-row-between">
            <strong>
              {selected.code} · {selected.name} (Gen {selected.generation})
            </strong>
            <div className="bl-actions">
              <span className="bl-badge bl-badge-neutral">{selected.symbol}</span>
              {selected.result && !selected.result.refused ? (
                <span className="bl-badge bl-badge-ok">
                  Net {fmtPct(selected.result.netPct)} · {selected.result.trades ?? 0} trades
                </span>
              ) : null}
            </div>
          </div>
          <p className="bl-hint">{selected.ruleText}</p>
        </article>
      ) : null}
    </>
  );
}
