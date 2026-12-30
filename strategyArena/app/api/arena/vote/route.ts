import { NextResponse } from 'next/server';
import { castVote } from '../../../../src/store.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let body: { issueId?: unknown; entryId?: unknown; voterKey?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const issueId = typeof body.issueId === 'string' ? body.issueId.trim() : '';
  const entryId = typeof body.entryId === 'string' ? body.entryId.trim() : '';
  const voterKey = typeof body.voterKey === 'string' ? body.voterKey.trim() : '';

  if (!issueId || !entryId || !voterKey) {
    return NextResponse.json(
      { error: 'Missing round, entry, or voter identifier.' },
      { status: 400 },
    );
  }

  try {
    await castVote(issueId, entryId, voterKey);
    return NextResponse.json({ ok: true, entryId });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Vote could not be recorded.' },
      { status: 400 },
    );
  }
}
