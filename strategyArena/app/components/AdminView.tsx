'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { fmtIssueNo, statusLabel, type IssuesApiResponse } from './arenaClient';

export function AdminView() {
  const [data, setData] = useState<IssuesApiResponse | null>(null);
  const [adminKey, setAdminKey] = useState('');
  const [title, setTitle] = useState('');
  const [symbol, setSymbol] = useState<'BTC' | 'ETH' | 'SOL' | 'DOGE'>('SOL');
  const [fromDate, setFromDate] = useState('2025-01-01');
  const [toDate, setToDate] = useState('2025-12-31');
  const [maxEntries, setMaxEntries] = useState(50);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/arena/issues', { cache: 'no-store' });
      const json = (await res.json()) as IssuesApiResponse;
      setData(json);
    } catch {
      setError('Could not load admin state.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function callAdmin(payload: Record<string, unknown>, okText: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/arena/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, adminKey }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Admin action failed.');
        return;
      }
      setMessage(okText);
      await load();
    } catch {
      setError('Network error while performing admin action.');
    } finally {
      setBusy(false);
    }
  }

  function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    callAdmin(
      { action: 'create_issue', title, symbol, fromDate, toDate, maxEntries },
      'New issue created and old paper agents stopped.',
    );
    setTitle('');
  }

  const current = data?.current ?? null;

  return (
    <>
      <section>
        <span className="ar-kicker">Editor&apos;s Desk · Admin</span>
        <h1 className="ar-headline">Manage issues &amp; paper-trading cohorts.</h1>
        <p className="ar-lead">
          Advance rounds strictly forward (<code>submit → voting → results</code>), cap entries
          under 100 decodes/day, and send top winners into paper trading (max 5 running/paused
          agents, zero live trading).
        </p>
      </section>

      {data?.storageMode === 'local_file' ? (
        <div className="ar-notice">
          <strong>Storage mode: local file.</strong> Add <code>NEXT_PUBLIC_SUPABASE_URL</code>,{' '}
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and <code>SUPABASE_SERVICE_ROLE_KEY</code>{' '}
          to switch to Supabase Postgres + RLS.
        </div>
      ) : null}

      {error ? (
        <div className="ar-error" role="alert">
          {error}
        </div>
      ) : null}

      {message ? (
        <div className="ar-notice" role="status">
          {message}
        </div>
      ) : null}

      <div className="ar-field" style={{ maxWidth: '380px' }}>
        <label htmlFor="ar-admin-key">Admin key (optional if ARENA_ADMIN_KEY is unset)</label>
        <input
          id="ar-admin-key"
          type="password"
          className="ar-input"
          value={adminKey}
          onChange={(e) => setAdminKey(e.target.value)}
          placeholder="Optional ARENA_ADMIN_KEY"
        />
      </div>

      {current ? (
        <section className="ar-cover-story">
          <span className="ar-kicker">
            Active: Issue {fmtIssueNo(current.issue.issueNo)} · {statusLabel(current.issue.status)}
          </span>
          <h2 className="ar-article-title">{current.issue.title}</h2>
          <p className="ar-hint">
            {current.issue.symbol} · {current.issue.fromDate} → {current.issue.toDate} ·{' '}
            {current.entryCount}/{current.issue.maxEntries} entries
          </p>

          <div className="ar-actions">
            {current.issue.status === 'submit' ? (
              <button
                type="button"
                className="ar-btn ar-btn-spot"
                disabled={busy}
                onClick={() =>
                  callAdmin(
                    { action: 'advance_status', issueId: current.issue.id, nextStatus: 'voting' },
                    'Round moved to blind voting.',
                  )
                }
              >
                Open blind voting →
              </button>
            ) : null}

            {current.issue.status === 'voting' ? (
              <button
                type="button"
                className="ar-btn ar-btn-spot"
                disabled={busy}
                onClick={() =>
                  callAdmin(
                    { action: 'advance_status', issueId: current.issue.id, nextStatus: 'results' },
                    'Results published! Authors and votes are now visible.',
                  )
                }
              >
                Publish results →
              </button>
            ) : null}

            {current.issue.status === 'results' ? (
              <>
                <button
                  type="button"
                  className="ar-btn ar-btn-spot"
                  disabled={busy}
                  onClick={() =>
                    callAdmin(
                      { action: 'launch_paper_winners', issueId: current.issue.id },
                      'Old agents stopped and top winners sent to paper trading.',
                    )
                  }
                >
                  Send winners to paper trading
                </button>
                <button
                  type="button"
                  className="ar-btn ar-btn-ghost"
                  disabled={busy}
                  onClick={() =>
                    callAdmin(
                      { action: 'refresh_paper', issueId: current.issue.id },
                      'Paper trading summaries refreshed.',
                    )
                  }
                >
                  Refresh paper summaries
                </button>
                <button
                  type="button"
                  className="ar-btn ar-btn-ghost"
                  disabled={busy}
                  onClick={() =>
                    callAdmin({ action: 'stop_paper' }, 'All active paper agents stopped.')
                  }
                >
                  Stop all paper agents
                </button>
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      <form className="ar-form" onSubmit={handleCreate}>
        <span className="ar-kicker">Start a new weekly issue</span>

        <div className="ar-field">
          <label htmlFor="ar-new-title">Issue title</label>
          <input
            id="ar-new-title"
            className="ar-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Mean Reversion vs. Trend on SOL"
            required
            disabled={busy}
          />
        </div>

        <div className="ar-field">
          <label htmlFor="ar-new-symbol">Locked symbol</label>
          <select
            id="ar-new-symbol"
            className="ar-select"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value as 'BTC' | 'ETH' | 'SOL' | 'DOGE')}
            disabled={busy}
          >
            <option value="SOL">SOL</option>
            <option value="BTC">BTC</option>
            <option value="ETH">ETH</option>
            <option value="DOGE">DOGE</option>
          </select>
        </div>

        <div className="ar-ledger">
          <div className="ar-field">
            <label htmlFor="ar-new-from">From (YYYY-MM-DD)</label>
            <input
              id="ar-new-from"
              type="date"
              className="ar-input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              required
              disabled={busy}
            />
          </div>
          <div className="ar-field">
            <label htmlFor="ar-new-to">To (YYYY-MM-DD)</label>
            <input
              id="ar-new-to"
              type="date"
              className="ar-input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              required
              disabled={busy}
            />
          </div>
          <div className="ar-field">
            <label htmlFor="ar-new-cap">Entry cap (max 90)</label>
            <input
              id="ar-new-cap"
              type="number"
              min={2}
              max={90}
              className="ar-input"
              value={maxEntries}
              onChange={(e) => setMaxEntries(Number(e.target.value))}
              required
              disabled={busy}
            />
          </div>
        </div>

        <button type="submit" className="ar-btn ar-btn-spot" disabled={busy}>
          {busy ? 'Creating issue…' : 'Create new issue (stops old paper agents)'}
        </button>
      </form>
    </>
  );
}
