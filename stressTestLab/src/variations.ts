export type VariationKind = 'baseline' | 'parameter' | 'asset' | 'timeframe' | 'window';

export interface StrategyVariation {
  id: string;
  label: string;
  kind: VariationKind;
  text: string;
  symbol?: string;
  /** Inclusive ISO date (YYYY-MM-DD) passed to POST /backtest when testing window variations. */
  from?: string;
  /** Inclusive ISO date (YYYY-MM-DD) passed to POST /backtest when testing window variations. */
  to?: string;
}

export interface GenerateVariationsOptions {
  /** Maximum number of variations returned (clamped to 1..15). Default: 15. */
  max?: number;
  /** Fixed ISO date (YYYY-MM-DD) used to compute deterministic date windows. Default: today UTC. */
  anchorDate?: string;
}

const DEFAULT_MAX_VARIATIONS = 15;
const ASSETS = ['BTC', 'ETH', 'SOL'] as const;
const TIMEFRAMES = [
  { label: '1 hour', canonical: '1 hour', pattern: /\b1\s*(?:h|hr|hour)\b/i },
  { label: '4 hour', canonical: '4 hour', pattern: /\b4\s*(?:h|hr|hour)\b/i },
  { label: '1 day', canonical: '1 day', pattern: /\b(?:1\s*(?:d|day)|daily)\b/i },
  { label: '1 week', canonical: '1 week', pattern: /\b(?:1\s*(?:w|wk|week)|weekly)\b/i },
] as const;

const DATE_WINDOWS = [
  { label: 'Window: 90 days', days: 90 },
  { label: 'Window: 1 year', days: 365 },
  { label: 'Window: 2 years', days: 730 },
] as const;

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function isoDateDaysBefore(anchorIso: string, days: number): string {
  const baseMs = Date.parse(`${anchorIso}T00:00:00.000Z`);
  if (!Number.isFinite(baseMs)) {
    throw new Error(`Invalid anchorDate: "${anchorIso}". Expected YYYY-MM-DD.`);
  }
  const shifted = new Date(baseMs - days * 86_400_000);
  return shifted.toISOString().slice(0, 10);
}

function detectAsset(text: string): (typeof ASSETS)[number] | null {
  for (const asset of ASSETS) {
    if (new RegExp(`\\b${asset}\\b`, 'i').test(text)) return asset;
  }
  return null;
}

function replaceAsset(text: string, fromAsset: string, toAsset: string): string {
  return text.replace(new RegExp(`\\b${fromAsset}\\b`, 'gi'), toAsset);
}

function ensureCadence(text: string): string {
  if (/\b(?:once per day|every day|daily close|at close|each day|per week|weekly close|once per week|hourly|every hour)\b/i.test(text)) {
    return text;
  }
  return `${text} Check once per day at close.`;
}

function detectTimeframe(text: string): (typeof TIMEFRAMES)[number] | null {
  for (const tf of TIMEFRAMES) {
    if (tf.pattern.test(text)) return tf;
  }
  return null;
}

function buildParameterVariations(text: string): Array<{ label: string; text: string }> {
  const out: Array<{ label: string; text: string }> = [];

  // 1. RSI-style lower/upper threshold pair (e.g. "under 30 ... over 70" or "< 30 ... > 70")
  const pairRe = /(\b(?:under|below)\s*|<=\s*|<\s*)(\d+(?:\.\d+)?)([\s\S]*?)(\b(?:over|above)\s*|>=\s*|>\s*)(\d+(?:\.\d+)?)/i;
  const pairMatch = pairRe.exec(text);
  if (pairMatch) {
    const [full, lowPrefix, lowStr, middle, highPrefix, highStr] = pairMatch;
    const low = Number(lowStr);
    const high = Number(highStr);
    const deltas: Array<[number, number, string]> = [
      [-5, 5, 'tighter'],
      [5, -5, 'looser'],
      [-10, 10, 'extreme'],
      [10, -10, 'wider'],
    ];

    for (const [dLow, dHigh, tag] of deltas) {
      const nextLow = low + dLow;
      const nextHigh = high + dHigh;
      if (nextLow > 0 && nextHigh < 100 && nextLow < nextHigh) {
        const replaced = `${lowPrefix}${nextLow}${middle}${highPrefix}${nextHigh}`;
        out.push({
          label: `Thresholds ${nextLow}/${nextHigh} (${tag})`,
          text: text.replace(full, replaced),
        });
      }
    }
  } else {
    // 2. Fallback: tweak the first numeric parameter found in the prompt
    const numRe = /\b(\d+(?:\.\d+)?)\b/;
    const m = numRe.exec(text);
    if (m) {
      const original = Number(m[1]);
      if (original > 0) {
        for (const factor of [0.75, 1.25, 1.5]) {
          const next = Number.isInteger(original)
            ? Math.max(1, Math.round(original * factor))
            : Number((original * factor).toFixed(2));
          if (next !== original) {
            out.push({
              label: `Param ${original} → ${next}`,
              text: text.replace(numRe, String(next)),
            });
          }
        }
      }
    }
  }

  // 3. Indicator period variation (e.g. RSI(14), EMA(20), SMA(50))
  const periodRe = /\b([A-Z]{2,6})\s*\(\s*(\d+)\s*\)/;
  const periodMatch = periodRe.exec(text);
  if (periodMatch) {
    const [full, indicator, pStr] = periodMatch;
    const p = Number(pStr);
    const candidates = [Math.max(2, Math.round(p / 2)), Math.round(p * 1.5)];
    for (const nextP of candidates) {
      if (nextP !== p && nextP > 1) {
        out.push({
          label: `${indicator}(${nextP}) period`,
          text: text.replace(full, `${indicator}(${nextP})`),
        });
      }
    }
  }

  return out;
}

