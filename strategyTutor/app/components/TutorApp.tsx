'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  marginNote?: string;
}

interface TestResult {
  refused: boolean;
  decodeId?: string;
  reusedDecode?: boolean;
  cachedBacktest?: boolean;
  reason?: string;
  confidence?: string;
  symbol?: string | null;
  capital?: number;
  netPct?: number | null;
  annualisedPct?: number | null;
  trades?: number | null;
  maxDrawdownPct?: number | null;
  costDragPct?: number | null;
}

interface SavedVersion {
  version: number;
  rule: string;
  result: TestResult;
}

interface StrategySheetFields {
  asset: string | null;
  whenToBuy: string | null;
  whenToSell: string | null;
  timeframe: string | null;
  riskLimit: string | null;
  requiredCount: number;
}

interface ExampleIdea {
  title: string;
  summary: string;
  coin: string;
  rule: string;
  chatPrompt: string;
}

const EXAMPLE_IDEAS: ExampleIdea[] = [
  {
    title: 'BTC Oversold Bounce',
    coin: 'BTC',
    summary: 'Buy when price looks stretched down (RSI under 30), sell when it rebounds (RSI over 70).',
    rule: 'On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close.',
    chatPrompt:
      'I want to try a BTC rule: on the 1 day chart, buy BTC when RSI(14) is under 30 and sell when RSI(14) is over 70. Can you check if anything is missing or risky?',
  },
  {
    title: 'ETH Moving-Average Trend',
    coin: 'ETH',
    summary: 'Follow the bigger trend by buying above the 50-day average and exiting below it.',
    rule: 'On the 1 day chart, buy ETH when price crosses above its 50 day moving average. Sell when price crosses below it. Check once per day at close.',
    chatPrompt:
      'Help me refine an ETH trend rule: buy ETH when price crosses above the 50 day moving average on the 1 day chart, and sell when it drops below.',
  },
  {
    title: 'SOL Deep Dip + Stop',
    coin: 'SOL',
    summary: 'Wait for a sharp drop on SOL and pair it with a 10% stop-loss to cap downside.',
    rule: 'On the 1 day chart, buy SOL when RSI(14) drops under 25. Sell when RSI(14) goes above 65, with a 10% stop-loss. Check once per day at close.',
    chatPrompt:
      'I want to test a cautious SOL dip-buying rule with RSI(14) under 25 to buy, over 65 to sell, and a 10% stop-loss on the 1 day chart.',
  },
];

const JARGON_DEFINITIONS: Record<string, string> = {
  RSI: 'Relative Strength Index — a 0 to 100 score showing how fast price moved recently. Under 30 is often called oversold; over 70 is overbought.',
  SMA: 'Simple Moving Average — the average closing price over the last N days, used to spot general direction.',
  'Max drawdown': 'The biggest drop from a high point to a low point during the past test.',
  'Cost drag': 'How much trading fees and slippage reduced the final return.',
  Backtest: 'A replay of how a rule would have behaved on past prices — never a promise of what happens next.',
};

const END_USER_STORAGE_KEY = 'strategy_tutor_end_user_id';
const MIN_RELIABLE_TRADES = 5;

