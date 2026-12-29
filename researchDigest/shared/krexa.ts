import { randomUUID } from 'node:crypto';
import {
  KrexaPartner,
  KrexaPartnerError,
  isRefused,
  type BacktestInput,
  type BacktestResult,
  type DecodeInput,
  type KrexaPartnerUser,
  type PartnerDecode,
  type PartnerWhoami,
  type ResearchStartInput,
} from '@krexa-xyz/sdk';

export const DEFAULT_BASE_URL = 'https://api.krexa.xyz';
export const PARTNER_API_PREFIX = '/api/v1/partner';

/**
 * POST endpoints documented at https://www.krexa.xyz/docs/partner/endpoints
 * that create a resource/job and should carry an Idempotency-Key header.
 */
export const CREATING_POST_PATHS = new Set<string>([
  '/decode',
  '/code',
  '/deep-backtest',
  '/research',
  '/paper',
  '/live/deploy-requests',
]);

const END_USER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

export interface RateLimitInfo {
  limit?: number;
  remaining?: number;
  reset?: string;
}

/**
 * Research response shapes are NOT specified in the public Krexa docs or
 * @krexa-xyz/sdk@0.1.0 (the SDK types them as `{ id: string } & Loose` and `Loose`).
 */
export type ResearchStartResponse = { id: string } & Record<string, unknown>;
export type ResearchGetResponse = Record<string, unknown>;

