'use client';

import { useCallback, useEffect, useState } from 'react';
import { MOOD_LABELS, fmtPct, fmtUsd } from '../../src/mood';
import { HabitatHills, PetCreature } from './PetCreature';
import type { PetsApiResponse } from './petClient';

export function HabitatView() {
  const [data, setData] = useState<PetsApiResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/pet/pets${forceRefresh ? '?refresh=1' : ''}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as PetsApiResponse;
      if (!res.ok) {
        setError(json.error ?? 'Could not load your terrarium.');
        return;
      }
      setData(json);
      setSelectedId((prev) => prev ?? json.pets[0]?.id ?? null);
    } catch {
      setError('Lost connection while checking your terrarium. Please retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  async function doCare(petId: string, action: 'pause' | 'resume') {
    setBusyAction(action);
    setError(null);
    try {
      const res = await fetch('/api/pet/care', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ petId, action }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? `Could not ${action} pet.`);
        return;
      }
      await load(false);
    } catch {
      setError(`Network error while trying to ${action} pet.`);
    } finally {
      setBusyAction(null);
    }
  }

  const pets = data?.pets ?? [];
  const activePet = pets.find((p) => p.id === selectedId) ?? pets[0] ?? null;

  return (
    <>
      <section className="pt-header-row">
        <div>
          <h1 className="pt-title">Your storybook terrarium.</h1>
          <p className="pt-lead">
            Every creature&apos;s mood follows its real paper agent&apos;s profit and loss against
            $1,000 of pretend money. Losses never kill or shame a pet.
          </p>
        </div>
        {data ? (
          <span className={`pt-pill ${data.isTerrariumFull ? 'pt-pill-full' : ''}`}>
            {data.isTerrariumFull
              ? `Terrarium full (${data.activeCount}/${data.maxActive})`
              : `${data.activeCount}/${data.maxActive} active pets`}
          </span>
        ) : null}
      </section>

      {error ? (
        <div className="pt-error" role="alert">
          <div className="pt-error-row">
            <span>{error}</span>
            <button type="button" className="pt-btn pt-btn-soft" onClick={() => load(false)}>
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <p className="pt-hint">Opening terrarium…</p>
      ) : !activePet ? (
        <div className="pt-terrarium">
          <div className="pt-scene pt-scene-resting">
            <HabitatHills mood="resting" />
            <div className="pt-creature-wrap pt-creature-resting">
              <PetCreature species="sprout" mood="resting" />
            </div>
          </div>
          <div className="pt-terrarium-body">
            <h2 className="pt-pet-name">No pets hatched yet</h2>
            <p className="pt-lead">
              Turn a plain-English trading rule into a living companion powered by a real Krexa
              paper agent.
            </p>
            <div className="pt-actions">
              <a href="/pet/hatch" className="pt-btn">
                Hatch your first pet
              </a>
            </div>
          </div>
        </div>
      ) : (
        <>
          {pets.length > 1 ? (
            <div className="pt-switcher" role="tablist" aria-label="Choose a pet">
              {pets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={p.id === activePet.id}
                  className={`pt-tab ${p.id === activePet.id ? 'pt-tab-active' : ''}`}
                  onClick={() => setSelectedId(p.id)}
                >
                  {p.name} ({p.mood})
                </button>
              ))}
            </div>
          ) : null}

          <article className="pt-terrarium" aria-live="polite">
            <div className={`pt-scene pt-scene-${activePet.mood}`}>
              <HabitatHills mood={activePet.mood} />
              <div className={`pt-creature-wrap pt-creature-${activePet.mood}`}>
                <PetCreature species={activePet.species} mood={activePet.mood} />
              </div>
            </div>

            <div className="pt-terrarium-body">
              <div className="pt-pet-head">
                <div>
                  <h2 className="pt-pet-name">{activePet.name}</h2>
                  <span className="pt-hint">
                    {activePet.symbol ?? 'SOL'} · {activePet.venue} · status: {activePet.status}
                  </span>
                </div>
                <span className={`pt-mood-tag pt-mood-${activePet.mood}`}>
                  {MOOD_LABELS[activePet.mood].label} ({MOOD_LABELS[activePet.mood].badge})
                </span>
              </div>

              <p className="pt-hint">{MOOD_LABELS[activePet.mood].explanation}</p>

              <div className="pt-metrics">
                <div className="pt-metric">
                  <span>Change vs start</span>
                  <strong>{fmtPct(activePet.profitPct)}</strong>
                </div>
                <div className="pt-metric">
                  <span>Paper balance</span>
                  <strong>{fmtUsd(activePet.totalUsd)}</strong>
                </div>
                <div className="pt-metric">
                  <span>Trades</span>
                  <strong>{activePet.trades}</strong>
                </div>
                <div className="pt-metric">
                  <span>Checks run</span>
                  <strong>{activePet.runs}</strong>
                </div>
              </div>

              {activePet.lastDecisionReason ? (
                <p className="pt-decision">
                  <strong>Latest check-in ({activePet.lastDecisionAction ?? 'held'}):</strong>{' '}
                  {activePet.lastDecisionReason}
                </p>
              ) : null}

              <p className="pt-hint">
                Last updated: {new Date(activePet.lastUpdatedAt).toLocaleString()} (cached on server
                for 60s).
              </p>

              <div className="pt-actions">
                <button
                  type="button"
                  className="pt-btn"
                  disabled={refreshing || activePet.status === 'stopped'}
                  onClick={() => load(true)}
                >
                  {refreshing ? 'Checking in…' : 'Refresh mood'}
                </button>
                {activePet.status === 'running' ? (
                  <button
                    type="button"
                    className="pt-btn pt-btn-soft"
                    disabled={Boolean(busyAction)}
                    onClick={() => doCare(activePet.id, 'pause')}
                  >
                    {busyAction === 'pause' ? 'Pausing…' : 'Pause (rest)'}
                  </button>
                ) : activePet.status === 'paused' ? (
                  <button
                    type="button"
                    className="pt-btn pt-btn-soft"
                    disabled={Boolean(busyAction)}
                    onClick={() => doCare(activePet.id, 'resume')}
                  >
                    {busyAction === 'resume' ? 'Waking…' : 'Resume'}
                  </button>
                ) : null}
                <a href={`/pet/diary?petId=${activePet.id}`} className="pt-btn pt-btn-soft">
                  Open diary
                </a>
                <a href="/pet/retire" className="pt-btn pt-btn-warn">
                  Retire a pet
                </a>
              </div>
            </div>
          </article>
        </>
      )}

      <section className="pt-thresholds" aria-label="Mood thresholds">
        <div className="pt-threshold-row">
          <span className="pt-mood-tag pt-mood-thriving">Thriving</span>
          <span>≥ +2.0% with at least 1 trade</span>
        </div>
        <div className="pt-threshold-row">
          <span className="pt-mood-tag pt-mood-content">Content</span>
          <span>-2.0% to +2.0% with at least 1 trade</span>
        </div>
        <div className="pt-threshold-row">
          <span className="pt-mood-tag pt-mood-resting">Resting</span>
          <span>New (0 trades), paused, or stopped</span>
        </div>
        <div className="pt-threshold-row">
          <span className="pt-mood-tag pt-mood-worried">Worried</span>
          <span>&lt; -2.0% with at least 1 trade</span>
        </div>
      </section>
    </>
  );
}
