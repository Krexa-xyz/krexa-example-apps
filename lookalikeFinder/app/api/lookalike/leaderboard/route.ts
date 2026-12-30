import { NextResponse } from 'next/server';
import {
  assertTestKeyOnly,
  nextUtcMidnightIso,
} from '../../../../../strategyBattle/shared/krexa.js';
import type { LeaderboardEntry } from '../../../../src/species';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const BASE_URL = 'https://api.krexa.xyz/api/v1/partner';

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

function normalizeEntry(raw: Record<string, unknown>, fallbackRank: number): LeaderboardEntry {
  const pnlUsdc = typeof raw.pnlUsdc === 'number' && Number.isFinite(raw.pnlUsdc) ? raw.pnlUsdc : null;
  const depositUsdc =
    typeof raw.depositUsdc === 'number' && Number.isFinite(raw.depositUsdc) && raw.depositUsdc > 0
      ? raw.depositUsdc
      : null;
  const derivedReturnPct =
    pnlUsdc !== null && depositUsdc !== null ? (pnlUsdc / depositUsdc) * 100 : null;

  return {
    rank: typeof raw.rank === 'number' ? raw.rank : fallbackRank,
    agentPubkey: typeof raw.agentPubkey === 'string' ? raw.agentPubkey : `entry-${fallbackRank}`,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : `Entry #${fallbackRank}`,
    market: typeof raw.market === 'string' ? raw.market : 'unknown',
    strategy: typeof raw.strategy === 'string' ? raw.strategy : 'Trader',
    pnlUsdc,
    depositUsdc,
    derivedReturnPct,
    totalTrades:
      typeof raw.totalTrades === 'number' && Number.isFinite(raw.totalTrades) ? raw.totalTrades : null,
    settledTrades:
      typeof raw.settledTrades === 'number' && Number.isFinite(raw.settledTrades)
        ? raw.settledTrades
        : null,
    alphaScore:
      typeof raw.alphaScore === 'number' && Number.isFinite(raw.alphaScore) ? raw.alphaScore : null,
    exited: Boolean(raw.exited),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : null,
  };
}

export async function GET() {
  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch {
    return NextResponse.json(
      { error: 'Missing a valid kxp_test_ API key on the server. Check KREXA_KEY and reload.' },
      { status: 500 },
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${BASE_URL}/leaderboard`, {
      headers: {
        'X-API-Key': apiKey,
        'Krexa-End-User': 'lookalike_leaderboard',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return NextResponse.json(
      {
        error: isTimeout
          ? 'The leaderboard took too long to respond. Please try again.'
          : 'Could not reach the public leaderboard right now. Please try again.',
      },
      { status: isTimeout ? 504 : 502 },
    );
  }

  if (!upstream.ok) {
    if (upstream.status === 429) {
      const retryAfter = upstream.headers.get('Retry-After');
      return NextResponse.json(
        {
          error: retryAfter
            ? `Too many requests. Wait ${retryAfter} seconds and reload the leaderboard.`
            : `Daily limit or rate limit reached. Try again shortly or after ${formatUtcReset()}.`,
        },
        { status: 429 },
      );
    }
    if (upstream.status === 401 || upstream.status === 403) {
      return NextResponse.json(
        { error: 'The server API key was rejected or lacks permission to read the leaderboard.' },
        { status: upstream.status },
      );
    }
    return NextResponse.json(
      { error: 'The public leaderboard returned a temporary error. Please try again.' },
      { status: upstream.status >= 400 ? upstream.status : 500 },
    );
  }

  const data = (await upstream.json()) as {
    leaderboard?: unknown;
    total?: unknown;
    generatedAt?: unknown;
    poolDegraded?: unknown;
  };

  const rows = Array.isArray(data.leaderboard) ? data.leaderboard : [];
  const entries = rows
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r, i) => normalizeEntry(r, i + 1));

  return NextResponse.json({
    entries,
    total: typeof data.total === 'number' ? data.total : entries.length,
    generatedAt: typeof data.generatedAt === 'string' ? data.generatedAt : null,
    poolDegraded: Boolean(data.poolDegraded),
  });
}
