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
      .catch(() => setError('Could not load the active issue.'));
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
        setError(json.error ?? 'Could not submit your rule.');
        return;
      }
      if (json.entry?.refused) {
        setSuccessMsg(`Filed (refused by backtester): ${json.entry.refusedReason ?? 'Rule incomplete.'}`);
      } else {
        setSuccessMsg(
          `Entry filed! Net ${fmtPct(json.entry?.netPct)} across ${json.entry?.trades ?? 0} trades. Your alias stays hidden until results.`,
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
          {current ? `Issue ${fmtIssueNo(current.issue.issueNo)} · Submit` : 'Submit'}
        </span>
        <h1 className="ar-headline">Submit your plain-English rule.</h1>
        <p className="ar-lead">
          One entry per user per round. Your rule is decoded once and backtested under the locked
          issue settings so every entrant faces identical conditions.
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
            <strong>Seats:</strong> {current.entryCount}/{current.issue.maxEntries}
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
          <a href="/arena">View current issue →</a>
        </div>
      ) : null}

      {!current ? (
        <div className="ar-notice">
          No open issue yet. Ask the admin to create Issue No. 01 in <a href="/arena/admin">Admin</a>.
        </div>
      ) : current.issue.status !== 'submit' ? (
        <div className="ar-notice">
          Submissions are closed for this issue (current phase: <strong>{current.issue.status}</strong>).
        </div>
      ) : alreadySubmitted ? (
        <div className="ar-notice">
          You have already filed your one entry for this round. Return when blind voting opens!
        </div>
      ) : (
        <form className="ar-form" onSubmit={handleSubmit}>
          <div className="ar-field">
            <label htmlFor="ar-headline">Editorial headline ({headline.length}/{MAX_HEADLINE_LENGTH})</label>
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
              Author alias — hidden until results ({authorAlias.length}/{MAX_ALIAS_LENGTH})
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
              To qualify for voting and awards, the rule must backtest cleanly with at least 5
              trades.
            </p>
          </div>

          <div className="ar-actions">
            <button type="submit" className="ar-btn ar-btn-spot" disabled={submitting}>
              {submitting ? 'Decoding & backtesting…' : 'Submit & backtest entry'}
            </button>
            <a href="/arena" className="ar-btn ar-btn-ghost">
              Back to issue
            </a>
          </div>
        </form>
      )}
    </>
  );
}
