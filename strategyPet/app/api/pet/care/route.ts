import { NextResponse } from 'next/server';
import {
  KrexaClient,
  RequestBudget,
  assertTestKeyOnly,
} from '../../../../../strategyBattle/shared/krexa.js';
import {
  addDiaryEntry,
  deletePet,
  getPetById,
  removeWaitlistEntry,
  updatePet,
} from '../../../../src/store.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const sharedBudget = new RequestBudget();

export async function POST(request: Request) {
  let body: { action?: unknown; petId?: unknown; waitlistId?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action = typeof body.action === 'string' ? body.action : '';

  if (action === 'remove_waitlist') {
    const waitlistId = typeof body.waitlistId === 'string' ? body.waitlistId : '';
    if (!waitlistId) return NextResponse.json({ error: 'Missing waitlistId.' }, { status: 400 });
    await removeWaitlistEntry(waitlistId);
    return NextResponse.json({ ok: true });
  }

  const petId = typeof body.petId === 'string' ? body.petId : '';
  const pet = await getPetById(petId);
  if (!pet) return NextResponse.json({ error: 'Pet not found.' }, { status: 404 });

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch {
    return NextResponse.json({ error: 'Missing a valid kxp_test_ API key on the server.' }, { status: 500 });
  }

  const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 30_000 });
  const BASE = 'https://api.krexa.xyz/api/v1/partner';

  try {
    if (action === 'pause') {
      const res = await fetch(`${BASE}/paper/${pet.paperAgentId}/pause`, {
        method: 'POST',
        headers: { 'X-API-Key': apiKey, 'Krexa-End-User': pet.ownerUserId },
      });
      if (!res.ok) throw new Error(`Could not pause paper agent (HTTP ${res.status}).`);
      const updated = await updatePet(pet.id, {
        status: 'paused',
        mood: 'resting',
        lastUpdatedAt: new Date().toISOString(),
      });
      await addDiaryEntry({
        petId: pet.id,
        kind: 'paused',
        mood: 'resting',
        note: `${pet.name} curled up to rest (paper agent paused).`,
        profitPct: pet.profitPct,
        trades: pet.trades,
      });
      return NextResponse.json({ pet: updated });
    }

    if (action === 'resume') {
      const res = await fetch(`${BASE}/paper/${pet.paperAgentId}/resume`, {
        method: 'POST',
        headers: { 'X-API-Key': apiKey, 'Krexa-End-User': pet.ownerUserId },
      });
      if (!res.ok) throw new Error(`Could not resume paper agent (HTTP ${res.status}).`);
      const updated = await updatePet(pet.id, {
        status: 'running',
        lastUpdatedAt: new Date().toISOString(),
      });
      await addDiaryEntry({
        petId: pet.id,
        kind: 'resumed',
        mood: pet.mood,
        note: `${pet.name} woke up and resumed watching its rule.`,
        profitPct: pet.profitPct,
        trades: pet.trades,
      });
      return NextResponse.json({ pet: updated });
    }

    if (action === 'stop') {
      await client.paperStop(pet.ownerUserId, pet.paperAgentId);
      const updated = await updatePet(pet.id, {
        status: 'stopped',
        mood: 'resting',
        retiredAt: new Date().toISOString(),
        lastUpdatedAt: new Date().toISOString(),
      });
      await addDiaryEntry({
        petId: pet.id,
        kind: 'stopped',
        mood: 'resting',
        note: `${pet.name} retired gently from paper trading. This slot is now free.`,
        profitPct: pet.profitPct,
        trades: pet.trades,
      });
      return NextResponse.json({ pet: updated });
    }

    if (action === 'delete') {
      try {
        await client.paperStop(pet.ownerUserId, pet.paperAgentId);
      } catch {
        // ignore if already stopped
      }
      await fetch(`${BASE}/paper/${pet.paperAgentId}`, {
        method: 'DELETE',
        headers: { 'X-API-Key': apiKey, 'Krexa-End-User': pet.ownerUserId },
      }).catch(() => {});
      await deletePet(pet.id);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Unknown care action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Care action failed.' },
      { status: 500 },
    );
  }
}
