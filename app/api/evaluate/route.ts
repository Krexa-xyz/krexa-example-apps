import { NextResponse } from 'next/server';
import {
  KrexaGameClient,
  RequestBudget,
  formatFriendlyKrexaError,
  isRefused,
} from '../../../youVsKrexa/server/krexa.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const budget = new RequestBudget();

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const strategy = typeof body.strategy === 'string' ? body.strategy.trim() : '';
  if (!strategy) {
    return NextResponse.json({ error: 'Write a plain-English trading strategy first.' }, { status: 400 });
  }
  if (strategy.length > 1200) {
    return NextResponse.json({ error: 'Strategy must be 1,200 characters or fewer.' }, { status: 400 });
  }

  const endUserId =
    typeof body.endUserId === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(body.endUserId)
      ? body.endUserId
      : 'you_vs_krexa_player';
  const capital =
    typeof body.capital === 'number' && Number.isFinite(body.capital) && body.capital >= 10
      ? Math.round(body.capital)
      : 1000;
  const symbol =
    typeof body.symbol === 'string' && body.symbol.trim()
      ? body.symbol.trim().toUpperCase()
      : undefined;

  try {
    const client = new KrexaGameClient({
      apiKey: process.env.KREXA_KEY ?? '',
      budget,
    });

    const decoded = await client.decode(endUserId, { text: strategy });
    const stratObj =
      decoded.strategy && typeof decoded.strategy === 'object'
        ? (decoded.strategy as Record<string, unknown>)
        : undefined;

    const ruleSummary = {
      decodeId: decoded.id,
      confidence: decoded.confidence,
      backtestable: decoded.backtestable,
      summary: typeof decoded.summary === 'string' ? decoded.summary : null,
      symbol: typeof stratObj?.symbol === 'string' ? stratObj.symbol : symbol ?? null,
      cadence: typeof stratObj?.cadence === 'string' ? stratObj.cadence : null,
      ruleKind: typeof stratObj?.ruleKind === 'string' ? stratObj.ruleKind : null,
      notStated: Array.isArray(decoded.notStated) ? decoded.notStated : [],
    };

    if (decoded.backtestable === false) {
      return NextResponse.json({
        refused: true,
        reason:
          typeof decoded.notBacktestable === 'string' && decoded.notBacktestable.trim()
            ? decoded.notBacktestable
            : 'Add a coin, buy trigger, sell trigger, and how often to check.',
        ruleSummary,
        result: null,
        limits: budget.snapshot(),
      });
    }

    const bt = await client.backtest(endUserId, {
      decodeId: decoded.id,
      capital,
      assumeStandard: true,
      ...(symbol ? { symbol } : {}),
    });

    if (isRefused(bt)) {
      return NextResponse.json({
        refused: true,
        reason: bt.reason,
        ruleSummary,
        result: null,
        limits: budget.snapshot(),
      });
    }

    const netObj = bt.net && typeof bt.net === 'object' ? (bt.net as Record<string, unknown>) : undefined;
    const grossObj = bt.gross && typeof bt.gross === 'object' ? (bt.gross as Record<string, unknown>) : undefined;

    return NextResponse.json({
      refused: false,
      ruleSummary,
      result: {
        symbol: typeof bt.symbol === 'string' ? bt.symbol : symbol ?? null,
        from: typeof bt.from === 'string' ? bt.from : null,
        to: typeof bt.to === 'string' ? bt.to : null,
        capital,
        netPct: typeof netObj?.pct === 'number' ? netObj.pct : null,
        annualisedPct: typeof netObj?.annualisedPct === 'number' ? netObj.annualisedPct : null,
        grossPct: typeof grossObj?.pct === 'number' ? grossObj.pct : null,
        costDragPct: typeof bt.costDragPct === 'number' ? bt.costDragPct : null,
        costPaidUsd: typeof bt.costPaidUsd === 'number' ? bt.costPaidUsd : null,
        trades: typeof bt.trades === 'number' ? bt.trades : null,
        maxDrawdownPct: typeof bt.maxDrawdownPct === 'number' ? bt.maxDrawdownPct : null,
        benchmarkPct: typeof bt.benchmarkPct === 'number' ? bt.benchmarkPct : null,
      },
      limits: budget.snapshot(),
    });
  } catch (err) {
    const friendly = formatFriendlyKrexaError(err);
    return NextResponse.json(
      { error: friendly.message, code: friendly.code, limits: budget.snapshot() },
      { status: friendly.status },
    );
  }
}
