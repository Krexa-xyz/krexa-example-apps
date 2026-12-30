'use client';

import { useCallback, useEffect, useState } from 'react';
import { fmtPct } from '../../src/mood';
import { PetCreature } from './PetCreature';
import type { PetsApiResponse } from './petClient';

export function RetireView() {
  const [data, setData] = useState<PetsApiResponse | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/pet/pets', { cache: 'no-store' });
      setData((await res.json()) as PetsApiResponse);
    } catch {
      setError('Could not load pets.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function act(petId: string, action: 'pause' | 'stop' | 'delete', name: string) {
    setBusyId(`${petId}:${action}`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/pet/care', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ petId, action }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? `Could not ${action} ${name}.`);
        return;
      }
      setNotice(
        action === 'delete'
          ? `${name} was gently released and deleted.`
          : action === 'stop'
            ? `${name} retired from paper trading — its active slot is now free.`
            : `${name} is paused and resting.`,
      );
      await load();
    } catch {
      setError('Network error while updating pet.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <section>
        <h1 className="pt-title">Pause, stop, or retire a pet.</h1>
        <p className="pt-lead">
          Retiring stops the paper agent and frees a slot in your 5-pet terrarium limit while
          keeping its diary. Deleting removes both the pet and its paper agent.
        </p>
      </section>

      {error ? (
        <div className="pt-error" role="alert">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="pt-notice" role="status">
          {notice}
        </div>
      ) : null}

      {!data || data.pets.length === 0 ? (
        <div className="pt-notice">
          No pets in the terrarium right now. <a href="/pet/hatch">Hatch a pet →</a>
        </div>
      ) : (
        <div className="pt-diary-list">
          {data.pets.map((pet) => (
            <article key={pet.id} className="pt-diary-item pt-retire-item">
              <div className="pt-retire-row">
                <PetCreature species={pet.species} mood={pet.mood} size={58} />
                <div className="pt-retire-info">
                  <h2 className="pt-pet-name pt-retire-name">{pet.name}</h2>
                  <p className="pt-hint">
                    {pet.symbol ?? 'SOL'} · {pet.status} · {fmtPct(pet.profitPct)} · {pet.trades}{' '}
                    trades
                  </p>
                </div>
                <div className="pt-actions">
                  {pet.status === 'running' ? (
                    <button
                      type="button"
                      className="pt-btn pt-btn-soft"
                      disabled={Boolean(busyId)}
                      onClick={() => act(pet.id, 'pause', pet.name)}
                    >
                      Pause
                    </button>
                  ) : null}
                  {pet.status !== 'stopped' ? (
                    <button
                      type="button"
                      className="pt-btn"
                      disabled={Boolean(busyId)}
                      onClick={() => act(pet.id, 'stop', pet.name)}
                    >
                      Stop &amp; retire
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="pt-btn pt-btn-warn"
                    disabled={Boolean(busyId)}
                    onClick={() => act(pet.id, 'delete', pet.name)}
                  >
                    Release (delete)
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
