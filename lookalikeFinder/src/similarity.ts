import type { LeaderboardEntry, StyleTestRecord, TradingSpecies } from './species';

export type Resemblance = 'Close' | 'Loose' | 'None';

export interface SimilarityComparison {
  species: TradingSpecies;
  record: StyleTestRecord;
  isMatchedWindow: boolean;
  resemblance: Resemblance;
  returnDeltaPct: number | null;
  tradeDelta: number | null;
  notes: string[];
}

export function getEntryAgeDays(entry: LeaderboardEntry, referenceIso?: string | null): number | null {
  if (!entry.createdAt || entry.exited) return null;
  const start = Date.parse(entry.createdAt);
  const end = referenceIso ? Date.parse(referenceIso) : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));
}

/**
 * Compares tested trading styles against a real GET /leaderboard entry.
 *
 * Uses honest, coarse bands (Close / Loose / None) with no fake precision.
 * Never attempts to identify traders or reconstruct private rules.
 */
export function rankLookalikes(
  entry: LeaderboardEntry,
  speciesList: TradingSpecies[],
  records: Record<string, StyleTestRecord>,
  matchedKeyFor: (slug: string) => string | null,
  generatedAt?: string | null,
): SimilarityComparison[] {
  const results: SimilarityComparison[] = [];
  const entryAgeDays = getEntryAgeDays(entry, generatedAt);

  for (const species of speciesList) {
    const matchedKey = matchedKeyFor(species.slug);
    const matchedRecord = matchedKey ? records[matchedKey] : undefined;
    const record = matchedRecord && !matchedRecord.refused ? matchedRecord : records[species.slug];
    if (!record || record.refused) continue;

    const isMatchedWindow = Boolean(matchedRecord && !matchedRecord.refused);
    const notes: string[] = [];
    let returnDeltaPct: number | null = null;
    let tradeDelta: number | null = null;

    if (entry.exited) {
      notes.push('Leaderboard entry has exited with no exit date — time window cannot be matched.');
    } else if (!isMatchedWindow && entryAgeDays !== null) {
      const btDays =
        record.from && record.to
          ? Math.round((Date.parse(record.to) - Date.parse(record.from)) / (1000 * 60 * 60 * 24))
          : null;
      if (btDays !== null && Math.abs(btDays - entryAgeDays) > 30) {
        notes.push(
          `Window differs: entry is ~${entryAgeDays} days old vs. ${btDays}-day test. Run a matched-window test to align dates and capital.`,
        );
      }
    }

    if (entry.market.toLowerCase() === 'polymarket') {
      notes.push('Market differs: Polymarket prediction markets are not spot crypto candles.');
    } else {
      notes.push(`Exact coin is not listed on the leaderboard; style tested on ${species.habitat}.`);
    }

    if (entry.depositUsdc !== null && Math.abs(entry.depositUsdc - record.capital) > 1) {
      notes.push(
        `Capital differs: deposit $${Math.round(entry.depositUsdc).toLocaleString()} vs. test $${Math.round(record.capital).toLocaleString()}.`,
      );
    }

    if (
      typeof entry.derivedReturnPct === 'number' &&
      Number.isFinite(entry.derivedReturnPct) &&
      typeof record.netPct === 'number' &&
      Number.isFinite(record.netPct)
    ) {
      returnDeltaPct = record.netPct - entry.derivedReturnPct;
    } else {
      notes.push('Return % could not be compared because starting deposit or net return is missing.');
    }

    const entryTrades = typeof entry.totalTrades === 'number' ? entry.totalTrades : null;
    const styleTrades = typeof record.trades === 'number' ? record.trades : null;
    if (entryTrades !== null && entryTrades > 0 && styleTrades !== null) {
      tradeDelta = styleTrades - entryTrades;
    } else if (entryTrades === 0) {
      notes.push('Leaderboard reports 0 totalTrades, so trade count is excluded from resemblance.');
    }

    if (styleTrades !== null && styleTrades < 5) {
      notes.push(`Low sample: style made only ${styleTrades} trade${styleTrades === 1 ? '' : 's'}.`);
    }

    let resemblance: Resemblance = 'None';
    if (returnDeltaPct !== null) {
      const absRet = Math.abs(returnDeltaPct);
      const tradesClose = tradeDelta === null || Math.abs(tradeDelta) <= 10;
      const tradesLoose = tradeDelta === null || Math.abs(tradeDelta) <= 25;

      if (absRet <= 12 && tradesClose) {
        resemblance = 'Close';
      } else if (absRet <= 35 && tradesLoose) {
        resemblance = 'Loose';
      } else {
        resemblance = 'None';
      }
    }

    results.push({
      species,
      record,
      isMatchedWindow,
      resemblance,
      returnDeltaPct,
      tradeDelta,
      notes,
    });
  }

  const order: Record<Resemblance, number> = { Close: 0, Loose: 1, None: 2 };
  return results.sort((a, b) => {
    if (order[a.resemblance] !== order[b.resemblance]) {
      return order[a.resemblance] - order[b.resemblance];
    }
    return Math.abs(a.returnDeltaPct ?? 999) - Math.abs(b.returnDeltaPct ?? 999);
  });
}
