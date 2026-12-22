import type { GameState, Move, Piece, Side } from '../types';
import { ROAD, THRONE } from '../coordinates';
import { isZoned } from '../protection';
import { pieceAt } from '../board';
import { mv } from './helpers';
import { legalMoves } from './index';

/**
 * Would a King of `side` standing on (r,c) be capturable by an enemy piece?
 * Uses each enemy piece's real capture rules. The enemy King is not counted.
 */
export function isAttacked(s: GameState, side: Side, r: number, c: number): boolean {
  const king = s.pieces.find((x) => x.side === side && x.type === 'King');
  if (!king) return false;
  const pieces = s.pieces
    .filter((x) => x.id === king.id || !(x.row === r && x.col === c))
    .map((x) => (x.id === king.id ? { ...x, row: r, col: c } : x));
  const hypo: GameState = { ...s, pieces };
  return pieces.some((e) => e.side !== side && e.type !== 'King' && legalMoves(hypo, e).some((m) => m.row === r && m.col === c));
}

/** Forward-only dash along the King Road, up to its charges; Smash on an adjacent enemy blocker. */
export function kingMoves(s: GameState, p: Piece): Move[] {
  const n = s.charges[p.side];
  if (n < 1) return [];
  const out: Move[] = [];
  const i0 = ROAD.findIndex(([r, c]) => r === p.row && c === p.col);
  const dir = p.side === 'W' ? 1 : -1;
  for (let i = 1; i <= n; i++) {
    const j = i0 + dir * i;
    if (j < 0 || j >= ROAD.length) break;
    const [r, c] = ROAD[j];
    const q = pieceAt(s.pieces, r, c);
    if (q) {
      if (i === 1 && n >= 3 && q.side !== p.side && q.type !== 'Elephant' && !isZoned(s.pieces, p.side, r, c) && !isAttacked(s, p.side, r, c))
        out.push(mv(p, r, c, 'smash'));
      break;
    }
    if (isZoned(s.pieces, p.side, r, c) || isAttacked(s, p.side, r, c)) break;
    out.push(mv(p, r, c, 'move'));
    if (r === THRONE[0] && c === THRONE[1]) break;
  }
  return out;
}