function getOrCreateEndUserId(): string {
  if (typeof window === 'undefined') return 'strategy_tutor_user';
  try {
    const existing = window.localStorage.getItem(END_USER_STORAGE_KEY);
    if (existing && /^[A-Za-z0-9_.:-]{1,128}$/.test(existing)) return existing;
    const created = `tutor_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    window.localStorage.setItem(END_USER_STORAGE_KEY, created);
    return created;
  } catch {
    return 'strategy_tutor_user';
  }
}

function parseStrategySheet(text: string): StrategySheetFields {
  const assetMatch = /\b(BTC|ETH|SOL|DOGE|AVAX|LINK|AAVE)\b/i.exec(text);
  const tfMatch =
    /\b(\d+\s*(?:day|hour|hr|week|min|minute)|daily(?:\s+close)?|weekly(?:\s+close)?|once per day(?:\s+at close)?|hourly)\b/i.exec(
      text,
    );
  const buyMatch = /\b(?:buy|enter|long)\b[^.?!]*/i.exec(text);
  const sellMatch = /\b(?:sell|exit|close out|take profit)\b[^.?!]*/i.exec(text);
  const riskMatch =
    /\b(?:stop[- ]?loss|max(?:imum)?\s*loss|risk\s*(?:limit|per trade)|stop at|cut losses?)\b[^.?!]*/i.exec(
      text,
    );

  const asset = assetMatch ? assetMatch[1]!.toUpperCase() : null;
  const timeframe = tfMatch ? tfMatch[1]!.trim() : null;
  const whenToBuy = buyMatch ? buyMatch[0]!.trim() : null;
  const whenToSell = sellMatch ? sellMatch[0]!.trim() : null;
  const riskLimit = riskMatch ? riskMatch[0]!.trim() : null;

  const requiredCount = [asset, whenToBuy, whenToSell, timeframe].filter(Boolean).length;
  return { asset, whenToBuy, whenToSell, timeframe, riskLimit, requiredCount };
}

function summarizeMarginNote(reply: string): string | undefined {
  const lower = reply.toLowerCase();
  if (lower.includes('rsi')) return 'Margin note: Tap "RSI" on the Strategy Sheet for a plain-English definition.';
  if (lower.includes('moving average') || lower.includes('sma'))
    return 'Margin note: Tap "SMA" on the Strategy Sheet for a plain-English definition.';
  if (lower.includes('drawdown'))
    return 'Margin note: Tap "Max drawdown" on the Strategy Sheet to see what it measures.';
  if (lower.includes('stop'))
    return 'Margin note: A risk limit caps how much one losing trade can cost.';
  return undefined;
}

function fmtPct(v: number | null | undefined): string {
  if (typeof v !== 'number') return '—';
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
}

function explainResult(result: TestResult): {
  summary: string;
  costNote: string | null;
  lowTradesWarning: string | null;
  nextStep: string;
} {
  const capital = result.capital ?? 1000;
  const trades = typeof result.trades === 'number' ? result.trades : 0;
  const net = typeof result.netPct === 'number' ? result.netPct : null;

  const endingUsd = net !== null ? capital * (1 + net / 100) : null;
  const outcomeSentence =
    net === null || endingUsd === null
      ? 'This past test finished without a return percentage.'
      : net > 0
        ? `On $${capital.toLocaleString()} of pretend money, this rule would have ended at about $${endingUsd.toFixed(2)} (${fmtPct(net)}) after trading costs.`
        : net < 0
          ? `On $${capital.toLocaleString()} of pretend money, this rule would have ended at about $${endingUsd.toFixed(2)} (${fmtPct(net)}) after trading costs.`
          : `On $${capital.toLocaleString()} of pretend money, this rule would have ended roughly flat (0.00%) after trading costs.`;

  const tradesSentence =
    trades === 0
      ? 'It never triggered a single trade.'
      : trades === 1
        ? 'It only completed 1 trade during the test.'
        : `It completed ${trades} trades during the test.`;

  const drawdownPart =
    typeof result.maxDrawdownPct === 'number'
      ? `Its deepest peak-to-bottom dip was ${fmtPct(result.maxDrawdownPct)}.`
      : '';
  const costNote =
    typeof result.costDragPct === 'number' && result.costDragPct !== 0
      ? `Trading fees and slippage took about ${fmtPct(result.costDragPct)} out of the return.`
      : null;

  const lowTradesWarning =
    trades < MIN_RELIABLE_TRADES
      ? `Too few trades to judge: only ${trades} trade${trades === 1 ? '' : 's'} occurred, so luck could easily explain this past result.`
      : null;

  const nextStep =
    trades < MIN_RELIABLE_TRADES
      ? 'Loosen your buy or sell trigger slightly so the rule sees more past trades, then retest.'
      : net !== null && net < 0
        ? 'Adjust the entry/exit threshold or add a simple stop-loss, then compare the new version.'
        : 'Try another coin (such as ETH or SOL) to see whether this rule behaved similarly elsewhere in the past.';

  return {
    summary: [outcomeSentence, tradesSentence, drawdownPart, 'Past results do not predict future returns.']
      .filter(Boolean)
      .join(' '),
    costNote,
    lowTradesWarning,
    nextStep,
  };
}

function getDisabledHint(draftRule: string, hasEntryAndExit: boolean, confirmed: boolean): string | null {
  if (!draftRule.trim()) return 'Start by choosing an example idea or typing a rule above.';
  if (!hasEntryAndExit) return 'Add both a buy trigger and a sell trigger before testing.';
  if (!confirmed) return 'Tick the box above to confirm this exact rule sentence.';
  return null;
}

function StrategySheetContent({
  sheet,
  draftRule,
  onEditDraftRule,
  confirmed,
  setConfirmed,
  willReuseDecode,
  testing,
  handleTestRule,
  versions,
  activeVersionIdx,
  onSelectVersion,
  openTerm,
  setOpenTerm,
}: {
  sheet: StrategySheetFields;
  draftRule: string;
  onEditDraftRule: (v: string) => void;
  confirmed: boolean;
  setConfirmed: (v: boolean) => void;
  willReuseDecode: boolean;
  testing: boolean;
  handleTestRule: () => void;
  versions: SavedVersion[];
  activeVersionIdx: number;
  onSelectVersion: (i: number) => void;
  openTerm: string | null;
  setOpenTerm: (t: string | null) => void;
}) {
  const isReady = sheet.requiredCount === 4;
  const hasEntryAndExit = Boolean(sheet.whenToBuy && sheet.whenToSell);
  const disabledHint = testing ? 'Running past-price test — this can take up to a minute.' : getDisabledHint(draftRule, hasEntryAndExit, confirmed);
  const activeVersion = versions[activeVersionIdx];
  const prevVersion = activeVersionIdx > 0 ? versions[activeVersionIdx - 1] : versions.length > 1 ? versions[0] : null;
  const explanation =
    activeVersion && !activeVersion.result.refused ? explainResult(activeVersion.result) : null;

  return (
    <div className="strategy-sheet" role="region" aria-label="Strategy Sheet">
      <div className="sheet-header">
        <h2 className="sheet-title">Strategy Sheet</h2>
        <span className={`sheet-progress ${isReady ? '' : 'sheet-progress-incomplete'}`}>
          {sheet.requiredCount}/4 ready
        </span>
      </div>

      <div className="sheet-lines">
        <div className="sheet-line">
          <span className="sheet-line-label">
            <span>What to trade</span>
            <span>{sheet.asset ? 'Filled' : 'Needed'}</span>
          </span>
          <span className={`sheet-line-value ${sheet.asset ? 'sheet-val-filled' : 'sheet-val-blank'}`}>
            {sheet.asset ?? 'Still deciding (BTC, ETH, SOL, DOGE)'}
          </span>
        </div>

        <div className="sheet-line">
          <span className="sheet-line-label">
            <span>When to buy</span>
            <span>{sheet.whenToBuy ? 'Filled' : 'Needed'}</span>
          </span>
          <span className={`sheet-line-value ${sheet.whenToBuy ? 'sheet-val-filled' : 'sheet-val-blank'}`}>
            {sheet.whenToBuy ?? 'Add an entry rule'}
          </span>
        </div>

        <div className="sheet-line">
          <span className="sheet-line-label">
            <span>When to sell</span>
            <span>{sheet.whenToSell ? 'Filled' : 'Needed'}</span>
          </span>
          <span className={`sheet-line-value ${sheet.whenToSell ? 'sheet-val-filled' : 'sheet-val-blank'}`}>
            {sheet.whenToSell ?? 'Add an exit rule'}
          </span>
        </div>

        <div className="sheet-line">
          <span className="sheet-line-label">
            <span>Timeframe</span>
            <span>{sheet.timeframe ? 'Filled' : 'Needed'}</span>
          </span>
          <span className={`sheet-line-value ${sheet.timeframe ? 'sheet-val-filled' : 'sheet-val-blank'}`}>
            {sheet.timeframe ?? 'e.g. 1 day, checked at close'}
          </span>
        </div>

        <div className="sheet-line">
          <span className="sheet-line-label">
            <span>Risk limit</span>
            <span>{sheet.riskLimit ? 'Set' : 'Optional'}</span>
          </span>
          <span className={`sheet-line-value ${sheet.riskLimit ? 'sheet-val-filled' : 'sheet-val-blank'}`}>
            {sheet.riskLimit ?? 'None set (optional stop-loss)'}
          </span>
        </div>
      </div>

      {/* Tap-to-define jargon helper */}
      <div>
        <span className="sheet-micro-label">Tap a word to define it</span>
        <div className="jargon-row">
          {Object.keys(JARGON_DEFINITIONS).map((term) => (
            <button
              key={term}
              type="button"
              aria-pressed={openTerm === term}
              className={`jargon-chip ${openTerm === term ? 'jargon-chip-active' : ''}`}
              onClick={() => setOpenTerm(openTerm === term ? null : term)}
            >
              {term}
            </button>
          ))}
        </div>
        {openTerm ? (
          <p className="jargon-def" role="note">
            <strong>{openTerm}:</strong> {JARGON_DEFINITIONS[openTerm]}
          </p>
        ) : null}
      </div>

      <div>
        <div className="sheet-textarea-head">
          <label htmlFor="draft-rule-input" className="sheet-micro-label sheet-label-tight">
            Rule to test
          </label>
          {versions.length > 0 && draftRule.trim() ? (
            <span className="reuse-tag">
              {willReuseDecode ? 'Same rule text — skips re-reading' : 'Edited — will re-read'}
            </span>
          ) : null}
        </div>
        <textarea
          id="draft-rule-input"
          className="sheet-textarea"
          value={draftRule}
          onChange={(e) => onEditDraftRule(e.target.value)}
          placeholder="On the 1 day chart, buy BTC when RSI(14) is under 30. Sell when RSI(14) is over 70. Check once per day at close."
          disabled={testing}
        />
      </div>

      {hasEntryAndExit ? (
        <label className="confirm-row">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            disabled={testing}
          />
          <span>I confirm this exact sentence is the rule I want to test on past prices.</span>
        </label>
      ) : null}

      <button
        type="button"
        className="nb-btn nb-btn-full"
        onClick={handleTestRule}
        disabled={testing || !draftRule.trim() || !hasEntryAndExit || !confirmed}
      >
        {testing ? 'Testing on past prices…' : 'Test on past prices ($1,000 pretend money)'}
      </button>

      {disabledHint ? (
        <p className="sheet-hint" aria-live="polite">
          {disabledHint}
        </p>
      ) : null}

      {versions.length > 1 ? (
        <div className="version-row" role="tablist" aria-label="Past test versions">
          {versions.map((v, i) => (
            <button
              key={v.version}
              type="button"
              role="tab"
              aria-selected={i === activeVersionIdx}
              className={`version-pill ${i === activeVersionIdx ? 'version-pill-active' : ''}`}
              onClick={() => onSelectVersion(i)}
            >
              v{v.version}
            </button>
          ))}
        </div>
      ) : null}

      {activeVersion ? (
        <div className="sheet-result" aria-live="polite">
          {activeVersion.result.refused ? (
            <div className="refused-box">
              <p className="refused-title">
                <span className="hl-mark">Needs more detail before testing</span>
              </p>
              <p className="refused-body">{activeVersion.result.reason}</p>
              <p className="refused-tip">
                Tip: Include a coin (BTC, ETH, SOL, or DOGE), a buy rule, a sell rule, and a
                timeframe like &ldquo;once per day at close.&rdquo;
              </p>
            </div>
          ) : (
            <>
              <div className="sheet-result-head">
                <strong className="sheet-result-title">
                  <span className="hl-sage">v{activeVersion.version}</span> ·{' '}
                  {activeVersion.result.symbol ?? 'Past result'}
                </strong>
                {activeVersion.result.cachedBacktest ? (
                  <span className="reuse-tag">Cached result</span>
                ) : activeVersion.result.reusedDecode ? (
                  <span className="reuse-tag">Reused read</span>
                ) : null}
              </div>

              <div className="sheet-result-grid">
                <div className="sheet-metric">
                  <span>Net return</span>
                  <strong>{fmtPct(activeVersion.result.netPct)}</strong>
                </div>
                <div className="sheet-metric">
                  <span>Trades</span>
                  <strong>{activeVersion.result.trades ?? '—'}</strong>
                </div>
                <div className="sheet-metric">
                  <span>Max drawdown</span>
                  <strong>{fmtPct(activeVersion.result.maxDrawdownPct)}</strong>
                </div>
                <div className="sheet-metric">
                  <span>Cost drag</span>
                  <strong>{fmtPct(activeVersion.result.costDragPct)}</strong>
                </div>
              </div>

              {explanation ? (
                <div className="plain-explain">
                  <p className="explain-copy">{explanation.summary}</p>
                  {explanation.costNote ? <p className="explain-cost">{explanation.costNote}</p> : null}
                  {explanation.lowTradesWarning ? (
                    <p className="low-trades-warn">{explanation.lowTradesWarning}</p>
                  ) : null}
                  <p className="next-try">
                    <strong>One thing to try next:</strong> {explanation.nextStep}
                  </p>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {prevVersion && activeVersion && prevVersion.version !== activeVersion.version ? (
        <div className="sheet-compare">
          <span className="sheet-micro-label">
            Compare v{prevVersion.version} vs v{activeVersion.version}
          </span>
          <table className="compare-mini">
            <thead>
              <tr>
                <th>Metric</th>
                <th>v{prevVersion.version}</th>
                <th>v{activeVersion.version}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Net return</td>
                <td>{fmtPct(prevVersion.result.netPct)}</td>
                <td>{fmtPct(activeVersion.result.netPct)}</td>
              </tr>
              <tr>
                <td>Trades</td>
                <td>{prevVersion.result.trades ?? '—'}</td>
                <td>{activeVersion.result.trades ?? '—'}</td>
              </tr>
              <tr>
                <td>Drawdown</td>
                <td>{fmtPct(prevVersion.result.maxDrawdownPct)}</td>
                <td>{fmtPct(activeVersion.result.maxDrawdownPct)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

export function TutorApp() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [draftRule, setDraftRule] = useState('');
  const [userEditedRule, setUserEditedRule] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [endUserId, setEndUserId] = useState('strategy_tutor_user');
  const [sending, setSending] = useState(false);
  const [testing, setTesting] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openTerm, setOpenTerm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);
  const [versions, setVersions] = useState<SavedVersion[]>([]);
  const [activeVersionIdx, setActiveVersionIdx] = useState(0);

  const logRef = useRef<HTMLDivElement | null>(null);
  const fabRef = useRef<HTMLButtonElement | null>(null);
  const drawerCloseRef = useRef<HTMLButtonElement | null>(null);
  const wasDrawerOpen = useRef(false);

  useEffect(() => {
    setEndUserId(getOrCreateEndUserId());
  }, []);

  // Auto-scroll notebook log as new messages or streaming chunks arrive
  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  // Focus management for mobile Strategy Sheet drawer
  useEffect(() => {
    if (drawerOpen) {
      wasDrawerOpen.current = true;
      drawerCloseRef.current?.focus();
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setDrawerOpen(false);
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
    if (wasDrawerOpen.current) {
      wasDrawerOpen.current = false;
      fabRef.current?.focus();
    }
  }, [drawerOpen]);

  const userMessagesText = messages
    .filter((m) => m.role === 'user')
    .map((m) => m.content)
    .join('. ');

  const effectiveRuleSource = userEditedRule ? draftRule : userMessagesText || draftRule;
  const sheet = parseStrategySheet(effectiveRuleSource);

  const matchingDecode = [...versions]
    .reverse()
    .find((v) => v.rule.trim() === draftRule.trim() && v.result.decodeId);

  const hasActivity =
    messages.length > 0 || draftRule.trim().length > 0 || versions.length > 0 || Boolean(error);

  function handleEditDraftRule(value: string) {
    setUserEditedRule(true);
    setDraftRule(value);
    setConfirmed(false);
  }

  function handleLoadExample(example: ExampleIdea) {
    setError(null);
    setLastFailedMessage(null);
    setUserEditedRule(true);
    setDraftRule(example.rule);
    setConfirmed(false);
    if (typeof window !== 'undefined' && window.innerWidth < 900) {
      setDrawerOpen(true);
    }
  }

  function handleSelectVersion(idx: number) {
    const chosen = versions[idx];
    if (!chosen) return;
    setActiveVersionIdx(idx);
    if (chosen.rule.trim() !== draftRule.trim()) {
      setUserEditedRule(true);
      setDraftRule(chosen.rule);
      setConfirmed(false);
    }
  }

  function handleNewIdea() {
    setMessages([]);
    setInput('');
    setDraftRule('');
    setUserEditedRule(false);
    setConfirmed(false);
    setSessionId(undefined);
    setError(null);
    setLastFailedMessage(null);
    setVersions([]);
    setActiveVersionIdx(0);
    setOpenTerm(null);
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setLastFailedMessage(null);
    setInput('');

    // Keep Strategy Sheet synced with conversation until the user manually edits the rule box
    if (!userEditedRule) {
      const nextRule = userMessagesText ? `${userMessagesText}. ${trimmed}` : trimmed;
      setDraftRule(nextRule);
      setConfirmed(false);
    }

    setMessages((prev) => [
      ...prev,
      { role: 'user', content: trimmed },
      { role: 'assistant', content: '' },
    ]);
    setSending(true);

    try {
      const res = await fetch('/api/tutor/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          endUserId,
          ...(sessionId ? { sessionId } : {}),
        }),
      });

      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not reach the tutor right now. Please try again.');
        setLastFailedMessage(trimmed);
        setMessages((prev) => prev.slice(0, -1));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullReply = '';
      let streamHadError = false;

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as {
            type: string;
            text?: string;
            sessionId?: string;
            error?: string;
          };
          if (ev.type === 'session' && typeof ev.sessionId === 'string') {
            setSessionId(ev.sessionId);
          } else if (ev.type === 'delta' && ev.text) {
            fullReply += ev.text;
            const currentText = fullReply;
            const note = summarizeMarginNote(currentText);
            setMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last && last.role === 'assistant') {
                next[next.length - 1] = { ...last, content: currentText, marginNote: note };
              }
              return next;
            });
          } else if (ev.type === 'error') {
            streamHadError = true;
            setError(ev.error ?? 'The reply was interrupted. Please retry your message.');
            setLastFailedMessage(trimmed);
          }
        }
      }

      if (streamHadError && !fullReply) {
        setMessages((prev) => prev.slice(0, -1));
      }
    } catch {
      setError('Lost connection while talking to the tutor. Check your connection and retry.');
      setLastFailedMessage(trimmed);
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === 'assistant' && !last.content) {
          return prev.slice(0, -1);
        }
        return prev;
      });
    } finally {
      setSending(false);
    }
  }

  async function handleTestRule() {
    setError(null);
    setTesting(true);
    try {
      const res = await fetch('/api/tutor/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule: draftRule,
          endUserId,
          ...(matchingDecode?.result.decodeId
            ? {
                decodeId: matchingDecode.result.decodeId,
                confidence: matchingDecode.result.confidence,
              }
            : {}),
        }),
      });
      const data = (await res.json()) as TestResult & { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not run the past-price test right now. Please try again.');
        return;
      }
      const nextVersion: SavedVersion = {
        version: versions.length + 1,
        rule: draftRule.trim(),
        result: data,
      };
      setVersions((prev) => [...prev, nextVersion]);
      setActiveVersionIdx(versions.length);
    } catch {
      setError('Lost connection while testing your rule. Check your connection and try again.');
    } finally {
      setTesting(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    sendMessage(input);
  }

  const sheetNode = (
    <StrategySheetContent
      sheet={sheet}
      draftRule={draftRule}
      onEditDraftRule={handleEditDraftRule}
      confirmed={confirmed}
      setConfirmed={setConfirmed}
      willReuseDecode={Boolean(matchingDecode)}
      testing={testing}
      handleTestRule={handleTestRule}
      versions={versions}
      activeVersionIdx={activeVersionIdx}
      onSelectVersion={handleSelectVersion}
      openTerm={openTerm}
      setOpenTerm={setOpenTerm}
    />
  );

  return (
    <>
      <section className="notebook-intro">
        <h1 className="tutor-title">
          Think through a trading idea until it&apos;s{' '}
          <span className="hl-mark">clear enough to test.</span>
        </h1>
        <p className="tutor-lead">
          No jargon required. Write down a rough hunch in the notebook and we&apos;ll fill in your
          Strategy Sheet — what to trade, when to buy, when to sell, timeframe, and any risk limit —
          before testing with $1,000 of pretend money.
        </p>
      </section>

      {error ? (
        <div className="nb-error" role="alert">
          <div className="nb-error-row">
            <span>{error}</span>
            {lastFailedMessage ? (
              <button
                type="button"
                className="nb-retry-btn"
                disabled={sending}
                onClick={() => sendMessage(lastFailedMessage)}
              >
                Retry message
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="notebook-spread">
        <section className="notebook-page" aria-label="Tutor notebook conversation">
          <div className="notebook-top">
            <span className="notebook-top-label">
              {sessionId ? 'Conversation active' : 'New notebook page'}
            </span>
            {hasActivity ? (
              <button
                type="button"
                className="nb-reset-btn"
                onClick={handleNewIdea}
                disabled={sending || testing}
              >
                New idea
              </button>
            ) : null}
          </div>

          <div className="notebook-log" role="log" aria-live="polite" ref={logRef}>
            {messages.length === 0 ? (
              <div className="onboard-panel">
                <div className="nb-entry">
                  <span className="nb-speaker nb-speaker-tutor">Tutor</span>
                  <p className="nb-text nb-text-tutor">
                    Start with one of these three beginner ideas, or type your own rough hunch
                    below. We&apos;ll sharpen it one line at a time before running a past-price test.
                  </p>
                  <p className="nb-margin-note">
                    Margin note: Practice only — no real money is ever used.
                  </p>
                </div>

                <div className="onboard-grid" aria-label="Three example trading ideas">
                  {EXAMPLE_IDEAS.map((idea) => (
                    <article key={idea.title} className="onboard-card">
                      <div className="onboard-card-head">
                        <h3>{idea.title}</h3>
                        <span className="onboard-coin">{idea.coin}</span>
                      </div>
                      <p className="onboard-summary">{idea.summary}</p>
                      <div className="onboard-actions">
                        <button
                          type="button"
                          className="nb-starter"
                          disabled={sending}
                          onClick={() => sendMessage(idea.chatPrompt)}
                        >
                          Chat through it
                        </button>
                        <button
                          type="button"
                          className="onboard-btn-link"
                          disabled={testing}
                          onClick={() => handleLoadExample(idea)}
                        >
                          Load into sheet
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => {
                const isStreamingLast = sending && idx === messages.length - 1 && m.role === 'assistant';
                return (
                  <div key={idx} className="nb-entry">
                    <span
                      className={`nb-speaker ${
                        m.role === 'user' ? 'nb-speaker-you' : 'nb-speaker-tutor'
                      }`}
                    >
                      {m.role === 'user' ? 'You' : 'Tutor'}
                    </span>
                    <p className={`nb-text ${m.role === 'assistant' ? 'nb-text-tutor' : ''}`}>
                      {m.content || (isStreamingLast ? 'Writing a reply…' : '')}
                      {isStreamingLast && m.content ? (
                        <span className="stream-cursor" aria-hidden="true" />
                      ) : null}
                    </p>
                    {m.marginNote ? <p className="nb-margin-note">{m.marginNote}</p> : null}
                  </div>
                );
              })
            )}
          </div>

          <form className="nb-form" onSubmit={handleSubmit}>
            <input
              className="nb-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Write your idea or reply here…"
              aria-label="Notebook message"
              disabled={sending}
            />
            <button type="submit" className="nb-btn" disabled={sending || !input.trim()}>
              {sending ? 'Writing…' : 'Send'}
            </button>
          </form>
        </section>

        <aside className="sheet-desktop">{sheetNode}</aside>
      </div>

      <button
        ref={fabRef}
        type="button"
        className="sheet-fab"
        onClick={() => setDrawerOpen(true)}
        aria-expanded={drawerOpen}
        aria-controls="strategy-sheet-drawer"
      >
        <span>Strategy Sheet</span>
        <span className={sheet.requiredCount === 4 ? 'hl-sage' : 'hl-mark'}>
          {sheet.requiredCount}/4 ready
        </span>
      </button>

      {drawerOpen ? (
        <div
          id="strategy-sheet-drawer"
          className="drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Strategy Sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="drawer-panel">
            <div className="drawer-close-row">
              <button
                ref={drawerCloseRef}
                type="button"
                className="drawer-close"
                onClick={() => setDrawerOpen(false)}
              >
                Close
              </button>
            </div>
            {sheetNode}
          </div>
        </div>
      ) : null}
    </>
  );
}
