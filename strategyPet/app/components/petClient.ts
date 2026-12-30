import type { PetMood, PetSpecies } from '../../src/mood';

export interface PetRecord {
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

export interface DiaryRecord {
  id: string;
  petId: string;
  kind: 'hatched' | 'mood_change' | 'trade' | 'decision' | 'paused' | 'resumed' | 'stopped';
  mood: PetMood;
  note: string;
  profitPct: number | null;
  trades: number | null;
  createdAt: string;
}

export interface WaitlistRecord {
  id: string;
  ownerUserId: string;
  name: string;
  species: PetSpecies;
  ruleText: string;
  venue: string;
  createdAt: string;
}

export interface PetsApiResponse {
  storageMode: 'supabase' | 'local_file';
  activeCount: number;
  maxActive: number;
  isTerrariumFull: boolean;
  pets: PetRecord[];
  diary: DiaryRecord[];
  waitlist: WaitlistRecord[];
  error?: string;
}

const OWNER_KEY = 'strategy_pet_owner_id_v1';

export function getOrCreatePetOwnerId(): string {
  if (typeof window === 'undefined') return 'strategy_pet_user';
  try {
    const existing = window.localStorage.getItem(OWNER_KEY);
    if (existing && /^[A-Za-z0-9_.:-]{1,128}$/.test(existing)) return existing;
    const created = `pet_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    window.localStorage.setItem(OWNER_KEY, created);
    return created;
  } catch {
    return 'strategy_pet_user';
  }
}
