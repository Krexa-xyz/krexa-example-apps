import { NextResponse } from 'next/server';
import {
  KrexaClient,
  KrexaPartnerError,
  RequestBudget,
  assertTestKeyOnly,
  isRefused,
  nextUtcMidnightIso,
} from '../../../../../strategyBattle/shared/krexa.js';
import type { EquityPoint, StyleTestRecord } from '../../../../src/species';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const sharedBudget = new RequestBudget();
const END_USER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const decodeCache = new Map<string, { decodeId: string; confidence?: string; notBacktestable?: string }>();
const backtestCache = new Map<string, StyleTestRecord>();

function sampleCurve(rawCurve: unknown): EquityPoint[] {
  if (!Array.isArray(rawCurve)) return [];
  const pts: EquityPoint[] = [];
  for (const item of rawCurve) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.day === 'string' && typeof obj.equity === 'number' && Number.isFinite(obj.equity)) {
      pts.push({ day: obj.day, equity: obj.equity });
    }
  }
  if (pts.length <= 48) return pts;
  const step = (pts.length - 1) / 47;
  const sampled: EquityPoint[] = [];
  for (let i = 0; i < 48; i++) {
    sampled.push(pts[Math.round(i * step)]!);
  }
  return sampled;
}

function formatUtcReset(): string {
  try {
    const iso = nextUtcMidnightIso();
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'midnight UTC';
    return (
      d.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'UTC',
        hour12: false,
      }) + ' UTC'
    );
  } catch {
    return 'midnight UTC';
  }
}

function friendlyError(err: unknown): { message: string; status: number; retryAfter?: string } {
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
        message: 'Too many tests ran at once. Please wait a few seconds and try again.',
        status: 429,
        retryAfter: err.retryAfterMs ? String(Math.ceil(err.retryAfterMs / 1000)) : undefined,
      };
    }
    if (err.code === 'invalid_key' || err.code === 'invalid_token' || status === 401) {
      return { message: 'The server API key could not be verified.', status };
    }
    if (err.code === 'scope_not_allowed' || status === 403) {
      return { message: 'This API key does not have permission to decode or test rules.', status };
    }
    if (err.code === 'already_running' || status === 409) {
      return { message: 'This style is already being tested. Wait a moment and retry.', status: 409 };
    }
    if (err.code === 'invalid_request' || status === 400) {
      return {
        message: 'Could not read that rule or date range. Check the coin, rule, and YYYY-MM-DD dates.',
        status: 400,
      };
    }
    return {
      message: 'The test service hit a temporary error. Please try again in a moment.',
      status,
    };
  }
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return { message: 'Testing timed out after waiting too long. Please try again.', status: 504 };
  }
  if (err instanceof Error && err.name === 'BudgetExceededError') {
    return {
      message: `Server safety budget reached to avoid exceeding the daily limit. Try again after ${formatUtcReset()}.`,
      status: 429,
    };
  }
  return { message: 'Could not complete the past-price test right now. Please try again.', status: 500 };
}

