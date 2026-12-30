export interface EquityPoint {
  day: string;
  equity: number;
}

export interface StyleTestRecord {
  refused: boolean;
  reason?: string;
  decodeId?: string;
  confidence?: string;
  reusedDecode?: boolean;
  cachedBacktest?: boolean;
  symbol?: string | null;
  capital: number;
  netPct: number | null;
  annualisedPct: number | null;
  trades: number | null;
  maxDrawdownPct: number | null;
  costDragPct: number | null;
  from?: string | null;
  to?: string | null;
  curve: EquityPoint[];
  testedAt: string;
}

export interface TradingSpecies {
  slug: string;
  plateNo: string;
  name: string;
  latinSubtitle: string;
  habitat: 'BTC' | 'ETH' | 'SOL' | 'DOGE';
  cadence: string;
  rule: string;
  defaultRule?: string;
  summary: string;
  habits: {
    pace: string;
    favoredWeather: string;
    blindSpot: string;
  };
  isCustom?: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  agentPubkey: string;
  name: string;
  market: string;
  strategy: string;
  pnlUsdc: number | null;
  depositUsdc: number | null;
  derivedReturnPct: number | null;
  totalTrades: number | null;
  settledTrades: number | null;
  alphaScore: number | null;
  exited: boolean;
  createdAt: string | null;
}

export const PRESET_SPECIES: TradingSpecies[] = [
  {
    slug: 'rsi-oversold-bounce',
    plateNo: 'No. 01',
    name: 'RSI Oversold Bounce',
    latinSubtitle: 'Reversio momentum',
    habitat: 'BTC',
    cadence: 'Once per day at close',
    rule: 'On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close.',
    summary: 'Waits for sharp sell-offs to cool off, then exits once buying enthusiasm runs hot.',
    habits: {
      pace: 'Patient — often quiet for weeks between signals.',
      favoredWeather: 'Sideways or choppy ranges that swing between extremes.',
      blindSpot: 'Can buy too early during long, grinding downtrends.',
    },
  },
  {
    slug: 'moving-average-trend',
    plateNo: 'No. 02',
    name: 'Moving-Average Trend',
    latinSubtitle: 'Sequens media',
    habitat: 'ETH',
    cadence: 'Once per day at close',
    rule: 'On the 1 day chart, buy ETH when price crosses above its 50 day moving average. Sell when price crosses below its 50 day moving average. Check once per day at close.',
    summary: 'Stays invested while price rides above its 50-day average and steps aside below it.',
    habits: {
      pace: 'Moderate — follows multi-week and multi-month swings.',
      favoredWeather: 'Sustained rallies or clear directional cycles.',
      blindSpot: 'Gets whipsawed by false crossings in flat markets.',
    },
  },
  {
    slug: 'breakout-chaser',
    plateNo: 'No. 03',
    name: 'Breakout Chaser',
    latinSubtitle: 'Ruptura alta',
    habitat: 'SOL',
    cadence: 'Once per day at close',
    rule: 'On the 1 day chart, buy SOL when price closes above its 20 day high. Sell when price closes below its 10 day low. Check once per day at close.',
    summary: 'Joins moves after price clears a recent ceiling, exiting if it slips below a shorter floor.',
    habits: {
      pace: 'Moderate — catches bursts of fresh momentum.',
      favoredWeather: 'Fast trend expansions with strong follow-through.',
      blindSpot: 'Many small losses when breakouts quickly reverse.',
    },
  },
  {
    slug: 'deep-dip-buyer',
    plateNo: 'No. 04',
    name: 'Deep Dip Buyer',
    latinSubtitle: 'Submersio profunda',
    habitat: 'SOL',
    cadence: 'Once per day at close',
    rule: 'On the 1 day chart, buy SOL when RSI(14) drops under 25. Sell when RSI(14) goes above 65, with a 10% stop-loss. Check once per day at close.',
    summary: 'Only enters on steep pullbacks and uses a 10% stop-loss to cap damage if the drop deepens.',
    habits: {
      pace: 'Sparse — waits for rare, intense selling.',
      favoredWeather: 'Sharp panic dips followed by brisk recoveries.',
      blindSpot: 'Very low trade count can make past results noisy.',
    },
  },
  {
    slug: 'tight-momentum',
    plateNo: 'No. 05',
    name: 'Tight Momentum',
    latinSubtitle: 'Celeritas brevis',
    habitat: 'BTC',
    cadence: 'Once per day at close',
    rule: 'On the 1 day chart, buy BTC when the 10 day moving average crosses above the 30 day moving average. Sell when the 10 day moving average crosses below the 30 day moving average. Check once per day at close.',
    summary: 'Compares a fast 10-day average against a slower 30-day average to shift in and out sooner.',
    habits: {
      pace: 'Active — turns over faster than a 50-day trend rule.',
      favoredWeather: 'Clean seasonal swings without constant sideways noise.',
      blindSpot: 'Extra trading fees can eat into returns during chop.',
    },
  },
  {
    slug: 'cautious-mean-reverter',
    plateNo: 'No. 06',
    name: 'Cautious Mean-Reverter',
    latinSubtitle: 'Reditus cautus',
    habitat: 'ETH',
    cadence: 'Once per day at close',
    rule: 'On the 1 day chart, buy ETH when RSI(14) is under 35. Sell when RSI(14) is over 60, with an 8% stop-loss. Check once per day at close.',
    summary: 'Looks for gentler dips and takes profits earlier, keeping an 8% stop-loss as a safety valve.',
    habits: {
      pace: 'Steady — triggers more often than extreme RSI rules.',
      favoredWeather: 'Mildly oscillating markets with frequent rebounds.',
      blindSpot: 'Leaves big rallies on the table by selling early.',
    },
  },
];

