import { NextResponse } from 'next/server';
import {
  KrexaClient,
  KrexaPartnerError,
  RequestBudget,
  assertTestKeyOnly,
  isRefused,
  nextUtcMidnightIso,
} from '../../../../../strategyBattle/shared/krexa.js';
import {
  EXAM_WINDOW,
  validateGenes,
  type BreedingTestResult,
  type Genes,
} from '../../../../src/genetics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const sharedBudget = new RequestBudget();
const END_USER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const decodeCache = new Map<
  string,
  { decodeId: string; confidence?: string; ruleKind?: string | null; notBacktestable?: string }
>();
const backtestCache = new Map<string, BreedingTestResult>();

function sampleCurve(raw: unknown): Array<{ day: string; equity: number }> {
  if (!Array.isArray(raw)) return [];
  const pts: Array<{ day: string; equity: number }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (typeof o.day === 'string' && typeof o.equity === 'number' && Number.isFinite(o.equity)) {
      pts.push({ day: o.day, equity: o.equity });
    }
  }
  if (pts.length <= 40) return pts;
  const step = (pts.length - 1) / 39;
  return Array.from({ length: 40 }, (_, i) => pts[Math.round(i * step)]!);
}

function friendlyError(err: unknown): { message: string; status: number } {
  if (err instanceof KrexaPartnerError) {
    const status = err.status >= 400 ? err.status : 500;
    if (err.code === 'daily_limit') {
      return {
        message: `Daily Krexa limit reached. Resets at ${nextUtcMidnightIso()} (00:00 UTC).`,
        status: 429,
      };
    }
    if (err.code === 'rate_limited' || status === 429) {
      return { message: 'Rate limited by Krexa. Wait a few seconds and retry.', status: 429 };
    }
    if (err.code === 'already_running' || status === 409) {
      return { message: 'A test for this rule is already running. Wait a moment and retry.', status: 409 };
    }
    return { message: err.message || 'Krexa returned an error.', status };
  }
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return { message: 'Backtest timed out. Please retry.', status: 504 };
  }
  return { message: 'Could not run breeding lab test right now.', status: 500 };
}

