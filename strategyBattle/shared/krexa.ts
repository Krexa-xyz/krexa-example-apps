import { randomUUID } from 'node:crypto';
import {
  KrexaPartner,
  KrexaPartnerError,
  isRefused,
  type BacktestInput,
  type BacktestResult,
  type DecodeInput,
  type KrexaPartnerUser,
  type PaperAgent,
  type PaperStartInput,
  type PartnerDecode,
  type PartnerWhoami,
} from '@krexa-xyz/sdk';

export const DEFAULT_BASE_URL = 'https://api.krexa.xyz';
export const PARTNER_API_PREFIX = '/api/v1/partner';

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
  maxRequestsPerMinute?: number;
  maxDecodesPerDay?: number;
  maxDeepBacktestsPerDay?: number;
  reserve?: number;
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
    super(`Budget cap reached (${used}/${effectiveLimit} of ${rawLimit} ${label}).`);
    this.name = 'BudgetExceededError';
    this.kind = kind;
    this.used = used;
    this.effectiveLimit = effectiveLimit;
    this.rawLimit = rawLimit;
  }
}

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
    const cutoff = this.now() - 60_000;
    this.requestTimestamps = this.requestTimestamps.filter((ts) => ts > cutoff);
    const today = this.currentUtcDay();
    if (today !== this.utcDay) {
      this.utcDay = today;
      this.decodesToday = 0;
      this.deepBacktestsToday = 0;
    }
  }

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
        throw new BudgetExceededError('deep_backtest_daily', this.deepBacktestsToday, deepCap, this.rawDeepBacktests);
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

export interface KrexaClientConfig {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxRetryAfterMs?: number;
  budget?: RequestBudget;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  generateIdempotencyKey?: () => string;
}

export function maskApiKey(key: string): string {
  const m = /^(kxp_(?:test|live)_)/.exec(key);
  return m ? `${m[1]}…${key.slice(-4)}` : '…';
}

export function assertTestKeyOnly(apiKey: string | undefined): string {
  if (!apiKey) throw new Error('KREXA_KEY is missing. Add a kxp_test_... key to .env.');
  if (!apiKey.startsWith('kxp_test_')) {
    throw new Error('Refusing non-test key: KREXA_KEY must start with kxp_test_.');
  }
  return apiKey;
}

export function parseRetryAfterMs(header: string | null, maxRetryAfterMs = 60_000): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (!trimmed) return undefined;
  const secs = Number(trimmed);
  const ms = Number.isFinite(secs) ? secs * 1_000 : Date.parse(trimmed) - Date.now();
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 0), maxRetryAfterMs) : undefined;
}

export function nextUtcMidnightIso(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0));
  return next.toISOString().replace('.000Z', 'Z');
}

export function formatKrexaError(err: unknown, apiKey?: string): string {
  const redact = (msg: string): string => (apiKey ? msg.split(apiKey).join(maskApiKey(apiKey)) : msg);
  if (err instanceof BudgetExceededError) return `[budget_exceeded] ${redact(err.message)}`;
  if (err instanceof KrexaPartnerError) {
    const reqSuffix = err.requestId ? ` (requestId: ${err.requestId})` : '';
    const detail = err.message ? ` — ${redact(err.message)}` : '';
    switch (err.code) {
      case 'invalid_request':
        return `[400 invalid_request] Fix the request body or headers${detail}${reqSuffix}`;
      case 'invalid_key':
        return `[401 invalid_key] Check KREXA_KEY — it may be invalid or revoked${detail}${reqSuffix}`;
      case 'invalid_token':
        return `[401 invalid_token] The OAuth token is expired or invalid${detail}${reqSuffix}`;
      case 'scope_not_allowed':
        return `[403 scope_not_allowed] This key lacks the required scope${detail}${reqSuffix}`;
      case 'not_found':
        return `[404 not_found] Resource not found for this end user${detail}${reqSuffix}`;
      case 'already_running':
        return `[409 already_running] Job already running; wait for it to finish${detail}${reqSuffix}`;
      case 'idempotency_mismatch':
        return `[422 idempotency_mismatch] Same Idempotency-Key reused with different body${detail}${reqSuffix}`;
      case 'rate_limited': {
        const waitSec = err.retryAfterMs !== undefined ? ` Wait ${Math.ceil(err.retryAfterMs / 1000)}s.` : '';
        return `[429 rate_limited]${waitSec}${detail}${reqSuffix}`;
      }
      case 'daily_limit':
        return `[429 daily_limit] Daily quota reached; resets at ${nextUtcMidnightIso()} (00:00 UTC)${detail}${reqSuffix}`;
      case 'timeout':
        return `[timeout] Request timed out${detail}${reqSuffix}`;
      case 'network':
        return `[network] Network error contacting the API${detail}${reqSuffix}`;
      case 'bad_response':
        return `[bad_response] Invalid JSON response${detail}${reqSuffix}`;
      default:
        if (err.status >= 500 || err.code === 'internal') {
          return `[${err.status || 500} internal] Server error; retry with backoff${detail}${reqSuffix}`;
        }
        return `[${err.status} ${err.code}] Unexpected API error${detail}${reqSuffix}`;
    }
  }
  return redact(err instanceof Error ? err.message : String(err));
}

