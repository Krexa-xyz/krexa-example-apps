import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  KrexaClient,
  KrexaPartnerError,
  isRefused,
  maskApiKey,
  type ResearchGetResponse,
} from '../shared/krexa.js';

export const PRETEND_CAPITAL_USD = 1000;
const DEFAULT_POLL_INTERVAL_MS = 3_000;
const DEFAULT_TIMEOUT_MS = 5 * 60_000;
const DEFAULT_MAX_POLLS = 40;
const DEFAULT_OUTPUT_DIR = 'digests';
const DEFAULT_END_USER_ID = 'research_digest';

export interface DigestRule {
  description: string;
  return: number | null;
  trades: number | null;
  refused: boolean;
  refusalReason: string | null;
  decodeId?: string;
  error?: string;
}

export interface DigestOutput {
  topic: string;
  summary: string;
  rules: DigestRule[];
  researchId: string;
  venue: string;
  date: string;
}

export interface RunDigestOptions {
  topic: string;
  venue: string;
  endUserId?: string;
  /** Must start with kxp_test_. Defaults to process.env.KREXA_KEY. */
  apiKey?: string;
  /** Existing client instance (useful for testing). */
  client?: KrexaClient;
  /** Optional deterministic idempotency key for POST /research. */
  idempotencyKey?: string;
  /** Delay between GET /research/:id polls in ms. Default: 3_000. */
  pollIntervalMs?: number;
  /** Overall polling timeout in ms. Default: 300_000 (5 min). */
  timeoutMs?: number;
  /** Maximum number of GET /research/:id polls. Default: 40. */
  maxPolls?: number;
  /** Output directory for YYYY-MM-DD.json. Default: "digests". */
  outputDir?: string;
  /** Write digests/YYYY-MM-DD.json to disk. Default: true. Set false on read-only serverless runtimes. */
  persist?: boolean;
  /** Override date string (YYYY-MM-DD). Defaults to today's UTC date. */
  date?: string;
  /** Injectable sleep for testing. */
  sleep?: (ms: number) => Promise<void>;
  /**
   * Optional overrides because GET /research/:id's exact response schema is
   * not specified in the public Krexa docs or @krexa-xyz/sdk@0.1.0.
   */
  isResearchDone?: (res: ResearchGetResponse) => boolean;
  isResearchFailed?: (res: ResearchGetResponse) => string | null;
  extractSummary?: (res: ResearchGetResponse, topic: string) => string;
  extractRules?: (res: ResearchGetResponse) => string[];
}

export interface RunDigestResult {
  digest: DigestOutput;
  outputPath: string;
}

const IN_PROGRESS_STATUSES = new Set(['pending', 'queued', 'running', 'in_progress', 'processing']);
const FAILED_STATUSES = new Set(['failed', 'error', 'cancelled', 'canceled']);

/**
 * Formats any Krexa Partner API error using every error code documented at
 * https://krexa.xyz/docs/partner/endpoints, never exposing the raw API key.
 */
export function formatKrexaError(err: unknown, apiKey?: string): string {
  const redact = (msg: string): string =>
    apiKey ? msg.split(apiKey).join(maskApiKey(apiKey)) : msg;

  if (err instanceof KrexaPartnerError) {
    const reqSuffix = err.requestId ? ` (requestId: ${err.requestId})` : '';
    const detail = err.message ? ` — ${redact(err.message)}` : '';

    switch (err.code) {
      case 'invalid_request':
        return `[400 invalid_request] Fix the request body or headers${detail}${reqSuffix}`;
      case 'invalid_key':
        return `[401 invalid_key] Check KREXA_KEY — the key may be invalid or revoked${detail}${reqSuffix}`;
      case 'invalid_token':
        return `[401 invalid_token] The OAuth user token is expired or not for this org${detail}${reqSuffix}`;
      case 'scope_not_allowed':
        return `[403 scope_not_allowed] The API key does not have the required scope; create a new key${detail}${reqSuffix}`;
      case 'not_found':
        return `[404 not_found] The requested resource ID does not exist for this end user${detail}${reqSuffix}`;
      case 'already_running':
        return `[409 already_running] A job is already running for this request; wait for it to finish${detail}${reqSuffix}`;
      case 'idempotency_mismatch':
        return `[422 idempotency_mismatch] Same Idempotency-Key reused with a different body; use a new key${detail}${reqSuffix}`;
      case 'rate_limited': {
        const waitSec =
          err.retryAfterMs !== undefined ? ` Wait ${Math.ceil(err.retryAfterMs / 1000)}s before retrying.` : ' Wait Retry-After seconds before retrying.';
        return `[429 rate_limited]${waitSec}${detail}${reqSuffix}`;
      }
      case 'daily_limit':
        return `[429 daily_limit] Daily quota reached; wait until 00:00 UTC.${detail}${reqSuffix}`;
      case 'timeout':
        return `[timeout] Request timed out${detail}${reqSuffix}`;
      case 'network':
        return `[network] Network error while contacting Krexa${detail}${reqSuffix}`;
      case 'bad_response':
        return `[bad_response] Krexa returned invalid JSON${detail}${reqSuffix}`;
      default:
        if (err.status >= 500 || err.code === 'internal') {
          return `[${err.status || 500} internal] Krexa server error; retry with backoff and send requestId to support${detail}${reqSuffix}`;
        }
        return `[${err.status} ${err.code}] Unexpected API error${detail}${reqSuffix}`;
    }
  }

  return redact(err instanceof Error ? err.message : String(err));
}

