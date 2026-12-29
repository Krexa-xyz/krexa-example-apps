import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  KrexaClient,
  RequestBudget,
  assertTestKeyOnly,
  formatKrexaError,
  isRefused,
} from '../../../../shared/krexa.js';
import {
  getStoredBattle,
  saveStoredBattle,
  toPublicBattleView,
} from '../../../../src/battleStore.js';
import {
  judgeBattle,
  type BattleRecord,
  type Corner,
  type FighterResult,
} from '../../../../src/judge.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const sharedBudget = new RequestBudget();

function numOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function sampleCurve(raw: unknown, maxPoints = 240): Array<{ day: string; equity: number }> {
  if (!Array.isArray(raw)) return [];
  const points = raw.filter(
    (p): p is { day: string; equity: number } =>
      Boolean(p) &&
      typeof p === 'object' &&
      typeof (p as { day?: unknown }).day === 'string' &&
      typeof (p as { equity?: unknown }).equity === 'number' &&
      Number.isFinite((p as { equity: number }).equity),
  );
  if (points.length <= maxPoints) return points;
  const step = (points.length - 1) / (maxPoints - 1);
  return Array.from({ length: maxPoints }, (_, i) => points[Math.round(i * step)]!);
}

async function runFighter(
  client: KrexaClient,
  apiKey: string,
  endUserId: string,
  corner: Corner,
  name: string,
  rule: string,
  shared: { symbol: string; capital: number; from?: string; to?: string },
): Promise<FighterResult> {
  try {
    // Stable Krexa-End-User per player; Idempotency-Key attached automatically by KrexaClient on POST /decode.
    const decoded = await client.decode(endUserId, { text: rule });

    if (decoded.backtestable === false) {
      return {
        corner,
        name,
        rule,
        endUserId,
        status: 'refused',
        decodeId: decoded.id,
        confidence: decoded.confidence,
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
      };
    }

    const bt = await client.backtest(endUserId, {
      decodeId: decoded.id,
      capital: shared.capital,
      symbol: shared.symbol,
      assumeStandard: true,
      ...(shared.from ? { from: shared.from } : {}),
      ...(shared.to ? { to: shared.to } : {}),
    });

    if (isRefused(bt)) {
      return {
        corner,
        name,
        rule,
        endUserId,
        status: 'refused',
        decodeId: decoded.id,
        confidence: decoded.confidence,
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
    }

    const netObj =
      bt.net && typeof bt.net === 'object' ? (bt.net as Record<string, unknown>) : undefined;
    const grossObj =
      bt.gross && typeof bt.gross === 'object' ? (bt.gross as Record<string, unknown>) : undefined;

    return {
      corner,
      name,
      rule,
      endUserId,
      status: 'completed',
      decodeId: decoded.id,
      confidence: decoded.confidence,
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
  } catch (err) {
    return {
      corner,
      name,
      rule,
      endUserId,
      status: 'error',
      netPct: null,
      annualisedPct: null,
      maxDrawdownPct: null,
      costDragPct: null,
      trades: null,
      benchmarkPct: null,
      refusalReason: null,
      error: formatKrexaError(err, apiKey),
    };
  }
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const battle = await getStoredBattle(id);
  if (!battle) {
    return NextResponse.json({ error: 'Battle not found.' }, { status: 404 });
  }
  return NextResponse.json({ battle: toPublicBattleView(battle) });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const battle = await getStoredBattle(id);
  if (!battle) {
    return NextResponse.json({ error: 'Battle not found.' }, { status: 404 });
  }
  if (battle.status === 'complete' && battle.record) {
    return NextResponse.json({ battle: toPublicBattleView(battle) });
  }

  let body: { blueName?: unknown; blueRule?: unknown };
  try {
    body = (await request.json()) as { blueName?: unknown; blueRule?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const blueName =
    typeof body.blueName === 'string' && body.blueName.trim()
      ? body.blueName.trim().slice(0, 60)
      : 'Blue Corner';
  const blueRule = typeof body.blueRule === 'string' ? body.blueRule.trim() : '';
  if (!blueRule) {
    return NextResponse.json({ error: 'Enter your trading rule for Blue Corner.' }, { status: 400 });
  }
  if (blueRule.length > 800) {
    return NextResponse.json({ error: 'Rule must be 800 characters or fewer.' }, { status: 400 });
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

  const blueEndUserId = battle.blueEndUserId ?? `player_blue_${randomUUID().slice(0, 12)}`;
  battle.blueName = blueName;
  battle.blueRule = blueRule;
  battle.blueEndUserId = blueEndUserId;
  await saveStoredBattle(battle);

  const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 90_000 });
  const shared = {
    symbol: battle.symbol,
    capital: battle.capital,
    ...(battle.from ? { from: battle.from } : {}),
    ...(battle.to ? { to: battle.to } : {}),
  };

  const [red, blue] = await Promise.all([
    runFighter(client, apiKey, battle.redEndUserId, 'red', battle.redName, battle.redRule, shared),
    runFighter(client, apiKey, blueEndUserId, 'blue', blueName, blueRule, shared),
  ]);

  const judgement = judgeBattle(red, blue);
  const record: BattleRecord = {
    id: battle.id,
    createdAt: new Date().toISOString(),
    symbol: battle.symbol,
    capital: battle.capital,
    ...(battle.from ? { from: battle.from } : {}),
    ...(battle.to ? { to: battle.to } : {}),
    red,
    blue,
    judgement,
  };

  battle.status = 'complete';
  battle.record = record;
  await saveStoredBattle(battle);

  return NextResponse.json({ battle: toPublicBattleView(battle) });
}
