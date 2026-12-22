import type { Move, Piece } from './types';
import { forward } from './coordinates';
import { pieceAt } from './board';

export interface Resolved {
  pieces: Piece[];
  captured: string[];
  kingCaptured: boolean;
  special?: string;
  nextId: number;
}

/** Applies a move that has already been validated: captures, spray, stacking, Lion creation. */
export function resolveMove(pieces: Piece[], mover0: Piece, m: Move, nextId: number): Resolved {
  let ps = pieces.map((p) => ({ ...p }));
  const mover = ps.find((p) => p.id === mover0.id)!;
  const captured: string[] = [];
  let kingCaptured = false;
  let special: string | undefined;
  let id = nextId;
  const kill = (x: Piece) => {
    captured.push(x.type + ((x.stack ?? 1) > 1 ? ' stack' : ''));
    if (x.type === 'King') kingCaptured = true;
    ps = ps.filter((y) => y.id !== x.id);
  };
  const f = forward(mover.side);
  if (m.kind === 'spray') {
    kill(pieceAt(ps, mover.row + f, mover.col)!);
    const d = m.dir ?? 0;
    let r = mover.row + 2 * f;
    let c = mover.col + d;
    let x: Piece | undefined;
    while ((x = pieceAt(ps, r, c)) && x.side !== mover.side && x.type === 'Pawn') {
      kill(x);
      r += f;
      c += d;
    }
    mover.row = m.row;
    mover.col = m.col;
    special = 'Diagonal spray';
  } else if (m.kind === 'stack') {
    const q = pieceAt(ps, m.row, m.col)!;
    ps = ps.filter((y) => y.id !== mover.id);
    if ((q.stack ?? 1) + 1 >= 3) {
      ps = ps.filter((y) => y.id !== q.id);
      ps.push({ id: id++, type: 'Lion', side: mover.side, row: m.row, col: m.col });
      special = 'Three Pawns became a Lion';
    } else {
      q.stack = (q.stack ?? 1) + 1;
      special = 'Pawn stack';
    }
  } else {
    const q = pieceAt(ps, m.row, m.col);
    if (q) kill(q);
    mover.row = m.row;
    mover.col = m.col;
    if (m.kind === 'smash') special = 'King Smash';
    if (m.kind === 'teleport') special = 'Horse teleport';
  }
  return { pieces: ps, captured, kingCaptured, special, nextId: id };
}
