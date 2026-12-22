import type { GameState, Move, Piece } from '../types';
import { forward } from '../coordinates';
import { landing } from '../protection';
import { mv } from './helpers';

/** Five fixed squares from the supplied diagram; the Bear jumps. Brown is rotated 180 degrees. */
const PATTERN: [number, number][] = [[0, 1], [0, 2], [1, 0], [1, 1], [1, 2]];

export function bearMoves(s: GameState, p: Piece): Move[] {
  const f = forward(p.side);
  const out: Move[] = [];
  for (const [a, b] of PATTERN) {
    const r = p.row + a * f;
    const c = p.col + b * f;
    const k = landing(s.pieces, p, r, c);
    if (k) out.push(mv(p, r, c, k));
  }
  return out;
}
