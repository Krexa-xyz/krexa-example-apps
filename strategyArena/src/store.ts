import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { SEED_ENTRIES, SEED_ISSUE } from './seed.js';
import {
  DEFAULT_MAX_ENTRIES_PER_ROUND,
  HARD_MAX_ENTRIES_PER_ROUND,
  MIN_TRADES_TO_QUALIFY,
  canTransitionStatus,
  computeAwards,
  shuffleEntriesDeterministically,
  type ArenaEntryRecord,
  type IssueStatus,
} from './rules.js';

export type StorageMode = 'supabase' | 'local_file';

export interface ArenaIssueRecord {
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

export interface StoredEntry extends ArenaEntryRecord {
  authorKey: string;
  decodeId: string;
  decodeConfidence: string | null;
  ruleKind: string | null;
  cadence: string | null;
  createdAt: string;
}

export interface StoredVote {
  id: string;
  issueId: string;
  entryId: string;
  voterKey: string;
  createdAt: string;
}

export interface StoredPaperAgent {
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
  createdAt: string;
  stoppedAt: string | null;
}

interface LocalDb {
  issues: ArenaIssueRecord[];
  entries: StoredEntry[];
  votes: StoredVote[];
  paperAgents: StoredPaperAgent[];
}

const LOCAL_DB_PATH = '/tmp/strategy-arena-store.json';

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
    const seeded: LocalDb = {
      issues: [SEED_ISSUE],
      entries: [...SEED_ENTRIES],
      votes: [],
      paperAgents: [],
    };
    writeLocalDb(seeded);
    return seeded;
  }
  try {
    const raw = readFileSync(LOCAL_DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDb>;
    const issues = Array.isArray(parsed.issues) ? parsed.issues : [];
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    if (issues.length === 0) {
      const seeded: LocalDb = {
        issues: [SEED_ISSUE],
        entries: [...SEED_ENTRIES],
        votes: Array.isArray(parsed.votes) ? parsed.votes : [],
        paperAgents: Array.isArray(parsed.paperAgents) ? parsed.paperAgents : [],
      };
      writeLocalDb(seeded);
      return seeded;
    }
    return {
      issues,
      entries,
      votes: Array.isArray(parsed.votes) ? parsed.votes : [],
      paperAgents: Array.isArray(parsed.paperAgents) ? parsed.paperAgents : [],
    };
  } catch {
    return { issues: [SEED_ISSUE], entries: [...SEED_ENTRIES], votes: [], paperAgents: [] };
  }
}

