import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { formatKrexaError, runDigest, type DigestOutput } from '../../../src/digest.js';
import { renderDigestFile } from '../../../src/render.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DIGESTS_DIR = path.join(process.cwd(), 'digests');

async function loadSavedDigests(): Promise<DigestOutput[]> {
  try {
    const entries = await readdir(DIGESTS_DIR);
    const jsonFiles = entries
      .filter((f) => f.endsWith('.json'))
      .sort((a, b) => b.localeCompare(a));

    const digests = await Promise.all(
      jsonFiles.map(async (file) => {
        const raw = await readFile(path.join(DIGESTS_DIR, file), 'utf8');
        return JSON.parse(raw) as DigestOutput;
      }),
    );
    return digests;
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
  const venue = typeof body.venue === 'string' && body.venue.trim() ? body.venue.trim() : 'hyperliquid';

  if (!topic) {
    return NextResponse.json({ error: 'Please enter a research topic prompt.' }, { status: 400 });
  }

  try {
    const { digest, outputPath } = await runDigest({
      topic,
      venue,
      outputDir: DIGESTS_DIR,
    });
    await renderDigestFile(outputPath);
    return NextResponse.json({ digest }, { status: 200 });
  } catch (err) {
    const message = formatKrexaError(err, process.env.KREXA_KEY);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
