import type { GameState, Move, Piece } from '../types';
import { forward, inBoard } from '../coordinates';
import { isZoned } from '../protection';
import { pieceAt } from '../board';
import { mv } from './helpers';
import { sprayMoves } from './spray';

/** One square forward; captures only Pawns; diagonal spray. */
export function dogMoves(s: GameState, p: Piece): Move[] {
  const r = p.row + forward(p.side);
  const out: Move[] = [];
  const q = pieceAt(s.pieces, r, p.col);
  const pawn = !!q && q.side !== p.side && q.type === 'Pawn';
  if (inBoard(r, p.col) && !isZoned(s.pieces, p.side, r, p.col) && (!q || pawn)) out.push(mv(p, r, p.col, q ? 'capture' : 'move'));
  return [...out, ...sprayMoves(s, p)];
}
