import type { GameState, Piece } from '../types';
import { legalMoves, roadRestricted, unrestrictedMoves } from '../movement';
import { isAttacked } from '../movement/king';
import { isZoned } from '../protection';
import { pieceAt } from '../board';

export interface BlockedSquare { row: number; col: number; reason: string }

function reasonFor(s: GameState, p: Piece, r: number, c: number): string {
  const q = pieceAt(s.pieces, r, c);
  if (roadRestricted(p, r, c) && !(q && q.side === p.side))
    return q && q.type === 'King'
      ? 'A piece standing on the King Road cannot capture the King. Only a piece outside the road can'
      : 'A piece standing on the King Road cannot move to another road square. It must leave the road first';
  if (q && q.side === p.side) return 'Your own piece is there';
  if (q && q.type === 'Elephant') return 'Only a Lion can kill an Elephant';
  if (isZoned(s.pieces, p.side, r, c)) return 'Protected by an enemy Elephant';
  if (p.type === 'Dog' && q && q.type !== 'Pawn') return 'A Dog can only capture Pawns';
  if (p.type === 'King') {
    if (q) return 'An enemy blocker is in the way (Smash needs 3 charges and an adjacent blocker)';
    return isAttacked(s, p.side, r, c) ? 'This square is attacked by the enemy' : 'A piece blocks the road before this square';
  }
  return 'Another piece blocks the way';
}

/**
 * Squares the piece could reach on an empty board but cannot now, with the reason.
 * The "empty board" range comes from the real move generator, so no movement rule is duplicated.
 */
export function blockedSquares(state: GameState, p: Piece): BlockedSquare[] {
  const real = legalMoves(state, p);
  const alone: GameState = { ...state, pieces: [{ ...p }] };
  const out: BlockedSquare[] = [];
  const seen = new Set<number>();
  for (const m of unrestrictedMoves(alone, p)) {
    const key = m.row * 11 + m.col;
    if (seen.has(key) || real.some((x) => x.row === m.row && x.col === m.col)) continue;
    seen.add(key);
    out.push({ row: m.row, col: m.col, reason: reasonFor(state, p, m.row, m.col) });
  }
  return out;
}
