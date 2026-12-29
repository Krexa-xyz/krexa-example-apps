import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { formatKrexaError, runDigest, type DigestOutput } from '../../../src/digest.js';
import { renderDigestFile } from '../../../src/render.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const DIGESTS_DIR = path.join(process.cwd(), 'digests');
const MAX_TOPIC_LENGTH = 500;
const MAX_VENUE_LENGTH = 64;
const SERVERLESS_TIMEOUT_MS = 240_000;

async function loadSavedDigests(): Promise<DigestOutput[]> {
  try {
    const entries = await readdir(DIGESTS_DIR);
    const jsonFiles = entries
      .filter((f) => f.endsWith('.json'))
      .sort((a, b) => b.localeCompare(a));

    return await Promise.all(
      jsonFiles.map(async (file) => {
        const raw = await readFile(path.join(DIGESTS_DIR, file), 'utf8');
        return JSON.parse(raw) as DigestOutput;
      }),
    );
  } catch {
    return [];
  }
}

export async function GET() {
  const digests = await loadSavedDigests();
  return NextResponse.json({ digests });
}

export async function POST(request: Request) {
  let body: { topic?: unknown; venue?: unknown };
  try {
    body = (await request.json()) as { topic?: unknown; venue?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
  const venue =
    typeof body.venue === 'string' && body.venue.trim() ? body.venue.trim() : 'hyperliquid';

  if (!topic) {
    return NextResponse.json({ error: 'Please enter a market idea or question.' }, { status: 400 });
  }
  if (topic.length > MAX_TOPIC_LENGTH) {
    return NextResponse.json(
      { error: `Topic must be ${MAX_TOPIC_LENGTH} characters or fewer.` },
      { status: 400 },
    );
  }
  if (venue.length > MAX_VENUE_LENGTH) {
    return NextResponse.json(
      { error: `Venue must be ${MAX_VENUE_LENGTH} characters or fewer.` },
      { status: 400 },
    );
  }

  const isVercel = Boolean(process.env.VERCEL);

  try {
    const { digest, outputPath } = await runDigest({
      topic,
      venue,
      outputDir: DIGESTS_DIR,
      persist: !isVercel,
      timeoutMs: SERVERLESS_TIMEOUT_MS,
    });
    if (!isVercel) {
      await renderDigestFile(outputPath);
    }
    return NextResponse.json({ digest }, { status: 200 });
  } catch (err) {
    const message = formatKrexaError(err, process.env.KREXA_KEY);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