export function assertTestKeyOnly(apiKey: string | undefined): string {
  if (!apiKey) {
    throw new Error('KREXA_KEY is missing. Set a kxp_test_... key in your environment.');
  }
  if (!apiKey.startsWith('kxp_test_')) {
    throw new Error(
      'Refusing to run src/digest.ts without a test key: KREXA_KEY must start with kxp_test_.',
    );
  }
  return apiKey;
}

function defaultIsResearchDone(res: ResearchGetResponse): boolean {
  const status = typeof res.status === 'string' ? res.status.toLowerCase() : undefined;
  if (!status) {
    // If the response omits status entirely, treat presence of result/summary/rules as done.
    return res.result !== undefined || res.summary !== undefined || res.rules !== undefined;
  }
  return !IN_PROGRESS_STATUSES.has(status);
}

function defaultIsResearchFailed(res: ResearchGetResponse): string | null {
  const status = typeof res.status === 'string' ? res.status.toLowerCase() : undefined;
  if (status && FAILED_STATUSES.has(status)) {
    const errObj = res.error as { message?: unknown } | string | undefined;
    if (typeof errObj === 'string') return errObj;
    if (errObj && typeof errObj.message === 'string') return errObj.message;
    return `research run ended with status "${status}"`;
  }
  return null;
}

function trimToSentences(text: string, maxSentences = 3): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  const sentences = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [normalized];
  return sentences.slice(0, maxSentences).map((s) => s.trim()).join(' ');
}

function defaultExtractSummary(res: ResearchGetResponse, topic: string): string {
  const nested =
    res.result && typeof res.result === 'object' && !Array.isArray(res.result)
      ? (res.result as Record<string, unknown>)
      : undefined;

  const candidates = [
    res.summary,
    nested?.summary,
    nested?.text,
    typeof res.result === 'string' ? res.result : undefined,
    res.message,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) {
      return trimToSentences(c, 3);
    }
  }
  return `Research completed for "${topic}". No summary field was present in the API response.`;
}

function extractRuleText(item: unknown): string | null {
  if (typeof item === 'string') {
    const s = item.trim();
    return s.length > 0 ? s : null;
  }
  if (item && typeof item === 'object') {
    const obj = item as Record<string, unknown>;
    for (const key of ['description', 'rule', 'text', 'strategy', 'prompt', 'idea']) {
      const val = obj[key];
      if (typeof val === 'string' && val.trim().length > 0) return val.trim();
    }
  }
  return null;
}

function defaultExtractRules(res: ResearchGetResponse): string[] {
  const nested =
    res.result && typeof res.result === 'object' && !Array.isArray(res.result)
      ? (res.result as Record<string, unknown>)
      : undefined;

  const rawLists = [res.rules, res.strategies, nested?.rules, nested?.strategies];
  for (const list of rawLists) {
    if (Array.isArray(list)) {
      const rules = list.map(extractRuleText).filter((r): r is string => r !== null);
      if (rules.length > 0) return rules;
    }
  }
  return [];
}

function extractReturnPct(net: unknown): number | null {
  if (typeof net === 'number' && Number.isFinite(net)) return net;
  if (net && typeof net === 'object') {
    const pct = (net as Record<string, unknown>).pct;
    if (typeof pct === 'number' && Number.isFinite(pct)) return pct;
  }
  return null;
}

function toNumberOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export async function runDigest(options: RunDigestOptions): Promise<RunDigestResult> {
  const apiKey = assertTestKeyOnly(options.apiKey ?? process.env.KREXA_KEY);
  const endUserId = options.endUserId ?? DEFAULT_END_USER_ID;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
  const outputDir = options.outputDir ?? DEFAULT_OUTPUT_DIR;
  const date = options.date ?? new Date().toISOString().slice(0, 10);
  const sleep = options.sleep ?? defaultSleep;

  const isDone = options.isResearchDone ?? defaultIsResearchDone;
  const isFailed = options.isResearchFailed ?? defaultIsResearchFailed;
  const extractSummary = options.extractSummary ?? defaultExtractSummary;
  const extractRules = options.extractRules ?? defaultExtractRules;

  const client = options.client ?? new KrexaClient({ apiKey });

  let researchId: string;
  try {
    const started = await client.startResearch(
      endUserId,
      { prompt: options.topic, venue: options.venue },
      options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : undefined,
    );
    researchId = started.id;
    if (!researchId) {
      throw new Error('POST /research did not return a research id.');
    }
  } catch (err) {
    throw new Error(`Failed to start research: ${formatKrexaError(err, apiKey)}`, { cause: err });
  }

  const deadline = Date.now() + timeoutMs;
  let finalResponse: ResearchGetResponse | undefined;

  for (let poll = 1; poll <= maxPolls; poll++) {
    let statusRes: ResearchGetResponse;
    try {
      statusRes = await client.getResearch(endUserId, researchId);
    } catch (err) {
      throw new Error(`Failed to poll research ${researchId}: ${formatKrexaError(err, apiKey)}`, {
        cause: err,
      });
    }

    const failure = isFailed(statusRes);
    if (failure) {
      throw new Error(`Research run ${researchId} failed: ${failure}`);
    }

    if (isDone(statusRes)) {
      finalResponse = statusRes;
      break;
    }

    if (poll === maxPolls) {
      throw new Error(`Research run ${researchId} did not finish after ${maxPolls} polls.`);
    }
    if (Date.now() + pollIntervalMs > deadline) {
      throw new Error(`Research run ${researchId} timed out after ${timeoutMs}ms.`);
    }
    await sleep(pollIntervalMs);
  }

  if (!finalResponse) {
    throw new Error(`Research run ${researchId} did not produce a final response.`);
  }

  const summary = extractSummary(finalResponse, options.topic);
  const ruleDescriptions = extractRules(finalResponse);
  const rules: DigestRule[] = [];

  for (const description of ruleDescriptions) {
    let decodeId: string;
    try {
      const decoded = await client.decode(endUserId, { text: description });
      decodeId = decoded.id;
    } catch (err) {
      rules.push({
        description,
        return: null,
        trades: null,
        refused: false,
        refusalReason: null,
        error: `Decode failed: ${formatKrexaError(err, apiKey)}`,
      });
      continue;
    }

    try {
      const backtest = await client.backtest(endUserId, {
        decodeId,
        capital: PRETEND_CAPITAL_USD,
      });

      if (isRefused(backtest)) {
        rules.push({
          description,
          decodeId,
          return: null,
          trades: null,
          refused: true,
          refusalReason: backtest.reason,
        });
        continue;
      }

      rules.push({
        description,
        decodeId,
        return: extractReturnPct(backtest.net),
        trades: toNumberOrNull(backtest.trades),
        refused: false,
        refusalReason: null,
      });
    } catch (err) {
      rules.push({
        description,
        decodeId,
        return: null,
        trades: null,
        refused: false,
        refusalReason: null,
        error: `Backtest failed: ${formatKrexaError(err, apiKey)}`,
      });
    }
  }

  const digest: DigestOutput = {
    topic: options.topic,
    summary,
    rules,
    researchId,
    venue: options.venue,
    date,
  };

  const outputPath = path.join(outputDir, `${date}.json`);
  if (options.persist !== false) {
    await mkdir(outputDir, { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(digest, null, 2)}\n`, 'utf8');
  }

  return { digest, outputPath };
}

async function main(): Promise<void> {
  const topic = process.argv[2];
  const venue = process.argv[3] ?? 'hyperliquid';
  if (!topic) {
    console.error('Usage: KREXA_KEY=kxp_test_... node dist/src/digest.js "<topic prompt>" [venue]');
    process.exitCode = 1;
    return;
  }

  const { outputPath, digest } = await runDigest({ topic, venue });
  console.log(`Saved digest (${digest.rules.length} rules) to ${outputPath}`);
}

const isCliEntry =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCliEntry) {
  main().catch((err) => {
    console.error(formatKrexaError(err, process.env.KREXA_KEY));
    process.exitCode = 1;
  });
}
