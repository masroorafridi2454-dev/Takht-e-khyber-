import type { GameState, Move, Piece } from '../types';
import { forward } from '../coordinates';
import { landing } from '../protection';
import { pieceAt } from '../board';
import { RULES } from '../config';
import { mv, ringOpen } from './helpers';

/** White Horse's semicircle (rows ahead, columns +/-), rotated for Brown. */
const OFFSETS: [number, number][] = [[2, -1], [2, 0], [2, 1], [1, -2], [1, 2], [0, -2], [0, 2]];

export function horseMoves(s: GameState, p: Piece): Move[] {
  const f = forward(p.side);
  const out: Move[] = [];
  for (const [a, b] of OFFSETS) {
    if (a === 2 && b === 0 && pieceAt(s.pieces, p.row + f, p.col)) continue;
    if (a === 0 && pieceAt(s.pieces, p.row, p.col + Math.sign(b))) continue;
    if (Math.abs(a) + Math.abs(b) === 3 && !ringOpen(s.pieces, p, a * f, b)) continue;
    const k = landing(s.pieces, p, p.row + a * f, p.col + b);
    if (k) out.push(mv(p, p.row + a * f, p.col + b, k));
  }
  // optional teleport, offered as its own move
  if (p.row === RULES.teleportFromRow(p.side)) {
    const r = RULES.teleportRow(p.side);
    if (landing(s.pieces, p, r, p.col)) out.push(mv(p, r, p.col, 'teleport'));
  }
  return out;
}
