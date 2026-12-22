export type Side = 'W' | 'B';
export type PieceType =
  | 'King' | 'Dog' | 'Elephant' | 'Bear' | 'Cheetah'
  | 'Lion' | 'Deer' | 'Rabbit' | 'Horse' | 'Pawn';

export interface Piece {
  id: number;
  type: PieceType;
  side: Side;
  /** 0 = row A ... 10 = row K */
  row: number;
  /** 0 = column 1 ... 10 = column 11 */
  col: number;
  /** Pawn stacks only: 2 means two friendly Pawns share the square */
  stack?: number;
}

export type MoveKind = 'move' | 'capture' | 'smash' | 'teleport' | 'stack' | 'spray';

export interface Move {
  pieceId: number;
  row: number;
  col: number;
  kind: MoveKind;
  /** spray only: -1 / +1 column direction of the diagonal */
  dir?: number;
}

export interface HistoryEntry {
  turn: number;
  side: Side;
  piece: PieceType;
  from: string;
  to: string;
  captured: string[];
  special?: string;
  chargesBefore: number;
  chargesAfter: number;
}

export type WinReason = 'throne' | 'capture';

export interface GameState {
  pieces: Piece[];
  turn: Side;
  charges: Record<Side, number>;
  /** A King only starts charging after its first move */
  kingMoved: Record<Side, boolean>;
  history: HistoryEntry[];
  winner: Side | null;
  winReason: WinReason | null;
  nextId: number;
}