function extractPartnerPath(urlStr: string): string | undefined {
  try {
    const pathname = new URL(urlStr).pathname;
    const idx = pathname.indexOf(PARTNER_API_PREFIX);
    return idx === -1 ? undefined : pathname.slice(idx + PARTNER_API_PREFIX.length) || '/';
  } catch {
    return undefined;
  }
}

function assertEndUserId(endUserId: string): void {
  if (!END_USER_RE.test(endUserId)) {
    throw new Error('KrexaClient: endUserId must match /^[A-Za-z0-9_.:-]{1,128}$/');
  }
}

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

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

    this.partner = new KrexaPartner({
      apiKey,
      baseUrl: config.baseUrl ?? DEFAULT_BASE_URL,
      timeoutMs: this.timeoutMs,
      maxRetries: 0,
      fetch: (input, init) => this.fetchWithControls(input, init),
    });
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

  decode(endUserId: string, input: DecodeInput, opts?: { idempotencyKey?: string }): Promise<PartnerDecode> {
    assertEndUserId(endUserId);
    this.budget.consume('POST', '/decode');
    return this.partner.forUser(endUserId).decode(input, opts);
  }

  backtest(endUserId: string, input: BacktestInput): Promise<BacktestResult> {
    assertEndUserId(endUserId);
    this.budget.consume('POST', '/backtest');
    return this.partner.forUser(endUserId).backtest(input);
  }

  paperStart(
    endUserId: string,
    input: PaperStartInput,
  ): Promise<{ agent: PaperAgent } & Record<string, unknown>> {
    assertEndUserId(endUserId);
    this.budget.consume('POST', '/paper');
    return this.partner.forUser(endUserId).paper.start(input);
  }

  paperList(endUserId: string): Promise<Record<string, unknown>> {
    assertEndUserId(endUserId);
    this.budget.consume('GET', '/paper');
    return this.partner.forUser(endUserId).paper.list();
  }

  paperSummary(endUserId: string, paperId: string): Promise<Record<string, unknown>> {
    assertEndUserId(endUserId);
    this.budget.consume('GET', `/paper/${paperId}/summary`);
    return this.partner.forUser(endUserId).paper.summary(paperId);
  }

  paperStop(endUserId: string, paperId: string): Promise<Record<string, unknown>> {
    assertEndUserId(endUserId);
    this.budget.consume('POST', `/paper/${paperId}/stop`);
    return this.partner.forUser(endUserId).paper.stop(paperId);
  }

  private backoffMs(attempt: number): number {
    return Math.round(Math.min(this.baseDelayMs * 2 ** attempt, this.maxDelayMs) * (0.5 + Math.random() * 0.5));
  }

  private async fetchWithControls(
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const partnerPath = extractPartnerPath(urlStr);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));

    if (method === 'POST' && partnerPath && CREATING_POST_PATHS.has(partnerPath) && !headers.has('idempotency-key')) {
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

      if (res.status === 429) {
        let code: string | undefined;
        try {
          code = ((await res.clone().json()) as { error?: { code?: string } }).error?.code;
        } catch {
          // ignore
        }
        if (code === 'daily_limit' || attempt >= this.maxRetries) return res;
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
export type { BacktestInput, BacktestResult, DecodeInput, PartnerDecode, PartnerWhoami };
