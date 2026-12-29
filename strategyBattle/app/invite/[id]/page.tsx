'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import type { PublicBattleView } from '../../../src/battleStore.js';
import { saveBattleToHistory } from '../../../src/history.js';
import { ResultsView } from '../../components/ResultsView';

export default function InviteJoinPage() {
  const params = useParams<{ id: string }>();
  const [battle, setBattle] = useState<PublicBattleView | null>(null);
  const [blueName, setBlueName] = useState('');
  const [blueRule, setBlueRule] = useState('');
  const [loading, setLoading] = useState(true);
  const [fighting, setFighting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params.id) return;
    fetch(`/api/battles/${params.id}`)
      .then(async (res) => {
        const data = (await res.json()) as { battle?: PublicBattleView; error?: string };
        if (!res.ok || !data.battle) {
          setError(data.error ?? 'Battle not found.');
        } else {
          setBattle(data.battle);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Network error.'))
      .finally(() => setLoading(false));
  }, [params.id]);

  async function handleAccept(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!params.id) return;
    setError(null);
    setFighting(true);
    try {
      const res = await fetch(`/api/battles/${params.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blueName: blueName.trim() || 'Blue Corner',
          blueRule: blueRule.trim(),
        }),
      });
      const data = (await res.json()) as { battle?: PublicBattleView; error?: string };
      if (!res.ok || !data.battle) {
        setError(data.error ?? `Battle failed (HTTP ${res.status}).`);
        return;
      }
      setBattle(data.battle);
      if (data.battle.record) {
        saveBattleToHistory(data.battle.record);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setFighting(false);
    }
  }

  if (loading) return <p>Loading challenge…</p>;

  if (error && !battle) {
    return (
      <div className="empty-bill">
        <p style={{ margin: '0 0 1rem' }}>{error}</p>
        <Link href="/invite" className="btn btn-red">
          Create a New Challenge
        </Link>
      </div>
    );
  }

  if (battle?.status === 'complete' && battle.record) {
    return <ResultsView record={battle.record} />;
  }

  if (fighting && battle) {
    return (
      <section className="reveal-stage" role="status" aria-live="polite">
        <div className="bell-ring">
          {battle.redName} vs {blueName || 'Blue Corner'}
        </div>
        <div className="reveal-bars" aria-hidden="true">
          <div className="reveal-half-red" />
          <div className="reveal-half-blue" />
        </div>
        <p className="reveal-log">
          Decoding both rules and backtesting on {battle.symbol}… (up to 90s)
        </p>
      </section>
    );
  }

  if (!battle) return null;

  return (
    <>
      <h1 className="poster-title">You&apos;ve Been Challenged</h1>
      <div className="arena">
        <div className="corner corner-red">
          <span className="corner-tag">Red Corner (Rule Hidden)</span>
          <h2 className="corner-name">{battle.redName}</h2>
          <p className="corner-rule">
            Locked in and hidden until you submit your counter-rule below.
          </p>
        </div>
        <div className="vs-badge" aria-hidden="true">
          VS
        </div>
        <div className="corner corner-blue">
          <span className="corner-tag">Your Corner</span>
          <h2 className="corner-name">{blueName || 'Blue Corner'}</h2>
          <p className="corner-rule">Write your plain-English rule to reveal both and fight.</p>
        </div>
      </div>

      <div className="arena-meta">
        <span>{battle.symbol}</span>
        <span>${battle.capital.toLocaleString()} Pretend</span>
        <span>{battle.from && battle.to ? `${battle.from} → ${battle.to}` : 'Default window'}</span>
      </div>

      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}

      <form
        className="corner-form corner-form-blue"
        style={{ border: '4px solid var(--rule)' }}
        onSubmit={handleAccept}
      >
        <div className="field">
          <label htmlFor="join-name">Your fighter name</label>
          <input
            id="join-name"
            value={blueName}
            onChange={(e) => setBlueName(e.target.value)}
            placeholder="e.g. Blue Challenger"
            required
          />
        </div>
        <div className="field">
          <label htmlFor="join-rule">Your trading rule (plain English)</label>
          <textarea
            id="join-rule"
            value={blueRule}
            onChange={(e) => setBlueRule(e.target.value)}
            placeholder="On the 1 day chart, buy BTC when..."
            required
          />
        </div>
        <button type="submit" className="btn btn-blue" style={{ width: 'fit-content' }}>
          Accept &amp; Fight
        </button>
      </form>
    </>
  );
}
