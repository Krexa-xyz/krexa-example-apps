import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  KrexaGameClient,
  RequestBudget,
  formatFriendlyKrexaError,
  isRefused,
} from './krexa.js';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnv();

const PORT = Number(process.env.PORT ?? 3001);
const budget = new RequestBudget();

function sendJson(res: http.ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

  if (req.method !== 'POST' || url.pathname !== '/api/evaluate') {
    return sendJson(res, 404, { error: 'Not found. Use POST /api/evaluate.' });
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON request body.' });
  }

  const strategy = typeof body.strategy === 'string' ? body.strategy.trim() : '';
  if (!strategy) {
    return sendJson(res, 400, { error: 'Write a plain-English trading strategy first.' });
  }
  if (strategy.length > 1200) {
    return sendJson(res, 400, { error: 'Strategy must be 1,200 characters or fewer.' });
  }

  const endUserId =
    typeof body.endUserId === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(body.endUserId)
      ? body.endUserId
      : 'you_vs_krexa_player';
  const capital =
    typeof body.capital === 'number' && Number.isFinite(body.capital) && body.capital >= 10
      ? Math.round(body.capital)
      : 1000;
  const symbol =
    typeof body.symbol === 'string' && body.symbol.trim()
      ? body.symbol.trim().toUpperCase()
      : undefined;

  try {
    const client = new KrexaGameClient({
      apiKey: process.env.KREXA_KEY ?? '',
      budget,
    });

    const decoded = await client.decode(endUserId, { text: strategy });

    const stratObj =
      decoded.strategy && typeof decoded.strategy === 'object'
        ? (decoded.strategy as Record<string, unknown>)
        : undefined;

    const ruleSummary = {
      decodeId: decoded.id,
      confidence: decoded.confidence,
      backtestable: decoded.backtestable,
      summary: typeof decoded.summary === 'string' ? decoded.summary : null,
      symbol: typeof stratObj?.symbol === 'string' ? stratObj.symbol : symbol ?? null,
      cadence: typeof stratObj?.cadence === 'string' ? stratObj.cadence : null,
      ruleKind: typeof stratObj?.ruleKind === 'string' ? stratObj.ruleKind : null,
      notStated: Array.isArray(decoded.notStated) ? decoded.notStated : [],
    };

    if (decoded.backtestable === false) {
      return sendJson(res, 200, {
        refused: true,
        reason:
          typeof decoded.notBacktestable === 'string' && decoded.notBacktestable.trim()
            ? decoded.notBacktestable
            : 'Add a coin, buy trigger, sell trigger, and how often to check.',
        ruleSummary,
        result: null,
        limits: budget.snapshot(),
      });
    }

    const bt = await client.backtest(endUserId, {
      decodeId: decoded.id,
      capital,
      assumeStandard: true,
      ...(symbol ? { symbol } : {}),
    });

    if (isRefused(bt)) {
      return sendJson(res, 200, {
        refused: true,
        reason: bt.reason,
        ruleSummary,
        result: null,
        limits: budget.snapshot(),
      });
    }

    const netObj = bt.net && typeof bt.net === 'object' ? (bt.net as Record<string, unknown>) : undefined;
    const grossObj = bt.gross && typeof bt.gross === 'object' ? (bt.gross as Record<string, unknown>) : undefined;

    return sendJson(res, 200, {
      refused: false,
      ruleSummary,
      result: {
        symbol: typeof bt.symbol === 'string' ? bt.symbol : symbol ?? null,
        from: typeof bt.from === 'string' ? bt.from : null,
        to: typeof bt.to === 'string' ? bt.to : null,
        capital,
        netPct: typeof netObj?.pct === 'number' ? netObj.pct : null,
        annualisedPct: typeof netObj?.annualisedPct === 'number' ? netObj.annualisedPct : null,
        grossPct: typeof grossObj?.pct === 'number' ? grossObj.pct : null,
        costDragPct: typeof bt.costDragPct === 'number' ? bt.costDragPct : null,
        costPaidUsd: typeof bt.costPaidUsd === 'number' ? bt.costPaidUsd : null,
        trades: typeof bt.trades === 'number' ? bt.trades : null,
        maxDrawdownPct: typeof bt.maxDrawdownPct === 'number' ? bt.maxDrawdownPct : null,
        benchmarkPct: typeof bt.benchmarkPct === 'number' ? bt.benchmarkPct : null,
      },
      limits: budget.snapshot(),
    });
  } catch (err) {
    const friendly = formatFriendlyKrexaError(err);
    return sendJson(res, friendly.status, {
      error: friendly.message,
      code: friendly.code,
      limits: budget.snapshot(),
    });
  }
});

server.listen(PORT, () => {
  console.log(`you-vs-krexa server listening on http://localhost:${PORT} (POST /api/evaluate)`);
});
