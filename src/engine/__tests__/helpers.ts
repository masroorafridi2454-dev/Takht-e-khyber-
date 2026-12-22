import type { GameState, Piece, PieceType, Side } from '../types';
import { name, parse } from '../coordinates';
import { pieceAt } from '../board';
import { legalMoves } from '../movement';

export type Spec = [Side, PieceType, string, number?];

/** Builds a custom position. Kings are added at their home squares unless the list provides them. */
export function game(list: Spec[], o: { turn?: Side; charges?: Partial<Record<Side, number>>; kingMoved?: boolean } = {}): GameState {
  const full = [...list];
  if (!full.some((x) => x[0] === 'W' && x[1] === 'King')) full.push(['W', 'King', 'A1']);
  if (!full.some((x) => x[0] === 'B' && x[1] === 'King')) full.push(['B', 'King', 'K11']);
  const pieces: Piece[] = full.map(([side, type, sq, stack], i) => {
    const [row, col] = parse(sq);
    return { id: i + 1, side, type, row, col, ...(stack ? { stack } : {}) };
  });
  return {
    pieces, turn: o.turn ?? 'W', nextId: pieces.length + 1,
    charges: { W: 1, B: 1, ...o.charges }, kingMoved: { W: !!o.kingMoved, B: !!o.kingMoved },
    history: [], winner: null, winReason: null,
  };
}

export const at = (s: GameState, sq: string): Piece => {
  const [r, c] = parse(sq);
  return pieceAt(s.pieces, r, c)!;
};
export const movesOf = (s: GameState, sq: string) => legalMoves(s, at(s, sq));
export const dests = (s: GameState, sq: string): string[] => movesOf(s, sq).map((m) => name(m.row, m.col)).sort();
export const list = (str: string): string[] => (str ? str.split(' ').sort() : []);
export const find = (s: GameState, from: string, to: string, kind?: string) =>
  movesOf(s, from).find((m) => name(m.row, m.col) === to && (!kind || m.kind === kind));
