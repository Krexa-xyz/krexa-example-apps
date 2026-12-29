import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { BattleRecord } from './judge.js';

export type StoredBattleStatus = 'waiting' | 'complete' | 'error';

export interface StoredBattle {
  id: string;
  createdAt: string;
  status: StoredBattleStatus;
  symbol: string;
  capital: number;
  from?: string;
  to?: string;
  redName: string;
  redRule: string;
  redEndUserId: string;
  blueName?: string;
  blueRule?: string;
  blueEndUserId?: string;
  record?: BattleRecord;
  error?: string;
}

/**
 * Public view returned to the browser:
 * Red's rule is ALWAYS hidden until both players have submitted and the battle completes.
 */
export interface PublicBattleView {
  id: string;
  createdAt: string;
  status: StoredBattleStatus;
  symbol: string;
  capital: number;
  from?: string;
  to?: string;
  redName: string;
  redSubmitted: true;
  blueName?: string;
  blueSubmitted: boolean;
  rulesHidden: boolean;
  record?: BattleRecord;
  error?: string;
}

const STORE_FILE = process.env.VERCEL
  ? path.join(os.tmpdir(), 'strategy-battle-store.json')
  : path.join(process.cwd(), 'data', 'battles.json');

const memoryStore = new Map<string, StoredBattle>();
let loaded = false;

async function ensureLoaded(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await readFile(STORE_FILE, 'utf8');
    const arr = JSON.parse(raw) as StoredBattle[];
    if (Array.isArray(arr)) {
      for (const b of arr) memoryStore.set(b.id, b);
    }
  } catch {
    // fresh store
  }
}

async function persist(): Promise<void> {
  try {
    await mkdir(path.dirname(STORE_FILE), { recursive: true });
    await writeFile(STORE_FILE, JSON.stringify([...memoryStore.values()], null, 2), 'utf8');
  } catch {
    // continue with in-memory map if filesystem is unavailable
  }
}

export async function saveStoredBattle(battle: StoredBattle): Promise<void> {
  await ensureLoaded();
  memoryStore.set(battle.id, battle);
  await persist();
}

export async function getStoredBattle(id: string): Promise<StoredBattle | undefined> {
  await ensureLoaded();
  return memoryStore.get(id);
}

export function toPublicBattleView(b: StoredBattle): PublicBattleView {
  const revealed = b.status === 'complete' && Boolean(b.record);
  return {
    id: b.id,
    createdAt: b.createdAt,
    status: b.status,
    symbol: b.symbol,
    capital: b.capital,
    ...(b.from ? { from: b.from } : {}),
    ...(b.to ? { to: b.to } : {}),
    redName: b.redName,
    redSubmitted: true,
    ...(b.blueName ? { blueName: b.blueName } : {}),
    blueSubmitted: Boolean(b.blueRule),
    rulesHidden: !revealed,
    ...(revealed && b.record ? { record: b.record } : {}),
    ...(b.error ? { error: b.error } : {}),
  };
}
