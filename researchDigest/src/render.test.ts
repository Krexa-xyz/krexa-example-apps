import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { DigestOutput } from './digest.js';
import {
  DISCLAIMER_FOOTER,
  renderDigestFile,
  renderDigestHtml,
  renderDigestMarkdown,
} from './render.js';

const sampleDigest: DigestOutput = {
  date: '2026-12-29',
  topic: 'BTC <mean> reversion',
  venue: 'hyperliquid',
  researchId: 'res_42',
  summary: 'Two rules were found. One backtested cleanly with $1,000 paper capital.',
  rules: [
    {
      description: 'Buy BTC when RSI(14) < 30, sell when RSI(14) > 70.',
      decodeId: 'dec_rsi',
      return: 142.5,
      trades: 12,
      refused: false,
      refusalReason: null,
    },
    {
      description: 'Buy when <script>alert(1)</script> triggers.',
      decodeId: 'dec_bad',
      return: null,
      trades: null,
      refused: true,
      refusalReason: 'unrecognized indicator',
    },
  ],
};

describe('render', () => {
  it('renders static HTML with one card per rule, escaped text, and disclaimer footer', () => {
    const html = renderDigestHtml(sampleDigest);
    assert.equal((html.match(/<article class="card">/g) ?? []).length, 2);
    assert.ok(html.includes('BTC &lt;mean&gt; reversion'));
    assert.ok(!html.includes('<script>alert(1)</script>'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(html.includes('+142.50%'));
    assert.ok(html.includes('12'));
    assert.ok(html.includes('unrecognized indicator'));
    assert.ok(html.includes(DISCLAIMER_FOOTER));
  });

  it('renders Discord/Telegram Markdown with rules, refusal reason, and disclaimer footer', () => {
    const md = renderDigestMarkdown(sampleDigest);
    assert.ok(md.includes('**BTC <mean> reversion**'));
    assert.ok(md.includes('Two rules were found.'));
    assert.ok(md.includes('+142.50%'));
    assert.ok(md.includes('Trades: 12'));
    assert.ok(md.includes('Refused — unrecognized indicator'));
    assert.ok(md.includes(DISCLAIMER_FOOTER));
  });

  it('writes sibling .html and .md files via renderDigestFile()', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'krexa-render-'));
    const jsonPath = path.join(dir, '2026-12-29.json');
    await writeFile(jsonPath, JSON.stringify(sampleDigest), 'utf8');

    const { htmlPath, markdownPath } = await renderDigestFile(jsonPath);
    assert.equal(htmlPath, path.join(dir, '2026-12-29.html'));
    assert.equal(markdownPath, path.join(dir, '2026-12-29.md'));

    const html = await readFile(htmlPath, 'utf8');
    const md = await readFile(markdownPath, 'utf8');
    assert.ok(html.includes(DISCLAIMER_FOOTER));
    assert.ok(md.includes(DISCLAIMER_FOOTER));
  });
});
