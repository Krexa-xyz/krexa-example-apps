import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DigestOutput } from '../../researchDigest/src/digest.js';
import { DigestApp } from '../../researchDigest/app/components/DigestApp';

export const dynamic = 'force-dynamic';

async function loadInitialDigests(): Promise<DigestOutput[]> {
  const dir = path.join(process.cwd(), 'researchDigest', 'digests');
  try {
    const entries = await readdir(dir);
    const jsonFiles = entries
      .filter((f) => f.endsWith('.json'))
      .sort((a, b) => b.localeCompare(a));

    return await Promise.all(
      jsonFiles.map(async (file) => {
        const raw = await readFile(path.join(dir, file), 'utf8');
        return JSON.parse(raw) as DigestOutput;
      }),
    );
  } catch {
    return [];
  }
}

export default async function DigestPage() {
  const initialDigests = await loadInitialDigests();
  return <DigestApp initialDigests={initialDigests} />;
}
