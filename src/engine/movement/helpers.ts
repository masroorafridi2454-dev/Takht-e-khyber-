import type { GameState, Move, MoveKind, Piece } from '../types';
import { inBoard } from '../coordinates';
import { landing } from '../protection';
import { pieceAt } from '../board';
import { RULES } from '../config';

export const mv = (p: Piece, row: number, col: number, kind: MoveKind, dir?: number): Move => ({
  pieceId: p.id, row, col, kind, dir,
});

export type Dirs = readonly (readonly [number, number])[];
export const ORTHO: Dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const DIAG: Dirs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Straight-line sliding that stops at the first piece (captures it if legal). */
export function slide(s: GameState, p: Piece, dirs: Dirs): Move[] {
  const out: Move[] = [];
  for (const [dr, dc] of dirs) {
    let r = p.row + dr;
    let c = p.col + dc;
    while (inBoard(r, c)) {
      const k = landing(s.pieces, p, r, c);
      if (!k) break;
      out.push(mv(p, r, c, k));
      if (k === 'capture') break;
      r += dr;
      c += dc;
    }
  }
  return out;
}

/**
 * Non-straight second-ring squares (offset 2,1 or 1,2): no jumping, so the L-shaped routes to the
 * square must be empty (see RULES.ringRoutes).
 */
export function ringOpen(ps: Piece[], p: Piece, a: number, b: number): boolean {
  const sa = Math.sign(a);
  const sb = Math.sign(b);
  const paths: [number, number][][] =
    Math.abs(a) === 2
      ? [[[sa, 0], [2 * sa, 0]], [[0, sb], [sa, sb]]]
      : [[[0, sb], [0, 2 * sb]], [[sa, 0], [sa, sb]]];
  const clear = (path: [number, number][]) => path.every(([x, y]) => !pieceAt(ps, p.row + x, p.col + y));
  return RULES.ringRoutes === 'any' ? paths.some(clear) : paths.every(clear);
}
