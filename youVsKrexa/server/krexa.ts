import { randomUUID } from 'node:crypto';
import {
  KrexaPartner,
  KrexaPartnerError,
  isRefused,
  type BacktestInput,
  type BacktestResult,
  type DecodeInput,
  type PartnerDecode,
} from '@krexa-xyz/sdk';

export const DEVELOPER_LIMITS = {
  requestsPerMinuteTestKey: 60,
  decodesPerDay: 100,
} as const;

const END_USER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

export class BudgetExceededError extends Error {
  readonly kind: 'request_per_minute' | 'decode_daily';
  readonly used: number;
  readonly limit: number;

  constructor(kind: 'request_per_minute' | 'decode_daily', used: number, limit: number) {
    super(
      kind === 'request_per_minute'
        ? `Rate budget cap reached (${used}/${limit} requests in the last minute).`
        : `Daily decode budget cap reached (${used}/${limit} decodes today UTC).`,
    );
    this.name = 'BudgetExceededError';
    this.kind = kind;
    this.used = used;
    this.limit = limit;
  }
}

export class RequestBudget {
  private requestTimestamps: number[] = [];
  private utcDay = new Date().toISOString().slice(0, 10);
  private decodesToday = 0;
  private readonly maxRpm: number;
  private readonly maxDecodes: number;
  private readonly now: () => number;

  constructor(
    maxRpm = DEVELOPER_LIMITS.requestsPerMinuteTestKey - 1,
    maxDecodes = DEVELOPER_LIMITS.decodesPerDay - 1,
    now: () => number = () => Date.now(),
  ) {
    this.maxRpm = maxRpm;
    this.maxDecodes = maxDecodes;
    this.now = now;
  }

  private roll(): void {
    const t = this.now();
    this.requestTimestamps = this.requestTimestamps.filter((ts) => t - ts < 60_000);
    const today = new Date(t).toISOString().slice(0, 10);
    if (today !== this.utcDay) {
      this.utcDay = today;
      this.decodesToday = 0;
    }
  }

  consume(isDecode: boolean): void {
    this.roll();
    if (this.requestTimestamps.length >= this.maxRpm) {
      throw new BudgetExceededError('request_per_minute', this.requestTimestamps.length, this.maxRpm);
    }
    if (isDecode && this.decodesToday >= this.maxDecodes) {
      throw new BudgetExceededError('decode_daily', this.decodesToday, this.maxDecodes);
    }
    this.requestTimestamps.push(this.now());
    if (isDecode) this.decodesToday += 1;
  }

  snapshot() {
    this.roll();
    return {
      utcDay: this.utcDay,
      requestsRemainingThisMinute: Math.max(0, this.maxRpm - this.requestTimestamps.length),
      decodesRemainingToday: Math.max(0, this.maxDecodes - this.decodesToday),
      maxDecodesPerDay: this.maxDecodes,
      maxRequestsPerMinute: this.maxRpm,
    };
  }
}

export function assertTestKeyOnly(apiKey: string | undefined): string {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('KREXA_KEY is missing. Add a kxp_test_ key to youVsKrexa/.env.');
  }
  const key = apiKey.trim();
  if (!key.startsWith('kxp_test_')) {
    throw new Error('Refusing non-test key: KREXA_KEY must start with kxp_test_.');
  }
  return key;
}

export function parseRetryAfterMs(header: string | null, maxMs = 60_000): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  const secs = Number(trimmed);
  const ms = Number.isFinite(secs) ? secs * 1000 : Date.parse(trimmed) - Date.now();
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 0), maxMs) : undefined;
}

export function nextUtcMidnightIso(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0))
    .toISOString()
    .replace('.000Z', 'Z');
}

