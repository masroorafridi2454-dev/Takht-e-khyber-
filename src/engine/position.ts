import type { GameState, Piece, PieceType, Side } from './types';
import { ARMY, PIECE_TYPES } from './pieces';
import { SIZE, THRONE, inBoard, isRoad, name } from './coordinates';
import { INITIAL_CHARGES } from './kingCharges';
import { createInitialPieces } from './initialSetup';
import { pieceAt } from './board';

/**
 * A Position is only a list of pieces on squares. Freestyle and Sandbox work with Positions;
 * a match always starts from `buildGame`, which feeds the one and only rules engine.
 */
export interface Placement { type: PieceType; side: Side; row: number; col: number }
export type Position = Placement[];

const SIDE_NAME: Record<Side, string> = { W: 'White', B: 'Brown' };

export const classicPosition = (): Position =>
  createInitialPieces().pieces.map(({ type, side, row, col }) => ({ type, side, row, col }));

export const toPosition = (ps: Piece[]): Position => ps.map(({ type, side, row, col }) => ({ type, side, row, col }));

export const withIds = (pos: Position): Piece[] => pos.map((p, i) => ({ id: i + 1, ...p }));

/** How many of each piece a side still has available to place. */
export function remaining(pos: Position): Record<Side, Record<PieceType, number>> {
  const out = { W: { ...ARMY }, B: { ...ARMY } };
  for (const p of pos) out[p.side][p.type] -= 1;
  return out;
}

/** Structural rules that apply while editing: board, squares, piece counts, King placement. */
export function validatePlacement(pos: Position): string[] {
  const errors: string[] = [];
  const seen = new Set<number>();
  const count: Record<Side, Partial<Record<PieceType, number>>> = { W: {}, B: {} };
  for (const p of pos) {
    if (!PIECE_TYPES.includes(p.type) || (p.side !== 'W' && p.side !== 'B')) {
      errors.push('Unknown piece.');
      continue;
    }
    if (!inBoard(p.row, p.col)) {
      errors.push('A piece is outside the board.');
      continue;
    }
    const key = p.row * SIZE + p.col;
    if (seen.has(key)) errors.push(`Two pieces share ${name(p.row, p.col)}.`);
    seen.add(key);
    count[p.side][p.type] = (count[p.side][p.type] ?? 0) + 1;
    if (p.type === 'King') {
      if (!isRoad(p.row, p.col)) errors.push('A King can only stand on the grey King Road.');
      else if (p.row === THRONE[0] && p.col === THRONE[1]) errors.push('A King cannot start on the Throne (F6).');
    }
  }
  for (const side of ['W', 'B'] as const)
    for (const t of PIECE_TYPES)
      if ((count[side][t] ?? 0) > ARMY[t]) errors.push(`${SIDE_NAME[side]} has no more ${t} to place (limit ${ARMY[t]}).`);
  return errors;
}

/** Everything that must hold before a match may start: placement rules plus exactly one King each. */
export function validateForMatch(pos: Position): string[] {
  const errors = validatePlacement(pos);
  for (const side of ['W', 'B'] as const) {
    const kings = pos.filter((p) => p.side === side && p.type === 'King').length;
    if (kings === 0) errors.push(`${SIDE_NAME[side]} needs a King.`);
  }
  return errors;
}

/** Builds a normal game from a position: same charges, same rules as Classic. */
export function buildGame(pos: Position, first: Side): GameState {
  const pieces = withIds(pos);
  return {
    pieces, nextId: pieces.length + 1, turn: first,
    charges: { W: INITIAL_CHARGES, B: INITIAL_CHARGES },
    kingMoved: { W: false, B: false },
    history: [], winner: null, winReason: null,
  };
}

/* Editing helpers shared by the Freestyle editor and the Sandbox. They only ever return a piece
   list that passes validatePlacement, otherwise they return the old list and an error. */
export interface EditResult { pieces: Piece[]; error?: string }

const check = (before: Piece[], after: Piece[]): EditResult => {
  const errors = validatePlacement(toPosition(after));
  return errors.length ? { pieces: before, error: errors[0] } : { pieces: after };
};

/** Place a new piece; whatever stood on the square is replaced. */
export function placePiece(ps: Piece[], type: PieceType, side: Side, row: number, col: number): EditResult {
  const id = ps.reduce((m, p) => Math.max(m, p.id), 0) + 1;
  return check(ps, [...ps.filter((p) => !(p.row === row && p.col === col)), { id, type, side, row, col }]);
}

/** Move one piece to an empty square. */
export function movePiece(ps: Piece[], id: number, row: number, col: number): EditResult {
  if (pieceAt(ps, row, col)) return { pieces: ps, error: `${name(row, col)} is occupied.` };
  return check(ps, ps.map((p) => (p.id === id ? { ...p, row, col } : p)));
}

export const removePiece = (ps: Piece[], id: number): Piece[] => ps.filter((p) => p.id !== id);

/** Parses untrusted data into a Position (shape and placement rules checked), or null. */
export function parsePositionLike(x: unknown): Position | null {
  if (!Array.isArray(x) || x.length > 44) return null;
  const out: Position = [];
  for (const p of x) {
    if (!p || typeof p !== 'object') return null;
    const q = p as Record<string, unknown>;
    if (!PIECE_TYPES.includes(q.type as PieceType) || (q.side !== 'W' && q.side !== 'B')) return null;
    if (!Number.isInteger(q.row) || !Number.isInteger(q.col)) return null;
    out.push({ type: q.type as PieceType, side: q.side as Side, row: q.row as number, col: q.col as number });
  }
  return validatePlacement(out).length ? null : out;
}
