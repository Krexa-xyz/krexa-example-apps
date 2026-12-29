'use client';

import { useState, type FormEvent } from 'react';

const VERIFIED_SYMBOLS = ['BTC', 'ETH', 'SOL', 'DOGE'] as const;

export default function InvitePage() {
  const [redName, setRedName] = useState('');
  const [redRule, setRedRule] = useState('');
  const [symbol, setSymbol] = useState('BTC');
  const [capital, setCapital] = useState('1000');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (from && to && from > to) {
      setError('Start date ("From") must be on or before end date ("To").');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/battles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          redName: redName.trim() || 'Red Corner',
          redRule: redRule.trim(),
          symbol: symbol.trim().toUpperCase() || 'BTC',
          capital: Math.max(1, Number(capital) || 1000),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        }),
      });
      const data = (await res.json()) as { battle?: { id: string }; error?: string };
      if (!res.ok || !data.battle) {
        setError(data.error ?? `Failed to create challenge (HTTP ${res.status}).`);
        return;
      }
      setShareUrl(`${window.location.origin}/invite/${data.battle.id}`);
      setCopied(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setLoading(false);
    }
  }

  async function copyLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      // ignore
    }
  }

  return (
    <>
      <div>
        <h1 className="poster-title">Invite a Friend</h1>
        <p style={{ margin: '0.5rem 0 0', color: 'var(--ink-muted)' }}>
          Submit your Red Corner rule privately. Your rule stays hidden on the server until your
          friend submits their Blue Corner rule through the link.
        </p>
      </div>

      <form onSubmit={handleCreate}>
        <div className="corner-form corner-form-red" style={{ border: '4px solid var(--rule)' }}>
          <div className="corner-form-header">Your Red Corner (Hidden)</div>
          <div className="field">
            <label htmlFor="inv-name">Your fighter name</label>
            <input
              id="inv-name"
              value={redName}
              onChange={(e) => setRedName(e.target.value)}
              placeholder="e.g. Red Challenger"
              required
              disabled={loading}
            />
          </div>
          <div className="field">
            <label htmlFor="inv-rule">Your trading rule (plain English)</label>
            <textarea
              id="inv-rule"
              value={redRule}
              onChange={(e) => setRedRule(e.target.value)}
              placeholder="On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close."
              required
              disabled={loading}
            />
          </div>
        </div>

        <div className="ring-rules">
          <div className="field">
            <label htmlFor="inv-symbol">Verified Coin</label>
            <select
              id="inv-symbol"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              disabled={loading}
            >
              {VERIFIED_SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="inv-capital">Pretend Capital ($)</label>
            <input
              id="inv-capital"
              type="number"
              min="1"
              step="any"
              value={capital}
              onChange={(e) => setCapital(e.target.value)}
              required
              disabled={loading}
            />
          </div>
          <div className="field">
            <label htmlFor="inv-from">From (optional)</label>
            <input
              id="inv-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              disabled={loading}
            />
          </div>
          <div className="field">
            <label htmlFor="inv-to">To (optional)</label>
            <input
              id="inv-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              disabled={loading}
            />
          </div>
        </div>

        <div className="action-row" style={{ marginTop: '1.5rem' }}>
          <button type="submit" className="btn btn-red" disabled={loading}>
            {loading ? 'Locking in…' : 'Lock Rule & Get Link'}
          </button>
        </div>
      </form>

      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}

      {shareUrl ? (
        <div
          className="field"
          style={{ border: '3px solid var(--rule)', padding: '1.25rem', background: 'var(--surface)' }}
        >
          <label htmlFor="share-url">Send this blind-duel link to your opponent</label>
          <input id="share-url" readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} />
          <div className="action-row" style={{ marginTop: '0.75rem' }}>
            <button type="button" className="btn btn-blue" onClick={copyLink}>
              {copied ? 'Link Copied' : 'Copy Link'}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
