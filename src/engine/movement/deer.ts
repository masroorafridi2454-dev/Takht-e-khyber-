import type { GameState, Move, Piece } from '../types';
import { landing } from '../protection';
import { pieceAt } from '../board';
import { mv } from './helpers';

/** Exactly 3 squares diagonally, no jumping. */
export function deerMoves(s: GameState, p: Piece): Move[] {
  const out: Move[] = [];
  for (const dr of [-1, 1]) {
    for (const dc of [-1, 1]) {
      if (pieceAt(s.pieces, p.row + dr, p.col + dc) || pieceAt(s.pieces, p.row + 2 * dr, p.col + 2 * dc)) continue;
      const r = p.row + 3 * dr;
      const c = p.col + 3 * dc;
      const k = landing(s.pieces, p, r, c);
      if (k) out.push(mv(p, r, c, k));
    }
  }
  return out;
}
