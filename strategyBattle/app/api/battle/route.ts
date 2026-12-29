import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  KrexaClient,
  RequestBudget,
  assertTestKeyOnly,
  formatKrexaError,
  isRefused,
} from '../../../shared/krexa.js';
import {
  judgeBattle,
  type BattleRecord,
  type Corner,
  type FighterResult,
} from '../../../src/judge.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const sharedBudget = new RequestBudget();

export async function GET() {
  return NextResponse.json({ budget: sharedBudget.snapshot() });
}

interface BattleRequestBody {
  redName?: unknown;
  redRule?: unknown;
  blueName?: unknown;
  blueRule?: unknown;
  symbol?: unknown;
  capital?: unknown;
  from?: unknown;
  to?: unknown;
}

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
  corner: Corner,
  name: string,
  rule: string,
  shared: { symbol: string; capital: number; from?: string; to?: string },
  onStage: (stage: string) => void,
): Promise<FighterResult> {
  try {
    const playerId = `player_${corner}_${randomUUID().slice(0, 12)}`;
    onStage(`Decoding ${name}`);
    const decoded = await client.decode(playerId, { text: rule });

    if (decoded.backtestable === false) {
      return {
        corner,
        name,
        rule,
        endUserId: playerId,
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

    onStage(`Backtesting ${name} on ${shared.symbol}`);
    const bt = await client.backtest(playerId, {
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
        status: 'refused',
        decodeId: decoded.id,
        confidence: decoded.confidence,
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

    return {
      corner,
      name,
      rule,
      status: 'completed',
      decodeId: decoded.id,
      confidence: decoded.confidence,
      netPct: typeof bt.net === 'number' ? bt.net : numOrNull(netObj?.pct),
      annualisedPct: numOrNull(netObj?.annualisedPct),
      maxDrawdownPct: numOrNull(bt.maxDrawdownPct),
      costDragPct: numOrNull(bt.costDragPct),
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

export async function POST(request: Request) {
  let body: BattleRequestBody;
  try {
    body = (await request.json()) as BattleRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const redName = typeof body.redName === 'string' && body.redName.trim() ? body.redName.trim().slice(0, 60) : 'Red Corner';
  const blueName = typeof body.blueName === 'string' && body.blueName.trim() ? body.blueName.trim().slice(0, 60) : 'Blue Corner';
  const redRule = typeof body.redRule === 'string' ? body.redRule.trim() : '';
  const blueRule = typeof body.blueRule === 'string' ? body.blueRule.trim() : '';
  const symbol = typeof body.symbol === 'string' && body.symbol.trim() ? body.symbol.trim().toUpperCase().slice(0, 20) : 'BTC';
  const capital = typeof body.capital === 'number' && Number.isFinite(body.capital) && body.capital > 0 ? body.capital : 1000;
  const from = typeof body.from === 'string' && body.from.trim() ? body.from.trim() : undefined;
  const to = typeof body.to === 'string' && body.to.trim() ? body.to.trim() : undefined;

  if (!redRule || !blueRule) {
    return NextResponse.json({ error: 'Both corners need a trading rule.' }, { status: 400 });
  }
  if (redRule.length > 800 || blueRule.length > 800) {
    return NextResponse.json({ error: 'Rules must be 800 characters or fewer.' }, { status: 400 });
  }

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch (err) {
    return NextResponse.json(
      { error: formatKrexaError(err, process.env.KREXA_KEY), budget: sharedBudget.snapshot() },
      { status: 500 },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };

      try {
        const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 90_000 });
        send({ type: 'start', budget: client.getBudgetSnapshot() });

        const shared = { symbol, capital, ...(from ? { from } : {}), ...(to ? { to } : {}) };

        const [red, blue] = await Promise.all([
          runFighter(client, apiKey, 'red', redName, redRule, shared, (stage) => {
            send({ type: 'stage', corner: 'red', message: stage, budget: client.getBudgetSnapshot() });
          }),
          runFighter(client, apiKey, 'blue', blueName, blueRule, shared, (stage) => {
            send({ type: 'stage', corner: 'blue', message: stage, budget: client.getBudgetSnapshot() });
          }),
        ]);

        send({ type: 'stage', corner: 'both', message: 'Judges tallying the scorecards…', budget: client.getBudgetSnapshot() });
        const judgement = judgeBattle(red, blue);
        const record: BattleRecord = {
          id: randomUUID().slice(0, 8),
          createdAt: new Date().toISOString(),
          symbol,
          capital,
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
          red,
          blue,
          judgement,
        };

        send({ type: 'done', record, budget: client.getBudgetSnapshot() });
      } catch (err) {
        send({
          type: 'error',
          error: formatKrexaError(err, apiKey),
          budget: sharedBudget.snapshot(),
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
