import rawDataset from './dataset.json' with { type: 'json' };

export type Call = 'buy' | 'hold' | 'sell';

export interface PriceBar {
  day: string;
  close: number;
}

export interface AssetSeries {
  symbol: string;
  bars: PriceBar[];
}

export interface GameDataset {
  note: string;
  assets: AssetSeries[];
}

export interface StrategyParams {
  kind: 'rsi' | 'sma_cross' | 'sma_price';
  rsiPeriod?: number;
  rsiBuyBelow?: number;
  rsiSellAbove?: number;
  fastPeriod?: number;
  slowPeriod?: number;
  smaPeriod?: number;
}

export interface CandidateMoment {
  id: string;
  symbol: string;
  decisionIndex: number;
  decisionDay: string;
  decisionPrice: number;
  forwardDays: number;
  lookbackBars: number;
  bars: PriceBar[]; // Full series reference for resolving outcomes only after the call
}

export interface RoundResult {
  roundNumber: number;
  momentId: string;
  symbol: string;
  decisionDay: string;
  decisionPrice: number;
  futureDay: string;
  futurePrice: number;
  movePct: number;
  playerCall: Call;
  strategyCall: Call;
  playerDelta: number;
  strategyDelta: number;
  playerScoreAfter: number;
  strategyScoreAfter: number;
  winner: 'player' | 'krexa' | 'tie';
  futureBars: PriceBar[];
}

export interface GameState {
  seed: number;
  strategyText: string;
  params: StrategyParams;
  roundTimerSeconds: number;
  forwardDays: number;
  lookbackBars: number;
  currentRoundIndex: number;
  totalRounds: number;
  playerScore: number;
  strategyScore: number;
  moments: CandidateMoment[];
  history: RoundResult[];
  finished: boolean;
}

export const STARTING_SCORE = 100;
export const DEFAULT_ROUND_TIMER_SECONDS = 10;
export const DEFAULT_LOOKBACK_BARS = 30;
export const DEFAULT_FORWARD_DAYS = 5;
export const DEFAULT_TOTAL_ROUNDS = 5;

/** Deterministic seeded PRNG (mulberry32). */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function loadDefaultDataset(): GameDataset {
  return rawDataset as GameDataset;
}

/** Collects every valid candidate moment with full lookback and forward windows. */
export function listCandidateMoments(
  dataset: GameDataset = loadDefaultDataset(),
  lookbackBars = DEFAULT_LOOKBACK_BARS,
  forwardDays = DEFAULT_FORWARD_DAYS,
): CandidateMoment[] {
  const moments: CandidateMoment[] = [];
  for (const asset of dataset.assets) {
    for (let i = lookbackBars - 1; i + forwardDays < asset.bars.length; i += 1) {
      const bar = asset.bars[i]!;
      moments.push({
        id: `${asset.symbol}-${bar.day}`,
        symbol: asset.symbol,
        decisionIndex: i,
        decisionDay: bar.day,
        decisionPrice: bar.close,
        forwardDays,
        lookbackBars,
        bars: asset.bars,
      });
    }
  }
  return moments;
}

/** Returns ONLY the visible price history up to and including the decision day (hides future). */
export function getVisibleBars(moment: CandidateMoment): PriceBar[] {
  const start = Math.max(0, moment.decisionIndex - moment.lookbackBars + 1);
  return moment.bars.slice(start, moment.decisionIndex + 1);
}

/** Extracts simple indicator parameters from a plain-English strategy string. */
export function parseStrategyParams(ruleText: string): StrategyParams {
  const rsiMatch = /rsi\s*\(?\s*(\d+)\s*\)?/i.exec(ruleText);
  const underMatch = /(?:under|below|<)\s*(\d+)/i.exec(ruleText);
  const overMatch = /(?:over|above|>)\s*(\d+)/i.exec(ruleText);

  if (/rsi/i.test(ruleText)) {
    return {
      kind: 'rsi',
      rsiPeriod: rsiMatch ? Number(rsiMatch[1]) : 14,
      rsiBuyBelow: underMatch ? Number(underMatch[1]) : 35,
      rsiSellAbove: overMatch ? Number(overMatch[1]) : 65,
    };
  }

  const maPairMatch = /(\d+)\s*(?:-|\s)?day.*?(?:crosses?\s+above|above).*?(\d+)\s*(?:-|\s)?day/i.exec(
    ruleText,
  );
  if (maPairMatch) {
    return {
      kind: 'sma_cross',
      fastPeriod: Number(maPairMatch[1]),
      slowPeriod: Number(maPairMatch[2]),
    };
  }

  const singleMaMatch = /(\d+)\s*(?:-|\s)?day\s*(?:moving\s+average|sma)/i.exec(ruleText);
  return {
    kind: 'sma_price',
    smaPeriod: singleMaMatch ? Number(singleMaMatch[1]) : 20,
  };
}

function calcSma(bars: PriceBar[], period: number): number | null {
  if (bars.length < period || period <= 0) return null;
  const slice = bars.slice(bars.length - period);
  const sum = slice.reduce((acc, b) => acc + b.close, 0);
  return sum / period;
}

function calcRsi(bars: PriceBar[], period: number): number | null {
  if (bars.length <= period || period <= 0) return null;
  let gains = 0;
  let losses = 0;
  for (let i = bars.length - period; i < bars.length; i += 1) {
    const diff = bars[i]!.close - bars[i - 1]!.close;
    if (diff > 0) gains += diff;
    else losses += Math.abs(diff);
  }
  if (losses === 0) return 100;
  const rs = gains / losses;
  return 100 - 100 / (1 + rs);
}

