import { NextResponse } from 'next/server';
import {
  assertTestKeyOnly,
  nextUtcMidnightIso,
  KrexaPartnerError,
} from '../../../../../strategyBattle/shared/krexa.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const BASE_URL = 'https://api.krexa.xyz/api/v1/partner';
const END_USER_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

interface ChatBody {
  message?: unknown;
  sessionId?: unknown;
  endUserId?: unknown;
}

function formatUtcReset(): string {
  try {
    const iso = nextUtcMidnightIso();
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'midnight UTC';
    return d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
      hour12: false,
    }) + ' UTC';
  } catch {
    return 'midnight UTC';
  }
}

function friendlyChatError(code: string, status: number, retryAfterSec?: number | null): string {
  if (code === 'daily_limit') {
    return `You have reached today's chat limit. It resets at ${formatUtcReset()}. You can still edit and review your Strategy Sheet in the meantime.`;
  }
  if (code === 'rate_limited' || status === 429) {
    if (typeof retryAfterSec === 'number' && retryAfterSec > 0) {
      return `Too many messages sent at once. Please wait ${Math.ceil(retryAfterSec)} seconds, then retry your message.`;
    }
    return 'Too many messages sent at once. Please wait a few seconds, then retry your message.';
  }
  if (code === 'invalid_key' || code === 'invalid_token' || status === 401) {
    return 'The tutor service could not verify its API key. Check that the test key is valid and try again.';
  }
  if (code === 'scope_not_allowed' || status === 403) {
    return 'This API key does not have permission for tutor chat. Please use a test key with chat access.';
  }
  if (code === 'invalid_request' || status === 400) {
    return 'That message could not be sent as written. Try shortening it and sending again.';
  }
  if (code === 'already_running' || status === 409) {
    return 'A previous reply is still finishing. Wait a moment and try sending again.';
  }
  if (code === 'timeout') {
    return 'The tutor took too long to reply. Please retry your message.';
  }
  return 'The tutor ran into a temporary problem while replying. Please wait a moment and retry.';
}

export async function POST(request: Request) {
  let body: ChatBody;
  try {
    body = (await request.json()) as ChatBody;
  } catch {
    return NextResponse.json(
      { error: 'The request could not be read. Please refresh the page and try again.', code: 'invalid_request' },
      { status: 400 },
    );
  }

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    return NextResponse.json(
      { error: 'Write a message or pick an example idea first.', code: 'invalid_request' },
      { status: 400 },
    );
  }
  if (message.length > 2000) {
    return NextResponse.json(
      { error: 'Your message is over 2,000 characters. Shorten it a bit and try again.', code: 'invalid_request' },
      { status: 400 },
    );
  }

  const endUserId =
    typeof body.endUserId === 'string' && END_USER_RE.test(body.endUserId)
      ? body.endUserId
      : 'strategy_tutor_user';
  const sessionId =
    typeof body.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.trim() : undefined;

  let apiKey: string;
  try {
    apiKey = assertTestKeyOnly(process.env.KREXA_KEY);
  } catch {
    return NextResponse.json(
      {
        error: 'The tutor is missing a valid test API key on the server. Add a kxp_test_ key to KREXA_KEY and reload.',
        code: 'invalid_key',
      },
      { status: 500 },
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${BASE_URL}/chat/stream`, {
      method: 'POST',
      headers: {
        'X-API-Key': apiKey,
        'Krexa-End-User': endUserId,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      },
      body: JSON.stringify({
        message,
        ...(sessionId ? { sessionId } : {}),
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return NextResponse.json(
      {
        error: friendlyChatError(isTimeout ? 'timeout' : 'internal', isTimeout ? 504 : 502),
        code: isTimeout ? 'timeout' : 'network',
      },
      { status: isTimeout ? 504 : 502 },
    );
  }

  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text().catch(() => '');
    let errObj: { code?: string; message?: string; requestId?: string } = {};
    try {
      errObj = (JSON.parse(text) as { error?: typeof errObj }).error ?? {};
    } catch {
      // leave empty
    }
    const retryAfterHeader = upstream.headers.get('Retry-After');
    const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : null;
    const code = errObj.code ?? (upstream.status === 429 ? 'rate_limited' : 'internal');

    // Construct error safely to avoid leaking key details
    new KrexaPartnerError(
      {
        code,
        status: upstream.status,
        message: errObj.message ?? `HTTP ${upstream.status}`,
        requestId: errObj.requestId,
      },
      apiKey,
    );

    const headers: Record<string, string> = {};
    if (retryAfterHeader) headers['Retry-After'] = retryAfterHeader;

    return NextResponse.json(
      {
        error: friendlyChatError(code, upstream.status, Number.isFinite(retryAfterSec) ? retryAfterSec : null),
        code,
      },
      { status: upstream.status >= 400 ? upstream.status : 500, headers },
    );
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const upstreamReader = upstream.body.getReader();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (obj: unknown) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
      };

      let buffer = '';
      try {
        for (;;) {
          const { done, value } = await upstreamReader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;

            try {
              const ev = JSON.parse(payload) as {
                type?: string;
                delta?: string;
                sessionId?: string;
                errorText?: string;
              };
              if (ev.type === 'text-delta' && typeof ev.delta === 'string') {
                emit({ type: 'delta', text: ev.delta });
              } else if (ev.type === 'error' && typeof ev.errorText === 'string') {
                emit({
                  type: 'error',
                  error: 'The tutor reply was interrupted before finishing. Please retry your message.',
                });
              } else if (typeof ev.sessionId === 'string') {
                emit({ type: 'session', sessionId: ev.sessionId });
              }
            } catch {
              // ignore non-JSON SSE keepalives
            }
          }
        }
        emit({ type: 'done' });
      } catch (err) {
        const isTimeout =
          err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
        emit({
          type: 'error',
          error: friendlyChatError(isTimeout ? 'timeout' : 'internal', isTimeout ? 504 : 502),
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
