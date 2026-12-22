import type { GameState, Move, PieceType, Side } from './types';
import { applyMove } from './gameState';
import { legalMoves } from './movement';
import { classicPosition, buildGame, movePiece, placePiece, removePiece, type Position } from './position';

/**
 * Sandbox = a normal GameState plus undo/redo. Legal moves go through the real `applyMove`.
 * Repositioning, adding and removing are experimental edits: they never create history entries
 * and never call the move engine, so they can never turn into a legal move in a match.
 */
export interface SandboxState {
  game: GameState;
  past: GameState[];
  future: GameState[];
  /** true = only the side to move may play (like a real match); false = either side at any time */
  alternate: boolean;
}

export const startSandbox = (pos: Position = classicPosition()): SandboxState => ({
  game: buildGame(pos, 'W'), past: [], future: [], alternate: false,
});

const commit = (sb: SandboxState, game: GameState): SandboxState => ({
  ...sb, game, past: [...sb.past, sb.game].slice(-200), future: [],
});

/** The real legal moves (= attack range) of any piece, using the unchanged engine. */
export function rangeOf(sb: SandboxState, pieceId: number): Move[] {
  const p = sb.game.pieces.find((x) => x.id === pieceId);
  if (!p || (sb.alternate && p.side !== sb.game.turn)) return [];
  return legalMoves(sb.game, p);
}

/** Plays a real move with the real rules (History, charges, captures, win). */
export function sandboxPlay(sb: SandboxState, move: Move): SandboxState {
  const p = sb.game.pieces.find((x) => x.id === move.pieceId);
  if (!p) return sb;
  const base: GameState = sb.alternate ? sb.game : { ...sb.game, turn: p.side, winner: null, winReason: null };
  const next = applyMove(base, move);
  return next === base ? sb : commit(sb, next);
}

export interface SandboxEdit { sb: SandboxState; error?: string }

const edited = (sb: SandboxState, r: { pieces: GameState['pieces']; error?: string }): SandboxEdit =>
  r.error ? { sb, error: r.error } : { sb: commit(sb, { ...sb.game, pieces: r.pieces }) };

export const sandboxReposition = (sb: SandboxState, id: number, row: number, col: number): SandboxEdit =>
  edited(sb, movePiece(sb.game.pieces, id, row, col));

export const sandboxAdd = (sb: SandboxState, type: PieceType, side: Side, row: number, col: number): SandboxEdit =>
  edited(sb, placePiece(sb.game.pieces, type, side, row, col));

export const sandboxRemove = (sb: SandboxState, id: number): SandboxState =>
  commit(sb, { ...sb.game, pieces: removePiece(sb.game.pieces, id) });

export const sandboxSetCharges = (sb: SandboxState, side: Side, n: number): SandboxState =>
  commit(sb, { ...sb.game, charges: { ...sb.game.charges, [side]: Math.max(0, Math.min(20, n)) } });

export const sandboxSetTurn = (sb: SandboxState, side: Side): SandboxState => commit(sb, { ...sb.game, turn: side });

export const sandboxReset = (sb: SandboxState, pos: Position = classicPosition()): SandboxState => ({
  ...startSandbox(pos), alternate: sb.alternate,
});

export function undo(sb: SandboxState): SandboxState {
  if (!sb.past.length) return sb;
  return { ...sb, game: sb.past[sb.past.length - 1], past: sb.past.slice(0, -1), future: [sb.game, ...sb.future] };
}

export function redo(sb: SandboxState): SandboxState {
  if (!sb.future.length) return sb;
  return { ...sb, game: sb.future[0], past: [...sb.past, sb.game], future: sb.future.slice(1) };
}
