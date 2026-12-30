import { NextResponse } from 'next/server';
import {
  KrexaClient,
  KrexaPartnerError,
  RequestBudget,
  assertTestKeyOnly,
  isRefused,
  nextUtcMidnightIso,
} from '../../../../../strategyBattle/shared/krexa.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const sharedBudget = new RequestBudget();
const END_USER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

interface CachedTestResult {
  refused: boolean;
  reason?: string;
  decodeId: string;
  confidence?: string;
  symbol?: string | null;
  capital: number;
  netPct?: number | null;
  annualisedPct?: number | null;
  trades?: number | null;
  maxDrawdownPct?: number | null;
  costDragPct?: number | null;
}

const backtestCache = new Map<string, CachedTestResult>();

function formatUtcReset(): string {
  try {
    const iso = nextUtcMidnightIso();
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'midnight UTC';
    return d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
      hour12: false,
    }) + ' UTC';
  } catch {
    return 'midnight UTC';
  }
}

function friendlyTestError(err: unknown): { message: string; status: number } {
  if (err instanceof KrexaPartnerError) {
    const status = err.status >= 400 ? err.status : 500;
    if (err.code === 'daily_limit') {
      return {
        message: `Today's test limit has been reached. It resets at ${formatUtcReset()}.`,
        status: 429,
      };
    }
    if (err.code === 'rate_limited' || status === 429) {
      return {
        message: 'Too many tests ran in a short time. Please wait a few seconds and click Test again.',
        status: 429,
      };
    }
    if (err.code === 'invalid_key' || err.code === 'invalid_token' || status === 401) {
      return {
        message: 'The test service could not verify its API key. Check that KREXA_KEY is a valid test key.',
        status,
      };
    }
    if (err.code === 'scope_not_allowed' || status === 403) {
      return {
        message: 'This API key does not have permission to decode or test rules.',
        status,
      };
    }
    if (err.code === 'already_running' || status === 409) {
      return {
        message: 'This rule is already being tested. Wait a few seconds and try again.',
        status: 409,
      };
    }
    if (err.code === 'invalid_request' || status === 400) {
      return {
        message: 'That rule could not be read. Double-check the coin name and buy/sell wording, then try again.',
        status: 400,
      };
    }
    if (err.code === 'not_found' || status === 404) {
      return {
        message: 'The saved rule could not be found. Edit one character in the rule box and test again so it re-reads your rule.',
        status: 404,
      };
    }
    return {
      message: 'The test service hit a temporary error while checking past prices. Please try again in a moment.',
      status,
    };
  }

  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return {
      message: 'Testing took longer than expected and timed out. Please try again — repeat tests are usually much faster.',
      status: 504,
    };
  }

  if (err instanceof Error && err.name === 'BudgetExceededError') {
    return {
      message: `This server's safety limit for tests has been reached to avoid going over the daily quota. Try again after ${formatUtcReset()}.`,
      status: 429,
    };
  }

  return {
    message: 'Could not complete the past-price test right now. Please wait a moment and try again.',
    status: 500,
  };
}

export async function POST(request: Request) {
  let body: {
    rule?: unknown;
    symbol?: unknown;
    endUserId?: unknown;
    /** Passed only when rule text has NOT changed since the previous decode. */
    decodeId?: unknown;
    confidence?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: 'The request could not be read. Please refresh the page and try again.' },
      { status: 400 },
    );
  }

  const rule = typeof body.rule === 'string' ? body.rule.trim() : '';
  if (!rule) {
    return NextResponse.json(
      { error: 'Write your trading rule first, including what to buy, when to buy, and when to sell.' },
      { status: 400 },
    );
  }
  const symbol =
    typeof body.symbol === 'string' && body.symbol.trim()
      ? body.symbol.trim().toUpperCase()
      : undefined;
  const endUserId =
    typeof body.endUserId === 'string' && END_USER_RE.test(body.endUserId)
      ? body.endUserId
      : 'strategy_tutor_user';

  let decodeId =
    typeof body.decodeId === 'string' && body.decodeId.trim() ? body.decodeId.trim() : undefined;
  let confidence = typeof body.confidence === 'string' ? body.confidence : undefined;
  const reusedDecode = Boolean(decodeId);

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch {
    return NextResponse.json(
      { error: 'The test service is missing a valid test API key on the server. Add a kxp_test_ key to KREXA_KEY and reload.' },
      { status: 500 },
    );
  }

  try {
    const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 90_000 });

    if (!decodeId) {
      const decoded = await client.decode(endUserId, { text: rule });
      decodeId = decoded.id;
      confidence = decoded.confidence;

      if (decoded.backtestable === false) {
        return NextResponse.json({
          refused: true,
          decodeId,
          reusedDecode: false,
          cachedBacktest: false,
          reason:
            typeof decoded.notBacktestable === 'string' && decoded.notBacktestable.trim()
              ? decoded.notBacktestable
              : 'Add a coin (like BTC, ETH, or SOL), a clear buy trigger, a clear sell trigger, and how often to check (for example, once per day at close).',
          confidence,
        });
      }
    }

    const cacheKey = `${decodeId}|${symbol ?? ''}|1000`;
    const cached = backtestCache.get(cacheKey);
    if (cached) {
      return NextResponse.json({
        ...cached,
        reusedDecode,
        cachedBacktest: true,
      });
    }

    const bt = await client.backtest(endUserId, {
      decodeId,
      capital: 1000,
      assumeStandard: true,
      ...(symbol ? { symbol } : {}),
    });

    if (isRefused(bt)) {
      const payload: CachedTestResult = {
        refused: true,
        decodeId,
        reason:
          bt.reason ||
          'This rule needs clearer entry, exit, or timing details before it can be tested on past prices.',
        confidence,
        capital: 1000,
      };
      backtestCache.set(cacheKey, payload);
      return NextResponse.json({
        ...payload,
        reusedDecode,
        cachedBacktest: false,
      });
    }

    const netObj =
      bt.net && typeof bt.net === 'object' ? (bt.net as Record<string, unknown>) : undefined;

    const payload: CachedTestResult = {
      refused: false,
      decodeId,
      confidence,
      symbol: typeof bt.symbol === 'string' ? bt.symbol : symbol ?? null,
      capital: 1000,
      netPct: typeof netObj?.pct === 'number' ? netObj.pct : typeof bt.net === 'number' ? bt.net : null,
      annualisedPct: typeof netObj?.annualisedPct === 'number' ? netObj.annualisedPct : null,
      trades: typeof bt.trades === 'number' ? bt.trades : null,
      maxDrawdownPct: typeof bt.maxDrawdownPct === 'number' ? bt.maxDrawdownPct : null,
      costDragPct: typeof bt.costDragPct === 'number' ? bt.costDragPct : null,
    };
    backtestCache.set(cacheKey, payload);

    return NextResponse.json({
      ...payload,
      reusedDecode,
      cachedBacktest: false,
    });
  } catch (err) {
    const friendly = friendlyTestError(err);
    return NextResponse.json(
      { error: friendly.message },
      { status: friendly.status },
    );
  }
}
