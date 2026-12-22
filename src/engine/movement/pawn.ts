import type { GameState, Move, Piece } from '../types';
import { inBoard } from '../coordinates';
import { isZoned } from '../protection';
import { pieceAt } from '../board';
import { mv } from './helpers';

export function pawnMoves(s: GameState, p: Piece): Move[] {
  if ((p.stack ?? 1) > 1) return []; // a stack of 2 cannot move
  const out: Move[] = [];
  const tryTo = (r: number, c: number) => {
    if (!inBoard(r, c) || isZoned(s.pieces, p.side, r, c)) return;
    const q = pieceAt(s.pieces, r, c);
    if (!q) out.push(mv(p, r, c, 'move'));
    else if (q.side !== p.side) {
      if (q.type !== 'Elephant') out.push(mv(p, r, c, 'capture'));
    } else if (q.type === 'Pawn') out.push(mv(p, r, c, 'stack'));
  };
  tryTo(p.row + 1, p.col);
  tryTo(p.row - 1, p.col);
  for (const dr of [-1, 1]) {
    for (const dc of [-1, 1]) {
      tryTo(p.row + dr, p.col + dc);
      if (!pieceAt(s.pieces, p.row + dr, p.col + dc)) tryTo(p.row + 2 * dr, p.col + 2 * dc); // 2-step cannot pass a piece
    }
  }
  return out;
}
