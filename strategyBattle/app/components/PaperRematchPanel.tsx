'use client';

import { useCallback, useEffect, useState } from 'react';
import type { BattleRecord } from '../../src/judge.js';

interface PaperMatchState {
  redAgentId: string;
  blueAgentId: string;
  redEndUserId: string;
  blueEndUserId: string;
  venue: string;
  startUsd: number;
  stopped: boolean;
}

const POLL_INTERVAL_MS = 15_000;

function SummaryBlock({
  label,
  className,
  summary,
}: {
  label: string;
  className: string;
  summary: Record<string, unknown> | null;
}) {
  return (
    <div className={`corner-form ${className}`}>
      <div className="corner-form-header">{label}</div>
      {summary ? (
        <pre
          style={{
            margin: 0,
            fontFamily: 'var(--font-mono), monospace',
            fontSize: '0.78rem',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {JSON.stringify(summary, null, 2)}
        </pre>
      ) : (
        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-muted)' }}>
          Waiting for first summary…
        </p>
      )}
    </div>
  );
}

export function PaperRematchPanel({ record }: { record: BattleRecord }) {
  const [venue, setVenue] = useState('solana');
  const [match, setMatch] = useState<PaperMatchState | null>(null);
  const [redSummary, setRedSummary] = useState<Record<string, unknown> | null>(null);
  const [blueSummary, setBlueSummary] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canStart = Boolean(record.red.decodeId && record.blue.decodeId);

  const pollSummaries = useCallback(async (m: PaperMatchState) => {
    try {
      const qs = new URLSearchParams({
        redId: m.redAgentId,
        blueId: m.blueAgentId,
        redEndUserId: m.redEndUserId,
        blueEndUserId: m.blueEndUserId,
      });
      const res = await fetch(`/api/paper-rematch?${qs.toString()}`);
      const data = (await res.json()) as {
        redSummary?: Record<string, unknown>;
        blueSummary?: Record<string, unknown>;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? `Failed to poll summaries (HTTP ${res.status}).`);
        return;
      }
      if (data.redSummary) setRedSummary(data.redSummary);
      if (data.blueSummary) setBlueSummary(data.blueSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Polling failed.');
    }
  }, []);

  useEffect(() => {
    if (!match || match.stopped) return;
    pollSummaries(match);
    const id = setInterval(() => {
      pollSummaries(match);
    }, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [match, pollSummaries]);

  async function handleStart() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/paper-rematch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          redDecodeId: record.red.decodeId,
          blueDecodeId: record.blue.decodeId,
          redName: record.red.name,
          blueName: record.blue.name,
          redEndUserId: record.red.endUserId,
          blueEndUserId: record.blue.endUserId,
          venue,
          startUsd: record.capital,
        }),
      });
      const data = (await res.json()) as {
        redAgentId?: string;
        blueAgentId?: string;
        redEndUserId?: string;
        blueEndUserId?: string;
        venue?: string;
        startUsd?: number;
        error?: string;
      };
      if (!res.ok || !data.redAgentId || !data.blueAgentId) {
        setError(data.error ?? `Could not start paper rematch (HTTP ${res.status}).`);
        return;
      }
      setMatch({
        redAgentId: data.redAgentId,
        blueAgentId: data.blueAgentId,
        redEndUserId: data.redEndUserId ?? 'strategy_battle_red',
        blueEndUserId: data.blueEndUserId ?? 'strategy_battle_blue',
        venue: data.venue ?? venue,
        startUsd: data.startUsd ?? record.capital,
        stopped: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStop() {
    if (!match) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/paper-rematch', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          redId: match.redAgentId,
          blueId: match.blueAgentId,
          redEndUserId: match.redEndUserId,
          blueEndUserId: match.blueEndUserId,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Could not stop paper match (HTTP ${res.status}).`);
        return;
      }
      setMatch((prev) => (prev ? { ...prev, stopped: true } : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tinker-panel" aria-label="Paper-money rematch">
      <div className="tinker-head">
        <h2 className="section-heading" style={{ marginBottom: 0 }}>
          Paper-Money Rematch
        </h2>
        <span className="decode-hint">Max 5 running/paused · No live trading</span>
      </div>

      <p style={{ margin: '0 0 1rem', fontSize: '0.92rem', color: 'var(--ink-muted)' }}>
        Optional: run both rules forward on live prices with{' '}
        <strong>${record.capital.toLocaleString()} pretend money</strong> each. Uses 2 of your 5
        allowed running/paused paper agents.
      </p>

      {!match ? (
        <div className="action-row">
          <div className="field" style={{ maxWidth: '180px' }}>
            <label htmlFor="paper-venue">Venue</label>
            <input
              id="paper-venue"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              disabled={busy}
            />
          </div>
          <button
            type="button"
            className="btn btn-blue"
            onClick={handleStart}
            disabled={busy || !canStart}
          >
            {busy ? 'Starting…' : 'Start Paper Rematch'}
          </button>
        </div>
      ) : (
        <>
          <div className="split-form" style={{ marginBottom: '1rem' }}>
            <SummaryBlock
              label={`${record.red.name} (${match.redAgentId.slice(0, 8)})`}
              className="corner-form-red"
              summary={redSummary}
            />
            <SummaryBlock
              label={`${record.blue.name} (${match.blueAgentId.slice(0, 8)})`}
              className="corner-form-blue"
              summary={blueSummary}
            />
          </div>
          <div className="action-row">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => pollSummaries(match)}
              disabled={busy}
            >
              Refresh Now
            </button>
            {!match.stopped ? (
              <button
                type="button"
                className="btn btn-red"
                onClick={handleStop}
                disabled={busy}
              >
                {busy ? 'Stopping…' : 'Stop Match'}
              </button>
            ) : (
              <span className="round-winner-tag tag-draw">Stopped</span>
            )}
          </div>
        </>
      )}

      {error ? (
        <div className="error-banner" role="alert" style={{ marginTop: '1rem' }}>
          {error}
        </div>
      ) : null}
    </section>
  );
}
