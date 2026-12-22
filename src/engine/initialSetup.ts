import type { Piece, PieceType } from './types';

const ROW_A: PieceType[] = [
  'King', 'Dog', 'Elephant', 'Bear', 'Cheetah', 'Lion', 'Cheetah', 'Deer', 'Rabbit', 'Elephant', 'Dog',
];

/** White army as written in the rulebook; Brown is its exact 180-degree rotation. */
export function createInitialPieces(): { pieces: Piece[]; nextId: number } {
  const white: { type: PieceType; row: number; col: number }[] = ROW_A.map((type, col) => ({ type, row: 0, col }));
  white.push({ type: 'Horse', row: 1, col: 0 });
  for (let col = 1; col < 11; col++) white.push({ type: 'Pawn', row: 1, col });
  const pieces: Piece[] = [];
  let id = 1;
  for (const w of white) {
    pieces.push({ id: id++, side: 'W', type: w.type, row: w.row, col: w.col });
    pieces.push({ id: id++, side: 'B', type: w.type, row: 10 - w.row, col: 10 - w.col });
  }
  return { pieces, nextId: id };
}
