import { NextResponse } from 'next/server';
import {
  KrexaClient,
  KrexaPartnerError,
  RequestBudget,
  assertTestKeyOnly,
  nextUtcMidnightIso,
} from '../../../../../strategyBattle/shared/krexa.js';
import {
  computePetMood,
  computeProfitPct,
  MAX_ACTIVE_PETS,
  type PetSpecies,
} from '../../../../src/mood.js';
import {
  addDiaryEntry,
  addToWaitlist,
  countActivePets,
  insertPet,
} from '../../../../src/store.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const sharedBudget = new RequestBudget();
const END_USER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
const SPECIES_SET = new Set<PetSpecies>(['sprout', 'pebble', 'cloud']);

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
      return { message: 'Rate limited by Krexa. Wait a few seconds and try hatching again.', status: 429 };
    }
    return { message: err.message || 'Krexa could not hatch this pet right now.', status };
  }
  return {
    message: err instanceof Error ? err.message : 'Could not hatch this pet right now.',
    status: 500,
  };
}

export async function POST(request: Request) {
  let body: {
    name?: unknown;
    species?: unknown;
    ruleText?: unknown;
    ownerUserId?: unknown;
    joinWaitlist?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 48) : '';
  const species =
    typeof body.species === 'string' && SPECIES_SET.has(body.species as PetSpecies)
      ? (body.species as PetSpecies)
      : 'sprout';
  const ruleText = typeof body.ruleText === 'string' ? body.ruleText.trim() : '';
  const ownerUserId =
    typeof body.ownerUserId === 'string' && END_USER_RE.test(body.ownerUserId)
      ? body.ownerUserId
      : 'strategy_pet_user';

  if (!name) return NextResponse.json({ error: 'Give your pet a name first.' }, { status: 400 });
  if (!ruleText) return NextResponse.json({ error: 'Write a plain-English trading rule.' }, { status: 400 });

  const activeCount = await countActivePets();
  if (activeCount >= MAX_ACTIVE_PETS) {
    if (body.joinWaitlist) {
      const waitEntry = await addToWaitlist({
        ownerUserId,
        name,
        species,
        ruleText,
        venue: 'solana',
      });
      return NextResponse.json(
        { terrariumFull: true, waitlisted: waitEntry },
        { status: 202 },
      );
    }
    return NextResponse.json(
      {
        error: `Terrarium full (${activeCount}/${MAX_ACTIVE_PETS} running or paused). Retire a pet or join the waiting list.`,
        terrariumFull: true,
      },
      { status: 409 },
    );
  }

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch {
    return NextResponse.json({ error: 'Missing a valid kxp_test_ API key on the server.' }, { status: 500 });
  }

  try {
    const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 90_000 });
    const decoded = await client.decode(ownerUserId, { text: ruleText });

    if (decoded.deployable === false) {
      return NextResponse.json(
        {
          error:
            typeof decoded.deployRefusal === 'string' && decoded.deployRefusal.trim()
              ? decoded.deployRefusal
              : 'This rule cannot run on the Solana paper venue. Try a supported token like SOL.',
        },
        { status: 400 },
      );
    }

    const paperRes = await client.paperStart(ownerUserId, {
      decodeId: decoded.id,
      venue: 'solana',
      name,
      startUsd: 1000,
    });

    const agent = (paperRes.agent ?? paperRes) as Record<string, unknown>;
    const paperAgentId = typeof agent.id === 'string' ? agent.id : '';
    if (!paperAgentId) {
      return NextResponse.json({ error: 'Krexa did not return a paper agent id.' }, { status: 502 });
    }

    const startUsd = typeof agent.startUsd === 'number' ? agent.startUsd : 1000;
    const totalUsd = typeof agent.totalUsd === 'number' ? agent.totalUsd : startUsd;
    const profitUsd = typeof agent.profitUsd === 'number' ? agent.profitUsd : 0;
    const trades = typeof agent.trades === 'number' ? agent.trades : 0;
    const profitPct = computeProfitPct(totalUsd, startUsd);
    const mood = computePetMood({ status: 'running', trades, profitPct });

    const pet = await insertPet({
      ownerUserId,
      paperAgentId,
      name,
      species,
      venue: 'solana',
      symbol: typeof agent.symbol === 'string' ? agent.symbol : null,
      ruleText,
      decodeId: decoded.id,
      status: 'running',
      startUsd,
      totalUsd,
      profitUsd,
      profitPct,
      trades,
      runs: 1,
      mood,
      lastDecisionAt: typeof agent.lastDecisionAt === 'string' ? agent.lastDecisionAt : null,
      lastDecisionAction: 'held',
      lastDecisionReason: typeof agent.lastReason === 'string' ? agent.lastReason : null,
      lastUpdatedAt: new Date().toISOString(),
    });

    await addDiaryEntry({
      petId: pet.id,
      kind: 'hatched',
      mood,
      note: `${pet.name} hatched with $1,000 of pretend money (${pet.symbol ?? 'SOL'} on solana). Starting mood: ${mood}.`,
      profitPct,
      trades,
    });

    return NextResponse.json({ pet }, { status: 201 });
  } catch (err) {
    const friendly = friendlyError(err);
    return NextResponse.json({ error: friendly.message }, { status: friendly.status });
  }
}
