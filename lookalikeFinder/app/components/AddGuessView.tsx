'use client';

import { useState, type FormEvent } from 'react';
import {
  getOrCreateEndUserId,
  loadAllSpecies,
  loadCustomSpecies,
  saveCustomSpecies,
  saveTestRecord,
  slugifySpecies,
  type StyleTestRecord,
  type TradingSpecies,
} from '../../src/species';
import { SpecimenPlate } from './SpecimenPlate';

export function AddGuessView() {
  const [name, setName] = useState('');
  const [habitat, setHabitat] = useState<'BTC' | 'ETH' | 'SOL' | 'DOGE'>('BTC');
  const [rule, setRule] = useState('');
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedSpecies, setSavedSpecies] = useState<TradingSpecies | null>(null);
  const [savedRecord, setSavedRecord] = useState<StyleTestRecord | undefined>(undefined);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedRule = rule.trim();
    if (!trimmedName || !trimmedRule || testing) return;

    setError(null);
    setTesting(true);

    try {
      const res = await fetch('/api/lookalike/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule: trimmedRule,
          symbol: habitat,
          endUserId: getOrCreateEndUserId(),
        }),
      });
      const data = (await res.json()) as StyleTestRecord & { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not test your guess right now. Please try again.');
        return;
      }

      const all = loadAllSpecies();
      const existingCustom = loadCustomSpecies();
      const nextNum = String(all.length + 1).padStart(2, '0');
      const slug = `${slugifySpecies(trimmedName)}-${nextNum}`;

      const newSpecies: TradingSpecies = {
        slug,
        plateNo: `No. ${nextNum}`,
        name: trimmedName,
        latinSubtitle: 'Specimen proprium',
        habitat,
        cadence: 'As stated in rule',
        rule: trimmedRule,
        summary: 'User-submitted field guess added for comparison against the public leaderboard.',
        habits: {
          pace: 'Measured from its historical test record below.',
          favoredWeather: 'To be observed across different markets and dates.',
          blindSpot: 'A single past test can be noisy — especially with fewer than 5 trades.',
        },
        isCustom: true,
      };

      saveCustomSpecies([...existingCustom, newSpecies]);
      saveTestRecord(newSpecies.slug, data);
      setSavedSpecies(newSpecies);
      setSavedRecord(data);
    } catch {
      setError('Lost connection while testing your guess. Please try again.');
    } finally {
      setTesting(false);
    }
  }

  return (
    <>
      <a href="/lookalike" className="lf-back">
        ← Back to style catalogue
      </a>

      <section className="lf-intro">
        <span className="lf-sc">Field Guide · Add Your Own Guess</span>
        <h1 className="lf-title">Log a new trading-style specimen.</h1>
        <p className="lf-lead">
          Have a hunch for what kind of rule might behave like a leaderboard entry? Name it, pick a
          coin, and write the rule in plain English. We&apos;ll test it on past prices and add it to
          your catalogue for leaderboard comparison.
        </p>
      </section>

      {error ? (
        <div className="lf-error" role="alert">
          {error}
        </div>
      ) : null}

      <form className="lf-form" onSubmit={handleSubmit}>
        <div className="lf-field">
          <label htmlFor="guess-name">Species name</label>
          <input
            id="guess-name"
            className="lf-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Weekend Dip Catcher"
            required
            disabled={testing}
          />
        </div>

        <div className="lf-field">
          <label htmlFor="guess-habitat">Coin habitat</label>
          <select
            id="guess-habitat"
            className="lf-select"
            value={habitat}
            onChange={(e) => setHabitat(e.target.value as 'BTC' | 'ETH' | 'SOL' | 'DOGE')}
            disabled={testing}
          >
            <option value="BTC">BTC</option>
            <option value="ETH">ETH</option>
            <option value="SOL">SOL</option>
            <option value="DOGE">DOGE</option>
          </select>
        </div>

        <div className="lf-field">
          <label htmlFor="guess-rule">Plain-English rule</label>
          <textarea
            id="guess-rule"
            className="lf-textarea"
            value={rule}
            onChange={(e) => setRule(e.target.value)}
            placeholder="On the 1 day chart, buy BTC when RSI(14) is under 32. Sell when RSI(14) is over 68. Check once per day at close."
            required
            disabled={testing}
          />
          <p className="lf-field-hint">
            Tip: include a coin, a clear buy trigger, a clear sell trigger, and how often to check
            (for example, once per day at close).
          </p>
        </div>

        <div className="lf-actions">
          <button
            type="submit"
            className="lf-btn"
            disabled={testing || !name.trim() || !rule.trim()}
          >
            {testing ? 'Testing and filing specimen…' : 'Test & add to catalogue'}
          </button>
          <a href="/lookalike/compare" className="lf-btn lf-btn-ghost">
            Skip to leaderboard compare
          </a>
        </div>
      </form>

      {savedSpecies ? (
        <SpecimenPlate
          species={savedSpecies}
          record={savedRecord}
          testing={false}
          error={null}
          onRunTest={() => {}}
          showCompareLink
        />
      ) : null}
    </>
  );
}
