import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { PetMood, PetSpecies } from './mood.js';

export type StorageMode = 'supabase' | 'local_file';

export interface StoredPet {
  id: string;
  ownerUserId: string;
  paperAgentId: string;
  name: string;
  species: PetSpecies;
  venue: string;
  symbol: string | null;
  ruleText: string;
  decodeId: string;
  status: 'running' | 'paused' | 'stopped';
  startUsd: number;
  totalUsd: number;
  profitUsd: number;
  profitPct: number;
  trades: number;
  runs: number;
  mood: PetMood;
  lastDecisionAt: string | null;
  lastDecisionAction: string | null;
  lastDecisionReason: string | null;
  lastUpdatedAt: string;
  createdAt: string;
  retiredAt: string | null;
}

export interface StoredDiaryEntry {
  id: string;
  petId: string;
  kind: 'hatched' | 'mood_change' | 'trade' | 'decision' | 'paused' | 'resumed' | 'stopped';
  mood: PetMood;
  note: string;
  profitPct: number | null;
  trades: number | null;
  createdAt: string;
}

export interface WaitlistEntry {
  id: string;
  ownerUserId: string;
  name: string;
  species: PetSpecies;
  ruleText: string;
  venue: string;
  createdAt: string;
}

interface LocalDb {
  pets: StoredPet[];
  diary: StoredDiaryEntry[];
  waitlist: WaitlistEntry[];
}

const LOCAL_DB_PATH = '/tmp/strategy-pet-store.json';

function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key ? { url: url.replace(/\/+$/, ''), key } : null;
}

export function getStorageMode(): StorageMode {
  return supabaseConfig() ? 'supabase' : 'local_file';
}

