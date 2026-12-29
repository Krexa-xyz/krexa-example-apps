import { randomUUID } from 'node:crypto';
import {
  KrexaPartner,
  KrexaPartnerError,
  isRefused,
  type BacktestInput,
  type BacktestResult,
  type DecodeInput,
  type DeepBacktestInput,
  type DeepBacktestJob,
  type KrexaPartnerUser,
  type PartnerDecode,
  type PartnerWhoami,
} from '@krexa-xyz/sdk';

export const DEFAULT_BASE_URL = 'https://api.krexa.xyz';
export const PARTNER_API_PREFIX = '/api/v1/partner';

/**
 * Developer account limits documented at https://www.krexa.xyz/docs/partner/endpoints
 * Daily limits reset at 00:00 UTC.
 */
export const DEVELOPER_LIMITS = {
  requestsPerMinuteTestKey: 60,
  decodesPerDay: 100,
  deepBacktestsPerDay: 5,
} as const;

export const CREATING_POST_PATHS = new Set<string>([
  '/decode',
  '/code',
  '/deep-backtest',
  '/research',
  '/paper',
  '/live/deploy-requests',
]);

const END_USER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

export type BudgetKind = 'request_per_minute' | 'decode_daily' | 'deep_backtest_daily';

export interface RequestBudgetConfig {
  /** Max requests in any rolling 60s window. Default: 60. */
  maxRequestsPerMinute?: number;
  /** Max decode/code-test calls per UTC day. Default: 100. */
  maxDecodesPerDay?: number;
  /** Max deep-backtest calls per UTC day. Default: 5. */
  maxDeepBacktestsPerDay?: number;
  /** Safety reserve subtracted from each cap so we stop BEFORE hitting the limit. Default: 1. */
  reserve?: number;
  /** Injectable clock for testing. */
  now?: () => number;
}

export interface BudgetSnapshot {
  utcDay: string;
  requestsLastMinute: number;
  requestsPerMinuteLimit: number;
  requestsPerMinuteRemaining: number;
  decodesToday: number;
  decodesPerDayLimit: number;
  decodesPerDayRemaining: number;
  deepBacktestsToday: number;
  deepBacktestsPerDayLimit: number;
  deepBacktestsPerDayRemaining: number;
}

export class BudgetExceededError extends Error {
  readonly kind: BudgetKind;
  readonly used: number;
  readonly effectiveLimit: number;
  readonly rawLimit: number;

  constructor(kind: BudgetKind, used: number, effectiveLimit: number, rawLimit: number) {
    const label =
      kind === 'request_per_minute'
        ? 'requests per minute'
        : kind === 'decode_daily'
          ? 'decodes per UTC day'
          : 'deep backtests per UTC day';
    super(
      `Request budget reached (${used}/${effectiveLimit} safe cap of ${rawLimit} ${label}). Stopping before hitting the Krexa developer limit.`,
    );
    this.name = 'BudgetExceededError';
    this.kind = kind;
    this.used = used;
    this.effectiveLimit = effectiveLimit;
    this.rawLimit = rawLimit;
  }
}

/**
 * In-memory request budget that stops calls before hitting Krexa developer limits:
 * - 60 requests/minute (test key)
 * - 100 decodes/code tests per UTC day
 * - 5 deep backtests per UTC day
 */
export class RequestBudget {
  private readonly rawRpm: number;
  private readonly rawDecodes: number;
  private readonly rawDeepBacktests: number;
  private readonly reserve: number;
  private readonly now: () => number;

  private requestTimestamps: number[] = [];
  private utcDay: string;
  private decodesToday = 0;
  private deepBacktestsToday = 0;

  constructor(config: RequestBudgetConfig = {}) {
    this.rawRpm = config.maxRequestsPerMinute ?? DEVELOPER_LIMITS.requestsPerMinuteTestKey;
    this.rawDecodes = config.maxDecodesPerDay ?? DEVELOPER_LIMITS.decodesPerDay;
    this.rawDeepBacktests = config.maxDeepBacktestsPerDay ?? DEVELOPER_LIMITS.deepBacktestsPerDay;
    this.reserve = Math.max(0, config.reserve ?? 1);
    this.now = config.now ?? (() => Date.now());
    this.utcDay = this.currentUtcDay();
  }

  private currentUtcDay(): string {
    return new Date(this.now()).toISOString().slice(0, 10);
  }

  private effectiveCap(raw: number): number {
    return Math.max(0, raw - this.reserve);
  }

