import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DigestOutput, DigestRule } from './digest.js';

export const DISCLAIMER_FOOTER =
  "Backtests use past prices and don't guarantee future results. Not financial advice.";

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatReturn(value: number | null): string {
  if (value === null) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

function formatTrades(value: number | null): string {
  return value === null ? '—' : String(value);
}

function renderRuleCardHtml(rule: DigestRule, index: number): string {
  const statusClass = rule.refused ? 'badge-refused' : rule.error ? 'badge-error' : 'badge-ok';
  const statusLabel = rule.refused ? 'Refused' : rule.error ? 'Error' : 'Backtested';

  const bodyHtml = rule.refused
    ? `<p class="reason"><strong>Refusal reason:</strong> ${escapeHtml(rule.refusalReason ?? 'Not provided')}</p>`
    : rule.error
      ? `<p class="reason"><strong>Error:</strong> ${escapeHtml(rule.error)}</p>`
      : `<dl class="metrics">
          <div><dt>Net Return ($1,000 paper)</dt><dd>${escapeHtml(formatReturn(rule.return))}</dd></div>
          <div><dt>Trades</dt><dd>${escapeHtml(formatTrades(rule.trades))}</dd></div>
        </dl>`;

  return `    <article class="card">
      <div class="card-header">
        <span class="rule-index">Rule ${index + 1}</span>
        <span class="badge ${statusClass}">${statusLabel}</span>
      </div>
      <p class="rule-desc">${escapeHtml(rule.description)}</p>
      ${bodyHtml}
    </article>`;
}

export function renderDigestHtml(digest: DigestOutput): string {
  const cards =
    digest.rules.length > 0
      ? digest.rules.map(renderRuleCardHtml).join('\n')
      : '    <p class="empty">No trading rules were extracted from this research run.</p>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(digest.topic)} — Research Digest (${escapeHtml(digest.date)})</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f6f7f9;
      --surface: #ffffff;
      --text: #15181c;
      --muted: #5a6270;
      --border: #dde2e9;
      --ok-bg: #e6f4ea;
      --ok-text: #1b6b3a;
      --refused-bg: #fef3e2;
      --refused-text: #8f4d00;
      --err-bg: #fdecea;
      --err-text: #9c1f1a;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #111317;
        --surface: #1a1e25;
        --text: #edf0f5;
        --muted: #98a2b3;
        --border: #2a313c;
        --ok-bg: #143322;
        --ok-text: #74d99f;
        --refused-bg: #3b2a12;
        --refused-text: #f6bd60;
        --err-bg: #3a1919;
        --err-text: #f58a84;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    main {
      max-width: 960px;
      margin: 0 auto;
      padding: 2rem 1.25rem 3rem;
    }
    header { margin-bottom: 1.5rem; }
    .meta {
      font-size: 0.875rem;
      color: var(--muted);
      margin-bottom: 0.25rem;
    }
    h1 {
      margin: 0 0 0.75rem;
      font-size: 1.75rem;
      line-height: 1.25;
    }
    .summary {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 1rem 1.25rem;
      margin: 0;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 1rem;
      margin-top: 1.5rem;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 1.1rem 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.85rem;
    }
    .rule-index { color: var(--muted); font-weight: 600; }
    .badge {
      padding: 0.15rem 0.55rem;
      border-radius: 999px;
      font-weight: 600;
      font-size: 0.75rem;
    }
    .badge-ok { background: var(--ok-bg); color: var(--ok-text); }
    .badge-refused { background: var(--refused-bg); color: var(--refused-text); }
    .badge-error { background: var(--err-bg); color: var(--err-text); }
    .rule-desc { margin: 0; font-weight: 500; }
    .metrics {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.5rem;
      margin: 0;
      padding-top: 0.5rem;
      border-top: 1px solid var(--border);
    }
    .metrics dt { font-size: 0.75rem; color: var(--muted); }
    .metrics dd { margin: 0.15rem 0 0; font-weight: 600; font-size: 1rem; }
    .reason {
      margin: 0;
      padding-top: 0.5rem;
      border-top: 1px solid var(--border);
      font-size: 0.9rem;
      color: var(--muted);
    }
    .empty { color: var(--muted); }
    footer {
      margin-top: 2rem;
      padding-top: 1rem;
      border-top: 1px solid var(--border);
      font-size: 0.85rem;
      color: var(--muted);
      text-align: center;
    }
  </style>
</head>
<body>
  <main>
    <header>
      <div class="meta">${escapeHtml(digest.date)} · Venue: ${escapeHtml(digest.venue)} · Run: ${escapeHtml(digest.researchId)}</div>
      <h1>${escapeHtml(digest.topic)}</h1>
      <p class="summary">${escapeHtml(digest.summary)}</p>
    </header>
    <section class="grid" aria-label="Trading rules">
${cards}
    </section>
    <footer>${DISCLAIMER_FOOTER}</footer>
  </main>
</body>
</html>
`;
}

export function renderDigestMarkdown(digest: DigestOutput): string {
  const lines: string[] = [
    `**${digest.topic}** (${digest.date} · ${digest.venue})`,
    '',
    digest.summary,
    '',
  ];

  if (digest.rules.length === 0) {
    lines.push('_No trading rules were extracted from this research run._', '');
  } else {
    digest.rules.forEach((rule, index) => {
      lines.push(`**${index + 1}. ${rule.description}**`);
      if (rule.refused) {
        lines.push(`- Status: Refused — ${rule.refusalReason ?? 'Not provided'}`);
      } else if (rule.error) {
        lines.push(`- Status: Error — ${rule.error}`);
      } else {
        lines.push(`- Net Return ($1,000 paper): ${formatReturn(rule.return)} | Trades: ${formatTrades(rule.trades)}`);
      }
      lines.push('');
    });
  }

  lines.push(`---`, `_${DISCLAIMER_FOOTER}_`, '');
  return lines.join('\n');
}

export interface RenderDigestFileResult {
  htmlPath: string;
  markdownPath: string;
}

export async function renderDigestFile(jsonPath: string): Promise<RenderDigestFileResult> {
  const raw = await readFile(jsonPath, 'utf8');
  const digest = JSON.parse(raw) as DigestOutput;

  const parsed = path.parse(jsonPath);
  const htmlPath = path.join(parsed.dir, `${parsed.name}.html`);
  const markdownPath = path.join(parsed.dir, `${parsed.name}.md`);

  await Promise.all([
    writeFile(htmlPath, renderDigestHtml(digest), 'utf8'),
    writeFile(markdownPath, renderDigestMarkdown(digest), 'utf8'),
  ]);

  return { htmlPath, markdownPath };
}

async function main(): Promise<void> {
  const jsonPath = process.argv[2];
  if (!jsonPath) {
    console.error('Usage: node dist/src/render.js <path/to/digests/YYYY-MM-DD.json>');
    process.exitCode = 1;
    return;
  }

  const { htmlPath, markdownPath } = await renderDigestFile(jsonPath);
  console.log(`Rendered ${htmlPath} and ${markdownPath}`);
}

const isCliEntry =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCliEntry) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
