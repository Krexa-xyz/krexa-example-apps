'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  fmtIssueNo,
  fmtPct,
  getOrCreateArenaUserKey,
  type IssuesApiResponse,
} from './arenaClient';

export function VoteView() {
  const [data, setData] = useState<IssuesApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/arena/issues?viewerKey=${encodeURIComponent(getOrCreateArenaUserKey())}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as IssuesApiResponse;
      if (!res.ok) {
        setError(json.error ?? 'Could not load voting ballot.');
        return;
      }
      setData(json);
    } catch {
      setError('Lost connection while loading entries. Please retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleVote(entryId: string) {
    const current = data?.current;
    if (!current || votingId) return;
    setError(null);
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
      <section>
        <span className="ar-kicker">
          {current ? `Issue ${fmtIssueNo(current.issue.issueNo)} · Blind Ballot` : 'Blind Ballot'}
        </span>
        <h1 className="ar-headline">Vote anonymously on the strongest idea.</h1>
        <p className="ar-lead">
          Entries appear in a shuffled order with authors and vote counts hidden. One vote per
          round, no self-votes, and only qualified entries (at least 5 trades) are eligible.
        </p>
      </section>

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
        <p className="ar-hint">Loading shuffled ballot…</p>
      ) : !current ? (
        <div className="ar-notice">No active issue yet. Check back once Issue No. 01 opens.</div>
      ) : current.issue.status !== 'voting' ? (
        <div className="ar-notice">
          Blind voting is not open right now (current phase: <strong>{current.issue.status}</strong>).{' '}
          <a href={current.issue.status === 'results' ? '/arena/results' : '/arena/submit'}>
            {current.issue.status === 'results' ? 'See published results →' : 'Submit a rule →'}
          </a>
        </div>
      ) : current.entries.length === 0 ? (
        <div className="ar-notice">This round had no submissions to vote on.</div>
      ) : (
        <section className="ar-columns" aria-label="Blind voting entries">
          {current.entries.map((entry, idx) => {
            const isVoted = current.votedEntryId === entry.id;
            const disabled =
              Boolean(current.votedEntryId) ||
              !entry.qualified ||
              Boolean(entry.isOwnEntry) ||
              Boolean(votingId);

            return (
              <article key={entry.id} className="ar-article">
                <div className="ar-article-head">
                  <span className="ar-kicker">Ballot {String.fromCharCode(65 + (idx % 26))}</span>
                  {isVoted ? (
                    <span className="ar-stamp ar-stamp-spot">Your vote</span>
                  ) : entry.isOwnEntry ? (
                    <span className="ar-stamp ar-stamp-muted">Your entry (no self-vote)</span>
                  ) : !entry.qualified ? (
                    <span className="ar-stamp ar-stamp-muted">Not qualified (&lt; 5 trades)</span>
                  ) : null}
                </div>

                <h2 className="ar-article-title">{entry.headline}</h2>
                <p className="ar-rule-pull">{entry.ruleText}</p>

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

                <div className="ar-actions">
                  <button
                    type="button"
                    className={isVoted ? 'ar-btn' : 'ar-btn ar-btn-spot'}
                    disabled={disabled}
                    onClick={() => handleVote(entry.id)}
                  >
                    {isVoted
                      ? 'Vote recorded'
                      : votingId === entry.id
                        ? 'Recording vote…'
                        : entry.isOwnEntry
                          ? 'Cannot vote for self'
                          : !entry.qualified
                            ? 'Ineligible (< 5 trades)'
                            : current.votedEntryId
                              ? 'Vote already cast'
                              : 'Vote for this rule'}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </>
  );
}
