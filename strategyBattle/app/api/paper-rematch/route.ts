import { NextResponse } from 'next/server';
import {
  KrexaClient,
  RequestBudget,
  assertTestKeyOnly,
  formatKrexaError,
} from '../../../shared/krexa.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Developer account cap from https://www.krexa.xyz/docs/partner/endpoints */
const MAX_ACTIVE_PAPER_AGENTS = 5;
const ACTIVE_STATUSES = new Set(['running', 'paused', 'active', 'pending', 'starting']);

const sharedBudget = new RequestBudget();

function extractAgentsList(payload: Record<string, unknown>): Array<Record<string, unknown>> {
  const candidates = [payload.agents, payload.items, payload.data];
  for (const c of candidates) {
    if (Array.isArray(c)) return c as Array<Record<string, unknown>>;
  }
  return [];
}

function countActiveAgents(payload: Record<string, unknown>): number {
  return extractAgentsList(payload).filter((a) => {
    const status = typeof a.status === 'string' ? a.status.toLowerCase() : '';
    return ACTIVE_STATUSES.has(status);
  }).length;
}

interface StartBody {
  redDecodeId?: unknown;
  blueDecodeId?: unknown;
  redName?: unknown;
  blueName?: unknown;
  redEndUserId?: unknown;
  blueEndUserId?: unknown;
  venue?: unknown;
  startUsd?: unknown;
}

export async function POST(request: Request) {
  let body: StartBody;
  try {
    body = (await request.json()) as StartBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const redDecodeId = typeof body.redDecodeId === 'string' ? body.redDecodeId.trim() : '';
  const blueDecodeId = typeof body.blueDecodeId === 'string' ? body.blueDecodeId.trim() : '';
  const redName = typeof body.redName === 'string' && body.redName.trim() ? body.redName.trim().slice(0, 48) : 'Red Corner';
  const blueName = typeof body.blueName === 'string' && body.blueName.trim() ? body.blueName.trim().slice(0, 48) : 'Blue Corner';
  const redEndUserId = typeof body.redEndUserId === 'string' && body.redEndUserId.trim() ? body.redEndUserId.trim() : 'strategy_battle_red';
  const blueEndUserId = typeof body.blueEndUserId === 'string' && body.blueEndUserId.trim() ? body.blueEndUserId.trim() : 'strategy_battle_blue';
  const venue = typeof body.venue === 'string' && body.venue.trim() ? body.venue.trim() : 'solana';
  const startUsd =
    typeof body.startUsd === 'number' && Number.isFinite(body.startUsd) && body.startUsd > 0
      ? body.startUsd
      : 1000;

  if (!redDecodeId || !blueDecodeId) {
    return NextResponse.json(
      { error: 'Both corners must be decoded before starting a paper-money rematch.' },
      { status: 400 },
    );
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
    const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 60_000 });

    // Respect the 5 running/paused paper agents limit across both corners.
    const [redList, blueList] = await Promise.all([
      client.paperList(redEndUserId),
      redEndUserId === blueEndUserId ? Promise.resolve({}) : client.paperList(blueEndUserId),
    ]);
    const activeCount = countActiveAgents(redList) + countActiveAgents(blueList);
    if (activeCount + 2 > MAX_ACTIVE_PAPER_AGENTS) {
      return NextResponse.json(
        {
          error: `Only ${Math.max(0, MAX_ACTIVE_PAPER_AGENTS - activeCount)} paper-agent slot(s) free (limit: ${MAX_ACTIVE_PAPER_AGENTS} running or paused). Stop an existing match first.`,
          activeCount,
          limit: MAX_ACTIVE_PAPER_AGENTS,
        },
        { status: 429 },
      );
    }

    const [redRes, blueRes] = await Promise.all([
      client.paperStart(redEndUserId, {
        decodeId: redDecodeId,
        venue,
        name: `${redName} (Red)`.slice(0, 60),
        startUsd,
      }),
      client.paperStart(blueEndUserId, {
        decodeId: blueDecodeId,
        venue,
        name: `${blueName} (Blue)`.slice(0, 60),
        startUsd,
      }),
    ]);

    return NextResponse.json({
      redAgentId: redRes.agent?.id ?? (redRes as { id?: string }).id,
      blueAgentId: blueRes.agent?.id ?? (blueRes as { id?: string }).id,
      redEndUserId,
      blueEndUserId,
      venue,
      startUsd,
      limit: MAX_ACTIVE_PAPER_AGENTS,
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatKrexaError(err, apiKey) },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const redId = url.searchParams.get('redId') ?? '';
  const blueId = url.searchParams.get('blueId') ?? '';
  const redEndUserId = url.searchParams.get('redEndUserId') ?? 'strategy_battle_red';
  const blueEndUserId = url.searchParams.get('blueEndUserId') ?? 'strategy_battle_blue';

  if (!redId || !blueId) {
    return NextResponse.json({ error: 'redId and blueId are required.' }, { status: 400 });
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
    const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 30_000 });
    const [redSummary, blueSummary] = await Promise.all([
      client.paperSummary(redEndUserId, redId),
      client.paperSummary(blueEndUserId, blueId),
    ]);
    return NextResponse.json({ redSummary, blueSummary });
  } catch (err) {
    return NextResponse.json(
      { error: formatKrexaError(err, apiKey) },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  let body: {
    redId?: unknown;
    blueId?: unknown;
    redEndUserId?: unknown;
    blueEndUserId?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const redId = typeof body.redId === 'string' ? body.redId.trim() : '';
  const blueId = typeof body.blueId === 'string' ? body.blueId.trim() : '';
  const redEndUserId = typeof body.redEndUserId === 'string' && body.redEndUserId.trim() ? body.redEndUserId.trim() : 'strategy_battle_red';
  const blueEndUserId = typeof body.blueEndUserId === 'string' && body.blueEndUserId.trim() ? body.blueEndUserId.trim() : 'strategy_battle_blue';

  if (!redId || !blueId) {
    return NextResponse.json({ error: 'redId and blueId are required.' }, { status: 400 });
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
    const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 30_000 });
    const [redStop, blueStop] = await Promise.all([
      client.paperStop(redEndUserId, redId),
      client.paperStop(blueEndUserId, blueId),
    ]);
    return NextResponse.json({ stopped: true, redStop, blueStop });
  } catch (err) {
    return NextResponse.json(
      { error: formatKrexaError(err, apiKey) },
      { status: 500 },
    );
  }
}
