import path from 'node:path';
import { NextResponse } from 'next/server';
import {
  BudgetExceededError,
  KrexaClient,
  KrexaPartnerError,
  RequestBudget,
  assertTestKeyOnly,
  formatKrexaError,
} from '../../../shared/krexa.js';
import { runStressTest } from '../../../src/run.js';
import { generateVariations } from '../../../src/variations.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const sharedBudget = new RequestBudget();
const RESULTS_DIR = path.join(process.cwd(), 'results');

export async function GET() {
  return NextResponse.json({ budget: sharedBudget.snapshot() });
}

interface StressTestRequest {
  text?: unknown;
  maxVariations?: unknown;
}

export async function POST(request: Request) {
  let body: StressTestRequest;
  try {
    body = (await request.json()) as StressTestRequest;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) {
    return NextResponse.json({ error: 'Please enter a trading strategy idea.' }, { status: 400 });
  }
  if (text.length > 1000) {
    return NextResponse.json(
      { error: 'Strategy text must be 1,000 characters or fewer.' },
      { status: 400 },
    );
  }

  const maxVariations =
    typeof body.maxVariations === 'number' && Number.isFinite(body.maxVariations)
      ? Math.min(Math.max(1, Math.floor(body.maxVariations)), 15)
      : 15;

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch (err) {
    return NextResponse.json(
      { error: formatKrexaError(err, process.env.KREXA_KEY), budget: sharedBudget.snapshot() },
      { status: 500 },
    );
  }

  const planned = generateVariations(text, { max: maxVariations });
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };

      try {
        send({ type: 'start', total: planned.length, budget: sharedBudget.snapshot() });
        const client = new KrexaClient({ apiKey, budget: sharedBudget, timeoutMs: 90_000 });
        const isVercel = Boolean(process.env.VERCEL);

        const { report } = await runStressTest({
          baseText: text,
          apiKey,
          client,
          maxVariations,
          concurrency: 2,
          capital: 1000,
          outputDir: RESULTS_DIR,
          persist: !isVercel,
          onProgress: (ev) => {
            send({
              type: 'progress',
              completed: ev.completed,
              total: ev.total,
              result: ev.result,
              budget: client.getBudgetSnapshot(),
            });
          },
        });

        send({ type: 'done', report, budget: client.getBudgetSnapshot() });
      } catch (err) {
        const status =
          err instanceof BudgetExceededError
            ? 429
            : err instanceof KrexaPartnerError && err.status >= 400
              ? err.status
              : 500;
        send({
          type: 'error',
          status,
          error: formatKrexaError(err, apiKey),
          budget: sharedBudget.snapshot(),
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
