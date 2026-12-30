'use client';

import { useEffect, useState } from 'react';
import { fmtPct, loadSpecimens, type SpecimenNode } from '../../src/genetics';

export function FamilyTreeView() {
  const [specimens, setSpecimens] = useState<SpecimenNode[]>([]);
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<SpecimenNode | null>(null);

  useEffect(() => {
    const all = loadSpecimens();
    setSpecimens(all);
    setSelected(all[all.length - 1] ?? null);
  }, []);

  const generations = Array.from(new Set(specimens.map((s) => s.generation))).sort((a, b) => a - b);

  return (
    <>
      <section>
        <span className="bl-mono">Step 4 · Lineage Map</span>
        <h1 className="bl-title">Zoomable Family Tree</h1>
        <p className="bl-lead">
          Each petri dish represents one rule. Tap any dish to inspect its exact genes and real
          backtest result.
        </p>
      </section>

      <div className="bl-actions">
        <button type="button" className="bl-btn bl-btn-ghost" onClick={() => setZoom((z) => Math.max(0.6, z - 0.15))}>
          Zoom −
        </button>
        <span className="bl-mono">{Math.round(zoom * 100)}%</span>
        <button type="button" className="bl-btn bl-btn-ghost" onClick={() => setZoom((z) => Math.min(1.4, z + 0.15))}>
          Zoom +
        </button>
        <button type="button" className="bl-btn bl-btn-ghost" onClick={() => setZoom(1)}>
          Reset
        </button>
      </div>

      <div className="bl-tree-viewport">
        <div className="bl-tree-canvas" style={{ transform: `scale(${zoom})` }}>
          {generations.map((gen) => (
            <div key={gen}>
              <span className="bl-mono" style={{ display: 'block', marginBottom: '0.65rem' }}>
                Generation {gen}
              </span>
              <div className="bl-gen-row">
                {specimens
                  .filter((s) => s.generation === gen)
                  .map((sp) => {
                    const isNeg = sp.result && !sp.result.refused && (sp.result.netPct ?? 0) < 0;
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        className={`bl-petri-dish ${
                          !sp.result ? 'bl-petri-untested' : isNeg ? 'bl-petri-bad' : ''
                        }`}
                        onClick={() => setSelected(sp)}
                      >
                        <span className="bl-mono">{sp.code}</span>
                        <strong style={{ fontSize: '0.92rem' }}>{sp.name}</strong>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.88rem' }}>
                          {sp.result
                            ? sp.result.refused
                              ? 'Refused'
                              : fmtPct(sp.result.netPct)
                            : 'Untested'}
                        </span>
                        <div className="bl-dna-strip" style={{ marginTop: '0.35rem', width: '90px' }}>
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
        <article className="bl-bench">
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <strong>
              {selected.code} · {selected.name} (Gen {selected.generation})
            </strong>
            <span className="bl-badge bl-badge-neutral">{selected.symbol}</span>
          </div>
          <p className="bl-hint">{selected.ruleText}</p>
        </article>
      ) : null}
    </>
  );
}
