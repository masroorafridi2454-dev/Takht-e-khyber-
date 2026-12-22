import type { GameState, Move, Piece } from '../types';
import { landing } from '../protection';
import { mv } from './helpers';

const KNIGHT: [number, number][] = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

/** Knight move; the Cheetah jumps. */
export function cheetahMoves(s: GameState, p: Piece): Move[] {
  const out: Move[] = [];
  for (const [a, b] of KNIGHT) {
    const k = landing(s.pieces, p, p.row + a, p.col + b);
    if (k) out.push(mv(p, p.row + a, p.col + b, k));
  }
  return out;
}
