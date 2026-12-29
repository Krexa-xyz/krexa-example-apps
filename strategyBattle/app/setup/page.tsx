'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import type { BudgetSnapshot } from '../../shared/krexa.js';
import { setPendingBattle } from '../../src/history.js';

const VERIFIED_SYMBOLS = ['BTC', 'ETH', 'SOL', 'DOGE'] as const;

export default function SetupPage() {
  const router = useRouter();
  const [redName, setRedName] = useState('Red Corner');
  const [redRule, setRedRule] = useState('');
  const [blueName, setBlueName] = useState('Blue Corner');
  const [blueRule, setBlueRule] = useState('');
  const [symbol, setSymbol] = useState<string>('BTC');
  const [capital, setCapital] = useState('1000');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [budget, setBudget] = useState<BudgetSnapshot | null>(null);

  useEffect(() => {
    fetch('/api/battle')
      .then((r) => r.json())
      .then((d: { budget?: BudgetSnapshot }) => {
        if (d.budget) setBudget(d.budget);
      })
      .catch(() => {});
  }, []);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    if (from && to && from > to) {
      setFormError('Start date ("From") must be on or before end date ("To").');
      return;
    }
    setPendingBattle({
      redName: redName.trim() || 'Red Corner',
      redRule: redRule.trim(),
      blueName: blueName.trim() || 'Blue Corner',
      blueRule: blueRule.trim(),
      symbol,
      capital: Math.max(1, Number(capital) || 1000),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    });
    router.push('/battle');
  }

  return (
    <>
      <div>
        <h1 className="poster-title">Weigh-In</h1>
        <p style={{ margin: '0.5rem 0 0', color: 'var(--ink-muted)' }}>
          Both corners fight on the exact same coin, dates, and pretend capital.
        </p>
      </div>

      {budget ? (
        <div className="budget-bar" aria-label="Daily limits remaining">
          <span>Decodes left today: {budget.decodesPerDayRemaining}/{budget.decodesPerDayLimit}</span>
          <span>Requests left (60s): {budget.requestsPerMinuteRemaining}/{budget.requestsPerMinuteLimit}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit}>
        <div className="split-form">
          <div className="corner-form corner-form-red">
            <div className="corner-form-header">Red Corner</div>
            <div className="field">
              <label htmlFor="red-name">Fighter name</label>
              <input
                id="red-name"
                value={redName}
                onChange={(e) => setRedName(e.target.value)}
                required
                maxLength={60}
              />
            </div>
            <div className="field">
              <label htmlFor="red-rule">Trading rule (plain English)</label>
              <textarea
                id="red-rule"
                value={redRule}
                onChange={(e) => setRedRule(e.target.value)}
                required
                maxLength={800}
              />
            </div>
          </div>

          <div className="corner-form corner-form-blue">
            <div className="corner-form-header">Blue Corner</div>
            <div className="field">
              <label htmlFor="blue-name">Fighter name</label>
              <input
                id="blue-name"
                value={blueName}
                onChange={(e) => setBlueName(e.target.value)}
                required
                maxLength={60}
              />
            </div>
            <div className="field">
              <label htmlFor="blue-rule">Trading rule (plain English)</label>
              <textarea
                id="blue-rule"
                value={blueRule}
                onChange={(e) => setBlueRule(e.target.value)}
                required
                maxLength={800}
              />
            </div>
          </div>
        </div>

        <div className="ring-rules">
          <div className="field">
            <label htmlFor="symbol">Verified Coin</label>
            <select
              id="symbol"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              required
            >
              {VERIFIED_SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="capital">Pretend Capital ($)</label>
            <input
              id="capital"
              type="number"
              min="1"
              step="any"
              value={capital}
              onChange={(e) => setCapital(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="from-date">From date (optional)</label>
            <input id="from-date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="to-date">To date (optional)</label>
            <input id="to-date" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>

        {formError ? (
          <div className="error-banner" role="alert" style={{ marginTop: '1rem' }}>
            {formError}
          </div>
        ) : null}

        <div className="action-row" style={{ marginTop: '1.5rem' }}>
          <button type="submit" className="btn btn-red">
            Ring the Bell
          </button>
        </div>
      </form>
    </>
  );
}
