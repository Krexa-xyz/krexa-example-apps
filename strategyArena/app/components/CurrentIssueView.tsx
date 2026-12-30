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
  const [votingId, setVotingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
        setError(json.error ?? 'Could not load the current strategies.');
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

  async function handleVote(entryId: string, headline: string) {
    const current = data?.current;
    if (!current || votingId) return;
    setError(null);
    setNotice(null);
    setVotingId(entryId);
    try {
      const res = await fetch('/api/arena/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          issueId: current.issue.id,
          entryId,
          voterKey: getOrCreateArenaUserKey(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Could not record your vote.');
        return;
      }
      setNotice(`Vote recorded for "${headline}"! Thank you for voting.`);
      await load();
    } catch {
      setError('Lost connection while casting your vote. Please retry.');
    } finally {
      setVotingId(null);
    }
  }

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

      {notice ? (
        <div className="ar-notice" role="status">
          <strong>{notice}</strong>
        </div>
      ) : null}

      {loading ? (
        <p className="ar-hint">Loading top strategies…</p>
      ) : !current ? (
        <div className="ar-notice">No strategies loaded right now. Please try refreshing.</div>
      ) : (
        <>
          <section className="ar-intro">
            <span className="ar-kicker">
              Issue {fmtIssueNo(current.issue.issueNo)} · {statusLabel(current.issue.status)}
            </span>
            <h1 className="ar-headline">{current.issue.title}</h1>
            <p className="ar-lead">
              Every strategy below was backtested by Krexa on the exact same coin, dates, and
              $1,000 of pretend money. Pick your favorite to vote anonymously, or suggest a new
              strategy to add it to the ballot.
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
              <strong>Strategies:</strong> {current.entryCount}
            </span>
          </div>

          <div className="ar-actions">
            <a href="/arena/submit" className="ar-btn ar-btn-spot">
              + Suggest a new strategy
            </a>
            <a href="/arena/vote" className="ar-btn ar-btn-ghost">
              Full blind ballot
            </a>
            <a href="/arena/issues" className="ar-btn ar-btn-ghost">
              Past issues
            </a>
          </div>

          <section className="ar-columns" aria-label="Top strategies to vote on">
            {current.entries.map((entry, idx) => {
              const label = `Strategy ${String.fromCharCode(65 + (idx % 26))}`;
              const isVoted = current.votedEntryId === entry.id;
              const canVote =
                current.issue.status === 'voting' &&
                !current.votedEntryId &&
                entry.qualified &&
                !entry.isOwnEntry;

              return (
                <article key={entry.id} className="ar-article">
                  <div className="ar-article-head">
                    <span className="ar-kicker">{label}</span>
                    {isVoted ? (
                      <span className="ar-stamp ar-stamp-spot">Your vote</span>
                    ) : entry.refused ? (
                      <span className="ar-stamp ar-stamp-muted">Refused</span>
                    ) : !entry.qualified ? (
                      <span className="ar-stamp ar-stamp-muted">Under 5 trades</span>
                    ) : (
                      <span className="ar-stamp ar-stamp-ink">Qualified</span>
                    )}
                  </div>

                  <h2 className="ar-article-title">{entry.headline}</h2>
                  <p className="ar-rule-pull">{excerptRule(entry.ruleText, 210)}</p>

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

                  {current.issue.status === 'voting' ? (
                    <div className="ar-actions">
                      <button
                        type="button"
                        className={isVoted ? 'ar-btn' : 'ar-btn ar-btn-spot'}
                        disabled={!canVote || Boolean(votingId)}
                        onClick={() => handleVote(entry.id, entry.headline)}
                      >
                        {isVoted
                          ? 'Vote recorded'
                          : votingId === entry.id
                            ? 'Recording vote…'
                            : entry.isOwnEntry
                              ? 'Your suggestion'
                              : !entry.qualified
                                ? 'Ineligible (< 5 trades)'
                                : current.votedEntryId
                                  ? 'Vote already cast'
                                  : 'Vote for this strategy'}
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </section>
        </>
      )}
    </>
  );
}
