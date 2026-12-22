import type { GameState, Move } from '../types';
import { allMoves, quietValue, runSearch, type Control, type RootLine } from '../analysis';
import { applyValidatedMove } from '../gameState';
import type { AiLevel } from './levels';

export interface Choice {
  move: Move;
  /** value from the computer's point of view (centipawns), as judged by the search */
  score: number;
  depth: number;
  nodes: number;
  /** the options the search ranked, best first */
  lines: RootLine[];
  /** true when it deliberately played a lower-ranked option (weaker levels) */
  slipped: boolean;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Chooses a move for the side to play. Every candidate comes from the real move generator, so the
 * result is always a legal move. If the thinking limit is reached it uses the best result found so far.
 */
export async function chooseMove(state: GameState, level: AiLevel, rng: () => number = Math.random, ctl: Control = { stop: false }): Promise<Choice | null> {
  if (state.winner) return null;
  const legal = allMoves(state);
  if (!legal.length) return null;
  const res = await runSearch(state, { maxDepth: level.depth, timeMs: level.timeMs, lines: level.lines, quiescence: level.quiescence, evalTerms: level.terms }, () => {}, ctl);
  let lines = res.lines;
  if (!lines.length) {
    // not even the first depth finished: judge each legal move by a quiet look at the position after it
    lines = legal
      .map((m) => ({ move: m, score: -quietValue(applyValidatedMove(state, m, false), 1), pv: [m] }))
      .sort((a, b) => b.score - a.score)
      .slice(0, level.lines);
  }
  const slip = lines.length > 1 && rng() < level.slip;
  const pick = slip ? lines[1 + Math.floor(rng() * (lines.length - 1))] : lines[0];
  return { move: pick.move, score: pick.score, depth: res.depth, nodes: res.nodes, lines, slipped: slip };
}
