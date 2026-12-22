import type { GameState, Move, Piece } from '../types';
import { isRoad } from '../coordinates';
import { bearMoves } from './bear';
import { cheetahMoves } from './cheetah';
import { deerMoves } from './deer';
import { dogMoves } from './dog';
import { elephantMoves } from './elephant';
import { horseMoves } from './horse';
import { kingMoves } from './king';
import { lionMoves } from './lion';
import { pawnMoves } from './pawn';
import { rabbitMoves } from './rabbit';

/**
 * King Road rule: a piece other than the King that stands on the grey King Road cannot move to another
 * road square. It must leave the road first (either side) and may come back onto any road square its
 * movement reaches. The King is always on the road, so a piece on the road can never capture it:
 * the King can only be captured by a piece attacking from outside the road.
 */
export const roadRestricted = (p: Piece, row: number, col: number): boolean =>
  p.type !== 'King' && isRoad(p.row, p.col) && isRoad(row, col);

/** Every piece has its own legal-move generator; there is no universal movement system. */
export function legalMoves(s: GameState, p: Piece): Move[] {
  const moves = unrestrictedMoves(s, p);
  return p.type !== 'King' && isRoad(p.row, p.col) ? moves.filter((m) => !roadRestricted(p, m.row, m.col)) : moves;
}

/** A piece's moves by its own pattern, before the King Road rule (used to explain blocked squares). */
export function unrestrictedMoves(s: GameState, p: Piece): Move[] {
  switch (p.type) {
    case 'King': return kingMoves(s, p);
    case 'Pawn': return pawnMoves(s, p);
    case 'Dog': return dogMoves(s, p);
    case 'Rabbit': return rabbitMoves(s, p);
    case 'Deer': return deerMoves(s, p);
    case 'Horse': return horseMoves(s, p);
    case 'Bear': return bearMoves(s, p);
    case 'Lion': return lionMoves(s, p);
    case 'Cheetah': return cheetahMoves(s, p);
    case 'Elephant': return elephantMoves(s, p);
  }
}
