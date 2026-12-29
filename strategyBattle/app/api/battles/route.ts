import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { saveStoredBattle, toPublicBattleView } from '../../../src/battleStore.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface CreateBattleBody {
  redName?: unknown;
  redRule?: unknown;
  symbol?: unknown;
  capital?: unknown;
  from?: unknown;
  to?: unknown;
}

export async function POST(request: Request) {
  let body: CreateBattleBody;
  try {
    body = (await request.json()) as CreateBattleBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const redName =
    typeof body.redName === 'string' && body.redName.trim()
      ? body.redName.trim().slice(0, 60)
      : 'Red Corner';
  const redRule = typeof body.redRule === 'string' ? body.redRule.trim() : '';
  const symbol =
    typeof body.symbol === 'string' && body.symbol.trim()
      ? body.symbol.trim().toUpperCase().slice(0, 20)
      : 'BTC';
  const capital =
    typeof body.capital === 'number' && Number.isFinite(body.capital) && body.capital > 0
      ? body.capital
      : 1000;
  const from = typeof body.from === 'string' && body.from.trim() ? body.from.trim() : undefined;
  const to = typeof body.to === 'string' && body.to.trim() ? body.to.trim() : undefined;

  if (!redRule) {
    return NextResponse.json({ error: 'Enter your trading rule for Red Corner.' }, { status: 400 });
  }
  if (redRule.length > 800) {
    return NextResponse.json({ error: 'Rule must be 800 characters or fewer.' }, { status: 400 });
  }

  const id = randomUUID().slice(0, 8);
  const redEndUserId = `player_red_${randomUUID().slice(0, 12)}`;
  const battle = {
    id,
    createdAt: new Date().toISOString(),
    status: 'waiting' as const,
    symbol,
    capital,
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    redName,
    redRule,
    redEndUserId,
  };

  await saveStoredBattle(battle);
  return NextResponse.json({ battle: toPublicBattleView(battle) }, { status: 201 });
}
