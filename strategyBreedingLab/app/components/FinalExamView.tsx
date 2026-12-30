'use client';

import { useEffect, useState } from 'react';
import {
  EXAM_WINDOW,
  MIN_TRADES_FOR_PASS,
  fmtPct,
  getOrCreateEndUserId,
  getTreeExamSpecimen,
  loadLastChildId,
  loadSpecimens,
  saveSpecimens,
  type BreedingTestResult,
  type SpecimenNode,
} from '../../src/genetics';

export function FinalExamView() {
  const [specimens, setSpecimens] = useState<SpecimenNode[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const all = loadSpecimens();
    setSpecimens(all);
    const taken = getTreeExamSpecimen(all);
    if (taken) {
      setSelectedId(taken.id);
      return;
    }
    const lastId = loadLastChildId();
    const descendants = all.filter((s) => s.generation > 0);
    const defaultPick =
      (lastId ? descendants.find((s) => s.id === lastId) : null) ??
      descendants[descendants.length - 1] ??
      null;
    if (defaultPick) setSelectedId(defaultPick.id);
  }, []);

  const descendants = specimens.filter((s) => s.generation > 0);
  const treeExamSpecimen = getTreeExamSpecimen(specimens);
  const selected = treeExamSpecimen ?? descendants.find((s) => s.id === selectedId) ?? null;

  async function runExam() {
    if (!selected || busy || treeExamSpecimen) return;
    setBusy(true);
    setError(null);
    const capital = selected.result?.capital ?? 1000;
    try {
      const res = await fetch('/api/breeding/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule: selected.ruleText,
          mode: 'exam',
          symbol: selected.symbol,
          from: EXAM_WINDOW.from,
          to: EXAM_WINDOW.to,
          capital,
          endUserId: getOrCreateEndUserId(),
          ...(selected.result?.decodeId
            ? { decodeId: selected.result.decodeId, confidence: selected.result.decodeConfidence }
            : {}),
        }),
      });
      const json = (await res.json()) as BreedingTestResult & { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Final exam backtest failed.');
        return;
      }
      const updated = specimens.map((s) => (s.id === selected.id ? { ...s, examResult: json } : s));
      saveSpecimens(updated);
      setSpecimens(updated);
      setSelectedId(selected.id);
    } catch {
      setError('Lost connection during Final Exam.');
    } finally {
      setBusy(false);
    }
  }

  const exam = treeExamSpecimen?.examResult;
  const tooFewTrades = Boolean(exam) && !exam?.refused && (exam?.trades ?? 0) < MIN_TRADES_FOR_PASS;
  const examStatus = !exam
    ? null
    : exam.refused || tooFewTrades
      ? 'Inconclusive'
      : (exam.netPct ?? -1) >= 0
        ? 'Passed'
        : 'Regressed';

  return (
    <>
      <section>
        <span className="bl-mono">Step 5 · Out-of-Sample Final Exam</span>
        <h1 className="bl-title">Held-back {EXAM_WINDOW.from} → {EXAM_WINDOW.to} Exam</h1>
        <p className="bl-lead">
          Each family tree gets <strong>one Final Exam</strong> on the unseen 2026 period. Pick one
          descendant carefully — once tested, the exam is locked for the entire family tree.
        </p>
      </section>

      {error ? (
        <div className="bl-error" role="alert">
          {error}
        </div>
      ) : null}

      {descendants.length === 0 ? (
        <section className="bl-bench">
          <p className="bl-lead">Breed at least one descendant before running the Final Exam.</p>
          <a href="/breeding" className="bl-btn bl-btn-teal">
            Open Parent Picker
          </a>
        </section>
      ) : (
        <section className="bl-bench">
          {treeExamSpecimen ? (
            <div className="bl-notice">
              This family tree&apos;s single Final Exam has already been used on{' '}
              <strong>
                {treeExamSpecimen.code} — {treeExamSpecimen.name}
              </strong>{' '}
              (Gen {treeExamSpecimen.generation}). Start a fresh tree only if you clear your lab
              history.
            </div>
          ) : (
            <div className="bl-field">
              <label htmlFor="exam-pick" className="bl-mono">
                Choose one descendant (once per family tree)
              </label>
              <select
                id="exam-pick"
                className="bl-select"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                disabled={busy}
              >
                {descendants.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name} (Gen {s.generation} · Breeding net {fmtPct(s.result?.netPct)})
                  </option>
                ))}
              </select>
            </div>
          )}

          {selected && !treeExamSpecimen ? (
            <div className="bl-actions">
              <button
                type="button"
                className="bl-btn bl-btn-teal"
                disabled={busy}
                onClick={() => void runExam()}
              >
                {busy ? 'Running 2026 exam…' : 'Run Final Exam (once for this family tree)'}
              </button>
              <span className="bl-hint">
                Asset: {selected.symbol} · Capital: ${(selected.result?.capital ?? 1000).toLocaleString()}
              </span>
            </div>
          ) : null}

          {exam && treeExamSpecimen ? (
            <div className="bl-bench" style={{ background: 'var(--bench)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <strong>Result: {treeExamSpecimen.name}</strong>
                <div className="bl-actions">
                  {tooFewTrades ? (
                    <span className="bl-badge bl-badge-warn">Too few trades</span>
                  ) : null}
                  <span
                    className={`bl-badge ${
                      examStatus === 'Passed'
                        ? 'bl-badge-ok'
                        : examStatus === 'Inconclusive'
                          ? 'bl-badge-neutral'
                          : 'bl-badge-bad'
                    }`}
                  >
                    {examStatus}
                  </span>
                </div>
              </div>
              {exam.refused ? (
                <p className="bl-hint">{exam.reason}</p>
              ) : (
                <>
                  <div className="bl-ledger">
                    <div className="bl-metric">
                      <span>2026 Net %</span>
                      <strong>{fmtPct(exam.netPct)}</strong>
                    </div>
                    <div className="bl-metric">
                      <span>Trades</span>
                      <strong>{exam.trades ?? 0}</strong>
                    </div>
                    <div className="bl-metric">
                      <span>Drawdown</span>
                      <strong>{fmtPct(exam.maxDrawdownPct)}</strong>
                    </div>
                    <div className="bl-metric">
                      <span>Breeding Net %</span>
                      <strong>{fmtPct(treeExamSpecimen.result?.netPct)}</strong>
                    </div>
                  </div>
                  {tooFewTrades ? (
                    <p className="bl-hint">
                      Only {exam.trades ?? 0} trades occurred in 2026 (fewer than{' '}
                      {MIN_TRADES_FOR_PASS}), so this exam result is flagged as inconclusive.
                    </p>
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          <p className="bl-notice">
            Practice only. Backtests use past prices and don&apos;t guarantee future results. Not
            financial advice.
          </p>
        </section>
      )}
    </>
  );
}
