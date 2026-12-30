import { NextResponse } from 'next/server';
import {
  KrexaClient,
  KrexaPartnerError,
  RequestBudget,
  assertTestKeyOnly,
  isRefused,
  nextUtcMidnightIso,
} from '../../../../../strategyBattle/shared/krexa.js';
import type {
  AutopsyRunResult,
  EquityPoint,
  GradeInfo,
  MonthSlice,
  RiskFinding,
} from '../../../../src/case';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const sharedBudget = new RequestBudget();
const END_USER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const decodeCache = new Map<string, { decodeId: string; confidence?: string; notBacktestable?: string }>();
const backtestCache = new Map<string, AutopsyRunResult>();

function sampleCurve(raw: unknown): EquityPoint[] {
  if (!Array.isArray(raw)) return [];
  const pts: EquityPoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (typeof o.day === 'string' && typeof o.equity === 'number' && Number.isFinite(o.equity)) {
      pts.push({ day: o.day, equity: o.equity });
    }
  }
  if (pts.length <= 48) return pts;
  const step = (pts.length - 1) / 47;
  return Array.from({ length: 48 }, (_, i) => pts[Math.round(i * step)]!);
}

function parseRisk(raw: unknown): RiskFinding[] {
  if (!Array.isArray(raw)) return [];
  const out: RiskFinding[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (typeof o.headline === 'string' && typeof o.detail === 'string') {
      out.push({
        id: typeof o.id === 'string' ? o.id : `risk-${out.length}`,
        headline: o.headline,
        detail: o.detail,
        severity: typeof o.severity === 'string' ? o.severity : 'medium',
      });
    }
  }
  return out;
}

function parseMonths(raw: unknown): MonthSlice[] {
  if (!Array.isArray(raw)) return [];
  const out: MonthSlice[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (typeof o.month === 'string' && typeof o.pct === 'number' && Number.isFinite(o.pct)) {
      out.push({
        month: o.month,
        pct: o.pct,
        pnl: typeof o.pnl === 'number' && Number.isFinite(o.pnl) ? o.pnl : 0,
      });
    }
  }
  return out;
}

function parseGrade(raw: unknown): GradeInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const reasons = Array.isArray(o.reasons)
    ? o.reasons
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r, i) => ({
          id: typeof r.id === 'string' ? r.id : `r-${i}`,
          ok: Boolean(r.ok),
          text: typeof r.text === 'string' ? r.text : '',
          cost: typeof r.cost === 'number' ? r.cost : 0,
        }))
    : [];
  return {
    score: typeof o.score === 'number' ? o.score : null,
    worked: typeof o.worked === 'string' ? o.worked : null,
    verdict: typeof o.verdict === 'string' ? o.verdict : null,
    reasons,
  };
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
    return { message: err.message || 'Krexa returned an error while running this case.', status };
  }
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return { message: 'The backtest timed out. Please retry.', status: 504 };
  }
  return { message: 'Could not complete this autopsy run right now.', status: 500 };
}