function writeLocalDb(db: LocalDb): void {
  writeFileSync(LOCAL_DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

async function sbFetch(path: string, init?: RequestInit): Promise<Response> {
  const cfg = supabaseConfig();
  if (!cfg) throw new Error('Supabase is not configured.');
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

function mapIssueRow(r: Record<string, unknown>): ArenaIssueRecord {
  return {
    id: String(r.id),
    issueNo: Number(r.issue_no),
    title: String(r.title),
    symbol: (String(r.symbol) as ArenaIssueRecord['symbol']) || 'SOL',
    fromDate: String(r.from_date),
    toDate: String(r.to_date),
    capitalUsd: Number(r.capital_usd ?? 1000),
    maxEntries: Number(r.max_entries ?? DEFAULT_MAX_ENTRIES_PER_ROUND),
    status: (String(r.status) as IssueStatus) || 'submit',
    createdAt: String(r.created_at),
    votingStartedAt: typeof r.voting_started_at === 'string' ? r.voting_started_at : null,
    publishedAt: typeof r.published_at === 'string' ? r.published_at : null,
  };
}

function mapEntryRow(r: Record<string, unknown>): StoredEntry {
  const trades = typeof r.trades === 'number' ? r.trades : null;
  const refused = Boolean(r.refused);
  return {
    id: String(r.id),
    issueId: String(r.issue_id),
    authorKey: String(r.author_user_id ?? r.author_key ?? ''),
    authorAlias: typeof r.author_alias === 'string' ? r.author_alias : null,
    headline: String(r.headline),
    ruleText: String(r.rule_text),
    decodeId: String(r.decode_id),
    decodeConfidence: typeof r.decode_confidence === 'string' ? r.decode_confidence : null,
    ruleKind: typeof r.rule_kind === 'string' ? r.rule_kind : null,
    cadence: typeof r.cadence === 'string' ? r.cadence : null,
    voteCount: typeof r.vote_count === 'number' ? r.vote_count : null,
    refused,
    refusedReason: typeof r.refused_reason === 'string' ? r.refused_reason : null,
    btSymbol: typeof r.bt_symbol === 'string' ? r.bt_symbol : null,
    btFrom: typeof r.bt_from === 'string' ? r.bt_from : null,
    btTo: typeof r.bt_to === 'string' ? r.bt_to : null,
    btCapital: typeof r.bt_capital === 'number' ? r.bt_capital : null,
    netPct: typeof r.net_pct === 'number' ? r.net_pct : null,
    netAnnualisedPct: typeof r.net_annualised_pct === 'number' ? r.net_annualised_pct : null,
    trades,
    maxDrawdownPct: typeof r.max_drawdown_pct === 'number' ? r.max_drawdown_pct : null,
    costDragPct: typeof r.cost_drag_pct === 'number' ? r.cost_drag_pct : null,
    qualified: !refused && (trades ?? 0) >= MIN_TRADES_TO_QUALIFY,
    curve: Array.isArray(r.curve) ? (r.curve as Array<{ day: string; equity: number }>) : [],
    createdAt: String(r.created_at),
  };
}

function mapPaperRow(r: Record<string, unknown>): StoredPaperAgent {
  return {
    id: String(r.id),
    issueId: String(r.issue_id),
    entryId: String(r.entry_id),
    paperAgentId: String(r.paper_agent_id),
    venue: typeof r.venue === 'string' ? r.venue : 'solana',
    name: String(r.name),
    startUsd: Number(r.start_usd ?? 1000),
    awardLabel: typeof r.award_label === 'string' ? r.award_label : null,
    status: (String(r.status) as StoredPaperAgent['status']) || 'running',
    lastSummary:
      r.last_summary && typeof r.last_summary === 'object'
        ? (r.last_summary as Record<string, unknown>)
        : null,
    lastSyncedAt: typeof r.last_synced_at === 'string' ? r.last_synced_at : null,
    createdAt: String(r.created_at),
    stoppedAt: typeof r.stopped_at === 'string' ? r.stopped_at : null,
  };
}

export async function listIssues(): Promise<ArenaIssueRecord[]> {
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch('arena_issues?select=*&order=issue_no.desc');
    if (!res.ok) throw new Error(`Supabase listIssues failed (${res.status}).`);
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return rows.map(mapIssueRow);
  }
  const db = readLocalDb();
  return [...db.issues].sort((a, b) => b.issueNo - a.issueNo);
}

export async function getIssueById(issueId: string): Promise<ArenaIssueRecord | null> {
  const issues = await listIssues();
  return issues.find((i) => i.id === issueId) ?? null;
}

export async function getCurrentIssue(): Promise<ArenaIssueRecord | null> {
  const issues = await listIssues();
  return issues[0] ?? null;
}

export async function createIssue(input: {
  title: string;
  symbol: 'BTC' | 'ETH' | 'SOL' | 'DOGE';
  fromDate: string;
  toDate: string;
  capitalUsd?: number;
  maxEntries?: number;
}): Promise<ArenaIssueRecord> {
  const existing = await listIssues();
  const nextNo = existing.length > 0 ? Math.max(...existing.map((i) => i.issueNo)) + 1 : 1;
  const maxEntries = Math.min(
    HARD_MAX_ENTRIES_PER_ROUND,
    Math.max(2, Math.round(input.maxEntries ?? DEFAULT_MAX_ENTRIES_PER_ROUND)),
  );
  const capitalUsd = Math.max(10, Math.round(input.capitalUsd ?? 1000));

  if (getStorageMode() === 'supabase') {
    const res = await sbFetch('arena_issues', {
      method: 'POST',
      body: JSON.stringify({
        issue_no: nextNo,
        title: input.title.trim(),
        symbol: input.symbol,
        from_date: input.fromDate,
        to_date: input.toDate,
        capital_usd: capitalUsd,
        max_entries: maxEntries,
        status: 'submit',
      }),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(msg || `Failed to create issue (${res.status}).`);
    }
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return mapIssueRow(rows[0]!);
  }

  const db = readLocalDb();
  const issue: ArenaIssueRecord = {
    id: randomUUID(),
    issueNo: nextNo,
    title: input.title.trim(),
    symbol: input.symbol,
    fromDate: input.fromDate,
    toDate: input.toDate,
    capitalUsd,
    maxEntries,
    status: 'submit',
    createdAt: new Date().toISOString(),
    votingStartedAt: null,
    publishedAt: null,
  };
  db.issues.push(issue);
  writeLocalDb(db);
  return issue;
}

export async function advanceIssueStatus(
  issueId: string,
  nextStatus: IssueStatus,
): Promise<ArenaIssueRecord> {
  const issue = await getIssueById(issueId);
  if (!issue) throw new Error('Round not found.');
  if (!canTransitionStatus(issue.status, nextStatus)) {
    throw new Error(`Invalid round transition: ${issue.status} → ${nextStatus}.`);
  }

  const now = new Date().toISOString();
  if (getStorageMode() === 'supabase') {
    const patch: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === 'voting') patch.voting_started_at = now;
    if (nextStatus === 'results') patch.published_at = now;
    const res = await sbFetch(`arena_issues?id=eq.${encodeURIComponent(issueId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(msg || `Failed to update round (${res.status}).`);
    }
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return mapIssueRow(rows[0]!);
  }

  const db = readLocalDb();
  const target = db.issues.find((i) => i.id === issueId);
  if (!target) throw new Error('Round not found.');
  target.status = nextStatus;
  if (nextStatus === 'voting') target.votingStartedAt = now;
  if (nextStatus === 'results') target.publishedAt = now;
  writeLocalDb(db);
  return target;
}

export async function listRawEntriesForIssue(issueId: string): Promise<StoredEntry[]> {
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch(
      `arena_entries?select=*&issue_id=eq.${encodeURIComponent(issueId)}&order=created_at.asc`,
    );
    if (!res.ok) throw new Error(`Supabase listRawEntries failed (${res.status}).`);
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return rows.map(mapEntryRow);
  }
  const db = readLocalDb();
  return db.entries.filter((e) => e.issueId === issueId);
}

export async function getVoteCountsForIssue(issueId: string): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch(
      `arena_votes?select=entry_id&issue_id=eq.${encodeURIComponent(issueId)}`,
    );
    if (!res.ok) throw new Error(`Supabase votes fetch failed (${res.status}).`);
    const rows = (await res.json()) as Array<{ entry_id: string }>;
    for (const r of rows) {
      counts.set(r.entry_id, (counts.get(r.entry_id) ?? 0) + 1);
    }
    return counts;
  }
  const db = readLocalDb();
  for (const v of db.votes) {
    if (v.issueId === issueId) {
      counts.set(v.entryId, (counts.get(v.entryId) ?? 0) + 1);
    }
  }
  return counts;
}

export async function hasUserVoted(issueId: string, voterKey: string): Promise<string | null> {
  if (!voterKey) return null;
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch(
      `arena_votes?select=entry_id&issue_id=eq.${encodeURIComponent(issueId)}&voter_user_id=eq.${encodeURIComponent(voterKey)}`,
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ entry_id: string }>;
    return rows[0]?.entry_id ?? null;
  }
  const db = readLocalDb();
  return db.votes.find((v) => v.issueId === issueId && v.voterKey === voterKey)?.entryId ?? null;
}

/**
 * Returns entries sanitized for the current issue phase:
 * - While status is 'submit' or 'voting': authorAlias = null, voteCount = null, deterministically shuffled.
 * - When status is 'results': reveals authorAlias, voteCount, and awards.
 */
export async function getPublicIssueBundle(issue: ArenaIssueRecord, viewerKey?: string) {
  const rawEntries = await listRawEntriesForIssue(issue.id);
  const voteCounts = issue.status === 'results' ? await getVoteCountsForIssue(issue.id) : new Map<string, number>();

  const sanitized: ArenaEntryRecord[] = rawEntries.map((e) => ({
    id: e.id,
    issueId: e.issueId,
    headline: e.headline,
    ruleText: e.ruleText,
    authorAlias: issue.status === 'results' ? e.authorAlias : null,
    voteCount: issue.status === 'results' ? (voteCounts.get(e.id) ?? 0) : null,
    refused: e.refused,
    refusedReason: e.refusedReason,
    btSymbol: e.btSymbol,
    btFrom: e.btFrom,
    btTo: e.btTo,
    btCapital: e.btCapital,
    netPct: e.netPct,
    netAnnualisedPct: e.netAnnualisedPct,
    trades: e.trades,
    maxDrawdownPct: e.maxDrawdownPct,
    costDragPct: e.costDragPct,
    qualified: e.qualified,
    curve: e.curve,
    isOwnEntry: Boolean(viewerKey && e.authorKey === viewerKey),
  }));

  const orderedEntries =
    issue.status === 'voting'
      ? shuffleEntriesDeterministically(sanitized, `${issue.id}:${viewerKey ?? 'anon'}`)
      : sanitized;

  const votedEntryId = viewerKey ? await hasUserVoted(issue.id, viewerKey) : null;
  const awards = issue.status === 'results' ? computeAwards(orderedEntries) : null;
  const paperAgents = issue.status === 'results' ? await listPaperAgentsForIssue(issue.id) : [];

  return {
    issue,
    entries: orderedEntries,
    entryCount: rawEntries.length,
    votedEntryId,
    awards,
    paperAgents,
  };
}

export async function addEntry(entry: Omit<StoredEntry, 'id' | 'createdAt' | 'qualified' | 'voteCount'>): Promise<StoredEntry> {
  const issue = await getIssueById(entry.issueId);
  if (!issue) throw new Error('Round not found.');
  if (issue.status !== 'submit' && issue.status !== 'voting') {
    throw new Error(`Submissions are closed for this round (status: ${issue.status}).`);
  }

  const existing = await listRawEntriesForIssue(entry.issueId);
  if (existing.length >= issue.maxEntries) {
    throw new Error(`This round has reached its cap of ${issue.maxEntries} entries.`);
  }
  if (existing.some((e) => e.authorKey === entry.authorKey)) {
    throw new Error('You have already submitted one entry for this round.');
  }
  if (existing.some((e) => e.decodeId === entry.decodeId)) {
    throw new Error('This exact trading rule has already been submitted in this round.');
  }

  if (getStorageMode() === 'supabase') {
    const res = await sbFetch('arena_entries', {
      method: 'POST',
      body: JSON.stringify({
        issue_id: entry.issueId,
        author_user_id: entry.authorKey,
        author_alias: entry.authorAlias,
        headline: entry.headline,
        rule_text: entry.ruleText,
        decode_id: entry.decodeId,
        decode_confidence: entry.decodeConfidence,
        backtestable: !entry.refused,
        rule_kind: entry.ruleKind,
        cadence: entry.cadence,
        refused: entry.refused,
        refused_reason: entry.refusedReason,
        bt_symbol: entry.btSymbol,
        bt_from: entry.btFrom,
        bt_to: entry.btTo,
        bt_capital: entry.btCapital,
        net_pct: entry.netPct,
        net_annualised_pct: entry.netAnnualisedPct,
        trades: entry.trades,
        max_drawdown_pct: entry.maxDrawdownPct,
        cost_drag_pct: entry.costDragPct,
        curve: entry.curve,
      }),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(msg || `Failed to save entry (${res.status}).`);
    }
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return mapEntryRow(rows[0]!);
  }

  const db = readLocalDb();
  const saved: StoredEntry = {
    ...entry,
    id: randomUUID(),
    voteCount: null,
    qualified: !entry.refused && (entry.trades ?? 0) >= MIN_TRADES_TO_QUALIFY,
    createdAt: new Date().toISOString(),
  };
  db.entries.push(saved);
  writeLocalDb(db);
  return saved;
}

export async function deleteEntry(entryId: string): Promise<void> {
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch(`arena_entries?id=eq.${encodeURIComponent(entryId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`Failed to delete entry (${res.status}).`);
    return;
  }
  const db = readLocalDb();
  db.entries = db.entries.filter((e) => e.id !== entryId);
  db.votes = db.votes.filter((v) => v.entryId !== entryId);
  writeLocalDb(db);
}

export async function castVote(issueId: string, entryId: string, voterKey: string): Promise<void> {
  const issue = await getIssueById(issueId);
  if (!issue) throw new Error('Round not found.');
  if (issue.status !== 'voting') {
    throw new Error('Voting is only open during the blind voting phase.');
  }

  const entries = await listRawEntriesForIssue(issueId);
  const entry = entries.find((e) => e.id === entryId);
  if (!entry) throw new Error('Entry not found in this round.');
  if (entry.authorKey === voterKey) {
    throw new Error('Self-votes are not allowed. Pick another entrant’s rule.');
  }
  if (!entry.qualified) {
    throw new Error(`Only qualified entries (at least ${MIN_TRADES_TO_QUALIFY} trades and not refused) can receive votes.`);
  }

  const already = await hasUserVoted(issueId, voterKey);
  if (already) {
    throw new Error('You have already cast your one anonymous vote for this round.');
  }

  if (getStorageMode() === 'supabase') {
    const res = await sbFetch('arena_votes', {
      method: 'POST',
      body: JSON.stringify({
        issue_id: issueId,
        entry_id: entryId,
        voter_user_id: voterKey,
      }),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(msg || `Vote could not be recorded (${res.status}).`);
    }
    return;
  }

  const db = readLocalDb();
  db.votes.push({
    id: randomUUID(),
    issueId,
    entryId,
    voterKey,
    createdAt: new Date().toISOString(),
  });
  writeLocalDb(db);
}

export async function listPaperAgentsForIssue(issueId: string): Promise<StoredPaperAgent[]> {
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch(
      `arena_paper_agents?select=*&issue_id=eq.${encodeURIComponent(issueId)}&order=created_at.asc`,
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return rows.map(mapPaperRow);
  }
  const db = readLocalDb();
  return db.paperAgents.filter((a) => a.issueId === issueId);
}

export async function savePaperAgent(input: {
  issueId: string;
  entryId: string;
  paperAgentId: string;
  venue: string;
  name: string;
  startUsd: number;
  awardLabel: string | null;
  status: 'running' | 'paused' | 'stopped';
}): Promise<StoredPaperAgent> {
  if (getStorageMode() === 'supabase') {
    const res = await sbFetch('arena_paper_agents', {
      method: 'POST',
      body: JSON.stringify({
        issue_id: input.issueId,
        entry_id: input.entryId,
        paper_agent_id: input.paperAgentId,
        end_user_id: 'strategy_arena_paper',
        venue: input.venue,
        name: input.name,
        start_usd: input.startUsd,
        award_label: input.awardLabel,
        status: input.status,
      }),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(msg || `Failed to save paper agent (${res.status}).`);
    }
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    return mapPaperRow(rows[0]!);
  }

  const db = readLocalDb();
  const saved: StoredPaperAgent = {
    id: randomUUID(),
    issueId: input.issueId,
    entryId: input.entryId,
    paperAgentId: input.paperAgentId,
    venue: input.venue,
    name: input.name,
    startUsd: input.startUsd,
    awardLabel: input.awardLabel,
    status: input.status,
    lastSummary: null,
    lastSyncedAt: null,
    createdAt: new Date().toISOString(),
    stoppedAt: null,
  };
  db.paperAgents.push(saved);
  writeLocalDb(db);
  return saved;
}

export async function updatePaperAgentSummary(
  paperAgentId: string,
  summary: Record<string, unknown>,
  status?: 'running' | 'paused' | 'stopped',
): Promise<void> {
  const now = new Date().toISOString();
  if (getStorageMode() === 'supabase') {
    const patch: Record<string, unknown> = { last_summary: summary, last_synced_at: now };
    if (status) {
      patch.status = status;
      if (status === 'stopped') patch.stopped_at = now;
    }
    await sbFetch(`arena_paper_agents?paper_agent_id=eq.${encodeURIComponent(paperAgentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return;
  }
  const db = readLocalDb();
  const target = db.paperAgents.find((a) => a.paperAgentId === paperAgentId);
  if (target) {
    target.lastSummary = summary;
    target.lastSyncedAt = now;
    if (status) {
      target.status = status;
      if (status === 'stopped') target.stoppedAt = now;
    }
    writeLocalDb(db);
  }
}

export async function markStoppedPaperAgents(stoppedIds: string[]): Promise<void> {
  if (stoppedIds.length === 0) return;
  const now = new Date().toISOString();
  if (getStorageMode() === 'supabase') {
    for (const id of stoppedIds) {
      await sbFetch(`arena_paper_agents?paper_agent_id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'stopped', stopped_at: now }),
      });
    }
    return;
  }
  const db = readLocalDb();
  for (const a of db.paperAgents) {
    if (stoppedIds.includes(a.paperAgentId)) {
      a.status = 'stopped';
      a.stoppedAt = now;
    }
  }
  writeLocalDb(db);
}
