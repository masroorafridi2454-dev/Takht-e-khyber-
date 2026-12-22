import type { GameState, Move, Piece } from '../types';
import { landing } from '../protection';
import { mv, ORTHO, ringOpen, slide } from './helpers';
import { sprayMoves } from './spray';

/** Rook moves + the 12 second-ring squares (no corners) + spray. Only the ring move can kill an Elephant. */
export function lionMoves(s: GameState, p: Piece): Move[] {
  const out = slide(s, p, ORTHO);
  for (let a = -2; a <= 2; a++) {
    for (let b = -2; b <= 2; b++) {
      // straight ring squares are covered by the Rook slide; corners are not part of the ring
      if (Math.max(Math.abs(a), Math.abs(b)) !== 2 || (Math.abs(a) === 2 && Math.abs(b) === 2) || a === 0 || b === 0) continue;
      if (!ringOpen(s.pieces, p, a, b)) continue;
      const k = landing(s.pieces, p, p.row + a, p.col + b, true);
      if (k && !out.some((m) => m.row === p.row + a && m.col === p.col + b)) out.push(mv(p, p.row + a, p.col + b, k));
    }
  }
  for (const sp of sprayMoves(s, p)) {
    const i = out.findIndex((m) => m.row === sp.row && m.col === sp.col);
    if (i >= 0) out.splice(i, 1); // the spray replaces a plain capture of the same square
    out.push(sp);
  }
  return out;
}
