import type { Piece, Side } from './types';
import { inBoard } from './coordinates';
import { pieceAt } from './board';

/** Enemy Elephants protect the 8 squares around them: `side` may not enter them. */
export function isZoned(ps: Piece[], side: Side, r: number, c: number): boolean {
  return ps.some(
    (p) => p.type === 'Elephant' && p.side !== side && Math.max(Math.abs(p.row - r), Math.abs(p.col - c)) === 1,
  );
}

/**
 * Can piece `p` land on (r,c)? Handles board edge, friends, Elephant protection and the rule that
 * only a Lion's ring move may kill an Elephant.
 */
export function landing(ps: Piece[], p: Piece, r: number, c: number, ring = false): 'move' | 'capture' | null {
  if (!inBoard(r, c) || isZoned(ps, p.side, r, c)) return null;
  const q = pieceAt(ps, r, c);
  if (!q) return 'move';
  if (q.side === p.side || (q.type === 'Elephant' && !ring)) return null;
  return 'capture';
}