  private rollWindows(): void {
    const nowMs = this.now();
    const cutoff = nowMs - 60_000;
    this.requestTimestamps = this.requestTimestamps.filter((ts) => ts > cutoff);

    const today = this.currentUtcDay();
    if (today !== this.utcDay) {
      this.utcDay = today;
      this.decodesToday = 0;
      this.deepBacktestsToday = 0;
    }
  }

  /**
   * Checks and records a planned HTTP call. Throws BudgetExceededError BEFORE the request is sent.
   */
  consume(method: string, partnerPath: string | undefined): void {
    this.rollWindows();

    const rpmCap = this.effectiveCap(this.rawRpm);
    if (this.requestTimestamps.length >= rpmCap) {
      throw new BudgetExceededError('request_per_minute', this.requestTimestamps.length, rpmCap, this.rawRpm);
    }

    const isPost = method.toUpperCase() === 'POST';
    const isDecode = isPost && (partnerPath === '/decode' || partnerPath === '/code');
    const isDeepBacktest = isPost && partnerPath === '/deep-backtest';

    if (isDecode) {
      const decodeCap = this.effectiveCap(this.rawDecodes);
      if (this.decodesToday >= decodeCap) {
        throw new BudgetExceededError('decode_daily', this.decodesToday, decodeCap, this.rawDecodes);
      }
    }

    if (isDeepBacktest) {
      const deepCap = this.effectiveCap(this.rawDeepBacktests);
      if (this.deepBacktestsToday >= deepCap) {
        throw new BudgetExceededError(
          'deep_backtest_daily',
          this.deepBacktestsToday,
          deepCap,
          this.rawDeepBacktests,
        );
      }
    }

    this.requestTimestamps.push(this.now());
    if (isDecode) this.decodesToday++;
    if (isDeepBacktest) this.deepBacktestsToday++;
  }

  snapshot(): BudgetSnapshot {
    this.rollWindows();
    const rpmCap = this.effectiveCap(this.rawRpm);
    const decodeCap = this.effectiveCap(this.rawDecodes);
    const deepCap = this.effectiveCap(this.rawDeepBacktests);

    return {
      utcDay: this.utcDay,
      requestsLastMinute: this.requestTimestamps.length,
      requestsPerMinuteLimit: rpmCap,
      requestsPerMinuteRemaining: Math.max(0, rpmCap - this.requestTimestamps.length),
      decodesToday: this.decodesToday,
      decodesPerDayLimit: decodeCap,
      decodesPerDayRemaining: Math.max(0, decodeCap - this.decodesToday),
      deepBacktestsToday: this.deepBacktestsToday,
      deepBacktestsPerDayLimit: deepCap,
      deepBacktestsPerDayRemaining: Math.max(0, deepCap - this.deepBacktestsToday),
    };
  }
}

export interface RateLimitInfo {
  limit?: number;
  remaining?: number;
  reset?: string;
}

export interface KrexaClientConfig {
  /** Must start with kxp_test_. Defaults to process.env.KREXA_KEY. */
  apiKey?: string;
  /** Defaults to https://api.krexa.xyz. */
  baseUrl?: string;
  /** Per-attempt timeout in ms. Default: 90_000 (uncached decode/backtest can exceed 30s). */
  timeoutMs?: number;
  /** Max retries for 429 rate_limited, 5xx, and network errors. Default: 3. */
  maxRetries?: number;
  /** Base exponential backoff delay in ms. Default: 250. */
  baseDelayMs?: number;
  /** Cap for exponential backoff delay in ms. Default: 8_000. */
  maxDelayMs?: number;
  /** Cap for honored Retry-After delay in ms. Default: 60_000. */
  maxRetryAfterMs?: number;
  /** Optional custom RequestBudget instance. */
  budget?: RequestBudget;
  /** Injectable fetch implementation (useful for tests). */
  fetch?: typeof fetch;
  /** Injectable sleep implementation (useful for tests). */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable idempotency key generator. */
  generateIdempotencyKey?: () => string;
}

export function maskApiKey(key: string): string {
  const m = /^(kxp_(?:test|live)_)/.exec(key);
  return m ? `${m[1]}…${key.slice(-4)}` : '…';
}

export function assertTestKeyOnly(apiKey: string | undefined): string {
  if (!apiKey) {
    throw new Error('KREXA_KEY is missing. Set a kxp_test_... key in .env.');
  }
  if (!apiKey.startsWith('kxp_test_')) {
    throw new Error('Refusing non-test key: KREXA_KEY must start with kxp_test_.');
  }
  return apiKey;
}

