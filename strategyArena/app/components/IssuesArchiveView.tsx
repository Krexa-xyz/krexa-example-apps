'use client';

import { useEffect, useState } from 'react';
import { fmtIssueNo, statusLabel, type IssuesApiResponse } from './arenaClient';

export function IssuesArchiveView() {
  const [data, setData] = useState<IssuesApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/arena/issues', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: IssuesApiResponse) => setData(j))
      .catch(() => setError('Could not load issue archive.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <section>
        <span className="ar-kicker">Archive</span>
        <h1 className="ar-headline">Past &amp; current issues.</h1>
        <p className="ar-lead">Every round is preserved with its locked coin, date range, and status.</p>
      </section>

      {error ? (
        <div className="ar-error" role="alert">
          {error}
        </div>
      ) : null}

      {loading ? (
        <p className="ar-hint">Loading archive…</p>
      ) : !data || data.issues.length === 0 ? (
        <div className="ar-notice">
          No issues published yet. Open <a href="/arena/admin">Admin</a> to create Issue No. 01.
        </div>
      ) : (
        <div className="ar-issue-list">
          {data.issues.map((issue) => (
            <a
              key={issue.id}
              href={issue.status === 'results' ? `/arena/results?issueId=${issue.id}` : '/arena'}
              className="ar-issue-row"
            >
              <div>
                <span className="ar-kicker">Issue {fmtIssueNo(issue.issueNo)}</span>
                <h2 className="ar-article-title">{issue.title}</h2>
                <p className="ar-hint">
                  {issue.symbol} · {issue.fromDate} → {issue.toDate} · ${issue.capitalUsd.toLocaleString()}
                </p>
              </div>
              <span className={issue.status === 'results' ? 'ar-stamp ar-stamp-spot' : 'ar-stamp ar-stamp-ink'}>
                {statusLabel(issue.status)}
              </span>
            </a>
          ))}
        </div>
      )}
    </>
  );
}
