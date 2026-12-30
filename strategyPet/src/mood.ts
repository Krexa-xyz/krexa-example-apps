export type PetMood = 'thriving' | 'content' | 'resting' | 'worried';
export type PetSpecies = 'sprout' | 'pebble' | 'cloud';

export const MAX_ACTIVE_PETS = 5;

export const MOOD_THRESHOLDS = {
  thrivingMinPct: 2.0,
  worriedMaxPct: -2.0,
} as const;

export const MOOD_LABELS: Record<PetMood, { label: string; badge: string; explanation: string }> = {
  thriving: {
    label: 'Thriving',
    badge: '≥ +2.0%',
    explanation: 'Your paper agent is up at least 2% from its starting pretend money after real checks.',
  },
  content: {
    label: 'Content',
    badge: '-2.0% to +2.0%',
    explanation: 'Your paper agent has traded and is staying close to its starting pretend money.',
  },
  resting: {
    label: 'Resting',
    badge: 'Idle / Paused / Stopped',
    explanation: 'Either the pet is new with 0 trades yet, or it is paused or stopped — no made-up mood.',
  },
  worried: {
    label: 'Worried',
    badge: '< -2.0%',
    explanation: 'Down more than 2% from starting pretend money. Losses never kill or shame your pet — it is simply honest weather.',
  },
};

export function computeProfitPct(totalUsd: number | null, startUsd: number | null): number {
  const start = typeof startUsd === 'number' && Number.isFinite(startUsd) && startUsd > 0 ? startUsd : 1000;
  const total = typeof totalUsd === 'number' && Number.isFinite(totalUsd) ? totalUsd : start;
  return Number((((total - start) / start) * 100).toFixed(2));
}

/**
 * Pure, honest mood mapping strictly from real paper-agent status, trades, and % change.
 * A new/idle agent (trades === 0) or a paused/stopped agent ALWAYS shows 'resting'.
 */
export function computePetMood(input: {
  status: string;
  trades: number;
  profitPct: number;
}): PetMood {
  const status = input.status.toLowerCase();
  if (status === 'paused' || status === 'stopped') return 'resting';
  if (!Number.isFinite(input.trades) || input.trades <= 0) return 'resting';
  if (input.profitPct >= MOOD_THRESHOLDS.thrivingMinPct) return 'thriving';
  if (input.profitPct < MOOD_THRESHOLDS.worriedMaxPct) return 'worried';
  return 'content';
}

export function fmtPct(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '0.0%';
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
}

export function fmtUsd(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '$—';
  const sign = v < 0 ? '-' : '';
  return `${sign}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
