import type { BattleRecord } from './judge.js';

const HISTORY_KEY = 'strategy_battle_history_v1';
const PENDING_BATTLE_KEY = 'strategy_battle_pending_v1';
const MAX_HISTORY = 30;

export interface PendingBattleConfig {
  redName: string;
  redRule: string;
  blueName: string;
  blueRule: string;
  symbol: string;
  capital: number;
  from?: string;
  to?: string;
}

export interface InviteChallenge {
  redName: string;
  redRule: string;
  symbol: string;
  capital: number;
  from?: string;
  to?: string;
}

export function loadHistory(): BattleRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BattleRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveBattleToHistory(record: BattleRecord): void {
  if (typeof window === 'undefined') return;
  const current = loadHistory().filter((r) => r.id !== record.id);
  const next = [record, ...current].slice(0, MAX_HISTORY);
  window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
}

export function getBattleById(id: string): BattleRecord | undefined {
  return loadHistory().find((r) => r.id === id);
}

export function clearHistory(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(HISTORY_KEY);
}

export function setPendingBattle(config: PendingBattleConfig): void {
  if (typeof window === 'undefined') return;
  window.sessionStorage.setItem(PENDING_BATTLE_KEY, JSON.stringify(config));
}

export function getPendingBattle(): PendingBattleConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_BATTLE_KEY);
    return raw ? (JSON.parse(raw) as PendingBattleConfig) : null;
  } catch {
    return null;
  }
}

export function encodeInvite(challenge: InviteChallenge): string {
  const json = JSON.stringify(challenge);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeInvite(token: string): InviteChallenge | null {
  try {
    const padded = token.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<InviteChallenge>;
    if (!parsed.redName || !parsed.redRule || !parsed.symbol) return null;
    return {
      redName: String(parsed.redName).slice(0, 60),
      redRule: String(parsed.redRule).slice(0, 800),
      symbol: String(parsed.symbol).slice(0, 20),
      capital:
        typeof parsed.capital === 'number' && Number.isFinite(parsed.capital) && parsed.capital > 0
          ? parsed.capital
          : 1000,
      ...(typeof parsed.from === 'string' && parsed.from ? { from: parsed.from } : {}),
      ...(typeof parsed.to === 'string' && parsed.to ? { to: parsed.to } : {}),
    };
  } catch {
    return null;
  }
}
