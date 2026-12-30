export type VerifiedSymbol = 'BTC' | 'ETH' | 'SOL' | 'DOGE';
export type GeneKey = 'entry' | 'exit' | 'filter' | 'risk';
export type GeneParent = 'A' | 'B' | 'custom';

export const VERIFIED_SYMBOLS: VerifiedSymbol[] = ['BTC', 'ETH', 'SOL', 'DOGE'];
export const CAPITAL_OPTIONS = [1000, 5000, 10000] as const;

export const TRAIN_WINDOW = {
  label: '2022–2025 (Breeding window)',
  from: '2022-01-01',
  to: '2025-12-31',
} as const;

export const EXAM_WINDOW = {
  label: '2026 (Held-back Final Exam)',
  from: '2026-01-01',
  to: '2026-12-29',
} as const;

export const MIN_TRADES_FOR_PASS = 5;

export interface Genes {
  entry: string;
  exit: string;
  filter: string;
  risk: string;
}

export interface BreedingTestResult {
  refused: boolean;
  reason?: string;
  decodeId?: string;
  decodeConfidence?: string;
  reusedDecode?: boolean;
  cachedBacktest?: boolean;
  symbol?: string | null;
  ruleKind?: string | null;
  from?: string | null;
  to?: string | null;
  capital: number;
  netPct: number | null;
  grossPct: number | null;
  costDragPct: number | null;
  trades: number | null;
  maxDrawdownPct: number | null;
  benchmarkPct: number | null;
  curve: Array<{ day: string; equity: number }>;
  testedAt: string;
}

export interface SpecimenNode {
  id: string;
  code: string;
  name: string;
  generation: number;
  parentAId: string | null;
  parentBId: string | null;
  symbol: VerifiedSymbol;
  genes: Genes;
  geneSources: Record<GeneKey, GeneParent>;
  ruleText: string;
  result?: BreedingTestResult;
  examResult?: BreedingTestResult;
  createdAt: string;
}

export interface GeneValidationResult {
  valid: boolean;
  missing: string[];
  conflicts: string[];
}

function extractTimeframes(text: string): Set<string> {
  const found = new Set<string>();
  const lower = text.toLowerCase();
  if (/\b(1\s*m|1\s*min|1\s*minute)\b/.test(lower)) found.add('1m');
  if (/\b(5\s*m|5\s*min|5\s*minute)\b/.test(lower)) found.add('5m');
  if (/\b(15\s*m|15\s*min|15\s*minute)\b/.test(lower)) found.add('15m');
  if (/\b(1\s*h|1\s*hour|hourly)\b/.test(lower)) found.add('1h');
  if (/\b(4\s*h|4\s*hour)\b/.test(lower)) found.add('4h');
  if (/\b(1\s*d|1\s*day|daily|once per day)\b/.test(lower)) found.add('1d');
  if (/\b(1\s*w|1\s*week|weekly)\b/.test(lower)) found.add('1w');
  return found;
}

function extractRsiThreshold(text: string): { op: 'under' | 'over'; value: number } | null {
  const lower = text.toLowerCase();
  if (!/\brsi\b/.test(lower)) return null;
  const under = lower.match(/(?:under|below|<|<=|less than)\s*(\d+(?:\.\d+)?)/);
  if (under) return { op: 'under', value: Number(under[1]) };
  const over = lower.match(/(?:over|above|>|>=|greater than)\s*(\d+(?:\.\d+)?)/);
  if (over) return { op: 'over', value: Number(over[1]) };
  return null;
}

