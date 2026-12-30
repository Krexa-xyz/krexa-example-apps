'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  EXAM_WINDOW,
  TRAIN_WINDOW,
  composeRuleFromGenes,
  getOrCreateEndUserId,
  loadSelectedPair,
  loadSpecimens,
  saveLastChildId,
  saveSpecimens,
  validateGenes,
  type BreedingTestResult,
  type GeneKey,
  type GeneParent,
  type Genes,
  type SpecimenNode,
  type VerifiedSymbol,
} from '../../src/genetics';

interface DecodePreview {
  ruleText: string;
  decodeId: string;
  decodeConfidence?: string;
  ruleKind?: string | null;
  backtestable: boolean;
  notBacktestable?: string;
  reusedDecode?: boolean;
}

const GENE_META: Array<{ key: GeneKey; title: string; rowClass: string; optional?: boolean }> = [
  { key: 'entry', title: 'Entry Gene (Teal)', rowClass: 'bl-gene-row-entry' },
  { key: 'exit', title: 'Exit Gene (Cobalt)', rowClass: 'bl-gene-row-exit' },
  { key: 'filter', title: 'Filter / Timing Gene (Amber)', rowClass: 'bl-gene-row-filter' },
  { key: 'risk', title: 'Risk / Stop-loss Gene (Rose · optional)', rowClass: 'bl-gene-row-risk', optional: true },
];

function matchesLockedSettings(
  res: BreedingTestResult | undefined,
  symbol: VerifiedSymbol,
  capital: number
): boolean {
  if (!res || res.refused) return false;
  const resSym = (res.symbol ?? '').toUpperCase();
  const symOk = resSym === symbol || resSym === `${symbol}USDT`;
  const capOk = res.capital === capital;
  const fromOk = res.from === TRAIN_WINDOW.from;
  const toOk = res.to === TRAIN_WINDOW.to;
  return symOk && capOk && fromOk && toOk;
}