export async function POST(request: Request) {
  let body: {
    rule?: unknown;
    symbol?: unknown;
    endUserId?: unknown;
    decodeId?: unknown;
    confidence?: unknown;
    capital?: unknown;
    from?: unknown;
    to?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const rule = typeof body.rule === 'string' ? body.rule.trim() : '';
  if (!rule) {
    return NextResponse.json({ error: 'Write a plain-English trading rule first.' }, { status: 400 });
  }

  const symbol =
    typeof body.symbol === 'string' && body.symbol.trim()
      ? body.symbol.trim().toUpperCase()
      : undefined;
  const endUserId =
    typeof body.endUserId === 'string' && END_USER_RE.test(body.endUserId)
      ? body.endUserId
      : 'lookalike_user';

  const capital =
    typeof body.capital === 'number' && Number.isFinite(body.capital) && body.capital >= 10 && body.capital <= 1_000_000
      ? Math.round(body.capital)
      : 1000;
  const from = typeof body.from === 'string' && DATE_RE.test(body.from) ? body.from : undefined;
  const to = typeof body.to === 'string' && DATE_RE.test(body.to) ? body.to : undefined;

  let decodeId =
    typeof body.decodeId === 'string' && body.decodeId.trim() ? body.decodeId.trim() : undefined;
  let confidence = typeof body.confidence === 'string' ? body.confidence : undefined;
  let reusedDecode = Boolean(decodeId);

  if (!decodeId) {
    const cachedDec = decodeCache.get(rule);
    if (cachedDec) {
      decodeId = cachedDec.decodeId;
      confidence = cachedDec.confidence;
      reusedDecode = true;
      if (cachedDec.notBacktestable) {
        return NextResponse.json({
          refused: true,
          decodeId,
          confidence,
          reusedDecode: true,
          cachedBacktest: true,
          capital,
          netPct: null,
          annualisedPct: null,
          trades: null,
          maxDrawdownPct: null,
          costDragPct: null,
          from: from ?? null,
          to: to ?? null,
          curve: [],
          reason: cachedDec.notBacktestable,
          testedAt: new Date().toISOString(),
        });
      }
    }
  }

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch {
    return NextResponse.json(
      { error: 'Missing a valid kxp_test_ API key on the server.' },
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
        const reason =
          typeof decoded.notBacktestable === 'string' && decoded.notBacktestable.trim()
            ? decoded.notBacktestable
            : 'Include a coin (BTC, ETH, SOL, or DOGE), a buy trigger, a sell trigger, and how often to check.';
        decodeCache.set(rule, { decodeId, confidence, notBacktestable: reason });
        return NextResponse.json({
          refused: true,
          decodeId,
          confidence,
          reusedDecode: false,
          cachedBacktest: false,
          capital,
          netPct: null,
          annualisedPct: null,
          trades: null,
          maxDrawdownPct: null,
          costDragPct: null,
          from: from ?? null,
          to: to ?? null,
          curve: [],
          reason,
          testedAt: new Date().toISOString(),
        });
      }

      decodeCache.set(rule, { decodeId, confidence });
    }

    const cacheKey = `${decodeId}|${symbol ?? ''}|${capital}|${from ?? ''}|${to ?? ''}`;
    const cachedBt = backtestCache.get(cacheKey);
    if (cachedBt) {
      return NextResponse.json({
        ...cachedBt,
        reusedDecode,
        cachedBacktest: true,
      });
    }

    const bt = await client.backtest(endUserId, {
      decodeId,
      capital,
      assumeStandard: true,
      ...(symbol ? { symbol } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    });

    if (isRefused(bt)) {
      const refused: StyleTestRecord = {
        refused: true,
        decodeId,
        confidence,
        reusedDecode,
        cachedBacktest: false,
        capital,
        netPct: null,
        annualisedPct: null,
        trades: null,
        maxDrawdownPct: null,
        costDragPct: null,
        from: from ?? null,
        to: to ?? null,
        curve: [],
        reason:
          bt.reason ||
          'This rule needs clearer entry, exit, or timing details before it can be tested on past prices.',
        testedAt: new Date().toISOString(),
      };
      backtestCache.set(cacheKey, refused);
      return NextResponse.json(refused);
    }

    const netObj =
      bt.net && typeof bt.net === 'object' ? (bt.net as Record<string, unknown>) : undefined;

    const record: StyleTestRecord = {
      refused: false,
      decodeId,
      confidence,
      reusedDecode,
      cachedBacktest: false,
      symbol: typeof bt.symbol === 'string' ? bt.symbol : symbol ?? null,
      capital,
      netPct: typeof netObj?.pct === 'number' ? netObj.pct : typeof bt.net === 'number' ? bt.net : null,
      annualisedPct: typeof netObj?.annualisedPct === 'number' ? netObj.annualisedPct : null,
      trades: typeof bt.trades === 'number' ? bt.trades : null,
      maxDrawdownPct: typeof bt.maxDrawdownPct === 'number' ? bt.maxDrawdownPct : null,
      costDragPct: typeof bt.costDragPct === 'number' ? bt.costDragPct : null,
      from: typeof bt.from === 'string' ? bt.from : from ?? null,
      to: typeof bt.to === 'string' ? bt.to : to ?? null,
      curve: sampleCurve(bt.curve),
      testedAt: new Date().toISOString(),
    };

    backtestCache.set(cacheKey, record);
    return NextResponse.json(record);
  } catch (err) {
    const friendly = friendlyError(err);
    const headers: Record<string, string> = {};
    if (friendly.retryAfter) headers['Retry-After'] = friendly.retryAfter;
    return NextResponse.json({ error: friendly.message }, { status: friendly.status, headers });
  }
}
