import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  BudgetExceededError,
  KrexaClient,
  KrexaPartnerError,
  RequestBudget,
  assertTestKeyOnly,
  formatKrexaError,
  isRefused,
  nextUtcMidnightIso,
} from '../../../shared/krexa.js';
import {
  judgeBattle,
  type BattleRecord,
  type Corner,
  type EquityPoint,
  type FighterResult,
} from '../../../src/judge.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Verified working symbols from live POST /backtest checks. */
const VERIFIED_SYMBOLS = ['BTC', 'ETH', 'SOL', 'DOGE'] as const;
const VERIFIED_SYMBOL_SET = new Set<string>(VERIFIED_SYMBOLS);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const sharedBudget = new RequestBudget();
const backtestCache = new Map<string, FighterResult>();

function numOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function sampleCurve(raw: unknown, maxPoints = 240): EquityPoint[] {
  if (!Array.isArray(raw)) return [];
  const points = raw.filter(
    (p): p is EquityPoint =>
      Boolean(p) &&
      typeof p === 'object' &&
      typeof (p as EquityPoint).day === 'string' &&
      typeof (p as EquityPoint).equity === 'number' &&
      Number.isFinite((p as EquityPoint).equity),
  );
  if (points.length <= maxPoints) return points;
  const step = (points.length - 1) / (maxPoints - 1);
  return Array.from({ length: maxPoints }, (_, i) => points[Math.round(i * step)]!);
}

interface TinkerFighterInput {
  name?: unknown;
  rule?: unknown;
  /** Reuse existing decodeId ONLY when rule text did not change. */
  decodeId?: unknown;
  confidence?: unknown;
  endUserId?: unknown;
}

interface TinkerRequestBody {
  red?: TinkerFighterInput;
  blue?: TinkerFighterInput;
  symbol?: unknown;
  capital?: unknown;
  from?: unknown;
  to?: unknown;
}

async function runTinkerFighter(
  client: KrexaClient,
  apiKey: string,
  corner: Corner,
  input: TinkerFighterInput,
  shared: { symbol: string; capital: number; from?: string; to?: string },
): Promise<{
  fighter: FighterResult;
  reusedDecode: boolean;
  cachedBacktest: boolean;
}> {
  const name =
    typeof input.name === 'string' && input.name.trim()
      ? input.name.trim().slice(0, 60)
      : corner === 'red'
        ? 'Red Corner'
        : 'Blue Corner';
  const rule = typeof input.rule === 'string' ? input.rule.trim() : '';
  const endUserId =
    typeof input.endUserId === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(input.endUserId)
      ? input.endUserId
      : `player_${corner}_${randomUUID().slice(0, 12)}`;

  let decodeId =
    typeof input.decodeId === 'string' && input.decodeId.trim() ? input.decodeId.trim() : undefined;
  let confidence = typeof input.confidence === 'string' ? input.confidence : undefined;
  let reusedDecode = Boolean(decodeId);

  if (!decodeId) {
    reusedDecode = false;
    const decoded = await client.decode(endUserId, { text: rule });
    decodeId = decoded.id;
    confidence = decoded.confidence;

    if (decoded.backtestable === false) {
      return {
        reusedDecode,
        cachedBacktest: false,
        fighter: {
          corner,
          name,
          rule,
          endUserId,
          status: 'refused',
          decodeId,
          confidence,
          backtestable: false,
          netPct: null,
          annualisedPct: null,
          maxDrawdownPct: null,
          costDragPct: null,
          trades: null,
          benchmarkPct: null,
          refusalReason:
            typeof decoded.notBacktestable === 'string'
              ? decoded.notBacktestable
              : 'Rule is not backtestable.',
          error: null,
        },
      };
    }
  }

  const cacheKey = `${decodeId}|${shared.symbol}|${shared.from ?? ''}|${shared.to ?? ''}|${shared.capital}`;
  const cached = backtestCache.get(cacheKey);
  if (cached) {
    return {
      reusedDecode,
      cachedBacktest: true,
      fighter: { ...cached, corner, name, rule, endUserId },
    };
  }

  const bt = await client.backtest(endUserId, {
    decodeId,
    capital: shared.capital,
    symbol: shared.symbol,
    assumeStandard: true,
    ...(shared.from ? { from: shared.from } : {}),
    ...(shared.to ? { to: shared.to } : {}),
  });

  if (isRefused(bt)) {
    const refusedResult: FighterResult = {
      corner,
      name,
      rule,
      endUserId,
      status: 'refused',
      decodeId,
      confidence,
      backtestable: true,
      netPct: null,
      annualisedPct: null,
      maxDrawdownPct: null,
      costDragPct: null,
      trades: null,
      benchmarkPct: null,
      refusalReason: bt.reason,
      error: null,
    };
    backtestCache.set(cacheKey, refusedResult);
    return { reusedDecode, cachedBacktest: false, fighter: refusedResult };
  }

  const netObj =
    bt.net && typeof bt.net === 'object' ? (bt.net as Record<string, unknown>) : undefined;
  const grossObj =
    bt.gross && typeof bt.gross === 'object' ? (bt.gross as Record<string, unknown>) : undefined;

  const fighter: FighterResult = {
    corner,
    name,
    rule,
    endUserId,
    status: 'completed',
    decodeId,
    confidence,
    backtestable: true,
    netPct: typeof bt.net === 'number' ? bt.net : numOrNull(netObj?.pct),
    grossPct: typeof bt.gross === 'number' ? bt.gross : numOrNull(grossObj?.pct),
    annualisedPct: numOrNull(netObj?.annualisedPct),
    maxDrawdownPct: numOrNull(bt.maxDrawdownPct),
    costDragPct: numOrNull(bt.costDragPct),
    costPaidUsd: numOrNull(bt.costPaidUsd),
    trades: numOrNull(bt.trades),
    benchmarkPct: numOrNull(bt.benchmarkPct),
    curve: sampleCurve(bt.curve),
    refusalReason: null,
    error: null,
  };
  backtestCache.set(cacheKey, fighter);
  return { reusedDecode, cachedBacktest: false, fighter };
}

