import type { GameState, Move, Piece } from '../types';
import { inBoard } from '../coordinates';
import { isZoned } from '../protection';
import { pieceAt } from '../board';
import { mv } from './helpers';

/** Moves anywhere within its own 3x3 range, onto empty squares only (it cannot capture). */
export function elephantMoves(s: GameState, p: Piece): Move[] {
  const out: Move[] = [];
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      const r = p.row + a;
      const c = p.col + b;
      if (inBoard(r, c) && !pieceAt(s.pieces, r, c) && !isZoned(s.pieces, p.side, r, c)) out.push(mv(p, r, c, 'move'));
    }
  }
  return out;
}
