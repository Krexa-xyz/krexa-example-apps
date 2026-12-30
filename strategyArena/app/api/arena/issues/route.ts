import { NextResponse } from 'next/server';
import {
  getCurrentIssue,
  getIssueById,
  getPublicIssueBundle,
  getStorageMode,
  listIssues,
} from '../../../../src/store.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const issueId = url.searchParams.get('issueId');
    const viewerKey = url.searchParams.get('viewerKey') ?? undefined;

    const issues = await listIssues();
    const target = issueId ? await getIssueById(issueId) : await getCurrentIssue();
    const bundle = target ? await getPublicIssueBundle(target, viewerKey) : null;

    return NextResponse.json({
      storageMode: getStorageMode(),
      issues,
      current: bundle,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Could not load Strategy Arena issues.' },
      { status: 500 },
    );
  }
}
