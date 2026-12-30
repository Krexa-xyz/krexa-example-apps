'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  VERIFIED_SYMBOLS,
  addOrUpdateCase,
  getOrCreateEndUserId,
  loadCases,
  type AutopsyRunResult,
  type VerifiedSymbol,
} from '../../src/case';

const COLD_CASES: Array<{ title: string; symbol: VerifiedSymbol; rule: string }> = [
  {
    title: 'BTC RSI(14) 30/70 Dip Case',
    symbol: 'BTC',
    rule: 'On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close.',
  },
  {
    title: 'SOL RSI(14) 35/65 Dip Case',
    symbol: 'SOL',
    rule: 'On the 1 day chart, buy SOL when RSI(14) is under 35. Sell when RSI(14) is over 65. Check once per day at close.',
  },
  {
    title: 'ETH 50-Day Moving Average Case',
    symbol: 'ETH',
    rule: 'On the 1 day chart, buy ETH when price crosses above its 50 day moving average. Sell when price crosses below its 50 day moving average. Check once per day at close.',
  },
];

export function OpenCaseView() {
  const router = useRouter();
  const [title, setTitle] = useState(COLD_CASES[0]!.title);
  const [symbol, setSymbol] = useState<VerifiedSymbol>('BTC');
  const [rule, setRule] = useState(COLD_CASES[0]!.rule);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim() || !rule.trim() || busy) return;
    setBusy(true);
    setError(null);

    try {
      const res = await fetch('/api/autopsy/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule: rule.trim(),
          symbol,
          capital: 1000,
          endUserId: getOrCreateEndUserId(),
        }),
      });
      const json = (await res.json()) as AutopsyRunResult & { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Could not run this autopsy case.');
        return;
      }

      const existingCount = loadCases().length;
      const caseNo = `CASE-${String(existingCount + 1).padStart(2, '0')}`;
      addOrUpdateCase({
        id: crypto.randomUUID(),
        caseNo,
        title: title.trim(),
        symbol,
        rule: rule.trim(),
        baseline: json,
        experiments: [],
        createdAt: new Date().toISOString(),
      });
      router.push('/autopsy/evidence');
    } catch {
      setError('Lost connection while opening the case. Please retry.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section>
        <span className="au-type">Intake Folder · New Investigation</span>
        <h1 className="au-title">Investigate why a trading rule struggled.</h1>
        <p className="au-lead">
          Submit a plain-English rule. Krexa decodes it once, backtests it with $1,000 of pretend
          money, and returns real risk flags, fee drag, drawdowns, and monthly returns. Evidence,
          not certainty.
        </p>
      </section>

      {error ? (
        <div className="au-error" role="alert">
          {error}
        </div>
      ) : null}

      <form className="au-folder" onSubmit={handleSubmit}>
        <div className="au-folder-head">
          <span className="au-exhibit-tag">Case Intake Form</span>
          <span className="au-stamp au-stamp-red">Pending</span>
        </div>

        <div className="au-field">
          <label htmlFor="au-title">Case title</label>
          <input
            id="au-title"
            className="au-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            disabled={busy}
          />
        </div>

        <div className="au-field">
          <label htmlFor="au-symbol">Symbol (verified)</label>
          <select
            id="au-symbol"
            className="au-select"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value as VerifiedSymbol)}
            disabled={busy}
          >
            {VERIFIED_SYMBOLS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="au-field">
          <label htmlFor="au-rule">Plain-English trading rule</label>
          <textarea
            id="au-rule"
            className="au-textarea"
            value={rule}
            onChange={(e) => setRule(e.target.value)}
            required
            disabled={busy}
          />
        </div>

        <div className="au-actions">
          {COLD_CASES.map((c) => (
            <button
              key={c.title}
              type="button"
              className="au-btn au-btn-ghost"
              disabled={busy}
              onClick={() => {
                setTitle(c.title);
                setSymbol(c.symbol);
                setRule(c.rule);
              }}
            >
              {c.symbol} example
            </button>
          ))}
        </div>

        <div className="au-actions">
          <button type="submit" className="au-btn au-btn-red" disabled={busy}>
            {busy ? 'Decoding & pulling evidence…' : 'Open case & collect evidence'}
          </button>
          <a href="/autopsy/archive" className="au-btn au-btn-ghost">
            Case archive
          </a>
        </div>
      </form>
    </>
  );
}
