'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { PetSpecies } from '../../src/mood';
import { PetCreature } from './PetCreature';
import { getOrCreatePetOwnerId, type PetRecord, type PetsApiResponse } from './petClient';

const STARTERS = [
  'On the 1 day chart, buy SOL when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close.',
  'On the 1 day chart, buy SOL when price crosses above its 50 day moving average. Sell when price crosses below it. Check once per day at close.',
  'On the 1 day chart, buy BONK when RSI(14) drops under 25. Sell when RSI(14) goes above 65. Check once per day at close.',
];

export function HatchView() {
  const [data, setData] = useState<PetsApiResponse | null>(null);
  const [name, setName] = useState('');
  const [species, setSpecies] = useState<PetSpecies>('sprout');
  const [ruleText, setRuleText] = useState(STARTERS[0]!);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waitlistMsg, setWaitlistMsg] = useState<string | null>(null);
  const [hatchedPet, setHatchedPet] = useState<PetRecord | null>(null);

  useEffect(() => {
    fetch('/api/pet/pets', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: PetsApiResponse) => setData(j))
      .catch(() => {});
  }, []);

  const isFull = Boolean(data?.isTerrariumFull);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim() || !ruleText.trim() || busy) return;
    setBusy(true);
    setError(null);
    setWaitlistMsg(null);
    setHatchedPet(null);

    try {
      const res = await fetch('/api/pet/hatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          species,
          ruleText: ruleText.trim(),
          ownerUserId: getOrCreatePetOwnerId(),
          joinWaitlist: isFull,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        terrariumFull?: boolean;
        pet?: PetRecord;
      };
      if (!res.ok) {
        setError(json.error ?? 'Could not hatch this pet.');
        return;
      }
      if (json.terrariumFull) {
        setWaitlistMsg(`${name.trim()} joined the waiting list! Retire a pet to free a slot.`);
      } else if (json.pet) {
        setHatchedPet(json.pet);
      }
      setName('');
      const refreshed = await fetch('/api/pet/pets', { cache: 'no-store' });
      setData((await refreshed.json()) as PetsApiResponse);
    } catch {
      setError('Lost connection while hatching. Please retry.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section>
        <h1 className="pt-title">Hatch a new strategy pet.</h1>
        <p className="pt-lead">
          Each pet starts with $1,000 of pretend money on the <strong>solana</strong> paper venue
          (supported tokens include SOL, BONK, JUP, RAY, ORCA, WIF, POPCAT). New pets begin in the{' '}
          <strong>resting</strong> mood until their first trade happens.
        </p>
      </section>

      {isFull ? (
        <div className="pt-notice" role="status">
          <strong>Terrarium full ({data?.activeCount}/{data?.maxActive} active pets).</strong>{' '}
          Developer accounts allow 5 running or paused agents. Save your idea to the waiting list
          below, or <a href="/pet/retire">retire a pet</a> first.
        </div>
      ) : null}

      {error ? (
        <div className="pt-error" role="alert">
          {error}
        </div>
      ) : null}

      {waitlistMsg ? (
        <div className="pt-notice" role="status">
          <strong>{waitlistMsg}</strong>
        </div>
      ) : null}

      {hatchedPet ? (
        <section className="pt-hatch-celebration" role="status" aria-live="polite">
          <div className="pt-creature-thriving">
            <PetCreature species={hatchedPet.species} mood="thriving" size={120} />
          </div>
          <h2 className="pt-pet-name">Welcome, {hatchedPet.name}!</h2>
          <p className="pt-lead">
            Your new {hatchedPet.species} pet hatched with $1,000 of pretend money watching{' '}
            <strong>{hatchedPet.symbol ?? 'SOL'}</strong>. Right now it is{' '}
            <strong>resting</strong> until its first trade happens.
          </p>
          <div className="pt-actions">
            <a href="/pet" className="pt-btn">
              Visit habitat →
            </a>
            <a href={`/pet/diary?petId=${hatchedPet.id}`} className="pt-btn pt-btn-soft">
              Open diary
            </a>
          </div>
        </section>
      ) : null}

      <form className="pt-form" onSubmit={handleSubmit}>
        <div className="pt-field">
          <label htmlFor="pet-name">Pet name</label>
          <input
            id="pet-name"
            className="pt-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Fern, Moss, Sunny"
            required
            disabled={busy}
          />
        </div>

        <div className="pt-field">
          <label>Choose creature shape</label>
          <div className="pt-species-row">
            {(['sprout', 'pebble', 'cloud'] as PetSpecies[]).map((sp) => (
              <button
                key={sp}
                type="button"
                aria-pressed={species === sp}
                className={`pt-species-btn ${species === sp ? 'pt-species-btn-active' : ''}`}
                onClick={() => setSpecies(sp)}
                disabled={busy}
              >
                <PetCreature species={sp} mood="content" size={64} />
                <span>{sp[0]!.toUpperCase() + sp.slice(1)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="pt-field">
          <label htmlFor="pet-rule">Plain-English trading rule</label>
          <textarea
            id="pet-rule"
            className="pt-textarea"
            value={ruleText}
            onChange={(e) => setRuleText(e.target.value)}
            required
            disabled={busy}
          />
          <div className="pt-actions">
            {STARTERS.map((s, i) => (
              <button
                key={i}
                type="button"
                className="pt-tab"
                onClick={() => setRuleText(s)}
                disabled={busy}
              >
                Starter {i + 1}
              </button>
            ))}
          </div>
        </div>

        <button type="submit" className="pt-btn" disabled={busy}>
          {busy
            ? isFull
              ? 'Joining waiting list…'
              : 'Hatching pet…'
            : isFull
              ? 'Join waiting list (terrarium full)'
              : 'Hatch pet ($1,000 pretend money)'}
        </button>
      </form>

      {data && data.waitlist.length > 0 ? (
        <section>
          <h2 className="pt-pet-name">Waiting list ({data.waitlist.length})</h2>
          <div className="pt-diary-list">
            {data.waitlist.map((w) => (
              <div key={w.id} className="pt-diary-item">
                <div className="pt-diary-top">
                  <strong>
                    {w.name} ({w.species})
                  </strong>
                  <span>{new Date(w.createdAt).toLocaleString()}</span>
                </div>
                <p className="pt-hint">{w.ruleText}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
