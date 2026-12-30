import { NextResponse } from 'next/server';
import {
  KrexaClient,
  KrexaPartnerError,
  RequestBudget,
  assertTestKeyOnly,
  isRefused,
  nextUtcMidnightIso,
} from '../../../../../strategyBattle/shared/krexa.js';
import { validateArenaSubmission } from '../../../../src/rules.js';
import {
  addEntry,
  getCurrentIssue,
  getIssueById,
  listRawEntriesForIssue,
} from '../../../../src/store.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const sharedBudget = new RequestBudget();
const END_USER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

function sampleCurve(rawCurve: unknown): Array<{ day: string; equity: number }> {
  if (!Array.isArray(rawCurve)) return [];
  const pts: Array<{ day: string; equity: number }> = [];
  for (const item of rawCurve) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.day === 'string' && typeof obj.equity === 'number' && Number.isFinite(obj.equity)) {
      pts.push({ day: obj.day, equity: obj.equity });
    }
  }
  if (pts.length <= 48) return pts;
  const step = (pts.length - 1) / 47;
  return Array.from({ length: 48 }, (_, i) => pts[Math.round(i * step)]!);
}

function friendlyError(err: unknown): { message: string; status: number } {
  if (err instanceof KrexaPartnerError) {
    const status = err.status >= 400 ? err.status : 500;
    if (err.code === 'daily_limit') {
      return {
        message: `Daily Krexa limit reached. Resets at ${nextUtcMidnightIso()} (00:00 UTC).`,
        status: 429,
      };
    }
    if (err.code === 'rate_limited' || status === 429) {
      return { message: 'Rate limited by Krexa. Wait a few seconds and retry submitting.', status: 429 };
    }
    if (err.code === 'already_running' || status === 409) {
      return { message: 'This rule is already being processed. Wait a moment and retry.', status: 409 };
    }
    return { message: 'Krexa could not process this rule right now. Please try again.', status };
  }
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return { message: 'Decoding or backtesting timed out. Please retry submitting.', status: 504 };
  }
  return {
    message: err instanceof Error ? err.message : 'Submission failed. Please try again.',
    status: 400,
  };
}

export async function POST(request: Request) {
  let body: {
    issueId?: unknown;
    headline?: unknown;
    authorAlias?: unknown;
    ruleText?: unknown;
    userKey?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const check = validateArenaSubmission({
    headline: body.headline,
    authorAlias: body.authorAlias,
    ruleText: body.ruleText,
  });
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const userKey =
    typeof body.userKey === 'string' && END_USER_RE.test(body.userKey) ? body.userKey : '';
  if (!userKey) {
    return NextResponse.json({ error: 'Missing user identifier. Reload the page and retry.' }, { status: 400 });
  }

  const issue =
    typeof body.issueId === 'string' && body.issueId.trim()
      ? await getIssueById(body.issueId.trim())
      : await getCurrentIssue();
  if (!issue) {
    return NextResponse.json(
      { error: 'No active issue exists yet. Open the Admin desk to publish Issue No. 01 first.' },
      { status: 400 },
    );
  }
  if (issue.status !== 'submit' && issue.status !== 'voting') {
    return NextResponse.json(
      { error: `Submissions are closed for Issue No. ${String(issue.issueNo).padStart(2, '0')} (phase: ${issue.status}).` },
      { status: 400 },
    );
  }

  const existing = await listRawEntriesForIssue(issue.id);
  if (existing.length >= issue.maxEntries) {
    return NextResponse.json(
      { error: `This issue has reached its entry cap (${issue.maxEntries}/${issue.maxEntries}).` },
      { status: 429 },
    );
  }
  if (existing.some((e) => e.authorKey === userKey)) {
    return NextResponse.json(
      { error: 'One entry per user per round — you have already submitted to this issue.' },
      { status: 409 },
    );
  }

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch {
    return NextResponse.json(
      { error: 'Missing a valid kxp_test_ API key on the server.' },
      { status: 500 },
    );
  }

  try {
    const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 90_000 });
    const decoded = await client.decode(userKey, { text: check.ruleText });

    if (decoded.backtestable === false) {
      const saved = await addEntry({
        issueId: issue.id,
        authorKey: userKey,
        authorAlias: check.authorAlias,
        headline: check.headline,
        ruleText: check.ruleText,
        decodeId: decoded.id,
        decodeConfidence: decoded.confidence ?? null,
        ruleKind: null,
        cadence: null,
        refused: true,
        refusedReason:
          typeof decoded.notBacktestable === 'string' && decoded.notBacktestable.trim()
            ? decoded.notBacktestable
            : 'Rule is missing clear entry, exit, or timing details.',
        btSymbol: issue.symbol,
        btFrom: issue.fromDate,
        btTo: issue.toDate,
        btCapital: issue.capitalUsd,
        netPct: null,
        netAnnualisedPct: null,
        trades: null,
        maxDrawdownPct: null,
        costDragPct: null,
        curve: [],
      });
      return NextResponse.json({ entry: saved }, { status: 201 });
    }

    const bt = await client.backtest(userKey, {
      decodeId: decoded.id,
      symbol: issue.symbol,
      from: issue.fromDate,
      to: issue.toDate,
      capital: issue.capitalUsd,
      assumeStandard: true,
    });

    const netObj = bt.net && typeof bt.net === 'object' ? (bt.net as Record<string, unknown>) : undefined;
    const stratObj =
      decoded.strategy && typeof decoded.strategy === 'object'
        ? (decoded.strategy as Record<string, unknown>)
        : undefined;

    const refused = isRefused(bt);
    const saved = await addEntry({
      issueId: issue.id,
      authorKey: userKey,
      authorAlias: check.authorAlias,
      headline: check.headline,
      ruleText: check.ruleText,
      decodeId: decoded.id,
      decodeConfidence: decoded.confidence ?? null,
      ruleKind: typeof stratObj?.ruleKind === 'string' ? stratObj.ruleKind : null,
      cadence: typeof stratObj?.cadence === 'string' ? stratObj.cadence : null,
      refused,
      refusedReason: refused ? bt.reason : null,
      btSymbol: typeof bt.symbol === 'string' ? bt.symbol : issue.symbol,
      btFrom: typeof bt.from === 'string' ? bt.from : issue.fromDate,
      btTo: typeof bt.to === 'string' ? bt.to : issue.toDate,
      btCapital: issue.capitalUsd,
      netPct: !refused && typeof netObj?.pct === 'number' ? netObj.pct : null,
      netAnnualisedPct:
        !refused && typeof netObj?.annualisedPct === 'number' ? netObj.annualisedPct : null,
      trades: !refused && typeof bt.trades === 'number' ? bt.trades : null,
      maxDrawdownPct:
        !refused && typeof bt.maxDrawdownPct === 'number' ? bt.maxDrawdownPct : null,
      costDragPct: !refused && typeof bt.costDragPct === 'number' ? bt.costDragPct : null,
      curve: refused ? [] : sampleCurve(bt.curve),
    });

    return NextResponse.json({ entry: saved }, { status: 201 });
  } catch (err) {
    const friendly = friendlyError(err);
    return NextResponse.json({ error: friendly.message }, { status: friendly.status });
  }
}
