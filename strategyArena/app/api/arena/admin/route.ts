import { NextResponse } from 'next/server';
import {
  fetchPaperAgentSummary,
  startPaperAgentForEntry,
  stopAllActivePaperAgents,
  stopPaperAgent,
} from '../../../../src/paper.js';
import { computeAwards, type IssueStatus } from '../../../../src/rules.js';
import {
  advanceIssueStatus,
  createIssue,
  deleteEntry,
  getIssueById,
  getVoteCountsForIssue,
  listPaperAgentsForIssue,
  listRawEntriesForIssue,
  markStoppedPaperAgents,
  savePaperAgent,
  updatePaperAgentSummary,
} from '../../../../src/store.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SYMBOLS = new Set(['BTC', 'ETH', 'SOL', 'DOGE']);

function checkAdminKey(provided: unknown): boolean {
  const expected = process.env.ARENA_ADMIN_KEY?.trim();
  if (!expected) return true; // Local/demo mode when ARENA_ADMIN_KEY is unset
  return typeof provided === 'string' && provided.trim() === expected;
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (!checkAdminKey(body.adminKey)) {
    return NextResponse.json({ error: 'Invalid admin key.' }, { status: 403 });
  }

  const action = typeof body.action === 'string' ? body.action : '';

  try {
    if (action === 'create_issue') {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const symbol = typeof body.symbol === 'string' ? body.symbol.toUpperCase() : '';
      const fromDate = typeof body.fromDate === 'string' ? body.fromDate.trim() : '';
      const toDate = typeof body.toDate === 'string' ? body.toDate.trim() : '';
      const maxEntries = typeof body.maxEntries === 'number' ? body.maxEntries : 50;

      if (!title) return NextResponse.json({ error: 'Give the issue a title.' }, { status: 400 });
      if (!SYMBOLS.has(symbol)) {
        return NextResponse.json({ error: 'Symbol must be BTC, ETH, SOL, or DOGE.' }, { status: 400 });
      }
      if (!DATE_RE.test(fromDate) || !DATE_RE.test(toDate) || fromDate >= toDate) {
        return NextResponse.json(
          { error: 'Use valid YYYY-MM-DD dates with start date before end date.' },
          { status: 400 },
        );
      }

      // Stop old paper agents before opening a new issue
      let stoppedPaperIds: string[] = [];
      try {
        const res = await stopAllActivePaperAgents();
        stoppedPaperIds = res.stoppedIds;
        await markStoppedPaperAgents(stoppedPaperIds);
      } catch {
        // Non-blocking if no key or no active agents
      }

      const issue = await createIssue({
        title,
        symbol: symbol as 'BTC' | 'ETH' | 'SOL' | 'DOGE',
        fromDate,
        toDate,
        capitalUsd: 1000,
        maxEntries,
      });

      return NextResponse.json({ issue, stoppedPaperIds }, { status: 201 });
    }

    if (action === 'advance_status') {
      const issueId = typeof body.issueId === 'string' ? body.issueId : '';
      const nextStatus = typeof body.nextStatus === 'string' ? (body.nextStatus as IssueStatus) : '';
      if (!issueId || (nextStatus !== 'voting' && nextStatus !== 'results')) {
        return NextResponse.json({ error: 'Invalid issueId or nextStatus.' }, { status: 400 });
      }
      const issue = await advanceIssueStatus(issueId, nextStatus);
      return NextResponse.json({ issue });
    }

    if (action === 'delete_entry') {
      const entryId = typeof body.entryId === 'string' ? body.entryId : '';
      if (!entryId) return NextResponse.json({ error: 'Missing entryId.' }, { status: 400 });
      await deleteEntry(entryId);
      return NextResponse.json({ ok: true });
    }

    if (action === 'launch_paper_winners') {
      const issueId = typeof body.issueId === 'string' ? body.issueId : '';
      const issue = await getIssueById(issueId);
      if (!issue || issue.status !== 'results') {
        return NextResponse.json(
          { error: 'Paper trading can only start once an issue is in the results phase.' },
          { status: 400 },
        );
      }

      // Stop old paper agents first to respect the 5-agent cap
      const stopRes = await stopAllActivePaperAgents();
      await markStoppedPaperAgents(stopRes.stoppedIds);

      const rawEntries = await listRawEntriesForIssue(issueId);
      const votes = await getVoteCountsForIssue(issueId);
      const awards = computeAwards(
        rawEntries.map((e) => ({ ...e, voteCount: votes.get(e.id) ?? 0 })),
      );

      const targets = new Map<string, { decodeId: string; name: string; awardLabel: string }>();
      for (const w of awards.peoplesChoice.winners.slice(0, 2)) {
        targets.set(w.id, {
          decodeId: rawEntries.find((e) => e.id === w.id)!.decodeId,
          name: `Issue ${issue.issueNo} PC - ${w.headline}`.slice(0, 60),
          awardLabel: "People's Choice",
        });
      }
      for (const w of awards.bestPerformer.winners.slice(0, 2)) {
        const existing = targets.get(w.id);
        targets.set(w.id, {
          decodeId: rawEntries.find((e) => e.id === w.id)!.decodeId,
          name: existing?.name ?? `Issue ${issue.issueNo} BP - ${w.headline}`.slice(0, 60),
          awardLabel: existing ? "People's Choice & Best Performer" : 'Best Performer',
        });
      }

      const launched = [];
      for (const [entryId, meta] of targets.entries()) {
        const res = await startPaperAgentForEntry({
          decodeId: meta.decodeId,
          name: meta.name,
          venue: 'solana',
          startUsd: 1000,
        });
        const saved = await savePaperAgent({
          issueId,
          entryId,
          paperAgentId: res.paperAgentId,
          venue: 'solana',
          name: meta.name,
          startUsd: 1000,
          awardLabel: meta.awardLabel,
          status: res.status === 'paused' ? 'paused' : 'running',
        });
        launched.push(saved);
      }

      return NextResponse.json({ launched, stoppedOld: stopRes.stoppedIds });
    }

    if (action === 'refresh_paper') {
      const issueId = typeof body.issueId === 'string' ? body.issueId : '';
      const agents = await listPaperAgentsForIssue(issueId);
      const updated = [];
      for (const a of agents) {
        if (a.status === 'stopped') {
          updated.push(a);
          continue;
        }
        try {
          const summary = await fetchPaperAgentSummary(a.paperAgentId);
          await updatePaperAgentSummary(a.paperAgentId, summary);
          updated.push({ ...a, lastSummary: summary, lastSyncedAt: new Date().toISOString() });
        } catch {
          updated.push(a);
        }
      }
      return NextResponse.json({ paperAgents: updated });
    }

    if (action === 'stop_paper') {
      const paperAgentId = typeof body.paperAgentId === 'string' ? body.paperAgentId : '';
      if (paperAgentId) {
        await stopPaperAgent(paperAgentId);
        await markStoppedPaperAgents([paperAgentId]);
        return NextResponse.json({ stopped: [paperAgentId] });
      }
      const res = await stopAllActivePaperAgents();
      await markStoppedPaperAgents(res.stoppedIds);
      return NextResponse.json({ stopped: res.stoppedIds });
    }

    return NextResponse.json({ error: 'Unknown admin action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Admin action failed.' },
      { status: 400 },
    );
  }
}
