'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  HOLDBACK_WINDOW,
  MAX_EXPERIMENTS_PER_CASE,
  MIN_TRADES_FOR_CONCLUSION,
  TRAIN_WINDOW,
  addOrUpdateCase,
  buildSuggestedChanges,
  fmtPct,
  getActiveCase,
  getOrCreateEndUserId,
  type AutopsyCase,
  type AutopsyRunResult,
} from '../../src/case';

export function ExperimentsView() {
  const [active, setActive] = useState<AutopsyCase | null>(null);
  const [customLabel, setCustomLabel] = useState('');
  const [customRule, setCustomRule] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const c = getActiveCase();
    setActive(c);
    if (c) setCustomRule(c.rule);
  }, []);

  const suggestions = useMemo(
    () => (active ? buildSuggestedChanges(active.rule) : []),
    [active],
  );

  const validExperiments = useMemo(
    () =>
      (active?.experiments ?? []).filter(
        (e) => !e.result.refused && typeof e.result.netPct === 'number',
      ),
    [active],
  );

  const bestExperiment = useMemo(() => {
    if (validExperiments.length === 0) return null;
    return [...validExperiments].sort(
      (a, b) => (b.result.netPct ?? -Infinity) - (a.result.netPct ?? -Infinity),
    )[0]!;
  }, [validExperiments]);

  async function runSingleChange(label: string, whatChanged: string, rule: string) {
    if (!active || busy) return;
    if (active.experiments.length >= MAX_EXPERIMENTS_PER_CASE) {
      setError(`Limit reached: up to ${MAX_EXPERIMENTS_PER_CASE} single-change experiments per case.`);
      return;
    }

    setBusy(label);
    setError(null);
    const endUserId = getOrCreateEndUserId();

    try {
      // Ensure baseline is also evaluated on the SAME held-back-safe training window once
      let baselineTrain = active.baselineTrain ?? null;
      if (!baselineTrain) {
        const bRes = await fetch('/api/autopsy/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rule: active.rule,
            symbol: active.symbol,
            from: TRAIN_WINDOW.from,
            to: TRAIN_WINDOW.to,
            capital: 1000,
            endUserId,
            ...(active.baseline.decodeId
              ? { decodeId: active.baseline.decodeId, confidence: active.baseline.decodeConfidence }
              : {}),
          }),
        });
        const bJson = (await bRes.json()) as AutopsyRunResult & { error?: string };
        if (bRes.ok) baselineTrain = bJson;
      }

      const res = await fetch('/api/autopsy/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule: rule.trim(),
          symbol: active.symbol,
          from: TRAIN_WINDOW.from,
          to: TRAIN_WINDOW.to,
          capital: 1000,
          endUserId,
        }),
      });
      const json = (await res.json()) as AutopsyRunResult & { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Experiment failed.');
        return;
      }

      const updated: AutopsyCase = {
        ...active,
        baselineTrain,
        experiments: [
          ...active.experiments,
          {
            id: crypto.randomUUID(),
            label,
            whatChanged,
            rule: rule.trim(),
            symbol: active.symbol,
            windowLabel: TRAIN_WINDOW.label,
            result: json,
          },
        ],
      };
      addOrUpdateCase(updated);
      setActive(updated);
      setCustomLabel('');
    } catch {
      setError('Lost connection while running experiment.');
    } finally {
      setBusy(null);
    }
  }

  async function runHoldbackOnce() {
    if (!active || !bestExperiment || active.holdbackCheck || busy) return;
    setBusy('holdback');
    setError(null);
    const endUserId = getOrCreateEndUserId();

    try {
      const [baseRes, bestRes] = await Promise.all([
        fetch('/api/autopsy/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rule: active.rule,
            symbol: active.symbol,
            from: HOLDBACK_WINDOW.from,
            to: HOLDBACK_WINDOW.to,
            capital: 1000,
            endUserId,
            ...(active.baseline.decodeId
              ? { decodeId: active.baseline.decodeId, confidence: active.baseline.decodeConfidence }
              : {}),
          }),
        }),
        fetch('/api/autopsy/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rule: bestExperiment.rule,
            symbol: active.symbol,
            from: HOLDBACK_WINDOW.from,
            to: HOLDBACK_WINDOW.to,
            capital: 1000,
            endUserId,
            ...(bestExperiment.result.decodeId
              ? {
                  decodeId: bestExperiment.result.decodeId,
                  confidence: bestExperiment.result.decodeConfidence,
                }
              : {}),
          }),
        }),
      ]);

      const baseJson = (await baseRes.json()) as AutopsyRunResult & { error?: string };
      const bestJson = (await bestRes.json()) as AutopsyRunResult & { error?: string };
      if (!baseRes.ok || !bestRes.ok) {
        setError(baseJson.error ?? bestJson.error ?? 'Held-back test failed.');
        return;
      }

      const updated: AutopsyCase = {
        ...active,
        holdbackCheck: {
          experimentId: bestExperiment.id,
          label: bestExperiment.label,
          rule: bestExperiment.rule,
          baselineHoldback: baseJson,
          bestHoldback: bestJson,
          testedAt: new Date().toISOString(),
        },
      };
      addOrUpdateCase(updated);
      setActive(updated);
    } catch {
      setError('Lost connection during held-back test.');
    } finally {
      setBusy(null);
    }
  }

  function handleCustomSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!customLabel.trim() || !customRule.trim()) return;
    void runSingleChange(customLabel.trim(), 'User-proposed single change', customRule.trim());
  }

  if (!active) {
    return (
      <div className="au-folder">
        <span className="au-exhibit-tag">No Active Case</span>
        <p className="au-lead">Open a case first before testing single-change experiments.</p>
        <a href="/autopsy" className="au-btn au-btn-red">
          Open a case
        </a>
      </div>
    );
  }

  const remaining = Math.max(0, MAX_EXPERIMENTS_PER_CASE - active.experiments.length);
  const trainBase = active.baselineTrain ?? active.baseline;

  return (
    <>
      <section>
        <span className="au-type">
          {active.caseNo} · Controlled Experiments ({active.experiments.length}/{MAX_EXPERIMENTS_PER_CASE})
        </span>
        <h1 className="au-title">Test up to 3 single-change edits.</h1>
        <p className="au-lead">
          We hold back the most recent period (<strong>{HOLDBACK_WINDOW.from} → {HOLDBACK_WINDOW.to}</strong>)
          before experimenting. Every change is decoded once and tested under identical settings on{' '}
          <strong>{TRAIN_WINDOW.from} → {TRAIN_WINDOW.to}</strong>.
        </p>
      </section>

      {error ? (
        <div className="au-error" role="alert">
          {error}
        </div>
      ) : null}

      {remaining > 0 ? (
        <article className="au-folder">
          <div className="au-folder-head">
            <span className="au-exhibit-tag">Suggested single-change edits</span>
            <span className="au-stamp au-stamp-muted">{remaining} left</span>
          </div>
          <div className="au-risk-list">
            {suggestions.map((s) => (
              <div key={s.label} className="au-risk-item">
                <div className="au-risk-head">
                  <strong>{s.label}</strong>
                  <button
                    type="button"
                    className="au-btn au-btn-ghost"
                    disabled={Boolean(busy)}
                    onClick={() => void runSingleChange(s.label, s.whatChanged, s.rule)}
                  >
                    {busy === s.label ? 'Testing…' : 'Accept & test'}
                  </button>
                </div>
                <p className="au-hint">{s.whatChanged}</p>
              </div>
            ))}
          </div>
        </article>
      ) : null}

      {remaining > 0 ? (
        <form className="au-folder" onSubmit={handleCustomSubmit}>
          <div className="au-folder-head">
            <span className="au-exhibit-tag">Or suggest your own single change</span>
          </div>
          <div className="au-field">
            <label htmlFor="exp-label">Short label for the one change</label>
            <input
              id="exp-label"
              className="au-input"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="e.g. Change stop-loss to 12%"
              required
              disabled={Boolean(busy)}
            />
          </div>
          <div className="au-field">
            <label htmlFor="exp-rule">Edited rule sentence</label>
            <textarea
              id="exp-rule"
              className="au-textarea"
              value={customRule}
              onChange={(e) => setCustomRule(e.target.value)}
              required
              disabled={Boolean(busy)}
            />
          </div>
          <button type="submit" className="au-btn au-btn-red" disabled={Boolean(busy)}>
            {busy ? 'Running experiment…' : 'Decode once & test change'}
          </button>
        </form>
      ) : null}

      <article className="au-folder">
        <div className="au-folder-head">
          <span className="au-exhibit-tag">Experiment Window ({TRAIN_WINDOW.from} → {TRAIN_WINDOW.to})</span>
          <span className="au-stamp au-stamp-muted">{active.symbol} · $1,000</span>
        </div>
        <div className="au-table-wrap">
          <table className="au-table">
            <thead>
              <tr>
                <th>Version</th>
                <th>Net %</th>
                <th>Drawdown</th>
                <th>Cost drag</th>
                <th>Trades</th>
                <th>Sample</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <strong>Baseline ({active.symbol})</strong>
                </td>
                <td className="num">{fmtPct(trainBase.netPct)}</td>
                <td className="num">{fmtPct(trainBase.maxDrawdownPct)}</td>
                <td className="num">{fmtPct(trainBase.costDragPct)}</td>
                <td className="num">{trainBase.trades ?? '—'}</td>
                <td>
                  {(trainBase.trades ?? 0) < MIN_TRADES_FOR_CONCLUSION ? 'Inconclusive' : 'OK'}
                </td>
              </tr>
              {active.experiments.map((exp) => (
                <tr key={exp.id}>
                  <td>{exp.label}</td>
                  <td className="num">{exp.result.refused ? 'Refused' : fmtPct(exp.result.netPct)}</td>
                  <td className="num">{fmtPct(exp.result.maxDrawdownPct)}</td>
                  <td className="num">{fmtPct(exp.result.costDragPct)}</td>
                  <td className="num">{exp.result.trades ?? '—'}</td>
                  <td>
                    {exp.result.refused
                      ? 'Refused'
                      : (exp.result.trades ?? 0) < MIN_TRADES_FOR_CONCLUSION
                        ? 'Inconclusive'
                        : 'OK'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {bestExperiment && !active.holdbackCheck ? (
          <div className="au-actions">
            <button
              type="button"
              className="au-btn au-btn-red"
              disabled={Boolean(busy)}
              onClick={() => void runHoldbackOnce()}
            >
              {busy === 'holdback'
                ? 'Testing on held-back 2026 period…'
                : `Test best ("${bestExperiment.label}") on held-back 2026 period (once)`}
            </button>
          </div>
        ) : null}

        {active.holdbackCheck ? (
          <div className="au-note" role="status">
            <strong>Held-back 2026 check completed (one-shot):</strong> &ldquo;{active.holdbackCheck.label}&rdquo;{' '}
            returned <strong>{fmtPct(active.holdbackCheck.bestHoldback.netPct)}</strong> (
            {active.holdbackCheck.bestHoldback.trades ?? 0} trades) vs. baseline{' '}
            <strong>{fmtPct(active.holdbackCheck.baselineHoldback.netPct)}</strong> (
            {active.holdbackCheck.baselineHoldback.trades ?? 0} trades).
          </div>
        ) : null}
      </article>

      <div className="au-actions">
        <a href="/autopsy/verdict" className="au-btn au-btn-red">
          Read Verdict Report →
        </a>
        <a href="/autopsy/evidence" className="au-btn au-btn-ghost">
          Back to Evidence Board
        </a>
      </div>
    </>
  );
}
