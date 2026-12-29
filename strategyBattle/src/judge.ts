export type Corner = 'red' | 'blue';
export type FighterStatus = 'completed' | 'refused' | 'error';
export type BattleVerdict = 'red' | 'blue' | 'draw' | 'no_contest';

export const MIN_TRADES_FOR_CONTEST = 5;

export interface EquityPoint {
  day: string;
  equity: number;
}

export interface FighterResult {
  corner: Corner;
  name: string;
  rule: string;
  endUserId?: string;
  status: FighterStatus;
  decodeId?: string;
  confidence?: string;
  backtestable?: boolean;
  netPct: number | null;
  grossPct?: number | null;
  annualisedPct: number | null;
  maxDrawdownPct: number | null;
  costDragPct: number | null;
  costPaidUsd?: number | null;
  trades: number | null;
  benchmarkPct: number | null;
  curve?: EquityPoint[];
  refusalReason: string | null;
  error: string | null;
}

export interface RoundScore {
  round: number;
  title: string;
  metric: 'netPct' | 'maxDrawdownPct' | 'costDragPct' | 'trades';
  redValue: number | null;
  blueValue: number | null;
  winner: Corner | 'draw' | null;
  note: string;
}

export interface BattleJudgement {
  winner: BattleVerdict;
  headline: string;
  reason: string;
  marginPct: number | null;
  rounds: RoundScore[];
}

export interface BattleRecord {
  id: string;
  createdAt: string;
  symbol: string;
  capital: number;
  from?: string;
  to?: string;
  red: FighterResult;
  blue: FighterResult;
  judgement: BattleJudgement;
}

function compareMetric(
  redVal: number | null,
  blueVal: number | null,
  mode: 'higher' | 'lower',
): Corner | 'draw' | null {
  if (redVal === null || blueVal === null) return null;
  if (Math.abs(redVal - blueVal) < 0.0001) return 'draw';
  if (mode === 'higher') return redVal > blueVal ? 'red' : 'blue';
  return redVal < blueVal ? 'red' : 'blue';
}

function buildRounds(red: FighterResult, blue: FighterResult): RoundScore[] {
  const redDrawdownMag = red.maxDrawdownPct === null ? null : Math.abs(red.maxDrawdownPct);
  const blueDrawdownMag = blue.maxDrawdownPct === null ? null : Math.abs(blue.maxDrawdownPct);

  return [
    {
      round: 1,
      title: 'Net Return',
      metric: 'netPct',
      redValue: red.netPct,
      blueValue: blue.netPct,
      winner: compareMetric(red.netPct, blue.netPct, 'higher'),
      note: 'Higher net return after costs wins the bout.',
    },
    {
      round: 2,
      title: 'Max Drawdown',
      metric: 'maxDrawdownPct',
      redValue: red.maxDrawdownPct,
      blueValue: blue.maxDrawdownPct,
      winner: compareMetric(redDrawdownMag, blueDrawdownMag, 'lower'),
      note: 'Smaller worst drop (context only).',
    },
    {
      round: 3,
      title: 'Cost Drag',
      metric: 'costDragPct',
      redValue: red.costDragPct,
      blueValue: blue.costDragPct,
      winner: compareMetric(red.costDragPct, blue.costDragPct, 'lower'),
      note: 'Lower fee & slippage drag (context only).',
    },
    {
      round: 4,
      title: 'Trades',
      metric: 'trades',
      redValue: red.trades,
      blueValue: blue.trades,
      winner: null,
      note: `Minimum ${MIN_TRADES_FOR_CONTEST} trades per fighter required for an official winner.`,
    },
  ];
}

function whyInvalid(f: FighterResult): string | null {
  if (f.status === 'refused') {
    return `${f.name} is untestable: ${f.refusalReason ?? 'refused by backtester'}`;
  }
  if (f.status === 'error') {
    return `${f.name} failed: ${f.error ?? 'API error'}`;
  }
  if (f.backtestable === false) {
    return `${f.name} is not backtestable`;
  }
  if (typeof f.netPct !== 'number' || !Number.isFinite(f.netPct)) {
    return `${f.name} returned no numeric net return`;
  }
  if (typeof f.trades !== 'number' || !Number.isFinite(f.trades) || f.trades < MIN_TRADES_FOR_CONTEST) {
    return `${f.name} executed ${f.trades ?? 0} trade${f.trades === 1 ? '' : 's'} (minimum ${MIN_TRADES_FOR_CONTEST} required)`;
  }
  return null;
}

/**
 * Official Strategy Battle judging rules:
 * - Higher net.pct wins.
 * - Under 5 trades OR an untestable/refused/errored rule => "no_contest".
 * - Equal net.pct => "draw".
 */
export function judgeBattle(red: FighterResult, blue: FighterResult): BattleJudgement {
  const rounds = buildRounds(red, blue);
  const redIssue = whyInvalid(red);
  const blueIssue = whyInvalid(blue);

  if (redIssue || blueIssue) {
    const reasons = [redIssue, blueIssue].filter(Boolean).join('; ');
    return {
      winner: 'no_contest',
      headline: 'No Contest',
      reason: `${reasons}.`,
      marginPct: null,
      rounds,
    };
  }

  const rNet = red.netPct!;
  const bNet = blue.netPct!;
  const marginPct = Number(Math.abs(rNet - bNet).toFixed(2));

  if (Math.abs(rNet - bNet) < 0.0001) {
    return {
      winner: 'draw',
      headline: 'Draw',
      reason: `Both fighters finished dead even at ${rNet.toFixed(2)}% net return.`,
      marginPct: 0,
      rounds,
    };
  }

  const winner: Corner = rNet > bNet ? 'red' : 'blue';
  const winnerName = winner === 'red' ? red.name : blue.name;
  return {
    winner,
    headline: `${winnerName} wins`,
    reason: `Finished ${marginPct.toFixed(2)} percentage points ahead on net return after costs.`,
    marginPct,
    rounds,
  };
}