export async function POST(request: Request) {
  let body: {
    rule?: unknown;
    genes?: unknown;
    decodeOnly?: unknown;
    mode?: unknown;
    symbol?: unknown;
    from?: unknown;
    to?: unknown;
    capital?: unknown;
    endUserId?: unknown;
    decodeId?: unknown;
    confidence?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (body.genes && typeof body.genes === 'object') {
    const g = body.genes as Record<string, unknown>;
    const validation = validateGenes({
      entry: typeof g.entry === 'string' ? g.entry : '',
      exit: typeof g.exit === 'string' ? g.exit : '',
      filter: typeof g.filter === 'string' ? g.filter : '',
      risk: typeof g.risk === 'string' ? g.risk : '',
    });
    if (!validation.valid) {
      return NextResponse.json(
        {
          error: [...validation.missing, ...validation.conflicts].join(' '),
          missing: validation.missing,
          conflicts: validation.conflicts,
        },
        { status: 400 }
      );
    }
  }

  const rule = typeof body.rule === 'string' ? body.rule.trim() : '';
  if (!rule) return NextResponse.json({ error: 'Rule sentence is required.' }, { status: 400 });

  const decodeOnly = body.decodeOnly === true;
  const mode = body.mode === 'exam' ? 'exam' : 'breed';

  const symbol =
    typeof body.symbol === 'string' && body.symbol.trim()
      ? body.symbol.trim().toUpperCase()
      : 'SOL';
  const from = typeof body.from === 'string' && DATE_RE.test(body.from) ? body.from : '2022-01-01';
  const to = typeof body.to === 'string' && DATE_RE.test(body.to) ? body.to : '2025-12-31';

  if (mode === 'breed' && !decodeOnly && to >= EXAM_WINDOW.from) {
    return NextResponse.json(
      {
        error: `Breeding window cannot include the held-back exam period (starts ${EXAM_WINDOW.from}).`,
      },
      { status: 400 }
    );
  }
  const capital =
    typeof body.capital === 'number' && Number.isFinite(body.capital) && body.capital >= 10
      ? Math.round(body.capital)
      : 1000;
  const endUserId =
    typeof body.endUserId === 'string' && END_USER_RE.test(body.endUserId)
      ? body.endUserId
      : 'breeding_lab_user';

  let decodeId =
    typeof body.decodeId === 'string' && body.decodeId.trim() ? body.decodeId.trim() : undefined;
  let confidence = typeof body.confidence === 'string' ? body.confidence : undefined;
  let ruleKind: string | null = null;
  let reusedDecode = Boolean(decodeId);

  if (!decodeId) {
    const cachedDec = decodeCache.get(rule);
    if (cachedDec) {
      decodeId = cachedDec.decodeId;
      confidence = cachedDec.confidence;
      ruleKind = cachedDec.ruleKind ?? null;
      reusedDecode = true;
      if (cachedDec.notBacktestable) {
        if (decodeOnly) {
          return NextResponse.json({
            decodeOnly: true,
            decodeId,
            decodeConfidence: confidence,
            ruleKind,
            backtestable: false,
            notBacktestable: cachedDec.notBacktestable,
            reusedDecode: true,
            symbol,
            from,
            to,
            capital,
          });
        }
        return NextResponse.json({
          refused: true,
          reason: cachedDec.notBacktestable,
          decodeId,
          decodeConfidence: confidence,
          reusedDecode: true,
          cachedBacktest: true,
          capital,
          netPct: null,
          grossPct: null,
          costDragPct: null,
          trades: null,
          maxDrawdownPct: null,
          benchmarkPct: null,
          curve: [],
          testedAt: new Date().toISOString(),
        } satisfies BreedingTestResult);
      }
    }
  }

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch {
    return NextResponse.json({ error: 'Missing valid kxp_test_ API key on server.' }, { status: 500 });
  }

  try {
    const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 90_000 });

    if (!decodeId) {
      const decoded = await client.decode(endUserId, { text: rule });
      decodeId = decoded.id;
      confidence = decoded.confidence;
      const strat =
        decoded.strategy && typeof decoded.strategy === 'object'
          ? (decoded.strategy as Record<string, unknown>)
          : undefined;
      ruleKind = typeof strat?.ruleKind === 'string' ? strat.ruleKind : null;
      if (decoded.backtestable === false) {
        const reason =
          typeof decoded.notBacktestable === 'string' && decoded.notBacktestable.trim()
            ? decoded.notBacktestable
            : 'Rule is missing clear entry, exit, or timing details.';
        decodeCache.set(rule, { decodeId, confidence, ruleKind, notBacktestable: reason });
        if (decodeOnly) {
          return NextResponse.json({
            decodeOnly: true,
            decodeId,
            decodeConfidence: confidence,
            ruleKind,
            backtestable: false,
            notBacktestable: reason,
            reusedDecode: false,
            symbol,
            from,
            to,
            capital,
          });
        }
        return NextResponse.json({
          refused: true,
          reason,
          decodeId,
          decodeConfidence: confidence,
          reusedDecode: false,
          cachedBacktest: false,
          capital,
          netPct: null,
          grossPct: null,
          costDragPct: null,
          trades: null,
          maxDrawdownPct: null,
          benchmarkPct: null,
          curve: [],
          testedAt: new Date().toISOString(),
        } satisfies BreedingTestResult);
      }
      decodeCache.set(rule, { decodeId, confidence, ruleKind });
    }

    if (decodeOnly) {
      return NextResponse.json({
        decodeOnly: true,
        decodeId,
        decodeConfidence: confidence,
        ruleKind,
        backtestable: true,
        reusedDecode,
        symbol,
        from,
        to,
        capital,
      });
    }

    const cacheKey = `${decodeId}|${symbol}|${capital}|${from}|${to}`;
    const cachedBt = backtestCache.get(cacheKey);
    if (cachedBt) {
      return NextResponse.json({ ...cachedBt, reusedDecode, cachedBacktest: true });
    }

    const bt = await client.backtest(endUserId, {
      decodeId,
      symbol,
      from,
      to,
      capital,
      assumeStandard: true,
    });

    if (isRefused(bt)) {
      const refused: BreedingTestResult = {
        refused: true,
        reason: bt.reason,
        decodeId,
        decodeConfidence: confidence,
        reusedDecode,
        cachedBacktest: false,
        symbol,
        from,
        to,
        capital,
        netPct: null,
        grossPct: null,
        costDragPct: null,
        trades: null,
        maxDrawdownPct: null,
        benchmarkPct: null,
        curve: [],
        testedAt: new Date().toISOString(),
      };
      backtestCache.set(cacheKey, refused);
      return NextResponse.json(refused);
    }

    const netObj = bt.net && typeof bt.net === 'object' ? (bt.net as Record<string, unknown>) : undefined;
    const grossObj = bt.gross && typeof bt.gross === 'object' ? (bt.gross as Record<string, unknown>) : undefined;

    const result: BreedingTestResult = {
      refused: false,
      decodeId,
      decodeConfidence: confidence,
      reusedDecode,
      cachedBacktest: false,
      symbol: typeof bt.symbol === 'string' ? bt.symbol : symbol,
      ruleKind: typeof bt.ruleKind === 'string' ? bt.ruleKind : null,
      from: typeof bt.from === 'string' ? bt.from : from,
      to: typeof bt.to === 'string' ? bt.to : to,
      capital,
      netPct: typeof netObj?.pct === 'number' ? netObj.pct : null,
      grossPct: typeof grossObj?.pct === 'number' ? grossObj.pct : null,
      costDragPct: typeof bt.costDragPct === 'number' ? bt.costDragPct : null,
      trades: typeof bt.trades === 'number' ? bt.trades : null,
      maxDrawdownPct: typeof bt.maxDrawdownPct === 'number' ? bt.maxDrawdownPct : null,
      benchmarkPct: typeof bt.benchmarkPct === 'number' ? bt.benchmarkPct : null,
      curve: sampleCurve(bt.curve),
      testedAt: new Date().toISOString(),
    };

    backtestCache.set(cacheKey, result);
    return NextResponse.json(result);
  } catch (err) {
    const friendly = friendlyError(err);
    return NextResponse.json({ error: friendly.message }, { status: friendly.status });
  }
}
