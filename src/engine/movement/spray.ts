import type { GameState, Move, Piece } from '../types';
import { forward } from '../coordinates';
import { isZoned } from '../protection';
import { pieceAt } from '../board';
import { mv } from './helpers';

/**
 * Diagonal spray (Dog and Lion): an enemy Pawn directly in front, then a consecutive diagonal
 * line of enemy Pawns. The whole line dies and the attacker lands on the last Pawn's square.
 * The move's target is the last Pawn; each diagonal direction is a separate option.
 */
export function sprayMoves(s: GameState, p: Piece): Move[] {
  const f = forward(p.side);
  const r0 = p.row + f;
  const first = pieceAt(s.pieces, r0, p.col);
  if (!first || first.side === p.side || first.type !== 'Pawn' || isZoned(s.pieces, p.side, r0, p.col)) return [];
  const out: Move[] = [];
  for (const d of [-1, 1]) {
    let r = r0 + f;
    let c = p.col + d;
    let last: [number, number] | null = null;
    for (;;) {
      const x = pieceAt(s.pieces, r, c);
      if (x && x.side !== p.side && x.type === 'Pawn') {
        last = [r, c];
        r += f;
        c += d;
      } else break;
    }
    if (last) out.push(mv(p, last[0], last[1], 'spray', d));
  }
  return out;
}