export async function POST(request: Request) {
  let body: TinkerRequestBody;
  try {
    body = (await request.json()) as TinkerRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const symbol = typeof body.symbol === 'string' ? body.symbol.trim().toUpperCase() : '';
  if (!VERIFIED_SYMBOL_SET.has(symbol)) {
    return NextResponse.json(
      { error: `Unsupported symbol "${symbol}". Choose one of: ${VERIFIED_SYMBOLS.join(', ')}.` },
      { status: 400 },
    );
  }

  const from = typeof body.from === 'string' && body.from.trim() ? body.from.trim() : undefined;
  const to = typeof body.to === 'string' && body.to.trim() ? body.to.trim() : undefined;
  if (from && !ISO_DATE_RE.test(from)) {
    return NextResponse.json({ error: 'From date must use YYYY-MM-DD format.' }, { status: 400 });
  }
  if (to && !ISO_DATE_RE.test(to)) {
    return NextResponse.json({ error: 'To date must use YYYY-MM-DD format.' }, { status: 400 });
  }

  const capital =
    typeof body.capital === 'number' && Number.isFinite(body.capital) && body.capital > 0
      ? body.capital
      : 1000;

  const redRule = typeof body.red?.rule === 'string' ? body.red.rule.trim() : '';
  const blueRule = typeof body.blue?.rule === 'string' ? body.blue.rule.trim() : '';
  if (!redRule || !blueRule) {
    return NextResponse.json({ error: 'Both corners need a trading rule.' }, { status: 400 });
  }

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch (err) {
    return NextResponse.json(
      { error: formatKrexaError(err, process.env.KREXA_KEY) },
      { status: 500 },
    );
  }

  try {
    const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 90_000 });
    const shared = { symbol, capital, ...(from ? { from } : {}), ...(to ? { to } : {}) };

    const [redOut, blueOut] = await Promise.all([
      runTinkerFighter(client, apiKey, 'red', body.red ?? {}, shared),
      runTinkerFighter(client, apiKey, 'blue', body.blue ?? {}, shared),
    ]);

    const judgement = judgeBattle(redOut.fighter, blueOut.fighter);
    const record: BattleRecord = {
      id: randomUUID().slice(0, 8),
      createdAt: new Date().toISOString(),
      symbol,
      capital,
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      red: redOut.fighter,
      blue: blueOut.fighter,
      judgement,
    };

    return NextResponse.json({
      record,
      meta: {
        redReusedDecode: redOut.reusedDecode,
        blueReusedDecode: blueOut.reusedDecode,
        redCachedBacktest: redOut.cachedBacktest,
        blueCachedBacktest: blueOut.cachedBacktest,
      },
      budget: client.getBudgetSnapshot(),
    });
  } catch (err) {
    if (err instanceof KrexaPartnerError) {
      const status = err.status >= 400 ? err.status : 500;
      return NextResponse.json(
        {
          error: formatKrexaError(err, apiKey),
          code: err.code,
          retryAfterSec:
            err.retryAfterMs !== undefined ? Math.ceil(err.retryAfterMs / 1000) : undefined,
          resetAtUtc: err.code === 'daily_limit' ? nextUtcMidnightIso() : undefined,
          budget: sharedBudget.snapshot(),
        },
        { status },
      );
    }
    const status = err instanceof BudgetExceededError ? 429 : 500;
    return NextResponse.json(
      { error: formatKrexaError(err, apiKey), budget: sharedBudget.snapshot() },
      { status },
    );
  }
}
