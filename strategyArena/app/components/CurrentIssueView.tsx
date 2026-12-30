'use client';

import { useCallback, useEffect, useState } from 'react';
import { excerptRule } from '../../src/rules';
import {
  fmtIssueNo,
  fmtPct,
  getOrCreateArenaUserKey,
  statusLabel,
  type IssuesApiResponse,
} from './arenaClient';

export function CurrentIssueView() {
  const [data, setData] = useState<IssuesApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const key = getOrCreateArenaUserKey();
      const res = await fetch(`/api/arena/issues?viewerKey=${encodeURIComponent(key)}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as IssuesApiResponse;
      if (!res.ok) {
        setError(json.error ?? 'Could not load the current issue.');
        return;
      }
      setData(json);
    } catch {
      setError('Lost connection while loading Strategy Arena. Please retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const current = data?.current ?? null;

  return (
    <>
      {error ? (
        <div className="ar-error" role="alert">
          <div className="ar-error-row">
            <span>{error}</span>
            <button type="button" className="ar-btn ar-btn-ghost" onClick={load}>
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <p className="ar-hint">Loading current issue…</p>
      ) : !current ? (
        <section className="ar-cover-story">
          <span className="ar-kicker">Vol. I · Inaugural Edition</span>
          <h1 className="ar-headline">No active issue on the newsstand yet.</h1>
          <p className="ar-lead">
            Open the Editor&apos;s Desk (Admin) to publish Issue No. 01 with a locked coin, date
            window, and $1,000 pretend capital. Once published, readers can submit plain-English
            rules and vote blindly.
          </p>
          <div className="ar-actions">
            <a href="/arena/admin" className="ar-btn ar-btn-spot">
              Open Admin desk
            </a>
            <a href="/arena/issues" className="ar-btn ar-btn-ghost">
              Past issues
            </a>
          </div>
        </section>
      ) : (
        <>
          <section className="ar-intro">
            <span className="ar-kicker">
              Issue {fmtIssueNo(current.issue.issueNo)} · {statusLabel(current.issue.status)}
            </span>
            <h1 className="ar-headline">{current.issue.title}</h1>
            <p className="ar-lead">
              Every rule in this issue is decoded once and backtested by Krexa under identical
              settings. Authors and vote counts stay hidden until results are published.
            </p>
          </section>

          <div className="ar-colophon" aria-label="Locked round settings">
            <span>
              <strong>Symbol:</strong> {current.issue.symbol}
            </span>
            <span>
              <strong>Dates:</strong> {current.issue.fromDate} → {current.issue.toDate}
            </span>
            <span>
              <strong>Capital:</strong> ${current.issue.capitalUsd.toLocaleString()} paper
            </span>
            <span>
              <strong>Entries:</strong> {current.entryCount}/{current.issue.maxEntries}
            </span>
            {data?.storageMode === 'local_file' ? (
              <span className="ar-stamp ar-stamp-muted">Local store (add Supabase env for RLS)</span>
            ) : (
              <span className="ar-stamp ar-stamp-ink">Supabase RLS active</span>
            )}
          </div>

          <div className="ar-actions">
            {current.issue.status === 'submit' ? (
              <a href="/arena/submit" className="ar-btn ar-btn-spot">
                Submit a rule
              </a>
            ) : null}
            {current.issue.status === 'voting' ? (
              <a href="/arena/vote" className="ar-btn ar-btn-spot">
                Vote blindly
              </a>
            ) : null}
            {current.issue.status === 'results' ? (
              <a href="/arena/results" className="ar-btn ar-btn-spot">
                Read Cover Story results
              </a>
            ) : null}
            <a href="/arena/issues" className="ar-btn ar-btn-ghost">
              Browse past issues
            </a>
          </div>

          {current.entries.length === 0 ? (
            <div className="ar-notice">
              This issue has no entries yet. Be the first to submit a plain-English trading rule
              under the locked settings above.
            </div>
          ) : (
            <section className="ar-columns" aria-label="Submitted articles">
              {current.entries.map((entry, idx) => {
                const label = `Entry ${String.fromCharCode(65 + (idx % 26))}`;
                return (
                  <article key={entry.id} className="ar-article">
                    <div className="ar-article-head">
                      <span className="ar-kicker">{label}</span>
                      {entry.refused ? (
                        <span className="ar-stamp ar-stamp-muted">Refused</span>
                      ) : !entry.qualified ? (
                        <span className="ar-stamp ar-stamp-muted">Under 5 trades</span>
                      ) : (
                        <span className="ar-stamp ar-stamp-ink">Qualified</span>
                      )}
                    </div>

                    <h2 className="ar-article-title">{entry.headline}</h2>
                    <span className="ar-byline">
                      {current.issue.status === 'results' && entry.authorAlias
                        ? `By ${entry.authorAlias}`
                        : 'Byline sealed until results'}
                    </span>
                    <p className="ar-rule-pull">{excerptRule(entry.ruleText, 190)}</p>

                    {entry.refused ? (
                      <p className="ar-hint">{entry.refusedReason}</p>
                    ) : (
                      <div className="ar-ledger">
                        <div className="ar-metric">
                          <span>Net</span>
                          <strong>{fmtPct(entry.netPct)}</strong>
                        </div>
                        <div className="ar-metric">
                          <span>Trades</span>
                          <strong>{entry.trades ?? 0}</strong>
                        </div>
                        <div className="ar-metric">
                          <span>Drawdown</span>
                          <strong>{fmtPct(entry.maxDrawdownPct)}</strong>
                        </div>
                        <div className="ar-metric">
                          <span>Cost drag</span>
                          <strong>{fmtPct(entry.costDragPct)}</strong>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          )}
        </>
      )}
    </>
  );
}