export interface KrexaClientConfig {
  /** Defaults to process.env.KREXA_KEY. Must start with kxp_test_ or kxp_live_. */
  apiKey?: string;
  /** Defaults to https://api.krexa.xyz. */
  baseUrl?: string;
  /** Per-attempt timeout in ms. Default: 30_000. */
  timeoutMs?: number;
  /** Max retries for 429 rate_limited, 5xx, and network errors. Default: 3. */
  maxRetries?: number;
  /** Base exponential backoff delay in ms. Default: 250. */
  baseDelayMs?: number;
  /** Cap for exponential backoff delay in ms. Default: 8_000. */
  maxDelayMs?: number;
  /** Cap for honored Retry-After delay in ms. Default: 60_000. */
  maxRetryAfterMs?: number;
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

function parseRateLimitHeaders(headers: Headers): RateLimitInfo | undefined {
  const limitRaw = headers.get('x-ratelimit-limit');
  const remainingRaw = headers.get('x-ratelimit-remaining');
  const reset = headers.get('x-ratelimit-reset') ?? undefined;

  const limit = limitRaw !== null && Number.isFinite(Number(limitRaw)) ? Number(limitRaw) : undefined;
  const remaining =
    remainingRaw !== null && Number.isFinite(Number(remainingRaw)) ? Number(remainingRaw) : undefined;

  if (limit === undefined && remaining === undefined && reset === undefined) {
    return undefined;
  }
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

function isCreatingPost(method: string, urlStr: string): boolean {
  if (method.toUpperCase() !== 'POST') return false;
  const partnerPath = extractPartnerPath(urlStr);
  return partnerPath !== undefined && CREATING_POST_PATHS.has(partnerPath);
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
  private readonly apiKey: string;
  private readonly rootUrl: string;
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
    const apiKey = config.apiKey ?? process.env.KREXA_KEY;
    if (!apiKey) {
      throw new Error('KrexaClient: KREXA_KEY is missing. Set it in your environment or pass apiKey.');
    }
    if (!/^kxp_(test|live)_/.test(apiKey)) {
      throw new Error('KrexaClient: apiKey must start with kxp_test_ or kxp_live_.');
    }

    const baseUrl = config.baseUrl ?? DEFAULT_BASE_URL;
    const parsed = new URL(baseUrl);
    this.apiKey = apiKey;
    this.rootUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}${PARTNER_API_PREFIX}`;
    this.timeoutMs = config.timeoutMs ?? 30_000;
    this.maxRetries = config.maxRetries ?? 3;
    this.baseDelayMs = config.baseDelayMs ?? 250;
    this.maxDelayMs = config.maxDelayMs ?? 8_000;
    this.maxRetryAfterMs = config.maxRetryAfterMs ?? 60_000;
    this.fetchImpl = config.fetch ?? ((...args) => fetch(...args));
    this.sleep = config.sleep ?? defaultSleep;
    this.generateIdempotencyKey = config.generateIdempotencyKey ?? (() => randomUUID());

    // Pass maxRetries: 0 so our wrapper controls retries (specifically avoiding retrying daily_limit).
    this.partner = new KrexaPartner({
      apiKey,
      baseUrl,
      timeoutMs: this.timeoutMs,
      maxRetries: 0,
      fetch: (input, init) => this.fetchWithRetry(input, init),
    });
  }

  getLastRateLimit(): RateLimitInfo | undefined {
    return this.lastRateLimit ? { ...this.lastRateLimit } : undefined;
  }

  forUser(endUserId: string): KrexaPartnerUser {
    assertEndUserId(endUserId);
    return this.partner.forUser(endUserId);
  }

  whoami(): Promise<PartnerWhoami> {
    return this.partner.whoami();
  }

  decode(
    endUserId: string,
    input: DecodeInput,
    opts?: { idempotencyKey?: string },
  ): Promise<PartnerDecode> {
    return this.forUser(endUserId).decode(input, opts);
  }

  backtest(endUserId: string, input: BacktestInput): Promise<BacktestResult> {
    return this.forUser(endUserId).backtest(input);
  }

  /**
   * Starts a research run via POST /research.
   * Implemented directly through the client's fetch transport so callers can
   * supply a deterministic Idempotency-Key (the SDK method always generates a random UUID).
   */
  async startResearch(
    endUserId: string,
    input: ResearchStartInput,
    opts?: { idempotencyKey?: string },
  ): Promise<ResearchStartResponse> {
    assertEndUserId(endUserId);
    const idempotencyKey = opts?.idempotencyKey ?? this.generateIdempotencyKey();
    const res = await this.fetchWithRetry(`${this.rootUrl}/research`, {
      method: 'POST',
      headers: {
        'X-API-Key': this.apiKey,
        'Krexa-End-User': endUserId,
        'Idempotency-Key': idempotencyKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const text = await res.text();
    if (!res.ok) {
      let err: { code?: string; message?: string; requestId?: string } = {};
      try {
        err = (JSON.parse(text) as { error?: typeof err }).error ?? {};
      } catch {
        // leave empty
      }
      throw new KrexaPartnerError(
        {
          code: err.code ?? (res.status === 429 ? 'rate_limited' : res.status >= 500 ? 'internal' : 'invalid_request'),
          status: res.status,
          message: err.message ?? `HTTP ${res.status}`,
          requestId: err.requestId,
          retryAfterMs: parseRetryAfterMs(res.headers.get('retry-after'), this.maxRetryAfterMs),
        },
        this.apiKey,
      );
    }

    try {
      return JSON.parse(text) as ResearchStartResponse;
    } catch {
      throw new KrexaPartnerError(
        { code: 'bad_response', status: res.status, message: 'response was not valid JSON' },
        this.apiKey,
      );
    }
  }

  /**
   * Fetches research status and result via GET /research/:id using the SDK.
   * The exact payload shape is undocumented, so it is returned as Record<string, unknown>.
   */
  getResearch(endUserId: string, id: string): Promise<ResearchGetResponse> {
    return this.forUser(endUserId).research.get(id);
  }

  private backoffMs(attempt: number): number {
    const exp = Math.min(this.baseDelayMs * 2 ** attempt, this.maxDelayMs);
    return Math.round(exp * (0.5 + Math.random() * 0.5));
  }

  private async fetchWithRetry(
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));

    if (isCreatingPost(method, urlStr) && !headers.has('idempotency-key')) {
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
        // daily_limit resets at 00:00 UTC; retrying immediately wastes quota/time.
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

export function createKrexaClient(config: KrexaClientConfig = {}): KrexaClient {
  return new KrexaClient(config);
}

export { KrexaPartner, KrexaPartnerError, isRefused };
export type {
  BacktestInput,
  BacktestResult,
  DecodeInput,
  KrexaPartnerUser,
  PartnerDecode,
  PartnerWhoami,
  ResearchStartInput,
};