export async function POST(request: Request) {
  let body: {
    rule?: unknown;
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

  const rule = typeof body.rule === 'string' ? body.rule.trim() : '';
  if (!rule) return NextResponse.json({ error: 'Write a plain-English trading rule.' }, { status: 400 });

  const symbol =
    typeof body.symbol === 'string' && body.symbol.trim()
      ? body.symbol.trim().toUpperCase()
      : 'BTC';
  const from = typeof body.from === 'string' && DATE_RE.test(body.from) ? body.from : undefined;
  const to = typeof body.to === 'string' && DATE_RE.test(body.to) ? body.to : undefined;
  const capital =
    typeof body.capital === 'number' && Number.isFinite(body.capital) && body.capital >= 10
      ? Math.round(body.capital)
      : 1000;
  const endUserId =
    typeof body.endUserId === 'string' && END_USER_RE.test(body.endUserId)
      ? body.endUserId
      : 'strategy_autopsy_user';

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
          reason: cachedDec.notBacktestable,
          decodeId,
          decodeConfidence: confidence,
          reusedDecode: true,
          cachedBacktest: true,
          capital,
          netPct: null,
          netAnnualisedPct: null,
          grossPct: null,
          costDragPct: null,
          costPaidUsd: null,
          trades: null,
          maxDrawdownPct: null,
          benchmarkPct: null,
          worstWindowPct: null,
          bestWindowPct: null,
          grade: null,
          risk: [],
          months: [],
          curve: [],
          runAt: new Date().toISOString(),
        } satisfies AutopsyRunResult);
      }
    }
  }

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch {
    return NextResponse.json({ error: 'Missing a valid kxp_test_ API key on the server.' }, { status: 500 });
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
            : 'Rule is missing clear entry, exit, or timing details.';
        decodeCache.set(rule, { decodeId, confidence, notBacktestable: reason });
        return NextResponse.json({
          refused: true,
          reason,
          decodeId,
          decodeConfidence: confidence,
          reusedDecode: false,
          cachedBacktest: false,
          capital,
          netPct: null,
          netAnnualisedPct: null,
          grossPct: null,
          costDragPct: null,
          costPaidUsd: null,
          trades: null,
          maxDrawdownPct: null,
          benchmarkPct: null,
          worstWindowPct: null,
          bestWindowPct: null,
          grade: null,
          risk: [],
          months: [],
          curve: [],
          runAt: new Date().toISOString(),
        } satisfies AutopsyRunResult);
      }
      decodeCache.set(rule, { decodeId, confidence });
    }

    const cacheKey = `${decodeId}|${symbol}|${capital}|${from ?? ''}|${to ?? ''}`;
    const cachedBt = backtestCache.get(cacheKey);
    if (cachedBt) {
      return NextResponse.json({ ...cachedBt, reusedDecode, cachedBacktest: true });
    }

    const bt = await client.backtest(endUserId, {
      decodeId,
      symbol,
      capital,
      assumeStandard: true,
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    });

    if (isRefused(bt)) {
      const refused: AutopsyRunResult = {
        refused: true,
        reason: bt.reason,
        decodeId,
        decodeConfidence: confidence,
        reusedDecode,
        cachedBacktest: false,
        symbol,
        from: from ?? null,
        to: to ?? null,
        capital,
        netPct: null,
        netAnnualisedPct: null,
        grossPct: null,
        costDragPct: null,
        costPaidUsd: null,
        trades: null,
        maxDrawdownPct: null,
        benchmarkPct: null,
        worstWindowPct: null,
        bestWindowPct: null,
        grade: null,
        risk: [],
        months: [],
        curve: [],
        runAt: new Date().toISOString(),
      };
      backtestCache.set(cacheKey, refused);
      return NextResponse.json(refused);
    }

    const netObj = bt.net && typeof bt.net === 'object' ? (bt.net as Record<string, unknown>) : undefined;
    const grossObj = bt.gross && typeof bt.gross === 'object' ? (bt.gross as Record<string, unknown>) : undefined;

    const result: AutopsyRunResult = {
      refused: false,
      decodeId,
      decodeConfidence: confidence,
      reusedDecode,
      cachedBacktest: false,
      symbol: typeof bt.symbol === 'string' ? bt.symbol : symbol,
      from: typeof bt.from === 'string' ? bt.from : from ?? null,
      to: typeof bt.to === 'string' ? bt.to : to ?? null,
      capital,
      netPct: typeof netObj?.pct === 'number' ? netObj.pct : null,
      netAnnualisedPct: typeof netObj?.annualisedPct === 'number' ? netObj.annualisedPct : null,
      grossPct: typeof grossObj?.pct === 'number' ? grossObj.pct : null,
      costDragPct: typeof bt.costDragPct === 'number' ? bt.costDragPct : null,
      costPaidUsd: typeof bt.costPaidUsd === 'number' ? bt.costPaidUsd : null,
      trades: typeof bt.trades === 'number' ? bt.trades : null,
      maxDrawdownPct: typeof bt.maxDrawdownPct === 'number' ? bt.maxDrawdownPct : null,
      benchmarkPct: typeof bt.benchmarkPct === 'number' ? bt.benchmarkPct : null,
      worstWindowPct: typeof bt.worstWindowPct === 'number' ? bt.worstWindowPct : null,
      bestWindowPct: typeof bt.bestWindowPct === 'number' ? bt.bestWindowPct : null,
      grade: parseGrade(bt.grade),
      risk: parseRisk(bt.risk),
      months: parseMonths(bt.months),
      curve: sampleCurve(bt.curve),
      runAt: new Date().toISOString(),
    };

    backtestCache.set(cacheKey, result);
    return NextResponse.json(result);
  } catch (err) {
    const friendly = friendlyError(err);
    return NextResponse.json({ error: friendly.message }, { status: friendly.status });
  }
}
