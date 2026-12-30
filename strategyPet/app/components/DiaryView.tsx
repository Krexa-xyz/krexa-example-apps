'use client';

import { useCallback, useEffect, useState } from 'react';
import { fmtPct } from '../../src/mood';
import type { PetsApiResponse } from './petClient';

export function DiaryView({ petId }: { petId?: string }) {
  const [data, setData] = useState<PetsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ diary: '1' });
      if (petId) qs.set('petId', petId);
      const res = await fetch(`/api/pet/pets?${qs.toString()}`, { cache: 'no-store' });
      const json = (await res.json()) as PetsApiResponse;
      if (!res.ok) {
        setError(json.error ?? 'Could not load pet diary.');
        return;
      }
      setData(json);
    } catch {
      setError('Could not load pet diary. Please retry.');
    } finally {
      setLoading(false);
    }
  }, [petId]);

  useEffect(() => {
    load();
  }, [load]);

  const petNameMap = new Map((data?.pets ?? []).map((p) => [p.id, p.name]));

  return (
    <>
      <section>
        <h1 className="pt-title">Pet diary.</h1>
        <p className="pt-lead">
          Real notes recorded when your pets hatch, make a trade, shift mood, or check in on their
          rules. Nothing is invented when a pet is quiet.
        </p>
      </section>

      {error ? (
        <div className="pt-error" role="alert">
          <div className="pt-error-row">
            <span>{error}</span>
            <button type="button" className="pt-btn pt-btn-soft" onClick={load}>
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <p className="pt-hint">Reading diary pages…</p>
      ) : !data || data.diary.length === 0 ? (
        <div className="pt-notice">
          No diary entries yet. <a href="/pet/hatch">Hatch a pet</a> to start logging real check-ins.
        </div>
      ) : (
        <div className="pt-diary-list">
          {data.diary.map((entry) => (
            <article key={entry.id} className="pt-diary-item">
              <div className="pt-diary-top">
                <span>
                  <strong>{petNameMap.get(entry.petId) ?? 'Pet'}</strong> · {entry.kind}
                </span>
                <span>{new Date(entry.createdAt).toLocaleString()}</span>
              </div>
              <p className="pt-diary-note">{entry.note}</p>
              <div className="pt-diary-top">
                <span className={`pt-mood-tag pt-mood-${entry.mood}`}>{entry.mood}</span>
                {typeof entry.profitPct === 'number' ? (
                  <span>
                    {fmtPct(entry.profitPct)} · {entry.trades ?? 0} trades
                  </span>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
