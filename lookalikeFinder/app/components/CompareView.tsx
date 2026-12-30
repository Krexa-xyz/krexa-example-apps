'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getEntryAgeDays, rankLookalikes, type Resemblance } from '../../src/similarity';
import {
  formatPct,
  formatUsd,
  getOrCreateEndUserId,
  loadAllSpecies,
  loadDecodeCache,
  loadTestRecords,
  makeMatchedTestKey,
  saveDecodeCache,
  saveTestRecord,
  type LeaderboardEntry,
  type StyleTestRecord,
  type TradingSpecies,
} from '../../src/species';

function stampClass(band: Resemblance): string {
  if (band === 'Close') return 'lf-stamp lf-stamp-sage';
  if (band === 'Loose') return 'lf-stamp lf-stamp-ochre';
  return 'lf-stamp lf-stamp-rust';
}

export function CompareView() {
  const [speciesList, setSpeciesList] = useState<TradingSpecies[]>([]);
  const [records, setRecords] = useState<Record<string, StyleTestRecord>>({});
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [selectedPubkey, setSelectedPubkey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [matchingSlug, setMatchingSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSpeciesList(loadAllSpecies());
    setRecords(loadTestRecords());
  }, []);

  const fetchLeaderboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/lookalike/leaderboard', { cache: 'no-store' });
      const data = (await res.json()) as {
        entries?: LeaderboardEntry[];
        generatedAt?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? 'Could not load the public leaderboard.');
        return;
      }
      const list = Array.isArray(data.entries) ? data.entries : [];
      setEntries(list);
      setGeneratedAt(data.generatedAt ?? null);
      setSelectedPubkey((prev) => prev ?? list[0]?.agentPubkey ?? null);
    } catch {
      setError('Lost connection while loading the leaderboard. Please retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

  const selectedEntry = useMemo(
    () => entries.find((e) => e.agentPubkey === selectedPubkey) ?? entries[0] ?? null,
    [entries, selectedPubkey],
  );

  const canMatchWindow = Boolean(
    selectedEntry &&
      !selectedEntry.exited &&
      selectedEntry.createdAt &&
      generatedAt &&
      selectedEntry.depositUsdc &&
      selectedEntry.depositUsdc >= 10,
  );

  const matchedFrom = canMatchWindow ? selectedEntry!.createdAt!.slice(0, 10) : null;
  const matchedTo = canMatchWindow ? generatedAt!.slice(0, 10) : null;
  const matchedCapital = canMatchWindow ? Math.round(selectedEntry!.depositUsdc!) : 1000;

  async function runMatchedWindowTest(species: TradingSpecies) {
    if (!canMatchWindow || !matchedFrom || !matchedTo || matchingSlug) return;
    setError(null);
    setMatchingSlug(species.slug);
    try {
      const decodeCache = loadDecodeCache();
      const cachedDec = decodeCache[species.rule.trim()];

      const res = await fetch('/api/lookalike/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule: species.rule,
          symbol: species.habitat,
          capital: matchedCapital,
          from: matchedFrom,
          to: matchedTo,
          endUserId: getOrCreateEndUserId(),
          ...(cachedDec ? { decodeId: cachedDec.decodeId, confidence: cachedDec.confidence } : {}),
        }),
      });
      const data = (await res.json()) as StyleTestRecord & { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not run the matched-window test right now.');
        return;
      }
      if (data.decodeId) {
        saveDecodeCache(species.rule, data.decodeId, data.confidence);
      }
      const key = makeMatchedTestKey(species.slug, matchedCapital, matchedFrom, matchedTo);
      saveTestRecord(key, data);
      setRecords((prev) => ({ ...prev, [key]: data }));
    } catch {
      setError('Lost connection while running the matched-window test. Please try again.');
    } finally {
      setMatchingSlug(null);
    }
  }

  const testedCount = useMemo(
    () => speciesList.filter((s) => records[s.slug] && !records[s.slug]!.refused).length,
    [speciesList, records],
  );

  const ranked = useMemo(() => {
    if (!selectedEntry) return [];
    const matchedKeyFor = (slug: string) =>
      canMatchWindow ? makeMatchedTestKey(slug, matchedCapital, matchedFrom, matchedTo) : null;
    return rankLookalikes(selectedEntry, speciesList, records, matchedKeyFor, generatedAt);
  }, [selectedEntry, speciesList, records, generatedAt, canMatchWindow, matchedCapital, matchedFrom, matchedTo]);

  return (
    <>
      <section className="lf-intro">
        <span className="lf-sc">Field Guide · Compare with Leaderboard</span>
        <h1 className="lf-title">Number resemblance against public leaderboard entries.</h1>
        <p className="lf-lead">
          Each tested style is compared using rounded differences in estimated return % (
          <code>pnlUsdc / depositUsdc</code>) and trade count (<code>totalTrades</code>). We never
          try to identify traders or reconstruct their private rules.
        </p>

        <div className="lf-legend" aria-label="Resemblance band definitions">
          <span>
            <span className="lf-stamp lf-stamp-sage">Close</span> within 12 pp return (and 10 trades
            when reported)
          </span>
          <span>
            <span className="lf-stamp lf-stamp-ochre">Loose</span> within 35 pp return (and 25
            trades when reported)
          </span>
          <span>
            <span className="lf-stamp lf-stamp-rust">None</span> further apart or missing figures
          </span>
        </div>

        <p className="lf-note-strip">
          <code>GET /leaderboard</code> does not return max drawdown, exit dates, or exact traded
          coins. Active entries allow matching start date and deposit on demand.
        </p>
      </section>

      {error ? (
        <div className="lf-error" role="alert">
          <div className="lf-retry-row">
            <span>{error}</span>
            <button
              type="button"
              className="lf-btn lf-btn-ghost"
              onClick={fetchLeaderboard}
              disabled={loading}
            >
              Retry leaderboard
            </button>
          </div>
        </div>
      ) : null}

      <div className="lf-compare-grid">
        <section aria-label="Public leaderboard entries">
          <span className="lf-sc">
            Public leaderboard {generatedAt ? `· updated ${new Date(generatedAt).toLocaleString()}` : ''}
          </span>
          {loading ? (
            <p className="lf-field-hint">Loading real leaderboard entries…</p>
          ) : entries.length === 0 ? (
            <p className="lf-field-hint">No leaderboard entries were returned.</p>
          ) : (
            <div className="lf-lb-list" role="listbox" aria-label="Select a leaderboard entry">
              {entries.map((entry) => {
                const active = selectedEntry?.agentPubkey === entry.agentPubkey;
                const ageDays = getEntryAgeDays(entry, generatedAt);
                return (
                  <button
                    key={entry.agentPubkey}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`lf-lb-btn ${active ? 'lf-lb-btn-active' : ''}`}
                    onClick={() => setSelectedPubkey(entry.agentPubkey)}
                  >
                    <div className="lf-lb-top">
                      <span>
                        <strong>#{entry.rank}</strong> {entry.name}
                      </span>
                      <span className="lf-sc">
                        {entry.market}
                        {entry.exited ? ' · exited' : ageDays ? ` · ~${ageDays}d` : ''}
                      </span>
                    </div>
                    <div className="lf-lb-sub">
                      <span>P&amp;L {formatUsd(entry.pnlUsdc)}</span>
                      <span>Deposit {formatUsd(entry.depositUsdc)}</span>
                      <span>Est. {formatPct(entry.derivedReturnPct, 1)}</span>
                      <span>{entry.totalTrades ?? 0} trades</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section
          className="lf-results-col"
          aria-label="Number resemblance results"
          aria-live="polite"
        >
          <span className="lf-sc">
            {selectedEntry
              ? `Number resemblance to #${selectedEntry.rank} ${selectedEntry.name} (not their actual strategy)`
              : 'Number resemblance rankings'}
          </span>

          {selectedEntry?.exited ? (
            <p className="lf-field-hint">
              Exited entry — no end date is returned by the API, so matched-window testing is
              unavailable.
            </p>
          ) : null}

          {testedCount === 0 ? (
            <div className="lf-plate">
              <p className="lf-lead">
                None of your trading styles have been tested yet. Open a species in the catalogue and
                run its historical test first, or add your own guess.
              </p>
              <div className="lf-actions">
                <a href="/lookalike" className="lf-btn">
                  Open style catalogue
                </a>
                <a href="/lookalike/add" className="lf-btn lf-btn-ghost">
                  Add your own guess
                </a>
              </div>
            </div>
          ) : !selectedEntry ? (
            <p className="lf-field-hint">Select a leaderboard entry to compare.</p>
          ) : (
            ranked.map((item) => (
              <article key={item.species.slug} className="lf-match-card">
                <div className="lf-match-head">
                  <div>
                    <span className="lf-plate-no">
                      {item.species.plateNo} · {item.species.habitat}
                      {item.isMatchedWindow ? ' · matched window' : ' · default window'}
                    </span>
                    <h2 className="lf-species-name">
                      <a href={`/lookalike/${item.species.slug}`} className="lf-species-link">
                        {item.species.name}
                      </a>
                    </h2>
                  </div>
                  <span className={stampClass(item.resemblance)}>{item.resemblance}</span>
                </div>

                <div className="lf-table-scroll">
                  <table className="lf-compare-table">
                    <thead>
                      <tr>
                        <th>Metric</th>
                        <th>{selectedEntry.name}</th>
                        <th>{item.species.name}</th>
                        <th>Difference</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Return % (est. from P&amp;L / deposit)</td>
                        <td className="num">{formatPct(selectedEntry.derivedReturnPct, 1)}</td>
                        <td className="num">{formatPct(item.record.netPct, 1)}</td>
                        <td className="num">
                          {item.returnDeltaPct !== null
                            ? `${item.returnDeltaPct > 0 ? '+' : ''}${item.returnDeltaPct.toFixed(1)} pp`
                            : '—'}
                        </td>
                      </tr>
                      <tr>
                        <td>Trades</td>
                        <td className="num">{selectedEntry.totalTrades ?? '—'}</td>
                        <td className="num">{item.record.trades ?? '—'}</td>
                        <td className="num">
                          {item.tradeDelta !== null
                            ? `${item.tradeDelta > 0 ? '+' : ''}${item.tradeDelta}`
                            : '—'}
                        </td>
                      </tr>
                      <tr>
                        <td>Capital</td>
                        <td className="num">{formatUsd(selectedEntry.depositUsdc)}</td>
                        <td className="num">{formatUsd(item.record.capital)}</td>
                        <td className="num">—</td>
                      </tr>
                      <tr>
                        <td>Max drawdown</td>
                        <td className="num">Not reported</td>
                        <td className="num">{formatPct(item.record.maxDrawdownPct, 1)}</td>
                        <td className="num">—</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {canMatchWindow && !item.isMatchedWindow ? (
                  <div className="lf-actions">
                    <button
                      type="button"
                      className="lf-btn lf-btn-ghost"
                      disabled={Boolean(matchingSlug)}
                      onClick={() => runMatchedWindowTest(item.species)}
                    >
                      {matchingSlug === item.species.slug
                        ? 'Matching dates & capital…'
                        : `Test on ${matchedFrom} → ${matchedTo} ($${matchedCapital.toLocaleString()})`}
                    </button>
                  </div>
                ) : null}

                {item.notes.length > 0 ? (
                  <ul className="lf-match-notes">
                    {item.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                ) : null}
              </article>
            ))
          )}
        </section>
      </div>
    </>
  );
}