/**
 * Deterministically generates up to 15 unique strategy variations by changing:
 * - numeric parameters (thresholds and indicator periods)
 * - asset (BTC, ETH, SOL)
 * - chart timeframe (1 hour, 4 hour, 1 day, 1 week)
 * - backtest date window (from / to — documented on POST /backtest)
 */
export function generateVariations(
  baseText: string,
  options: GenerateVariationsOptions = {},
): StrategyVariation[] {
  const trimmed = baseText.trim();
  if (!trimmed) return [];

  const max = Math.min(Math.max(1, Math.floor(options.max ?? DEFAULT_MAX_VARIATIONS)), DEFAULT_MAX_VARIATIONS);
  const anchorDate = options.anchorDate ?? new Date().toISOString().slice(0, 10);

  const candidates: Array<Omit<StrategyVariation, 'id'>> = [];
  const baseAsset = detectAsset(trimmed);
  const baseTimeframe = detectTimeframe(trimmed);

  // 1. Baseline
  candidates.push({
    label: 'Baseline',
    kind: 'baseline',
    text: trimmed,
    ...(baseAsset ? { symbol: baseAsset } : {}),
  });

  // 2. Numeric parameter variations
  for (const pv of buildParameterVariations(trimmed)) {
    candidates.push({
      label: pv.label,
      kind: 'parameter',
      text: ensureCadence(pv.text),
      ...(baseAsset ? { symbol: baseAsset } : {}),
    });
  }

  // 3. Asset variations (BTC, ETH, SOL)
  for (const asset of ASSETS) {
    if (baseAsset === asset) continue;
    const nextText = baseAsset
      ? replaceAsset(trimmed, baseAsset, asset)
      : `${trimmed} (asset: ${asset})`;
    candidates.push({
      label: `Asset: ${asset}`,
      kind: 'asset',
      text: ensureCadence(nextText),
      symbol: asset,
    });
  }

  // 4. Timeframe variations
  for (const tf of TIMEFRAMES) {
    if (baseTimeframe?.canonical === tf.canonical) continue;
    const nextText = baseTimeframe
      ? trimmed.replace(baseTimeframe.pattern, tf.canonical)
      : `On the ${tf.canonical} chart, ${trimmed}`;
    candidates.push({
      label: `Timeframe: ${tf.label}`,
      kind: 'timeframe',
      text: nextText,
      ...(baseAsset ? { symbol: baseAsset } : {}),
    });
  }

  // 5. Date window variations (POST /backtest documents optional `from` and `to`)
  for (const w of DATE_WINDOWS) {
    candidates.push({
      label: w.label,
      kind: 'window',
      text: trimmed,
      ...(baseAsset ? { symbol: baseAsset } : {}),
      from: isoDateDaysBefore(anchorDate, w.days),
      to: anchorDate,
    });
  }

  // Deduplicate and cap at `max`
  const seen = new Set<string>();
  const result: StrategyVariation[] = [];
  for (const item of candidates) {
    const key = `${item.text}|${item.symbol ?? ''}|${item.from ?? ''}|${item.to ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      id: `var-${String(result.length + 1).padStart(2, '0')}-${slugify(item.label)}`,
      ...item,
    });
    if (result.length >= max) break;
  }

  return result;
}
