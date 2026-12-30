'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CAPITAL_OPTIONS,
  EXAM_WINDOW,
  TRAIN_WINDOW,
  VERIFIED_SYMBOLS,
  composeRuleFromGenes,
  fmtPct,
  loadSelectedPair,
  loadSpecimens,
  saveSelectedPair,
  saveSpecimens,
  validateGenes,
  type Genes,
  type SpecimenNode,
  type VerifiedSymbol,
} from '../../src/genetics';

export function ParentPickerView() {
  const router = useRouter();
  const [specimens, setSpecimens] = useState<SpecimenNode[]>([]);
  const [parentAId, setParentAId] = useState('');
  const [parentBId, setParentBId] = useState('');
  const [symbol, setSymbol] = useState<VerifiedSymbol>('SOL');
  const [capital, setCapital] = useState<number>(1000);

  const [showCustomForm, setShowCustomForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEntry, setNewEntry] = useState('');
  const [newExit, setNewExit] = useState('');
  const [newFilter, setNewFilter] = useState('Check once per day at close');
  const [newRisk, setNewRisk] = useState('');
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  useEffect(() => {
    const loaded = loadSpecimens();
    const pair = loadSelectedPair();
    setSpecimens(loaded);
    setParentAId(pair.parentAId);
    setParentBId(pair.parentBId);
    setSymbol(pair.symbol);
    setCapital(pair.capital);
  }, []);

  function proceed() {
    saveSelectedPair({ parentAId, parentBId, symbol, capital });
    router.push('/breeding/mix');
  }

  function addCustomParent(e: React.FormEvent) {
    e.preventDefault();
    setFormNotice(null);
    const genes: Genes = {
      entry: newEntry.trim(),
      exit: newExit.trim(),
      filter: newFilter.trim(),
      risk: newRisk.trim(),
    };
    const check = validateGenes(genes);
    const errors = [...check.missing, ...check.conflicts];
    if (!newName.trim()) {
      errors.unshift('Give this parent rule a short name.');
    }
    if (errors.length > 0) {
      setFormErrors(errors);
      return;
    }

    const newNode: SpecimenNode = {
      id: crypto.randomUUID(),
      code: `G0-${specimens.filter((s) => s.generation === 0).length + 1}`,
      name: newName.trim(),
      generation: 0,
      parentAId: null,
      parentBId: null,
      symbol,
      genes,
      geneSources: { entry: 'custom', exit: 'custom', filter: 'custom', risk: 'custom' },
      ruleText: composeRuleFromGenes(symbol, genes),
      createdAt: new Date().toISOString(),
    };

    const updated = [...specimens, newNode];
    saveSpecimens(updated);
    setSpecimens(updated);
    setParentAId(newNode.id);
    setFormErrors([]);
    setNewName('');
    setNewEntry('');
    setNewExit('');
    setNewFilter('Check once per day at close');
    setNewRisk('');
    setFormNotice(`Added "${newNode.name}" and selected it as Parent A.`);
    setShowCustomForm(false);
  }

  return (
    <>
      <section>
        <span className="bl-mono">Step 1 · Parent Picker</span>
        <h1 className="bl-title">Select two parents to breed.</h1>
        <p className="bl-lead">
          Each rule is written in separate parts — entry, exit, filter, and optional risk — so you
          can choose exactly which parts a child inherits. Breeding is locked to{' '}
          <strong>
            {TRAIN_WINDOW.from} → {TRAIN_WINDOW.to}
          </strong>
          ; <strong>{EXAM_WINDOW.from} → {EXAM_WINDOW.to}</strong> is held back for the Final Exam.
        </p>
      </section>

      <div className="bl-legend" aria-label="DNA gene color legend">
        <span><i className="bl-swatch bl-band-entry" /> Entry</span>
        <span><i className="bl-swatch bl-band-exit" /> Exit</span>
        <span><i className="bl-swatch bl-band-filter" /> Filter / Timing</span>
        <span><i className="bl-swatch bl-band-risk" /> Risk / Stop-loss</span>
      </div>

      <section className="bl-bench">
        <div className="bl-actions" style={{ justifyContent: 'space-between' }}>
          <div className="bl-actions">
            <label htmlFor="bl-symbol" className="bl-mono">
              Locked asset:
            </label>
            <select
              id="bl-symbol"
              className="bl-select"
              style={{ width: 'auto' }}
              value={symbol}
              onChange={(e) => setSymbol(e.target.value as VerifiedSymbol)}
            >
              {VERIFIED_SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <label htmlFor="bl-capital" className="bl-mono">
              Capital:
            </label>
            <select
              id="bl-capital"
              className="bl-select"
              style={{ width: 'auto' }}
              value={capital}
              onChange={(e) => setCapital(Number(e.target.value))}
            >
              {CAPITAL_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  ${c.toLocaleString()}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="bl-btn bl-btn-ghost"
            onClick={() => {
              setFormErrors([]);
              setFormNotice(null);
              setShowCustomForm((v) => !v);
            }}
          >
            {showCustomForm ? 'Close rule form' : '+ Write a parent rule'}
          </button>
        </div>

        {formNotice ? <div className="bl-notice">{formNotice}</div> : null}

        {showCustomForm ? (
          <form className="bl-bench" style={{ background: 'var(--bench)' }} onSubmit={addCustomParent}>
            <span className="bl-mono">New Gen 0 Parent (separate parts)</span>
            <div className="bl-field">
              <label htmlFor="new-parent-name" className="bl-mono">
                Specimen name (required)
              </label>
              <input
                id="new-parent-name"
                className="bl-input"
                placeholder="e.g. Gentle Dip Buyer"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>

            <div className="bl-parts-grid">
              <div className="bl-field">
                <label htmlFor="new-parent-entry" className="bl-mono">
                  Entry part (required · teal)
                </label>
                <textarea
                  id="new-parent-entry"
                  className="bl-textarea"
                  placeholder="On the 1 day chart, buy {SYMBOL} when RSI(14) is under 35"
                  value={newEntry}
                  onChange={(e) => setNewEntry(e.target.value)}
                />
              </div>
              <div className="bl-field">
                <label htmlFor="new-parent-exit" className="bl-mono">
                  Exit part (required · cobalt)
                </label>
                <textarea
                  id="new-parent-exit"
                  className="bl-textarea"
                  placeholder="Sell when RSI(14) is over 65"
                  value={newExit}
                  onChange={(e) => setNewExit(e.target.value)}
                />
              </div>
              <div className="bl-field">
                <label htmlFor="new-parent-filter" className="bl-mono">
                  Filter / timing part (required · amber)
                </label>
                <input
                  id="new-parent-filter"
                  className="bl-input"
                  placeholder="Check once per day at close"
                  value={newFilter}
                  onChange={(e) => setNewFilter(e.target.value)}
                />
              </div>
              <div className="bl-field">
                <label htmlFor="new-parent-risk" className="bl-mono">
                  Risk / stop-loss part (optional · rose)
                </label>
                <input
                  id="new-parent-risk"
                  className="bl-input"
                  placeholder="Stop loss at 10%"
                  value={newRisk}
                  onChange={(e) => setNewRisk(e.target.value)}
                />
              </div>
            </div>

            {formErrors.length > 0 ? (
              <div className="bl-error" role="alert">
                <strong>Cannot add rule — fix missing or conflicting parts:</strong>
                <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.2rem' }}>
                  {formErrors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="bl-actions">
              <button type="submit" className="bl-btn bl-btn-teal">
                Save parent rule
              </button>
              <span className="bl-hint">
                Tip: use <code>{'{SYMBOL}'}</code> in entry to test the same rule across assets.
              </span>
            </div>
          </form>
        ) : null}

        <div className="bl-pair-grid">
          <div>
            <span className="bl-mono" style={{ display: 'block', marginBottom: '0.5rem' }}>
              Parent A (teal donor)
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {specimens.map((sp) => (
                <button
                  key={`a-${sp.id}`}
                  type="button"
                  className={`bl-specimen-btn ${parentAId === sp.id ? 'bl-specimen-active-a' : ''}`}
                  onClick={() => setParentAId(sp.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                    <strong>{sp.name}</strong>
                    <span className="bl-badge bl-badge-neutral">
                      Gen {sp.generation}
                      {sp.result && !sp.result.refused ? ` · ${fmtPct(sp.result.netPct)}` : ''}
                    </span>
                  </div>
                  <div className="bl-dna-strip">
                    <span className="bl-band bl-band-entry" />
                    <span className="bl-band bl-band-exit" />
                    <span className="bl-band bl-band-filter" />
                    <span className={`bl-band ${sp.genes.risk ? 'bl-band-risk' : 'bl-band-empty'}`} />
                  </div>
                  <span className="bl-part-preview">
                    <strong>Entry:</strong> {sp.genes.entry.replace(/\{SYMBOL\}/g, symbol)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="bl-mono" style={{ display: 'block', marginBottom: '0.5rem' }}>
              Parent B (cobalt donor)
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {specimens.map((sp) => (
                <button
                  key={`b-${sp.id}`}
                  type="button"
                  className={`bl-specimen-btn ${parentBId === sp.id ? 'bl-specimen-active-b' : ''}`}
                  onClick={() => setParentBId(sp.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                    <strong>{sp.name}</strong>
                    <span className="bl-badge bl-badge-neutral">
                      Gen {sp.generation}
                      {sp.result && !sp.result.refused ? ` · ${fmtPct(sp.result.netPct)}` : ''}
                    </span>
                  </div>
                  <div className="bl-dna-strip">
                    <span className="bl-band bl-band-entry" />
                    <span className="bl-band bl-band-exit" />
                    <span className="bl-band bl-band-filter" />
                    <span className={`bl-band ${sp.genes.risk ? 'bl-band-risk' : 'bl-band-empty'}`} />
                  </div>
                  <span className="bl-part-preview">
                    <strong>Entry:</strong> {sp.genes.entry.replace(/\{SYMBOL\}/g, symbol)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="bl-actions">
          <button
            type="button"
            className="bl-btn bl-btn-teal"
            disabled={!parentAId || !parentBId || parentAId === parentBId}
            onClick={proceed}
          >
            Open Gene Mixer →
          </button>
          <a href="/breeding/tree" className="bl-btn bl-btn-ghost">
            View Family Tree
          </a>
        </div>
        {parentAId && parentAId === parentBId ? (
          <p className="bl-hint">Choose two different parents to splice traits.</p>
        ) : null}
      </section>
    </>
  );
}