export function parseRetryAfterMs(
  header: string | null,
  maxRetryAfterMs = 60_000,
): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (!trimmed) return undefined;
  const secs = Number(trimmed);
  const ms = Number.isFinite(secs) ? secs * 1_000 : Date.parse(trimmed) - Date.now();
  if (!Number.isFinite(ms)) return undefined;
  return Math.min(Math.max(ms, 0), maxRetryAfterMs);
}

/**
 * Formats every error code documented at https://www.krexa.xyz/docs/partner/endpoints
 * without ever exposing the raw API key.
 */
export function formatKrexaError(err: unknown, apiKey?: string): string {
  const redact = (msg: string): string =>
    apiKey ? msg.split(apiKey).join(maskApiKey(apiKey)) : msg;

  if (err instanceof BudgetExceededError) {
    return `[budget_exceeded] ${redact(err.message)}`;
  }

  if (err instanceof KrexaPartnerError) {
    const reqSuffix = err.requestId ? ` (requestId: ${err.requestId})` : '';
    const detail = err.message ? ` — ${redact(err.message)}` : '';

    switch (err.code) {
      case 'invalid_request':
        return `[400 invalid_request] Fix the request body or headers${detail}${reqSuffix}`;
      case 'invalid_key':
        return `[401 invalid_key] Check KREXA_KEY — it may be invalid or revoked${detail}${reqSuffix}`;
      case 'invalid_token':
        return `[401 invalid_token] The OAuth user token is expired or not for this org${detail}${reqSuffix}`;
      case 'scope_not_allowed':
        return `[403 scope_not_allowed] This key lacks the required scope; create a new key${detail}${reqSuffix}`;
      case 'not_found':
        return `[404 not_found] The resource ID does not exist for this end user${detail}${reqSuffix}`;
      case 'already_running':
        return `[409 already_running] A job is already running; wait for it to finish${detail}${reqSuffix}`;
      case 'idempotency_mismatch':
        return `[422 idempotency_mismatch] Same Idempotency-Key reused with a different body; use a new key${detail}${reqSuffix}`;
      case 'rate_limited': {
        const waitSec =
          err.retryAfterMs !== undefined
            ? ` Wait ${Math.ceil(err.retryAfterMs / 1000)}s before retrying.`
            : ' Wait Retry-After seconds before retrying.';
        return `[429 rate_limited]${waitSec}${detail}${reqSuffix}`;
      }
      case 'daily_limit':
        return `[429 daily_limit] Daily quota reached; wait until 00:00 UTC${detail}${reqSuffix}`;
      case 'timeout':
        return `[timeout] Request timed out${detail}${reqSuffix}`;
      case 'network':
        return `[network] Network error while contacting Krexa${detail}${reqSuffix}`;
      case 'bad_response':
        return `[bad_response] Krexa returned invalid JSON${detail}${reqSuffix}`;
      default:
        if (err.status >= 500 || err.code === 'internal') {
          return `[${err.status || 500} internal] Krexa server error; retry with backoff and share requestId with support${detail}${reqSuffix}`;
        }
        return `[${err.status} ${err.code}] Unexpected API error${detail}${reqSuffix}`;
    }
  }

  return redact(err instanceof Error ? err.message : String(err));
}

function parseRateLimitHeaders(headers: Headers): RateLimitInfo | undefined {
  const limitRaw = headers.get('x-ratelimit-limit');
  const remainingRaw = headers.get('x-ratelimit-remaining');
  const reset = headers.get('x-ratelimit-reset') ?? undefined;

  const limit = limitRaw !== null && Number.isFinite(Number(limitRaw)) ? Number(limitRaw) : undefined;
  const remaining =
    remainingRaw !== null && Number.isFinite(Number(remainingRaw)) ? Number(remainingRaw) : undefined;

  if (limit === undefined && remaining === undefined && reset === undefined) return undefined;
  return { limit, remaining, reset };
}

function extractPartnerPath(urlStr: string): string | undefined {
  try {
    const pathname = new URL(urlStr).pathname;
    const idx = pathname.indexOf(PARTNER_API_PREFIX);
    if (idx === -1) return undefined;
    return pathname.slice(idx + PARTNER_API_PREFIX.length) || '/';
  } catch {
    return undefined;
  }
}

function isCreatingPost(method: string, partnerPath: string | undefined): boolean {
  return method.toUpperCase() === 'POST' && partnerPath !== undefined && CREATING_POST_PATHS.has(partnerPath);
}