export function GeneMixerView() {
  const router = useRouter();
  const [specimens, setSpecimens] = useState<SpecimenNode[]>([]);
  const [parentA, setParentA] = useState<SpecimenNode | null>(null);
  const [parentB, setParentB] = useState<SpecimenNode | null>(null);
  const [symbol, setSymbol] = useState<VerifiedSymbol>('SOL');
  const [capital, setCapital] = useState<number>(1000);
  const [sources, setSources] = useState<Record<GeneKey, GeneParent>>({
    entry: 'A',
    exit: 'B',
    filter: 'A',
    risk: 'B',
  });
  const [customParts, setCustomParts] = useState<Genes>({
    entry: '',
    exit: '',
    filter: 'Check once per day at close',
    risk: '',
  });
  const [childName, setChildName] = useState('');
  const [customRule, setCustomRule] = useState('');
  const [editedManually, setEditedManually] = useState(false);

  const [decoding, setDecoding] = useState(false);
  const [decodePreview, setDecodePreview] = useState<DecodePreview | null>(null);
  const [breeding, setBreeding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const all = loadSpecimens();
    const pair = loadSelectedPair();
    const a = all.find((s) => s.id === pair.parentAId) ?? all[0] ?? null;
    const b = all.find((s) => s.id === pair.parentBId) ?? all[1] ?? null;
    setSpecimens(all);
    setParentA(a);
    setParentB(b);
    setSymbol(pair.symbol);
    setCapital(pair.capital);
    if (a && b) {
      setChildName(`${a.name.split(' ')[0]} × ${b.name.split(' ')[0]}`);
      setCustomParts({
        entry: a.genes.entry,
        exit: b.genes.exit,
        filter: a.genes.filter || 'Check once per day at close',
        risk: b.genes.risk,
      });
    }
  }, []);

  const splicedGenes: Genes =
    parentA && parentB
      ? {
          entry:
            sources.entry === 'custom'
              ? customParts.entry
              : sources.entry === 'A'
                ? parentA.genes.entry
                : parentB.genes.entry,
          exit:
            sources.exit === 'custom'
              ? customParts.exit
              : sources.exit === 'A'
                ? parentA.genes.exit
                : parentB.genes.exit,
          filter:
            sources.filter === 'custom'
              ? customParts.filter
              : sources.filter === 'A'
                ? parentA.genes.filter
                : parentB.genes.filter,
          risk:
            sources.risk === 'custom'
              ? customParts.risk
              : sources.risk === 'A'
                ? parentA.genes.risk
                : parentB.genes.risk,
        }
      : { entry: '', exit: '', filter: '', risk: '' };

  const validation = validateGenes(splicedGenes);
  const validationErrors = [...validation.missing, ...validation.conflicts];
  const previewRule = editedManually ? customRule : composeRuleFromGenes(symbol, splicedGenes);
  const isDecodedForCurrent = decodePreview !== null && decodePreview.ruleText === previewRule.trim();

  function invalidateDecode() {
    setDecodePreview(null);
    setError(null);
  }

  async function reviewAndDecode() {
    if (!parentA || !parentB || decoding || breeding) return;
    if (!validation.valid) {
      setError('Fix the missing or conflicting parts before decoding.');
      return;
    }
    setDecoding(true);
    setError(null);
    const endUserId = getOrCreateEndUserId();

    try {
      const res = await fetch('/api/breeding/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule: previewRule.trim(),
          genes: splicedGenes,
          decodeOnly: true,
          mode: 'breed',
          symbol,
          from: TRAIN_WINDOW.from,
          to: TRAIN_WINDOW.to,
          capital,
          endUserId,
        }),
      });
      const json = (await res.json()) as DecodePreview & { error?: string };
      if (!res.ok) {
        setDecodePreview(null);
        setError(json.error ?? 'Krexa could not decode this rule.');
        return;
      }
      setDecodePreview({
        ruleText: previewRule.trim(),
        decodeId: json.decodeId,
        decodeConfidence: json.decodeConfidence,
        ruleKind: json.ruleKind,
        backtestable: json.backtestable,
        notBacktestable: json.notBacktestable,
        reusedDecode: json.reusedDecode,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decode failed.');
    } finally {
      setDecoding(false);
    }
  }

  async function backtestFamily() {
    if (!parentA || !parentB || breeding || !isDecodedForCurrent || !decodePreview?.backtestable) {
      return;
    }
    setBreeding(true);
    setError(null);
    const endUserId = getOrCreateEndUserId();

    try {
      const testOne = async (rule: string, decodeId?: string, confidence?: string) => {
        const res = await fetch('/api/breeding/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rule,
            mode: 'breed',
            symbol,
            from: TRAIN_WINDOW.from,
            to: TRAIN_WINDOW.to,
            capital,
            endUserId,
            ...(decodeId ? { decodeId, confidence } : {}),
          }),
        });
        const json = (await res.json()) as BreedingTestResult & { error?: string };
        if (!res.ok) throw new Error(json.error ?? 'Krexa backtest failed.');
        return json;
      };

      const ruleA = composeRuleFromGenes(symbol, parentA.genes);
      const ruleB = composeRuleFromGenes(symbol, parentB.genes);

      const [resA, resB, resChild] = await Promise.all([
        matchesLockedSettings(parentA.result, symbol, capital)
          ? Promise.resolve(parentA.result!)
          : testOne(ruleA, parentA.result?.decodeId, parentA.result?.decodeConfidence),
        matchesLockedSettings(parentB.result, symbol, capital)
          ? Promise.resolve(parentB.result!)
          : testOne(ruleB, parentB.result?.decodeId, parentB.result?.decodeConfidence),
        testOne(decodePreview.ruleText, decodePreview.decodeId, decodePreview.decodeConfidence),
      ]);

      const nextGen = Math.max(parentA.generation, parentB.generation) + 1;
      const childId = crypto.randomUUID();
      const childNode: SpecimenNode = {
        id: childId,
        code: `G${nextGen}-${specimens.length + 1}`,
        name: childName.trim() || `${parentA.name} × ${parentB.name}`,
        generation: nextGen,
        parentAId: parentA.id,
        parentBId: parentB.id,
        symbol,
        genes: splicedGenes,
        geneSources: { ...sources },
        ruleText: decodePreview.ruleText,
        result: resChild,
        createdAt: new Date().toISOString(),
      };

      const updatedAll = specimens.map((s) => {
        if (s.id === parentA.id) return { ...s, result: resA };
        if (s.id === parentB.id) return { ...s, result: resB };
        return s;
      });
      saveSpecimens([...updatedAll, childNode]);
      saveLastChildId(childId);
      router.push('/breeding/results');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Breeding backtest failed.');
    } finally {
      setBreeding(false);
    }
  }

  if (!parentA || !parentB) {
    return (
      <div className="bl-bench">
        <p className="bl-lead">Pick two parents first.</p>
        <a href="/breeding" className="bl-btn bl-btn-teal">
          Open Parent Picker
        </a>
      </div>
    );
  }

  return (
    <>
      <section>
        <h1 className="bl-title">Splice {parentA.name} × {parentB.name}</h1>
        <p className="bl-lead">
          Choose which part the child inherits from Parent A, Parent B, or a custom edit. Review the
          combined sentence and decode it first, then backtest the child and both parents together.
        </p>
      </section>

      <div className="bl-settings-bar" aria-label="Locked breeding settings">
        <span><strong>Asset:</strong> {symbol}</span>
        <span><strong>Breeding window:</strong> {TRAIN_WINDOW.from} → {TRAIN_WINDOW.to}</span>
        <span><strong>Capital:</strong> ${capital.toLocaleString()}</span>
        <span><strong>Held back:</strong> {EXAM_WINDOW.from} → {EXAM_WINDOW.to}</span>
      </div>

      {error ? (
        <div className="bl-error" role="alert">
          {error}
        </div>
      ) : null}

      <section className={`bl-fusion-bar ${decoding || breeding ? 'bl-fusion-active' : ''}`} aria-live="polite">
        <div className="bl-row-between">
          <span className="bl-mono">
            {decoding
              ? 'Decoding combined DNA strand…'
              : breeding
                ? 'Splicing & testing child against both parents…'
                : 'Child DNA preview'}
          </span>
          <span className="bl-hint">Each color shows one rule part and its donor</span>
        </div>
        <div className="bl-fusion-slots">
          {GENE_META.map((g) => (
            <div key={`fuse-${g.key}`} className="bl-fusion-chip">
              <span
                className={`bl-band ${
                  g.key === 'entry'
                    ? 'bl-band-entry'
                    : g.key === 'exit'
                      ? 'bl-band-exit'
                      : g.key === 'filter'
                        ? 'bl-band-filter'
                        : splicedGenes.risk
                          ? 'bl-band-risk'
                          : 'bl-band-empty'
                }`}
              />
              <strong>{g.key.toUpperCase()}</strong>
              <span className="bl-hint">
                {sources[g.key] === 'A'
                  ? `From ${parentA.code}`
                  : sources[g.key] === 'B'
                    ? `From ${parentB.code}`
                    : 'Custom'}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="bl-bench">
        <div className="bl-field">
          <label htmlFor="child-name" className="bl-mono">
            Child specimen name
          </label>
          <input
            id="child-name"
            className="bl-input"
            value={childName}
            onChange={(e) => setChildName(e.target.value)}
            disabled={breeding || decoding}
          />
        </div>

        {GENE_META.map((g) => (
          <div key={g.key} className={`bl-gene-row ${g.rowClass}`}>
            <span className="bl-mono">{g.title}</span>
            <div className="bl-gene-choices">
              <button
                type="button"
                aria-pressed={sources[g.key] === 'A'}
                className={`bl-specimen-btn ${sources[g.key] === 'A' ? 'bl-specimen-active-a' : ''}`}
                disabled={breeding || decoding}
                onClick={() => {
                  setEditedManually(false);
                  invalidateDecode();
                  setSources((prev) => ({ ...prev, [g.key]: 'A' }));
                }}
              >
                <span className="bl-mono">From {parentA.name}</span>
                <span>{parentA.genes[g.key] || (g.optional ? 'None' : 'Missing')}</span>
              </button>
              <button
                type="button"
                aria-pressed={sources[g.key] === 'B'}
                className={`bl-specimen-btn ${sources[g.key] === 'B' ? 'bl-specimen-active-b' : ''}`}
                disabled={breeding || decoding}
                onClick={() => {
                  setEditedManually(false);
                  invalidateDecode();
                  setSources((prev) => ({ ...prev, [g.key]: 'B' }));
                }}
              >
                <span className="bl-mono">From {parentB.name}</span>
                <span>{parentB.genes[g.key] || (g.optional ? 'None' : 'Missing')}</span>
              </button>
              <button
                type="button"
                aria-pressed={sources[g.key] === 'custom'}
                className={`bl-specimen-btn ${sources[g.key] === 'custom' ? 'bl-specimen-active-a' : ''}`}
                disabled={breeding || decoding}
                onClick={() => {
                  setEditedManually(false);
                  invalidateDecode();
                  setSources((prev) => ({ ...prev, [g.key]: 'custom' }));
                }}
              >
                <span className="bl-mono">Custom edit</span>
                <span>{customParts[g.key] || (g.optional ? 'Optional — leave blank or type below' : 'Type below')}</span>
              </button>
            </div>
            {sources[g.key] === 'custom' ? (
              <input
                className="bl-input"
                aria-label={`Custom ${g.key} gene`}
                placeholder={`Enter custom ${g.key} rule`}
                value={customParts[g.key]}
                disabled={breeding || decoding}
                onChange={(e) => {
                  setEditedManually(false);
                  invalidateDecode();
                  setCustomParts((prev) => ({ ...prev, [g.key]: e.target.value }));
                }}
              />
            ) : null}
          </div>
        ))}

        {validationErrors.length > 0 ? (
          <div className="bl-error" role="alert">
            <strong>Conflicting or missing parts rejected:</strong>
            <ul className="bl-error-list">
              {validationErrors.map((msg) => (
                <li key={msg}>{msg}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div>
          <label htmlFor="child-rule" className="bl-mono">
            Review combined plain-English sentence (editable)
          </label>
          <textarea
            id="child-rule"
            className="bl-textarea"
            value={previewRule}
            onChange={(e) => {
              setEditedManually(true);
              invalidateDecode();
              setCustomRule(e.target.value);
            }}
            disabled={breeding || decoding}
          />
          <p className="bl-hint" style={{ marginTop: '0.35rem' }}>
            Review this sentence carefully before decoding. Any edit requires decoding again.
          </p>
        </div>

        {isDecodedForCurrent && decodePreview ? (
          <div
            className={`bl-decode-card ${decodePreview.backtestable ? '' : 'bl-decode-card-refused'}`}
            role="status"
          >
            <div className="bl-row-between">
              <strong>
                {decodePreview.backtestable ? 'Decoded & ready to backtest' : 'Krexa rejected this rule'}
              </strong>
              <span className={`bl-badge ${decodePreview.backtestable ? 'bl-badge-ok' : 'bl-badge-bad'}`}>
                {decodePreview.reusedDecode ? 'Cached decode' : 'Fresh decode'}
                {decodePreview.decodeConfidence ? ` · ${decodePreview.decodeConfidence}` : ''}
              </span>
            </div>
            <span className="bl-hint">
              Decode ID: <code>{decodePreview.decodeId}</code>
              {decodePreview.ruleKind ? ` · Rule type: ${decodePreview.ruleKind}` : ''}
            </span>
            {!decodePreview.backtestable && decodePreview.notBacktestable ? (
              <p style={{ margin: 0 }}>{decodePreview.notBacktestable}</p>
            ) : null}
          </div>
        ) : null}

        <div className="bl-actions">
          <button
            type="button"
            className="bl-btn bl-btn-ghost"
            disabled={decoding || breeding || !validation.valid || !previewRule.trim()}
            onClick={() => void reviewAndDecode()}
          >
            {decoding ? 'Decoding rule…' : '1. Decode Child Rule'}
          </button>

          <button
            type="button"
            className="bl-btn bl-btn-teal"
            disabled={breeding || decoding || !isDecodedForCurrent || !decodePreview?.backtestable}
            onClick={() => void backtestFamily()}
          >
            {breeding ? 'Backtesting child & both parents…' : '2. Backtest Child & Both Parents →'}
          </button>

          <a href="/breeding" className="bl-btn bl-btn-ghost">
            Change parents
          </a>
        </div>
      </section>
    </>
  );
}