export function validateGenes(genes: Genes): GeneValidationResult {
  const missing: string[] = [];
  const conflicts: string[] = [];

  const entry = genes.entry.trim();
  const exit = genes.exit.trim();
  const filter = genes.filter.trim();
  const risk = genes.risk.trim();

  if (!entry) missing.push('Entry rule is missing. Add when to buy.');
  if (!exit) missing.push('Exit rule is missing. Add when to sell.');
  if (!filter) missing.push('Filter / timing rule is missing (e.g., "Check once per day at close").');

  if (entry && exit) {
    if (entry.toLowerCase().replace(/\.$/, '') === exit.toLowerCase().replace(/\.$/, '')) {
      conflicts.push('Entry and exit rules are identical.');
    }
    if (/\bsell\b/i.test(entry) && !/\bbuy\b/i.test(entry)) {
      conflicts.push('Entry part says "sell" instead of "buy".');
    }
    if (/\bbuy\b/i.test(exit) && !/\bsell\b/i.test(exit)) {
      conflicts.push('Exit part says "buy" instead of "sell".');
    }

    const entryRsi = extractRsiThreshold(entry);
    const exitRsi = extractRsiThreshold(exit);
    if (entryRsi && exitRsi) {
      if (entryRsi.op === exitRsi.op) {
        conflicts.push(
          `Conflicting RSI thresholds: entry and exit are both "${entryRsi.op}" (${entryRsi.value} and ${exitRsi.value}).`
        );
      } else if (entryRsi.op === 'under' && exitRsi.op === 'over' && entryRsi.value >= exitRsi.value) {
        conflicts.push(
          `Conflicting RSI thresholds: buy under ${entryRsi.value} overlaps sell over ${exitRsi.value}.`
        );
      } else if (entryRsi.op === 'over' && exitRsi.op === 'under' && exitRsi.value >= entryRsi.value) {
        conflicts.push(
          `Conflicting RSI thresholds: buy over ${entryRsi.value} overlaps sell under ${exitRsi.value}.`
        );
      }
    }
  }

  const tfEntry = extractTimeframes(entry);
  const tfExit = extractTimeframes(exit);
  const tfFilter = extractTimeframes(filter);
  const allTfs = new Set([...tfEntry, ...tfExit, ...tfFilter]);
  if (allTfs.size > 1) {
    conflicts.push(
      `Conflicting timeframes across parts: ${Array.from(allTfs).join(' vs ')}. Use one consistent timeframe.`
    );
  }

  if (risk) {
    const pctMatch = risk.match(/(-?\d+(?:\.\d+)?)\s*%/);
    if (pctMatch) {
      const pct = Number(pctMatch[1]);
      if (pct <= 0 || pct >= 100) {
        conflicts.push(`Invalid risk / stop-loss percentage (${pct}%). Use a value between 1% and 99%.`);
      }
    }
  }

  return {
    valid: missing.length === 0 && conflicts.length === 0,
    missing,
    conflicts,
  };
}

export function getTreeExamSpecimen(items: SpecimenNode[]): SpecimenNode | null {
  return items.find((s) => Boolean(s.examResult)) ?? null;
}

export function composeRuleFromGenes(symbol: VerifiedSymbol, genes: Genes): string {
  const parts = [
    genes.entry.replace(/\{SYMBOL\}/g, symbol).trim().replace(/\.$/, ''),
    genes.exit.replace(/\{SYMBOL\}/g, symbol).trim().replace(/\.$/, ''),
    genes.risk.trim() ? genes.risk.trim().replace(/\.$/, '') : '',
    genes.filter.trim().replace(/\.$/, ''),
  ].filter(Boolean);
  return `${parts.join('. ')}.`;
}