function assertEndUserId(endUserId: string): void {
  if (!END_USER_RE.test(endUserId)) {
    throw new Error('KrexaClient: endUserId must match /^[A-Za-z0-9_.:-]{1,128}$/');
  }
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export class KrexaClient {
  readonly partner: KrexaPartner;
  readonly budget: RequestBudget;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly maxRetryAfterMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly generateIdempotencyKey: () => string;
  private lastRateLimit: RateLimitInfo | undefined;

  constructor(config: KrexaClientConfig = {}) {
    const apiKey = assertTestKeyOnly(config.apiKey ?? process.env.KREXA_KEY);

    this.budget = config.budget ?? new RequestBudget();
    this.timeoutMs = config.timeoutMs ?? 90_000;
    this.maxRetries = config.maxRetries ?? 3;
    this.baseDelayMs = config.baseDelayMs ?? 250;
    this.maxDelayMs = config.maxDelayMs ?? 8_000;
    this.maxRetryAfterMs = config.maxRetryAfterMs ?? 60_000;
    this.fetchImpl = config.fetch ?? ((...args) => fetch(...args));
    this.sleep = config.sleep ?? defaultSleep;
    this.generateIdempotencyKey = config.generateIdempotencyKey ?? (() => randomUUID());

    // Disable SDK internal retries so our wrapper enforces RequestBudget & skips daily_limit retries.
    this.partner = new KrexaPartner({
      apiKey,
      baseUrl: config.baseUrl ?? DEFAULT_BASE_URL,
      timeoutMs: this.timeoutMs,
      maxRetries: 0,
      fetch: (input, init) => this.fetchWithControls(input, init),
    });
  }

  getLastRateLimit(): RateLimitInfo | undefined {
    return this.lastRateLimit ? { ...this.lastRateLimit } : undefined;
  }

  getBudgetSnapshot(): BudgetSnapshot {
    return this.budget.snapshot();
  }

  whoami(): Promise<PartnerWhoami> {
    this.budget.consume('GET', '/whoami');
    return this.partner.whoami();
  }

  forUser(endUserId: string): KrexaPartnerUser {
    assertEndUserId(endUserId);
    return this.partner.forUser(endUserId);
  }

  decode(
    endUserId: string,
    input: DecodeInput,
    opts?: { idempotencyKey?: string },
  ): Promise<PartnerDecode> {
    assertEndUserId(endUserId);
    this.budget.consume('POST', '/decode');
    return this.partner.forUser(endUserId).decode(input, opts);
  }

  backtest(endUserId: string, input: BacktestInput): Promise<BacktestResult> {
    assertEndUserId(endUserId);
    this.budget.consume('POST', '/backtest');
    return this.partner.forUser(endUserId).backtest(input);
  }

  deepBacktest(
    endUserId: string,
    input: DeepBacktestInput,
    opts?: { idempotencyKey?: string },
  ): Promise<DeepBacktestJob> {
    assertEndUserId(endUserId);
    this.budget.consume('POST', '/deep-backtest');
    return this.partner.forUser(endUserId).deepBacktest(input, opts);
  }

  private backoffMs(attempt: number): number {
    const exp = Math.min(this.baseDelayMs * 2 ** attempt, this.maxDelayMs);
    return Math.round(exp * (0.5 + Math.random() * 0.5));
  }

  private async fetchWithControls(
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const partnerPath = extractPartnerPath(urlStr);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));

    if (isCreatingPost(method, partnerPath) && !headers.has('idempotency-key')) {
      headers.set('Idempotency-Key', this.generateIdempotencyKey());
    }

    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.fetchImpl(input, { ...init, headers });
      } catch (err) {
        if (attempt < this.maxRetries) {
          await this.sleep(this.backoffMs(attempt));
          continue;
        }
        throw err;
      }

      const rl = parseRateLimitHeaders(res.headers);
      if (rl) this.lastRateLimit = rl;

      if (res.status === 429) {
        let code: string | undefined;
        try {
          const parsed = (await res.clone().json()) as { error?: { code?: string } };
          code = parsed.error?.code;
        } catch {
          // ignore non-JSON 429 bodies
        }
        // daily_limit resets at 00:00 UTC — never retry it.
        if (code === 'daily_limit' || attempt >= this.maxRetries) {
          return res;
        }
        const retryAfter = parseRetryAfterMs(res.headers.get('retry-after'), this.maxRetryAfterMs);
        await this.sleep(retryAfter ?? this.backoffMs(attempt));
        continue;
      }

      if (res.status >= 500 && attempt < this.maxRetries) {
        await this.sleep(this.backoffMs(attempt));
        continue;
      }

      return res;
    }
  }
}

export { KrexaPartner, KrexaPartnerError, isRefused };
export type { BacktestInput, BacktestResult, DecodeInput, DeepBacktestInput, PartnerDecode, PartnerWhoami };