/**
 * Computes the strategy's local call (buy / hold / sell) using ONLY visible bars.
 * Never looks into future bars.
 */
export function computeStrategyCall(params: StrategyParams, visibleBars: PriceBar[]): Call {
  if (visibleBars.length < 2) return 'hold';

  if (params.kind === 'rsi') {
    const rsi = calcRsi(visibleBars, params.rsiPeriod ?? 14);
    if (rsi === null) return 'hold';
    if (rsi <= (params.rsiBuyBelow ?? 35)) return 'buy';
    if (rsi >= (params.rsiSellAbove ?? 65)) return 'sell';
    return 'hold';
  }

  if (params.kind === 'sma_cross') {
    const fast = calcSma(visibleBars, params.fastPeriod ?? 10);
    const slow = calcSma(visibleBars, params.slowPeriod ?? 20);
    if (fast === null || slow === null) return 'hold';
    if (fast > slow) return 'buy';
    if (fast < slow) return 'sell';
    return 'hold';
  }

  const sma = calcSma(visibleBars, params.smaPeriod ?? 20);
  if (sma === null) return 'hold';
  const latest = visibleBars[visibleBars.length - 1]!.close;
  if (latest > sma * 1.005) return 'buy';
  if (latest < sma * 0.995) return 'sell';
  return 'hold';
}

/**
 * Exact scoring rule:
 * - Hold always scores 0.
 * - Correct directional call gains the absolute move percentage.
 * - Wrong directional call loses the absolute move percentage.
 *   (Equivalent to +movePct for Buy, -movePct for Sell, rounded to 2 decimals.)
 */
export function scoreCall(call: Call, movePct: number): number {
  if (call === 'hold') return 0;
  const delta = call === 'buy' ? movePct : -movePct;
  return Number(delta.toFixed(2));
}

export function createGame(opts: {
  seed: number;
  strategyText: string;
  rounds?: number;
  forwardDays?: number;
  lookbackBars?: number;
  roundTimerSeconds?: number;
  dataset?: GameDataset;
}): GameState {
  const dataset = opts.dataset ?? loadDefaultDataset();
  const lookbackBars = opts.lookbackBars ?? DEFAULT_LOOKBACK_BARS;
  const forwardDays = opts.forwardDays ?? DEFAULT_FORWARD_DAYS;
  const totalRounds = opts.rounds ?? DEFAULT_TOTAL_ROUNDS;
  const rng = createRng(opts.seed);

  const pool = listCandidateMoments(dataset, lookbackBars, forwardDays);
  if (pool.length < totalRounds) {
    throw new Error(`Not enough candidate moments (${pool.length}) for ${totalRounds} rounds.`);
  }

  // Deterministic Fisher-Yates shuffle
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }

  return {
    seed: opts.seed,
    strategyText: opts.strategyText,
    params: parseStrategyParams(opts.strategyText),
    roundTimerSeconds: opts.roundTimerSeconds ?? DEFAULT_ROUND_TIMER_SECONDS,
    forwardDays,
    lookbackBars,
    currentRoundIndex: 0,
    totalRounds,
    playerScore: STARTING_SCORE,
    strategyScore: STARTING_SCORE,
    moments: shuffled.slice(0, totalRounds),
    history: [],
    finished: false,
  };
}

export function resolveRound(
  moment: CandidateMoment,
  roundNumber: number,
  playerCall: Call,
  strategyCall: Call,
  prevPlayerScore: number,
  prevStrategyScore: number,
): RoundResult {
  const endIdx = moment.decisionIndex + moment.forwardDays;
  const futureBar = moment.bars[endIdx]!;
  const movePct = Number(
    (((futureBar.close - moment.decisionPrice) / moment.decisionPrice) * 100).toFixed(2),
  );

  const playerDelta = scoreCall(playerCall, movePct);
  const strategyDelta = scoreCall(strategyCall, movePct);
  const playerScoreAfter = Number((prevPlayerScore + playerDelta).toFixed(2));
  const strategyScoreAfter = Number((prevStrategyScore + strategyDelta).toFixed(2));

  const winner: RoundResult['winner'] =
    playerDelta > strategyDelta ? 'player' : strategyDelta > playerDelta ? 'krexa' : 'tie';

  return {
    roundNumber,
    momentId: moment.id,
    symbol: moment.symbol,
    decisionDay: moment.decisionDay,
    decisionPrice: moment.decisionPrice,
    futureDay: futureBar.day,
    futurePrice: futureBar.close,
    movePct,
    playerCall,
    strategyCall,
    playerDelta,
    strategyDelta,
    playerScoreAfter,
    strategyScoreAfter,
    winner,
    futureBars: moment.bars.slice(moment.decisionIndex, endIdx + 1),
  };
}

export function playRound(state: GameState, playerCall: Call): { nextState: GameState; round: RoundResult } {
  if (state.finished) {
    throw new Error('Game is already finished.');
  }
  const moment = state.moments[state.currentRoundIndex]!;
  const visible = getVisibleBars(moment);
  const strategyCall = computeStrategyCall(state.params, visible);
  const round = resolveRound(
    moment,
    state.currentRoundIndex + 1,
    playerCall,
    strategyCall,
    state.playerScore,
    state.strategyScore,
  );

  const nextIndex = state.currentRoundIndex + 1;
  const finished = nextIndex >= state.totalRounds;

  return {
    round,
    nextState: {
      ...state,
      currentRoundIndex: nextIndex,
      playerScore: round.playerScoreAfter,
      strategyScore: round.strategyScoreAfter,
      history: [...state.history, round],
      finished,
    },
  };
}
