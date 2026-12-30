export type VerifiedSymbol = 'BTC' | 'ETH' | 'SOL' | 'DOGE';

export const VERIFIED_SYMBOLS: VerifiedSymbol[] = ['BTC', 'ETH', 'SOL', 'DOGE'];

export const MAX_EXPERIMENTS_PER_CASE = 3;
export const MIN_TRADES_FOR_CONCLUSION = 5;

/** Fixed split so experiments never peek at the most recent held-back period. */
export const TRAIN_WINDOW = {
  label: '2022–2025 (Experiment window)',
  from: '2022-01-01',
  to: '2025-12-31',
} as const;

export const HOLDBACK_WINDOW = {
  label: '2026 (Held-back period)',
  from: '2026-01-01',
  to: '2026-12-29',
} as const;

export const VERIFIED_WINDOWS = [
  { id: 'default', label: 'Full available window', from: undefined, to: undefined },
  { id: 'train', label: TRAIN_WINDOW.label, from: TRAIN_WINDOW.from, to: TRAIN_WINDOW.to },
  { id: '2025', label: 'Calendar 2025', from: '2025-01-01', to: '2025-12-31' },
  { id: '2024', label: 'Calendar 2024', from: '2024-01-01', to: '2024-12-31' },
  { id: '2023', label: 'Calendar 2023', from: '2023-01-01', to: '2023-12-31' },
] as const;

export interface RiskFinding {
  id: string;
  headline: string;
  detail: string;
  severity: string;
}

export interface GradeReason {
  id: string;
  ok: boolean;
  text: string;
  cost: number;
}

export interface GradeInfo {
  score: number | null;
  worked: string | null;
  verdict: string | null;
  reasons: GradeReason[];
}

export interface MonthSlice {
  month: string;
  pct: number;
  pnl: number;
}

export interface EquityPoint {
  day: string;
  equity: number;
}

export interface AutopsyRunResult {
  refused: boolean;
  reason?: string;
  decodeId?: string;
  decodeConfidence?: string;
  reusedDecode?: boolean;
  cachedBacktest?: boolean;
  symbol?: string | null;
  from?: string | null;
  to?: string | null;
  capital: number;
  netPct: number | null;
  netAnnualisedPct: number | null;
  grossPct: number | null;
  costDragPct: number | null;
  costPaidUsd: number | null;
  trades: number | null;
  maxDrawdownPct: number | null;
  benchmarkPct: number | null;
  worstWindowPct: number | null;
  bestWindowPct: number | null;
  grade: GradeInfo | null;
  risk: RiskFinding[];
  months: MonthSlice[];
  curve: EquityPoint[];
  runAt: string;
}

export interface AutopsyExperiment {
  id: string;
  label: string;
  whatChanged: string;
  rule: string;
  symbol: VerifiedSymbol;
  windowLabel: string;
  result: AutopsyRunResult;
}

export interface HoldbackCheck {
  experimentId: string;
  label: string;
  rule: string;
  baselineHoldback: AutopsyRunResult;
  bestHoldback: AutopsyRunResult;
  testedAt: string;
}

export interface AutopsyCase {
  id: string;
  caseNo: string;
  title: string;
  symbol: VerifiedSymbol;
  rule: string;
  baseline: AutopsyRunResult;
  baselineTrain?: AutopsyRunResult | null;
  experiments: AutopsyExperiment[];
  holdbackCheck?: HoldbackCheck | null;
  createdAt: string;
}

