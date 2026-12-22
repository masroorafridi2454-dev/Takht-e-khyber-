import type { Piece } from './types';

export const pieceAt = (ps: Piece[], r: number, c: number): Piece | undefined =>
  ps.find((p) => p.row === r && p.col === c);
