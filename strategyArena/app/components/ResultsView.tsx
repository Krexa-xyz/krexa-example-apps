'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ArenaEntryRecord } from '../../src/rules';
import {
  fmtIssueNo,
  fmtPct,
  getOrCreateArenaUserKey,
  type IssuesApiResponse,
} from './arenaClient';

function MiniCurve({ curve }: { curve: Array<{ day: string; equity: number }> }) {
  if (curve.length < 2) return null;
  const w = 480;
  const h = 110;
  const pad = 10;
  const vals = curve.map((p) => p.equity);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const pts = curve
    .map((p, i) => {
      const x = pad + (i / (curve.length - 1)) * (w - pad * 2);
      const y = h - pad - ((p.equity - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg className="ar-curve-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Equity curve">
      <polyline className="ar-curve-line" points={pts} />
    </svg>
  );
}

function CoverCard({
  label,
  winners,
  isTie,
  emptyReason,
  metricLabel,
  metricText,
}: {
  label: string;
  winners: ArenaEntryRecord[];
  isTie: boolean;
  emptyReason: string | null;
  metricLabel: string;
  metricText: string;
}) {
  return (
    <article className="ar-cover-story">
      <span className="ar-kicker">
        {label} {isTie ? '· TIE' : ''}
      </span>
      {winners.length === 0 ? (
        <p className="ar-hint">{emptyReason ?? 'No winner declared for this category.'}</p>
      ) : (
        winners.map((w) => (
          <div key={w.id}>
            <h2 className="ar-cover-title">{w.headline}</h2>
            <p className="ar-byline">By {w.authorAlias ?? 'Anonymous'}</p>
            <p className="ar-rule-pull">{w.ruleText}</p>
            <MiniCurve curve={w.curve} />
            <div className="ar-ledger">
              <div className="ar-metric">
                <span>{metricLabel}</span>
                <strong>{metricText}</strong>
              </div>
              <div className="ar-metric">
                <span>Net</span>
                <strong>{fmtPct(w.netPct)}</strong>
              </div>
              <div className="ar-metric">
                <span>Trades</span>
                <strong>{w.trades ?? 0}</strong>
              </div>
              <div className="ar-metric">
                <span>Votes</span>
                <strong>{w.voteCount ?? 0}</strong>
              </div>
            </div>
          </div>
        ))
      )}
    </article>
  );
}

export function ResultsView({ issueId }: { issueId?: string }) {
  const [data, setData] = useState<IssuesApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ viewerKey: getOrCreateArenaUserKey() });
      if (issueId) qs.set('issueId', issueId);
      const res = await fetch(`/api/arena/issues?${qs.toString()}`, { cache: 'no-store' });
      const json = (await res.json()) as IssuesApiResponse;
      if (!res.ok) {
        setError(json.error ?? 'Could not load results.');
        return;
      }
      setData(json);
    } catch {
      setError('Lost connection while loading results.');
    } finally {
      setLoading(false);
    }
  }, [issueId]);

  useEffect(() => {
    load();
  }, [load]);

  const current = data?.current ?? null;

  return (
    <>
      <section>
        <span className="ar-kicker">
          {current ? `Issue ${fmtIssueNo(current.issue.issueNo)} · Cover Stories` : 'Results'}
        </span>
        <h1 className="ar-headline">
          {current ? current.issue.title : 'Published Results'}
        </h1>
      </section>

      {error ? (
        <div className="ar-error" role="alert">
          {error}
        </div>
      ) : null}

      {loading ? (
        <p className="ar-hint">Loading cover stories…</p>
      ) : !current ? (
        <div className="ar-notice">No issue found yet.</div>
      ) : current.issue.status !== 'results' ? (
        <div className="ar-notice">
          Authors and vote counts stay sealed until the admin publishes results (current phase:{' '}
          <strong>{current.issue.status}</strong>).
        </div>
      ) : (
        <>
          <section className="ar-cover-grid" aria-label="Winning cover stories">
            <CoverCard
              label="People's Choice"
              winners={current.awards?.peoplesChoice.winners ?? []}
              isTie={Boolean(current.awards?.peoplesChoice.isTie)}
              emptyReason={current.awards?.peoplesChoice.emptyReason ?? null}
              metricLabel="Winning votes"
              metricText={String(current.awards?.peoplesChoice.winningValue ?? 0)}
            />
            <CoverCard
              label="Best Performer"
              winners={current.awards?.bestPerformer.winners ?? []}
              isTie={Boolean(current.awards?.bestPerformer.isTie)}
              emptyReason={current.awards?.bestPerformer.emptyReason ?? null}
              metricLabel="Top net"
              metricText={fmtPct(current.awards?.bestPerformer.winningValue)}
            />
          </section>

          <section aria-label="Full issue standings">
            <span className="ar-kicker">Complete Ledger</span>
            <div className="ar-table-wrap">
              <table className="ar-table">
                <thead>
                  <tr>
                    <th>Headline</th>
                    <th>Author</th>
                    <th>Status</th>
                    <th>Net %</th>
                    <th>Trades</th>
                    <th>Drawdown</th>
                    <th>Votes</th>
                  </tr>
                </thead>
                <tbody>
                  {current.entries.map((e) => (
                    <tr key={e.id}>
                      <td>{e.headline}</td>
                      <td>{e.authorAlias ?? '—'}</td>
                      <td>{e.refused ? 'Refused' : e.qualified ? 'Qualified' : '< 5 trades'}</td>
                      <td className="num">{fmtPct(e.netPct)}</td>
                      <td className="num">{e.trades ?? 0}</td>
                      <td className="num">{fmtPct(e.maxDrawdownPct)}</td>
                      <td className="num">{e.voteCount ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {current.paperAgents.length > 0 ? (
            <section aria-label="Paper trading progress">
              <span className="ar-kicker">Live Paper Trading (No real money)</span>
              <div className="ar-table-wrap">
                <table className="ar-table">
                  <thead>
                    <tr>
                      <th>Agent</th>
                      <th>Award</th>
                      <th>Status</th>
                      <th>Start USD</th>
                      <th>Last Synced</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.paperAgents.map((a) => (
                      <tr key={a.id}>
                        <td>{a.name}</td>
                        <td>{a.awardLabel ?? '—'}</td>
                        <td>{a.status}</td>
                        <td className="num">${a.startUsd.toLocaleString()}</td>
                        <td className="num">
                          {a.lastSyncedAt ? new Date(a.lastSyncedAt).toLocaleString() : 'Not synced'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      )}
    </>
  );
}
