import {
  KrexaClient,
  RequestBudget,
  assertTestKeyOnly,
} from '../../strategyBattle/shared/krexa.js';

export const MAX_ACTIVE_PAPER_AGENTS = 5;
export const ARENA_PAPER_END_USER = 'strategy_arena_paper';

const sharedBudget = new RequestBudget();

function getClient() {
  const apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  return new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 90_000 });
}

export interface PaperLaunchCandidate {
  decodeId: string;
  name: string;
  venue?: string;
  startUsd?: number;
}

export async function listRemotePaperAgents(): Promise<Array<{ id: string; status: string }>> {
  const client = getClient();
  const data = await client.paperList(ARENA_PAPER_END_USER);
  const raw = Array.isArray(data.agents)
    ? data.agents
    : Array.isArray(data.items)
      ? data.items
      : [];
  const agents: Array<{ id: string; status: string }> = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const obj = row as Record<string, unknown>;
    if (typeof obj.id === 'string') {
      agents.push({
        id: obj.id,
        status: typeof obj.status === 'string' ? obj.status : 'unknown',
      });
    }
  }
  return agents;
}

export async function countActiveRemotePaperAgents(): Promise<number> {
  const agents = await listRemotePaperAgents();
  return agents.filter((a) => a.status === 'running' || a.status === 'paused').length;
}

/**
 * Stops every running or paused paper agent owned by Strategy Arena.
 * Always called before opening a new issue's paper-trading cohort so
 * we stay safely under the 5 active-agent limit.
 */
export async function stopAllActivePaperAgents(): Promise<{ stoppedIds: string[]; failedIds: string[] }> {
  const client = getClient();
  const agents = await listRemotePaperAgents();
  const active = agents.filter((a) => a.status === 'running' || a.status === 'paused');

  const stoppedIds: string[] = [];
  const failedIds: string[] = [];

  for (const agent of active) {
    try {
      await client.paperStop(ARENA_PAPER_END_USER, agent.id);
      stoppedIds.push(agent.id);
    } catch {
      failedIds.push(agent.id);
    }
  }
  return { stoppedIds, failedIds };
}

/**
 * Sends a single top entry into paper trading (POST /paper).
 * Never runs live trading (enforces kxp_test_ key via assertTestKeyOnly).
 */
export async function startPaperAgentForEntry(candidate: PaperLaunchCandidate): Promise<{
  paperAgentId: string;
  status: string;
  raw: Record<string, unknown>;
}> {
  const activeCount = await countActiveRemotePaperAgents();
  if (activeCount >= MAX_ACTIVE_PAPER_AGENTS) {
    throw new Error(
      `Paper agent limit reached (${activeCount}/${MAX_ACTIVE_PAPER_AGENTS} running or paused). Stop old agents before starting a new one.`,
    );
  }

  const client = getClient();
  const res = await client.paperStart(ARENA_PAPER_END_USER, {
    decodeId: candidate.decodeId,
    venue: candidate.venue ?? 'solana',
    name: candidate.name.slice(0, 64),
    startUsd: candidate.startUsd ?? 1000,
  });

  const agentObj = res.agent && typeof res.agent === 'object' ? (res.agent as Record<string, unknown>) : res;
  const paperAgentId = typeof agentObj.id === 'string' ? agentObj.id : '';
  if (!paperAgentId) {
    throw new Error('Krexa did not return a paper agent id.');
  }

  return {
    paperAgentId,
    status: typeof agentObj.status === 'string' ? agentObj.status : 'running',
    raw: res,
  };
}

/** Fetches live P&L and trade summary from GET /paper/:id/summary. */
export async function fetchPaperAgentSummary(paperAgentId: string): Promise<Record<string, unknown>> {
  const client = getClient();
  return client.paperSummary(ARENA_PAPER_END_USER, paperAgentId);
}

/** Stops a single paper agent via POST /paper/:id/stop. */
export async function stopPaperAgent(paperAgentId: string): Promise<Record<string, unknown>> {
  const client = getClient();
  return client.paperStop(ARENA_PAPER_END_USER, paperAgentId);
}
