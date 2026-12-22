import type { GameState, Side } from '../types';
import { legalMoves } from '../movement';
import { analyzePosition } from './threats';

export interface PositionSummary {
  pieces: Record<Side, number>;
  mobility: Record<Side, number>;
  /** capturing moves the enemy could make against this side right now */
  threatsAgainst: Record<Side, number>;
  kingAttacked: Record<Side, boolean>;
  charges: Record<Side, number>;
  /** forward steps to F6, or null if unavailable */
  routeSteps: Record<Side, number | null>;
  winner: Side | null;
}

/** Plain counts for comparing lines. A strategic evaluation with explanations comes in a later stage. */
export function summarizePosition(state: GameState): PositionSummary {
  const rep = analyzePosition(state);
  const count = (side: Side) => state.pieces.filter((p) => p.side === side).length;
  const mob = (side: Side) => state.pieces.filter((p) => p.side === side).reduce((n, p) => n + legalMoves(state, p).length, 0);
  return {
    pieces: { W: count('W'), B: count('B') },
    mobility: { W: mob('W'), B: mob('B') },
    threatsAgainst: { W: rep.attacks.B.length, B: rep.attacks.W.length },
    kingAttacked: { W: rep.attacks.B.some((a) => a.kingAttack), B: rep.attacks.W.some((a) => a.kingAttack) },
    charges: { ...state.charges },
    routeSteps: { W: rep.routes.W?.steps ?? null, B: rep.routes.B?.steps ?? null },
    winner: state.winner,
  };
}