export function formatFriendlyKrexaError(err: unknown): { status: number; code: string; message: string } {
  if (err instanceof BudgetExceededError) {
    return {
      status: 429,
      code: err.kind,
      message:
        err.kind === 'decode_daily'
          ? `${err.message} Resets at ${nextUtcMidnightIso()} (00:00 UTC).`
          : `${err.message} Please wait a few seconds and try again.`,
    };
  }
  if (err instanceof KrexaPartnerError) {
    const status = err.status >= 400 ? err.status : 500;
    const map: Record<string, string> = {
      invalid_request: 'Invalid request — double-check your strategy wording and try again.',
      invalid_key: 'API key rejected. Check that KREXA_KEY is a valid kxp_test_ key.',
      invalid_token: 'The OAuth token is expired or invalid for this organization.',
      scope_not_allowed: 'Your API key does not have the required scope for decode/backtest.',
      not_found: 'The requested decode ID was not found for this user.',
      already_running: 'A job for this rule is already running. Wait a moment and retry.',
      idempotency_mismatch: 'Idempotency key reused with a different request body.',
      rate_limited: 'Rate limited by Krexa (60 req/min). Wait a few seconds and try again.',
      daily_limit: `Daily decode limit reached (100/day). Resets at ${nextUtcMidnightIso()} (00:00 UTC).`,
      internal: 'Krexa hit a temporary server error. Please retry in a moment.',
    };
    return {
      status,
      code: err.code,
      message: map[err.code] ?? err.message ?? 'Unexpected Krexa API error.',
    };
  }
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return {
      status: 504,
      code: 'timeout',
      message: 'The backtest took too long and timed out. Please try again.',
    };
  }
  return {
    status: 500,
    code: 'internal',
    message: err instanceof Error ? err.message : 'Unexpected server error.',
  };
}

export class KrexaGameClient {
  private readonly partner: KrexaPartner;
  public readonly budget: RequestBudget;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: {
    apiKey: string;
    budget?: RequestBudget;
    maxRetries?: number;
    baseDelayMs?: number;
    timeoutMs?: number;
    fetch?: typeof fetch;
  }) {
    const apiKey = assertTestKeyOnly(opts.apiKey);
    this.budget = opts.budget ?? new RequestBudget();
    this.maxRetries = opts.maxRetries ?? 3;
    this.baseDelayMs = opts.baseDelayMs ?? 500;
    this.fetchImpl = opts.fetch ?? globalThis.fetch;

    // Disable SDK internal retries so our wrapper owns Retry-After, daily_limit, and backoff.
    this.partner = new KrexaPartner({
      apiKey,
      timeoutMs: opts.timeoutMs ?? 90_000,
      maxRetries: 0,
      fetch: (input, init) => this.fetchWithControls(input, init),
    });
  }

  private backoffMs(attempt: number): number {
    return Math.round(Math.min(this.baseDelayMs * 2 ** attempt, 8_000) * (0.5 + Math.random() * 0.5));
  }

  private async fetchWithControls(
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (method === 'POST' && urlStr.includes('/decode') && !headers.has('idempotency-key')) {
      headers.set('Idempotency-Key', randomUUID());
    }

    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.fetchImpl(input, { ...init, headers });
      } catch (err) {
        if (attempt < this.maxRetries) {
          await new Promise((r) => setTimeout(r, this.backoffMs(attempt)));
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
        // Never retry daily_limit — resets at 00:00 UTC.
        if (code === 'daily_limit' || attempt >= this.maxRetries) return res;
        const retryMs = parseRetryAfterMs(res.headers.get('retry-after')) ?? this.backoffMs(attempt);
        await new Promise((r) => setTimeout(r, retryMs));
        continue;
      }

      if (res.status >= 500 && attempt < this.maxRetries) {
        await new Promise((r) => setTimeout(r, this.backoffMs(attempt)));
        continue;
      }

      return res;
    }
  }

  decode(endUserId: string, input: DecodeInput): Promise<PartnerDecode> {
    if (!END_USER_RE.test(endUserId)) throw new Error('Invalid end-user id.');
    this.budget.consume(true);
    return this.partner.forUser(endUserId).decode(input);
  }

  backtest(endUserId: string, input: BacktestInput): Promise<BacktestResult> {
    if (!END_USER_RE.test(endUserId)) throw new Error('Invalid end-user id.');
    this.budget.consume(false);
    return this.partner.forUser(endUserId).backtest(input);
  }
}

export { isRefused };
