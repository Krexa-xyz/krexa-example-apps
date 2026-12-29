import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  KrexaClient,
  assertTestKeyOnly,
  formatKrexaError,
  isRefused,
  type BudgetSnapshot,
} from '../shared/krexa.js';
import {
  scoreVariations,
  type StressTestScore,
  type VariationRunResult,
} from './score.js';
import { generateVariations, type StrategyVariation } from './variations.js';

export const PRETEND_CAPITAL_USD = 1000;
export const DEFAULT_CONCURRENCY = 2;
const DEFAULT_END_USER_ID = 'stress_test_lab';
const DEFAULT_OUTPUT_DIR = 'results';

export interface StressTestReport {
  baseText: string;
  anchorDate: string;
  capital: number;
  concurrency: number;
  generatedAt: string;
  score: StressTestScore;
  budget: BudgetSnapshot;
  results: VariationRunResult[];
}

export interface StressTestProgress {
  completed: number;
  total: number;
  result: VariationRunResult;
}

export interface RunStressTestOptions {
  baseText: string;
  /** Must start with kxp_test_. Defaults to process.env.KREXA_KEY. */
  apiKey?: string;
  /** Existing client instance (useful for testing). */
  client?: KrexaClient;
  /** Max variations to generate (1..15). Default: 15. */
  maxVariations?: number;
  /** Concurrent decode+backtest workers. Default: 2. */
  concurrency?: number;
  /** Pretend capital in USD. Default: 1000. */
  capital?: number;
  /** End-user ID header. Default: "stress_test_lab". */
  endUserId?: string;
  /** Fixed YYYY-MM-DD anchor for deterministic window variations. */
  anchorDate?: string;
  /** Output directory for JSON report. Default: "results". */
  outputDir?: string;
  /** Write report JSON to disk. Default: true. */
  persist?: boolean;
  /** Optional progress callback fired as each variation completes. */
  onProgress?: (event: StressTestProgress) => void;
}

export interface RunStressTestOutput {
  report: StressTestReport;
  outputPath: string | null;
}

function extractNet(net: unknown): {
  netPct: number | null;
  annualisedPct: number | null;
  days: number | null;
} {
  if (typeof net === 'number' && Number.isFinite(net)) {
    return { netPct: net, annualisedPct: null, days: null };
  }
  if (net && typeof net === 'object') {
    const obj = net as Record<string, unknown>;
    return {
      netPct: typeof obj.pct === 'number' && Number.isFinite(obj.pct) ? obj.pct : null,
      annualisedPct:
        typeof obj.annualisedPct === 'number' && Number.isFinite(obj.annualisedPct)
          ? obj.annualisedPct
          : null,
      days: typeof obj.days === 'number' && Number.isFinite(obj.days) ? obj.days : null,
    };
  }
  return { netPct: null, annualisedPct: null, days: null };
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const workerCount = Math.min(Math.max(1, Math.floor(concurrency)), items.length);
  const runners = Array.from({ length: workerCount }, async () => {
    for (;;) {
      const idx = nextIndex++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx]!, idx);
    }
  });

  await Promise.all(runners);
  return results;
}

async function runSingleVariation(
  client: KrexaClient,
  endUserId: string,
  capital: number,
  apiKey: string,
  variation: StrategyVariation,
): Promise<VariationRunResult> {
  try {
    const decoded = await client.decode(endUserId, { text: variation.text });
    const backtest = await client.backtest(endUserId, {
      decodeId: decoded.id,
      capital,
      assumeStandard: true,
      ...(variation.symbol ? { symbol: variation.symbol } : {}),
      ...(variation.from ? { from: variation.from } : {}),
      ...(variation.to ? { to: variation.to } : {}),
    });

    if (isRefused(backtest)) {
      return {
        variation,
        status: 'refused',
        decodeId: decoded.id,
        confidence: decoded.confidence,
        netPct: null,
        annualisedPct: null,
        days: null,
        trades: null,
        refusalReason: backtest.reason,
        error: null,
      };
    }

    const { netPct, annualisedPct, days } = extractNet(backtest.net);
    return {
      variation,
      status: 'completed',
      decodeId: decoded.id,
      confidence: decoded.confidence,
      netPct,
      annualisedPct,
      days,
      trades:
        typeof backtest.trades === 'number' && Number.isFinite(backtest.trades)
          ? backtest.trades
          : null,
      refusalReason: null,
      error: null,
    };
  } catch (err) {
    return {
      variation,
      status: 'error',
      netPct: null,
      annualisedPct: null,
      days: null,
      trades: null,
      refusalReason: null,
      error: formatKrexaError(err, apiKey),
    };
  }
}

export async function runStressTest(options: RunStressTestOptions): Promise<RunStressTestOutput> {
  const apiKey = assertTestKeyOnly(options.apiKey ?? process.env.KREXA_KEY);
  const capital = options.capital ?? PRETEND_CAPITAL_USD;
  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
  const endUserId = options.endUserId ?? DEFAULT_END_USER_ID;
  const anchorDate = options.anchorDate ?? new Date().toISOString().slice(0, 10);
  const outputDir = options.outputDir ?? DEFAULT_OUTPUT_DIR;
  const client = options.client ?? new KrexaClient({ apiKey, timeoutMs: 90_000 });

  const variations = generateVariations(options.baseText, {
    max: options.maxVariations,
    anchorDate,
  });

  let completed = 0;
  const results = await mapWithConcurrency(variations, concurrency, async (variation) => {
    const result = await runSingleVariation(client, endUserId, capital, apiKey, variation);
    completed++;
    options.onProgress?.({ completed, total: variations.length, result });
    return result;
  });

  const score = scoreVariations(results);
  const report: StressTestReport = {
    baseText: options.baseText.trim(),
    anchorDate,
    capital,
    concurrency,
    generatedAt: new Date().toISOString(),
    score,
    budget: client.getBudgetSnapshot(),
    results,
  };

  let outputPath: string | null = null;
  if (options.persist !== false) {
    await mkdir(outputDir, { recursive: true });
    outputPath = path.join(outputDir, `stress-test-${anchorDate}.json`);
    await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }

  return { report, outputPath };
}

async function main(): Promise<void> {
  const baseText = process.argv[2];
  if (!baseText) {
    console.error('Usage: KREXA_KEY=kxp_test_... node dist/src/run.js "<strategy idea>"');
    process.exitCode = 1;
    return;
  }

  const { report, outputPath } = await runStressTest({ baseText });
  console.log(
    `Label: ${report.score.label} (${report.score.percentProfitable}% profitable, ${report.score.tested} tested, ${report.score.refused} refused)`,
  );
  if (report.score.weakWarning) console.warn(report.score.weakWarning);
  if (outputPath) console.log(`Saved report to ${outputPath}`);
}

const isCliEntry =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCliEntry) {
  main().catch((err) => {
    console.error(formatKrexaError(err, process.env.KREXA_KEY));
    process.exitCode = 1;
  });
}
