export type IssueStatus = 'submit' | 'voting' | 'results';

export const MIN_TRADES_TO_QUALIFY = 5;
export const DEFAULT_MAX_ENTRIES_PER_ROUND = 50;
export const HARD_MAX_ENTRIES_PER_ROUND = 90; // Keeps a round safely under 100 decodes/UTC day

export const MAX_HEADLINE_LENGTH = 90;
export const MAX_ALIAS_LENGTH = 40;
export const MAX_RULE_LENGTH = 1000;

export interface ArenaEntryRecord {
  id: string;
  issueId: string;
  headline: string;
  ruleText: string;
  authorAlias: string | null; // Null until status === 'results'
  voteCount: number | null;   // Null until status === 'results'
  refused: boolean;
  refusedReason: string | null;
  btSymbol: string | null;
  btFrom: string | null;
  btTo: string | null;
  btCapital: number | null;
  netPct: number | null;
  netAnnualisedPct: number | null;
  trades: number | null;
  maxDrawdownPct: number | null;
  costDragPct: number | null;
  qualified: boolean;
  curve: Array<{ day: string; equity: number }>;
  isOwnEntry?: boolean;
}

export interface AwardOutcome {
  winners: ArenaEntryRecord[];
  isTie: boolean;
  winningValue: number | null;
  emptyReason: string | null;
}

export interface SubmissionValidation {
  ok: boolean;
  error?: string;
  headline: string;
  authorAlias: string;
  ruleText: string;
}

/** Strict forward-only transitions controlled by admin. */
export function canTransitionStatus(from: IssueStatus, to: IssueStatus): boolean {
  return (from === 'submit' && to === 'voting') || (from === 'voting' && to === 'results');
}

/** Validates and normalizes plain-English submissions (guards against empty or overly long rules). */
export function validateArenaSubmission(input: {
  headline?: unknown;
  authorAlias?: unknown;
  ruleText?: unknown;
}): SubmissionValidation {
  const headline = typeof input.headline === 'string' ? input.headline.trim() : '';
  const authorAlias = typeof input.authorAlias === 'string' ? input.authorAlias.trim() : '';
  const ruleText = typeof input.ruleText === 'string' ? input.ruleText.trim() : '';

  if (!headline) {
    return { ok: false, error: 'Add a short editorial headline for your entry.', headline, authorAlias, ruleText };
  }
  if (headline.length > MAX_HEADLINE_LENGTH) {
    return {
      ok: false,
      error: `Headline must be ${MAX_HEADLINE_LENGTH} characters or fewer.`,
      headline,
      authorAlias,
      ruleText,
    };
  }
  if (!authorAlias) {
    return {
      ok: false,
      error: 'Add an author alias (kept hidden until results are published).',
      headline,
      authorAlias,
      ruleText,
    };
  }
  if (authorAlias.length > MAX_ALIAS_LENGTH) {
    return {
      ok: false,
      error: `Author alias must be ${MAX_ALIAS_LENGTH} characters or fewer.`,
      headline,
      authorAlias,
      ruleText,
    };
  }
  if (!ruleText) {
    return { ok: false, error: 'Write your plain-English trading rule before submitting.', headline, authorAlias, ruleText };
  }
  if (ruleText.length > MAX_RULE_LENGTH) {
    return {
      ok: false,
      error: `Rule text must be ${MAX_RULE_LENGTH} characters or fewer so it stays readable and decodable.`,
      headline,
      authorAlias,
      ruleText,
    };
  }

  return { ok: true, headline, authorAlias, ruleText };
}

/** Truncates long rule text cleanly at a word boundary for card previews without hiding the full text on detail/vote view. */
export function excerptRule(ruleText: string, maxChars = 180): string {
  const clean = ruleText.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

/**
 * Deterministic shuffle seeded by issueId + voterKey so every voter sees
 * a shuffled blind order that stays stable across page reloads.
 */
export function shuffleEntriesDeterministically<T extends { id: string }>(
  items: T[],
  seed: string,
): T[] {
  if (items.length <= 1) return [...items];
  const hash = (str: string): number => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  return [...items].sort((a, b) => hash(`${seed}:${a.id}`) - hash(`${seed}:${b.id}`));
}

/**
 * Computes People's Choice (highest voteCount) and Best Performer (highest netPct)
 * strictly from qualified entries (not refused and >= 5 trades).
 * Handles empty rounds, all-disqualified rounds, zero-vote rounds, and ties cleanly.
 */
export function computeAwards(entries: ArenaEntryRecord[]): {
  peoplesChoice: AwardOutcome;
  bestPerformer: AwardOutcome;
} {
  if (entries.length === 0) {
    return {
      peoplesChoice: { winners: [], isTie: false, winningValue: null, emptyReason: 'No entries were submitted in this issue.' },
      bestPerformer: { winners: [], isTie: false, winningValue: null, emptyReason: 'No entries were submitted in this issue.' },
    };
  }

  const qualified = entries.filter(
    (e) => e.qualified && !e.refused && (e.trades ?? 0) >= MIN_TRADES_TO_QUALIFY,
  );

  if (qualified.length === 0) {
    const reason = `No entries qualified (each entry needs a valid backtest and at least ${MIN_TRADES_TO_QUALIFY} trades).`;
    return {
      peoplesChoice: { winners: [], isTie: false, winningValue: null, emptyReason: reason },
      bestPerformer: { winners: [], isTie: false, winningValue: null, emptyReason: reason },
    };
  }

  // People's Choice
  const withVotes = qualified.filter((e) => typeof e.voteCount === 'number' && e.voteCount > 0);
  let peoplesChoice: AwardOutcome;
  if (withVotes.length === 0) {
    peoplesChoice = {
      winners: [],
      isTie: false,
      winningValue: 0,
      emptyReason: 'No votes were cast for qualified entries in this issue.',
    };
  } else {
    const maxVotes = Math.max(...withVotes.map((e) => e.voteCount ?? 0));
    const winners = withVotes.filter((e) => (e.voteCount ?? 0) === maxVotes);
    peoplesChoice = {
      winners,
      isTie: winners.length > 1,
      winningValue: maxVotes,
      emptyReason: null,
    };
  }

  // Best Performer
  const withReturn = qualified.filter((e) => typeof e.netPct === 'number' && Number.isFinite(e.netPct));
  let bestPerformer: AwardOutcome;
  if (withReturn.length === 0) {
    bestPerformer = {
      winners: [],
      isTie: false,
      winningValue: null,
      emptyReason: 'No qualified entries returned a numeric net return.',
    };
  } else {
    const maxNet = Math.max(...withReturn.map((e) => e.netPct ?? -Infinity));
    const winners = withReturn.filter((e) => e.netPct === maxNet);
    bestPerformer = {
      winners,
      isTie: winners.length > 1,
      winningValue: maxNet,
      emptyReason: null,
    };
  }

  return { peoplesChoice, bestPerformer };
}
