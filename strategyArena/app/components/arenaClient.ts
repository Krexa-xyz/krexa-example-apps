import type { ArenaEntryRecord, AwardOutcome, IssueStatus } from '../../src/rules';

export interface ArenaIssue {
  id: string;
  issueNo: number;
  title: string;
  symbol: 'BTC' | 'ETH' | 'SOL' | 'DOGE';
  fromDate: string;
  toDate: string;
  capitalUsd: number;
  maxEntries: number;
  status: IssueStatus;
  createdAt: string;
  votingStartedAt: string | null;
  publishedAt: string | null;
}

export interface ArenaPaperAgent {
  id: string;
  issueId: string;
  entryId: string;
  paperAgentId: string;
  venue: string;
  name: string;
  startUsd: number;
  awardLabel: string | null;
  status: 'running' | 'paused' | 'stopped';
  lastSummary: Record<string, unknown> | null;
  lastSyncedAt: string | null;
}

export interface IssueBundle {
  issue: ArenaIssue;
  entries: ArenaEntryRecord[];
  entryCount: number;
  votedEntryId: string | null;
  awards: {
    peoplesChoice: AwardOutcome;
    bestPerformer: AwardOutcome;
  } | null;
  paperAgents: ArenaPaperAgent[];
}

export interface IssuesApiResponse {
  storageMode: 'supabase' | 'local_file';
  issues: ArenaIssue[];
  current: IssueBundle | null;
  error?: string;
}

const USER_KEY_STORAGE = 'strategy_arena_user_key_v1';

export function getOrCreateArenaUserKey(): string {
  if (typeof window === 'undefined') return 'arena_guest';
  try {
    const existing = window.localStorage.getItem(USER_KEY_STORAGE);
    if (existing && /^[A-Za-z0-9_.:-]{1,128}$/.test(existing)) return existing;
    const created = `arena_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    window.localStorage.setItem(USER_KEY_STORAGE, created);
    return created;
  } catch {
    return 'arena_guest';
  }
}

export function fmtIssueNo(n: number): string {
  return `No. ${String(n).padStart(2, '0')}`;
}

export function fmtPct(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
}

export function statusLabel(status: IssueStatus): string {
  if (status === 'submit') return 'Open for submissions';
  if (status === 'voting') return 'Blind voting open';
  return 'Results published';
}
