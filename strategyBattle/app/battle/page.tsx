'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { getPendingBattle, saveBattleToHistory } from '../../src/history.js';
import type { BattleRecord } from '../../src/judge.js';
import { ResultsView } from '../components/ResultsView';

export default function BattlePage() {
  const startedRef = useRef(false);
  const [stageMessage, setStageMessage] = useState('Stepping into the ring…');
  const [stages, setStages] = useState<string[]>([]);
  const [names, setNames] = useState<{ red: string; blue: string; symbol: string } | null>(null);
  const [record, setRecord] = useState<BattleRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const pending = getPendingBattle();
    if (!pending) {
      setError('No battle configured yet. Head to Set Up to pick two fighters.');
      return;
    }

    setNames({ red: pending.redName, blue: pending.blueName, symbol: pending.symbol });

    (async () => {
      try {
        const res = await fetch('/api/battle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(pending),
        });

        if (!res.ok || !res.body) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setError(data.error ?? `Request failed (HTTP ${res.status}).`);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finished = false;

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (!line.trim()) continue;
            const ev = JSON.parse(line) as {
              type: 'start' | 'stage' | 'done' | 'error';
              message?: string;
              record?: BattleRecord;
              error?: string;
            };
            if (ev.type === 'stage' && ev.message) {
              setStageMessage(ev.message);
              setStages((prev) => (prev.includes(ev.message!) ? prev : [...prev, ev.message!]));
            } else if (ev.type === 'done' && ev.record) {
              finished = true;
              saveBattleToHistory(ev.record);
              setRecord(ev.record);
            } else if (ev.type === 'error') {
              finished = true;
              setError(ev.error ?? 'Battle failed.');
            }
          }
        }

        if (!finished) {
          setError('The fight connection closed before results came back. Please try again.');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Network error.');
      }
    })();
  }, []);

  if (error) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div className="error-banner" role="alert">
          {error}
        </div>
        <div className="action-row">
          <Link href="/setup" className="btn btn-red">
            Back to Set Up
          </Link>
        </div>
      </div>
    );
  }

  if (record) {
    return <ResultsView record={record} />;
  }

  return (
    <section className="reveal-stage" role="status" aria-live="polite">
      <div className="bell-ring">
        {names ? `${names.red} vs ${names.blue}` : 'Main Event Loading'}
      </div>
      <div className="reveal-bars" aria-hidden="true">
        <div className="reveal-half-red" />
        <div className="reveal-half-blue" />
      </div>
      <p className="reveal-log">{stageMessage}</p>
      {stages.length > 0 ? (
        <ul className="stage-list" aria-label="Fight progress">
          {stages.map((s) => (
            <li key={s} className={s === stageMessage ? undefined : 'stage-done'}>
              {s}
            </li>
          ))}
        </ul>
      ) : null}
      {names ? (
        <span className="bout-meta">{names.symbol} · Backtests can take up to 90s</span>
      ) : null}
    </section>
  );
}
