'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  MAX_ALIAS_LENGTH,
  MAX_HEADLINE_LENGTH,
  MAX_RULE_LENGTH,
} from '../../src/rules';
import {
  fmtIssueNo,
  fmtPct,
  getOrCreateArenaUserKey,
  type IssuesApiResponse,
} from './arenaClient';

export function SubmitView() {
  const [data, setData] = useState<IssuesApiResponse | null>(null);
  const [headline, setHeadline] = useState('');
  const [authorAlias, setAuthorAlias] = useState('');
  const [ruleText, setRuleText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/arena/issues?viewerKey=${encodeURIComponent(getOrCreateArenaUserKey())}`, {
      cache: 'no-store',
    })
      .then((r) => r.json())
      .then((j: IssuesApiResponse) => setData(j))
      .catch(() => setError('Could not load the active round.'));
  }, []);

  const current = data?.current ?? null;
  const alreadySubmitted = Boolean(current?.entries.some((e) => e.isOwnEntry));

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!current || submitting) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/arena/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          issueId: current.issue.id,
          headline,
          authorAlias,
          ruleText,
          userKey: getOrCreateArenaUserKey(),
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        entry?: { refused?: boolean; netPct?: number | null; trades?: number | null; refusedReason?: string | null };
      };
      if (!res.ok) {
        setError(json.error ?? 'Could not submit your strategy suggestion.');
        return;
      }
      if (json.entry?.refused) {
        setSuccessMsg(`Added (refused by backtester): ${json.entry.refusedReason ?? 'Rule incomplete.'}`);
      } else {
        setSuccessMsg(
          `Strategy added to the live ballot! Net ${fmtPct(json.entry?.netPct)} across ${json.entry?.trades ?? 0} trades.`,
        );
      }
      setHeadline('');
      setRuleText('');
    } catch {
      setError('Lost connection while submitting. Please retry.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <section>
        <span className="ar-kicker">
          {current ? `Issue ${fmtIssueNo(current.issue.issueNo)} · Suggest a Strategy` : 'Suggest'}
        </span>
        <h1 className="ar-headline">Suggest a new strategy for voting.</h1>
        <p className="ar-lead">
          Write your trading rule in plain English. Krexa tests it on the exact same coin, dates,
          and $1,000 pretend money, then puts it right onto the ballot alongside the top strategies.
        </p>
      </section>

      {current ? (
        <div className="ar-colophon">
          <span>
            <strong>Symbol:</strong> {current.issue.symbol}
          </span>
          <span>
            <strong>Window:</strong> {current.issue.fromDate} → {current.issue.toDate}
          </span>
          <span>
            <strong>Capital:</strong> ${current.issue.capitalUsd.toLocaleString()}
          </span>
          <span>
            <strong>Strategies:</strong> {current.entryCount}/{current.issue.maxEntries}
          </span>
        </div>
      ) : null}

      {error ? (
        <div className="ar-error" role="alert">
          {error}
        </div>
      ) : null}

      {successMsg ? (
        <div className="ar-notice" role="status">
          <strong>{successMsg}</strong>{' '}
          <a href="/arena">Back to strategies &amp; vote →</a>
        </div>
      ) : null}

      {!current ? (
        <div className="ar-notice">Loading current round…</div>
      ) : current.issue.status === 'results' ? (
        <div className="ar-notice">
          This round has ended and results are published.{' '}
          <a href="/arena/results">View results →</a>
        </div>
      ) : alreadySubmitted ? (
        <div className="ar-notice">
          You have already suggested a strategy for this round.{' '}
          <a href="/arena">Vote on the other strategies →</a>
        </div>
      ) : (
        <form className="ar-form" onSubmit={handleSubmit}>
          <div className="ar-field">
            <label htmlFor="ar-headline">Strategy headline ({headline.length}/{MAX_HEADLINE_LENGTH})</label>
            <input
              id="ar-headline"
              className="ar-input"
              maxLength={MAX_HEADLINE_LENGTH}
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g. Patient RSI Dip on Daily Close"
              required
              disabled={submitting}
            />
          </div>

          <div className="ar-field">
            <label htmlFor="ar-alias">
              Your nickname — hidden during voting ({authorAlias.length}/{MAX_ALIAS_LENGTH})
            </label>
            <input
              id="ar-alias"
              className="ar-input"
              maxLength={MAX_ALIAS_LENGTH}
              value={authorAlias}
              onChange={(e) => setAuthorAlias(e.target.value)}
              placeholder="e.g. CampusQuant"
              required
              disabled={submitting}
            />
          </div>

          <div className="ar-field">
            <label htmlFor="ar-rule">Plain-English trading rule ({ruleText.length}/{MAX_RULE_LENGTH})</label>
            <textarea
              id="ar-rule"
              className="ar-textarea"
              maxLength={MAX_RULE_LENGTH}
              value={ruleText}
              onChange={(e) => setRuleText(e.target.value)}
              placeholder={`On the 1 day chart, buy ${current.issue.symbol} when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close.`}
              required
              disabled={submitting}
            />
            <p className="ar-hint">
              To qualify for votes and awards, your rule needs a valid backtest with at least 5
              trades.
            </p>
          </div>

          <div className="ar-actions">
            <button type="submit" className="ar-btn ar-btn-spot" disabled={submitting}>
              {submitting ? 'Testing & adding to ballot…' : 'Test & add to voting ballot'}
            </button>
            <a href="/arena" className="ar-btn ar-btn-ghost">
              Back to strategies
            </a>
          </div>
        </form>
      )}
    </>
  );
}
