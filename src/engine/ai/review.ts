import type { GameState, Move, Side } from '../types';
import { applyMove } from '../gameState';
import { evaluate } from '../analysis';
import { startState, type AiGame } from './game';

export interface Moment { ply: number; side: Side; label: string; delta: number }
export interface Review {
  states: GameState[];
  /** evaluation after each position, positive = better for White (index 0 = start) */
  totals: number[];
  /** the biggest changes in the evaluation, by this evaluation's own measure */
  moments: Moment[];
}

/** Replays a match through the real engine and evaluates every position. */
export function reviewGame(game: AiGame): Review | null {
  const states: GameState[] = [startState(game.config)];
  for (const m of game.moves as Move[]) {
    const n = applyMove(states[states.length - 1], m);
    if (n === states[states.length - 1]) return null;
    states.push(n);
  }
  const totals = states.map((s) => Math.max(-1500, Math.min(1500, evaluate(s).total)));
  const moments: Moment[] = [];
  for (let i = 1; i < states.length; i++) {
    const side = states[i - 1].turn;
    const delta = (totals[i] - totals[i - 1]) * (side === 'W' ? 1 : -1);
    const e = states[i].history[states[i].history.length - 1];
    moments.push({ ply: i, side, delta, label: `${e.piece} ${e.from}→${e.to}${e.captured.length ? ` (captures ${e.captured.join(', ')})` : ''}${e.special ? ` (${e.special})` : ''}` });
  }
  return { states, totals, moments };
}

/** Best and worst moves for one side, by how much each changed the evaluation. */
export function highlights(r: Review, side: Side, n = 3): { best: Moment[]; worst: Moment[] } {
  const mine = r.moments.filter((m) => m.side === side);
  return {
    best: [...mine].sort((a, b) => b.delta - a.delta).filter((m) => m.delta >= 100).slice(0, n),
    worst: [...mine].sort((a, b) => a.delta - b.delta).filter((m) => m.delta <= -100).slice(0, n),
  };
}