const CUSTOM_SPECIES_KEY = 'lookalike_custom_species_v1';
const RULE_OVERRIDES_KEY = 'lookalike_rule_overrides_v1';
const TEST_RECORDS_KEY = 'lookalike_test_records_v1';
const DECODE_CACHE_KEY = 'lookalike_decode_cache_v1';
const END_USER_KEY = 'lookalike_end_user_id';

export function getOrCreateEndUserId(): string {
  if (typeof window === 'undefined') return 'lookalike_user';
  try {
    const existing = window.localStorage.getItem(END_USER_KEY);
    if (existing && /^[A-Za-z0-9_.:-]{1,128}$/.test(existing)) return existing;
    const created = `lookalike_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    window.localStorage.setItem(END_USER_KEY, created);
    return created;
  } catch {
    return 'lookalike_user';
  }
}

export function loadRuleOverrides(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(RULE_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveRuleOverride(slug: string, rule: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadRuleOverrides();
    existing[slug] = rule.trim();
    window.localStorage.setItem(RULE_OVERRIDES_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota errors
  }
}

export function clearRuleOverride(slug: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadRuleOverrides();
    delete existing[slug];
    window.localStorage.setItem(RULE_OVERRIDES_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota errors
  }
}

export function loadCustomSpecies(): TradingSpecies[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_SPECIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as TradingSpecies[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomSpecies(items: TradingSpecies[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_SPECIES_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function loadAllSpecies(): TradingSpecies[] {
  const overrides = loadRuleOverrides();
  const presets = PRESET_SPECIES.map((s) => ({
    ...s,
    defaultRule: s.rule,
    rule: overrides[s.slug] ?? s.rule,
  }));
  const custom = loadCustomSpecies().map((s) => ({
    ...s,
    rule: overrides[s.slug] ?? s.rule,
  }));
  return [...presets, ...custom];
}

export function loadDecodeCache(): Record<string, { decodeId: string; confidence?: string }> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DECODE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, { decodeId: string; confidence?: string }>)
      : {};
  } catch {
    return {};
  }
}

export function saveDecodeCache(rule: string, decodeId: string, confidence?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadDecodeCache();
    existing[rule.trim()] = { decodeId, confidence };
    window.localStorage.setItem(DECODE_CACHE_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota errors
  }
}

export function loadTestRecords(): Record<string, StyleTestRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TEST_RECORDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, StyleTestRecord>) : {};
  } catch {
    return {};
  }
}

export function saveTestRecord(key: string, record: StyleTestRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadTestRecords();
    existing[key] = record;
    window.localStorage.setItem(TEST_RECORDS_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota errors
  }
}

export function makeMatchedTestKey(
  slug: string,
  capital: number,
  from?: string | null,
  to?: string | null,
): string {
  return `${slug}::${Math.round(capital)}::${from ?? 'default'}::${to ?? 'default'}`;
}

export function slugifySpecies(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || `guess-${Date.now().toString(36)}`;
}

export function formatPct(val: number | null | undefined, digits = 1): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return `${val > 0 ? '+' : ''}${val.toFixed(digits)}%`;
}

export function formatUsd(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  return `${sign}$${Math.abs(val).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}