/** Suggests up to 3 honest single-change edits derived strictly from the baseline rule text. */
export function buildSuggestedChanges(baseRule: string): Array<{ label: string; whatChanged: string; rule: string }> {
  const clean = baseRule.trim();
  const suggestions: Array<{ label: string; whatChanged: string; rule: string }> = [];

  if (!/stop[- ]?loss/i.test(clean)) {
    suggestions.push({
      label: 'Add a 10% stop-loss',
      whatChanged: 'Added only a 10% stop-loss risk limit',
      rule: `${clean.replace(/\.?\s*$/, '.')} Stop loss at 10%.`,
    });
  }

  const rsiMatch = /under\s+(\d+).*?over\s+(\d+)/i.exec(clean);
  if (rsiMatch) {
    const buy = Number(rsiMatch[1]);
    const sell = Number(rsiMatch[2]);
    suggestions.push({
      label: `Loosen RSI thresholds (${Math.min(45, buy + 5)}/${Math.max(55, sell - 5)})`,
      whatChanged: `Changed only RSI thresholds from ${buy}/${sell} to ${Math.min(45, buy + 5)}/${Math.max(55, sell - 5)}`,
      rule: clean
        .replace(new RegExp(`under\\s+${buy}`, 'i'), `under ${Math.min(45, buy + 5)}`)
        .replace(new RegExp(`over\\s+${sell}`, 'i'), `over ${Math.max(55, sell - 5)}`),
    });
    suggestions.push({
      label: `Tighten RSI thresholds (${Math.max(15, buy - 5)}/${Math.min(85, sell + 5)})`,
      whatChanged: `Changed only RSI thresholds from ${buy}/${sell} to ${Math.max(15, buy - 5)}/${Math.min(85, sell + 5)}`,
      rule: clean
        .replace(new RegExp(`under\\s+${buy}`, 'i'), `under ${Math.max(15, buy - 5)}`)
        .replace(new RegExp(`over\\s+${sell}`, 'i'), `over ${Math.min(85, sell + 5)}`),
    });
  } else {
    suggestions.push({
      label: 'Add an 8% stop-loss',
      whatChanged: 'Added only an 8% stop-loss risk limit',
      rule: `${clean.replace(/\.?\s*$/, '.')} Stop loss at 8%.`,
    });
    suggestions.push({
      label: 'Add a 15% stop-loss',
      whatChanged: 'Added only a 15% stop-loss risk limit',
      rule: `${clean.replace(/\.?\s*$/, '.')} Stop loss at 15%.`,
    });
  }

  return suggestions.slice(0, MAX_EXPERIMENTS_PER_CASE);
}

const ARCHIVE_KEY = 'strategy_autopsy_cases_v1';
const ACTIVE_CASE_KEY = 'strategy_autopsy_active_case_id_v1';
const END_USER_KEY = 'strategy_autopsy_end_user_id';

export function getOrCreateEndUserId(): string {
  if (typeof window === 'undefined') return 'strategy_autopsy_user';
  try {
    const existing = window.localStorage.getItem(END_USER_KEY);
    if (existing && /^[A-Za-z0-9_.:-]{1,128}$/.test(existing)) return existing;
    const created = `autopsy_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    window.localStorage.setItem(END_USER_KEY, created);
    return created;
  } catch {
    return 'strategy_autopsy_user';
  }
}

export function loadCases(): AutopsyCase[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ARCHIVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as AutopsyCase[]) : [];
  } catch {
    return [];
  }
}

export function saveCases(cases: AutopsyCase[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ARCHIVE_KEY, JSON.stringify(cases));
  } catch {
    // ignore quota errors
  }
}

export function setActiveCaseId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_CASE_KEY, id);
  } catch {
    // ignore
  }
}

export function getActiveCase(): AutopsyCase | null {
  const cases = loadCases();
  if (cases.length === 0) return null;
  if (typeof window === 'undefined') return cases[0] ?? null;
  const activeId = window.localStorage.getItem(ACTIVE_CASE_KEY);
  return cases.find((c) => c.id === activeId) ?? cases[0] ?? null;
}

export function addOrUpdateCase(nextCase: AutopsyCase): void {
  const existing = loadCases().filter((c) => c.id !== nextCase.id);
  saveCases([nextCase, ...existing]);
  setActiveCaseId(nextCase.id);
}

export function fmtPct(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
}

export function fmtUsd(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  return `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
