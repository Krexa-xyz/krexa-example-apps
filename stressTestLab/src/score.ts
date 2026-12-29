import type { StrategyVariation } from './variations.js';

export type VariationStatus = 'completed' | 'refused' | 'error';

export interface VariationRunResult {
  variation: StrategyVariation;
  status: VariationStatus;
  decodeId?: string;
  confidence?: string;
  netPct: number | null;
  annualisedPct: number | null;
  days: number | null;
  trades: number | null;
  refusalReason: string | null;
  error: string | null;
}

export type StressTestLabel = 'Holds up' | 'Mixed' | 'Fragile';

export interface StressTestScore {
  /** Number of completed, non-refused, non-errored variations included in scoring. */
  tested: number;
  /** Number of variations excluded because isRefused() returned true. */
  refused: number;
  /** Number of variations excluded due to decode/backtest/budget errors. */
  errors: number;
  profitableCount: number;
  percentProfitable: number;
  median: number | null;
  worst: number | null;
  best: number | null;
  label: StressTestLabel;
  /** Present when fewer than 8 variations completed successfully. */
  weakWarning: string | null;
}

export const MIN_STRONG_SAMPLE = 8;

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function computeMedian(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return round2(sorted[mid]!);
  }
  return round2((sorted[mid - 1]! + sorted[mid]!) / 2);
}

/**
 * Scores completed variation results, excluding refused and errored runs.
 * Labels:
 * - "Holds up": 70%+ profitable
 * - "Mixed": 40% to <70% profitable
 * - "Fragile": below 40% profitable (or 0 completed)
 */
export function scoreVariations(results: VariationRunResult[]): StressTestScore {
  let refused = 0;
  let errors = 0;
  const returns: number[] = [];

  for (const r of results) {
    if (r.status === 'refused') {
      refused++;
      continue;
    }
    if (r.status === 'error') {
      errors++;
      continue;
    }
    if (typeof r.netPct === 'number' && Number.isFinite(r.netPct)) {
      returns.push(r.netPct);
    } else {
      errors++;
    }
  }

  const tested = returns.length;
  const sorted = [...returns].sort((a, b) => a - b);
  const profitableCount = returns.filter((v) => v > 0).length;
  const percentProfitable = tested === 0 ? 0 : round2((profitableCount / tested) * 100);

  const label: StressTestLabel =
    tested === 0
      ? 'Fragile'
      : percentProfitable >= 70
        ? 'Holds up'
        : percentProfitable >= 40
          ? 'Mixed'
          : 'Fragile';

  const weakWarning =
    tested < MIN_STRONG_SAMPLE
      ? `Weak result: only ${tested} variation${tested === 1 ? '' : 's'} completed (fewer than ${MIN_STRONG_SAMPLE}).`
      : null;

  return {
    tested,
    refused,
    errors,
    profitableCount,
    percentProfitable,
    median: computeMedian(sorted),
    worst: tested === 0 ? null : round2(sorted[0]!),
    best: tested === 0 ? null : round2(sorted[sorted.length - 1]!),
    label,
    weakWarning,
  };
}