function readLocalDb(): LocalDb {
  if (!existsSync(LOCAL_DB_PATH)) {
    return { pets: [], diary: [], waitlist: [] };
  }
  try {
    const raw = readFileSync(LOCAL_DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDb>;
    return {
      pets: Array.isArray(parsed.pets) ? parsed.pets : [],
      diary: Array.isArray(parsed.diary) ? parsed.diary : [],
      waitlist: Array.isArray(parsed.waitlist) ? parsed.waitlist : [],
    };
  } catch {
    return { pets: [], diary: [], waitlist: [] };
  }
}

function writeLocalDb(db: LocalDb): void {
  writeFileSync(LOCAL_DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

async function sbFetch(path: string, init?: RequestInit): Promise<Response> {
  const cfg = supabaseConfig();
  if (!cfg) throw new Error('Supabase not configured');
  return fetch(`${cfg.url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });
}

function mapPetRow(r: Record<string, unknown>): StoredPet {
  return {
    id: String(r.id),
    ownerUserId: String(r.owner_user_id),
    paperAgentId: String(r.paper_agent_id),
    name: String(r.name),
    species: (String(r.species) as PetSpecies) || 'sprout',
    venue: String(r.venue ?? 'solana'),
    symbol: typeof r.symbol === 'string' ? r.symbol : null,
    ruleText: String(r.rule_text),
    decodeId: String(r.decode_id),
    status: (String(r.status) as StoredPet['status']) || 'running',
    startUsd: Number(r.start_usd ?? 1000),
    totalUsd: Number(r.total_usd ?? 1000),
    profitUsd: Number(r.profit_usd ?? 0),
    profitPct: Number(r.profit_pct ?? 0),
    trades: Number(r.trades ?? 0),
    runs: Number(r.runs ?? 0),
    mood: (String(r.mood) as PetMood) || 'resting',
    lastDecisionAt: typeof r.last_decision_at === 'string' ? r.last_decision_at : null,
    lastDecisionAction: typeof r.last_decision_action === 'string' ? r.last_decision_action : null,
    lastDecisionReason: typeof r.last_decision_reason === 'string' ? r.last_decision_reason : null,
    lastUpdatedAt: String(r.last_updated_at),
    createdAt: String(r.created_at),
    retiredAt: typeof r.retired_at === 'string' ? r.retired_at : null,
  };
}

function mapDiaryRow(r: Record<string, unknown>): StoredDiaryEntry {
  return {
    id: String(r.id),
    petId: String(r.pet_id),
    kind: (String(r.kind) as StoredDiaryEntry['kind']) || 'decision',
    mood: (String(r.mood) as PetMood) || 'resting',
    note: String(r.note),
    profitPct: typeof r.profit_pct === 'number' ? r.profit_pct : null,
    trades: typeof r.trades === 'number' ? r.trades : null,
    createdAt: String(r.created_at),
  };
}

function mapWaitlistRow(r: Record<string, unknown>): WaitlistEntry {
  return {
    id: String(r.id),
    ownerUserId: String(r.owner_user_id),
    name: String(r.name),
    species: (String(r.species) as PetSpecies) || 'sprout',
    ruleText: String(r.rule_text),
    venue: String(r.venue ?? 'solana'),
    createdAt: String(r.created_at),
  };
}

export async function listPets(): Promise<StoredPet[]> {
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch('strategy_pets?select=*&order=created_at.desc');
    if (!res.ok) throw new Error(`Supabase listPets failed (${res.status}).`);
    return ((await res.json()) as Array<Record<string, unknown>>).map(mapPetRow);
  }
  return [...readLocalDb().pets].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getPetById(id: string): Promise<StoredPet | null> {
  const pets = await listPets();
  return pets.find((p) => p.id === id) ?? null;
}

export async function countActivePets(): Promise<number> {
  const pets = await listPets();
  return pets.filter((p) => p.status === 'running' || p.status === 'paused').length;
}

export async function insertPet(input: Omit<StoredPet, 'id' | 'createdAt' | 'retiredAt'>): Promise<StoredPet> {
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch('strategy_pets', {
      method: 'POST',
      body: JSON.stringify({
        owner_user_id: input.ownerUserId,
        paper_agent_id: input.paperAgentId,
        name: input.name,
        species: input.species,
        venue: input.venue,
        symbol: input.symbol,
        rule_text: input.ruleText,
        decode_id: input.decodeId,
        status: input.status,
        start_usd: input.startUsd,
        total_usd: input.totalUsd,
        profit_usd: input.profitUsd,
        profit_pct: input.profitPct,
        trades: input.trades,
        runs: input.runs,
        mood: input.mood,
        last_decision_at: input.lastDecisionAt,
        last_decision_action: input.lastDecisionAction,
        last_decision_reason: input.lastDecisionReason,
        last_updated_at: input.lastUpdatedAt,
      }),
    });
    if (!res.ok) throw new Error(`Failed to save pet (${res.status}).`);
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return mapPetRow(rows[0]!);
  }
  const db = readLocalDb();
  const pet: StoredPet = {
    ...input,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    retiredAt: null,
  };
  db.pets.push(pet);
  writeLocalDb(db);
  return pet;
}

export async function updatePet(id: string, patch: Partial<StoredPet>): Promise<StoredPet | null> {
  if (getStorageMode() === 'supabase') {
    const body: Record<string, unknown> = {};
    if (patch.status !== undefined) body.status = patch.status;
    if (patch.totalUsd !== undefined) body.total_usd = patch.totalUsd;
    if (patch.profitUsd !== undefined) body.profit_usd = patch.profitUsd;
    if (patch.profitPct !== undefined) body.profit_pct = patch.profitPct;
    if (patch.trades !== undefined) body.trades = patch.trades;
    if (patch.runs !== undefined) body.runs = patch.runs;
    if (patch.mood !== undefined) body.mood = patch.mood;
    if (patch.lastDecisionAt !== undefined) body.last_decision_at = patch.lastDecisionAt;
    if (patch.lastDecisionAction !== undefined) body.last_decision_action = patch.lastDecisionAction;
    if (patch.lastDecisionReason !== undefined) body.last_decision_reason = patch.lastDecisionReason;
    if (patch.lastUpdatedAt !== undefined) body.last_updated_at = patch.lastUpdatedAt;
    if (patch.retiredAt !== undefined) body.retired_at = patch.retiredAt;

    const res = await sbFetch(`strategy_pets?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return rows[0] ? mapPetRow(rows[0]) : null;
  }
  const db = readLocalDb();
  const idx = db.pets.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  db.pets[idx] = { ...db.pets[idx]!, ...patch };
  writeLocalDb(db);
  return db.pets[idx]!;
}

export async function deletePet(id: string): Promise<void> {
  if (getStorageMode() === 'supabase') {
    await sbFetch(`strategy_pets?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    return;
  }
  const db = readLocalDb();
  db.pets = db.pets.filter((p) => p.id !== id);
  db.diary = db.diary.filter((d) => d.petId !== id);
  writeLocalDb(db);
}

export async function addDiaryEntry(input: Omit<StoredDiaryEntry, 'id' | 'createdAt'>): Promise<StoredDiaryEntry> {
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch('strategy_pet_diary', {
      method: 'POST',
      body: JSON.stringify({
        pet_id: input.petId,
        kind: input.kind,
        mood: input.mood,
        note: input.note,
        profit_pct: input.profitPct,
        trades: input.trades,
      }),
    });
    if (!res.ok) throw new Error(`Failed to add diary entry (${res.status}).`);
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return mapDiaryRow(rows[0]!);
  }
  const db = readLocalDb();
  const entry: StoredDiaryEntry = {
    ...input,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  };
  db.diary.push(entry);
  writeLocalDb(db);
  return entry;
}

export async function listDiary(petId?: string): Promise<StoredDiaryEntry[]> {
  if (getStorageMode() === 'supabase') {
    const filter = petId ? `&pet_id=eq.${encodeURIComponent(petId)}` : '';
    const res = await sbFetch(`strategy_pet_diary?select=*${filter}&order=created_at.desc`);
    if (!res.ok) return [];
    return ((await res.json()) as Array<Record<string, unknown>>).map(mapDiaryRow);
  }
  const all = readLocalDb().diary;
  const filtered = petId ? all.filter((d) => d.petId === petId) : all;
  return [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listWaitlist(): Promise<WaitlistEntry[]> {
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch('strategy_pet_waitlist?select=*&order=created_at.asc');
    if (!res.ok) return [];
    return ((await res.json()) as Array<Record<string, unknown>>).map(mapWaitlistRow);
  }
  return [...readLocalDb().waitlist].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function addToWaitlist(input: Omit<WaitlistEntry, 'id' | 'createdAt'>): Promise<WaitlistEntry> {
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch('strategy_pet_waitlist', {
      method: 'POST',
      body: JSON.stringify({
        owner_user_id: input.ownerUserId,
        name: input.name,
        species: input.species,
        rule_text: input.ruleText,
        venue: input.venue,
      }),
    });
    if (!res.ok) throw new Error(`Failed to add to waitlist (${res.status}).`);
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return mapWaitlistRow(rows[0]!);
  }
  const db = readLocalDb();
  const entry: WaitlistEntry = {
    ...input,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  };
  db.waitlist.push(entry);
  writeLocalDb(db);
  return entry;
}

export async function removeWaitlistEntry(id: string): Promise<void> {
  if (getStorageMode() === 'supabase') {
    await sbFetch(`strategy_pet_waitlist?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    return;
  }
  const db = readLocalDb();
  db.waitlist = db.waitlist.filter((w) => w.id !== id);
  writeLocalDb(db);
}