export const STARTER_PARENTS: SpecimenNode[] = [
  {
    id: 'gen0-rsi-bounce',
    code: 'G0-A',
    name: 'RSI Dip Catcher',
    generation: 0,
    parentAId: null,
    parentBId: null,
    symbol: 'SOL',
    genes: {
      entry: 'On the 1 day chart, buy {SYMBOL} when RSI(14) is under 35',
      exit: 'Sell when RSI(14) is over 65',
      filter: 'Check once per day at close',
      risk: '',
    },
    geneSources: { entry: 'A', exit: 'A', filter: 'A', risk: 'A' },
    ruleText:
      'On the 1 day chart, buy SOL when RSI(14) is under 35. Sell when RSI(14) is over 65. Check once per day at close.',
    createdAt: '2026-12-30T00:00:00.000Z',
  },
  {
    id: 'gen0-ma50-trend',
    code: 'G0-B',
    name: '50-Day Trend Rider',
    generation: 0,
    parentAId: null,
    parentBId: null,
    symbol: 'SOL',
    genes: {
      entry: 'On the 1 day chart, buy {SYMBOL} when price crosses above its 50 day moving average',
      exit: 'Sell when price crosses below its 50 day moving average',
      filter: 'Check once per day at close',
      risk: 'Stop loss at 10%',
    },
    geneSources: { entry: 'B', exit: 'B', filter: 'B', risk: 'B' },
    ruleText:
      'On the 1 day chart, buy SOL when price crosses above its 50 day moving average. Sell when price crosses below its 50 day moving average. Stop loss at 10%. Check once per day at close.',
    createdAt: '2026-12-30T00:01:00.000Z',
  },
  {
    id: 'gen0-ma10-30',
    code: 'G0-C',
    name: '10/30 Crossover',
    generation: 0,
    parentAId: null,
    parentBId: null,
    symbol: 'SOL',
    genes: {
      entry: 'On the 1 day chart, buy {SYMBOL} when the 10 day moving average crosses above the 30 day moving average',
      exit: 'Sell when the 10 day moving average crosses below the 30 day moving average',
      filter: 'Check once per day at close',
      risk: 'Stop loss at 12%',
    },
    geneSources: { entry: 'A', exit: 'A', filter: 'A', risk: 'A' },
    ruleText:
      'On the 1 day chart, buy SOL when the 10 day moving average crosses above the 30 day moving average. Sell when the 10 day moving average crosses below the 30 day moving average. Stop loss at 12%. Check once per day at close.',
    createdAt: '2026-12-30T00:02:00.000Z',
  },
  {
    id: 'gen0-rsi-cautious',
    code: 'G0-D',
    name: 'Deep RSI + Stop',
    generation: 0,
    parentAId: null,
    parentBId: null,
    symbol: 'SOL',
    genes: {
      entry: 'On the 1 day chart, buy {SYMBOL} when RSI(14) is under 30',
      exit: 'Sell when RSI(14) is over 70',
      filter: 'Check once per day at close',
      risk: 'Stop loss at 8%',
    },
    geneSources: { entry: 'B', exit: 'B', filter: 'B', risk: 'B' },
    ruleText:
      'On the 1 day chart, buy SOL when RSI(14) is under 30. Sell when RSI(14) is over 70. Stop loss at 8%. Check once per day at close.',
    createdAt: '2026-12-30T00:03:00.000Z',
  },
];

const SPECIMENS_KEY = 'strategy_breeding_specimens_v1';
const PAIR_KEY = 'strategy_breeding_pair_v1';
const LAST_CHILD_KEY = 'strategy_breeding_last_child_v1';
const END_USER_KEY = 'strategy_breeding_end_user_id';

export function getOrCreateEndUserId(): string {
  if (typeof window === 'undefined') return 'breeding_lab_user';
  try {
    const existing = window.localStorage.getItem(END_USER_KEY);
    if (existing && /^[A-Za-z0-9_.:-]{1,128}$/.test(existing)) return existing;
    const created = `breed_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    window.localStorage.setItem(END_USER_KEY, created);
    return created;
  } catch {
    return 'breeding_lab_user';
  }
}

export function loadSpecimens(): SpecimenNode[] {
  if (typeof window === 'undefined') return STARTER_PARENTS;
  try {
    const raw = window.localStorage.getItem(SPECIMENS_KEY);
    if (!raw) return STARTER_PARENTS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return STARTER_PARENTS;
    return parsed as SpecimenNode[];
  } catch {
    return STARTER_PARENTS;
  }
}

export function saveSpecimens(items: SpecimenNode[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SPECIMENS_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

export function loadSelectedPair(): {
  parentAId: string;
  parentBId: string;
  symbol: VerifiedSymbol;
  capital: number;
} {
  const defaults = {
    parentAId: STARTER_PARENTS[0]!.id,
    parentBId: STARTER_PARENTS[1]!.id,
    symbol: 'SOL' as VerifiedSymbol,
    capital: 1000,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(PAIR_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<typeof defaults>) };
  } catch {
    return defaults;
  }
}

export function saveSelectedPair(pair: {
  parentAId: string;
  parentBId: string;
  symbol: VerifiedSymbol;
  capital: number;
}): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PAIR_KEY, JSON.stringify(pair));
  } catch {
    // ignore
  }
}

export function saveLastChildId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_CHILD_KEY, id);
  } catch {
    // ignore
  }
}

export function loadLastChildId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(LAST_CHILD_KEY);
  } catch {
    return null;
  }
}

export function fmtPct(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
}
