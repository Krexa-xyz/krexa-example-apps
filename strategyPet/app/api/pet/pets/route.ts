import { NextResponse } from 'next/server';
import {
  KrexaClient,
  RequestBudget,
  assertTestKeyOnly,
} from '../../../../../strategyBattle/shared/krexa.js';
import { computePetMood, computeProfitPct, fmtPct, MAX_ACTIVE_PETS } from '../../../../src/mood.js';
import {
  addDiaryEntry,
  getStorageMode,
  listDiary,
  listPets,
  listWaitlist,
  updatePet,
} from '../../../../src/store.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const sharedBudget = new RequestBudget();
const POLL_CACHE_MS = 60_000;

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const forceRefresh = url.searchParams.get('refresh') === '1';
    const includeDiary = url.searchParams.get('diary') === '1';
    const petId = url.searchParams.get('petId') ?? undefined;

    const pets = await listPets();
    const nowMs = Date.now();

    let apiKey: string | null = null;
    try {
      apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
    } catch {
      apiKey = null;
    }

    const updatedPets = [];
    for (const pet of pets) {
      const ageMs = nowMs - Date.parse(pet.lastUpdatedAt || '0');
      const shouldPoll =
        Boolean(apiKey) &&
        pet.status !== 'stopped' &&
        (forceRefresh || ageMs > POLL_CACHE_MS);

      if (!shouldPoll || !apiKey) {
        updatedPets.push(pet);
        continue;
      }

      try {
        const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 30_000 });
        const summary = await client.paperSummary(pet.ownerUserId, pet.paperAgentId);

        const totalUsd =
          typeof summary.totalUsd === 'number' ? summary.totalUsd : pet.totalUsd;
        const startUsd =
          typeof summary.depositedUsd === 'number' && summary.depositedUsd > 0
            ? summary.depositedUsd
            : pet.startUsd;
        const profitUsd =
          typeof summary.profitUsd === 'number' ? summary.profitUsd : totalUsd - startUsd;
        const trades = typeof summary.trades === 'number' ? summary.trades : pet.trades;
        const runs = typeof summary.runs === 'number' ? summary.runs : pet.runs;
        const profitPct = computeProfitPct(totalUsd, startUsd);
        const mood = computePetMood({ status: pet.status, trades, profitPct });

        const lastDecision =
          summary.lastDecision && typeof summary.lastDecision === 'object'
            ? (summary.lastDecision as Record<string, unknown>)
            : null;
        const decAt = typeof lastDecision?.at === 'string' ? lastDecision.at : pet.lastDecisionAt;
        const decAction =
          typeof lastDecision?.action === 'string' ? lastDecision.action : pet.lastDecisionAction;
        const decReason =
          typeof lastDecision?.reason === 'string' ? lastDecision.reason : pet.lastDecisionReason;

        const nowIso = new Date().toISOString();

        // Record real diary entries only when something genuinely changed
        if (trades > pet.trades) {
          await addDiaryEntry({
            petId: pet.id,
            kind: 'trade',
            mood,
            note: `Completed trade #${trades}. Balance is now $${totalUsd.toFixed(2)} (${fmtPct(profitPct)}).`,
            profitPct,
            trades,
          });
        }
        if (mood !== pet.mood) {
          await addDiaryEntry({
            petId: pet.id,
            kind: 'mood_change',
            mood,
            note: `Mood shifted from ${pet.mood} to ${mood} at ${fmtPct(profitPct)} (${trades} trades).`,
            profitPct,
            trades,
          });
        } else if (decAt && decAt !== pet.lastDecisionAt && decReason) {
          await addDiaryEntry({
            petId: pet.id,
            kind: 'decision',
            mood,
            note: `Check-in (${decAction ?? 'held'}): ${decReason}`,
            profitPct,
            trades,
          });
        }

        const saved = await updatePet(pet.id, {
          totalUsd,
          profitUsd,
          profitPct,
          trades,
          runs,
          mood,
          lastDecisionAt: decAt,
          lastDecisionAction: decAction,
          lastDecisionReason: decReason,
          lastUpdatedAt: nowIso,
        });
        updatedPets.push(saved ?? pet);
      } catch {
        updatedPets.push(pet);
      }
    }

    const activeCount = updatedPets.filter(
      (p) => p.status === 'running' || p.status === 'paused',
    ).length;
    const diary = includeDiary ? await listDiary(petId) : [];
    const waitlist = await listWaitlist();

    return NextResponse.json({
      storageMode: getStorageMode(),
      activeCount,
      maxActive: MAX_ACTIVE_PETS,
      isTerrariumFull: activeCount >= MAX_ACTIVE_PETS,
      pets: updatedPets,
      diary,
      waitlist,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Could not load Strategy Pet habitat.' },
      { status: 500 },
    );
  }
}
