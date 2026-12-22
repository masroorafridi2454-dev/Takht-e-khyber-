import type { GameState, Move, MoveKind, Side } from '../engine/types';

/** The browser talks to ONE endpoint (/api/room) with small JSON requests. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
export const CODE_LENGTH = 5;
export const isCode = (s: unknown): s is string =>
  typeof s === 'string' && s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c));

export type Role = Side | 'spectator';

/** Minutes per player; 0 means untimed. */
export const TIME_CONTROLS = [0, 5, 10, 15, 30] as const;
export type Minutes = (typeof TIME_CONTROLS)[number];

export interface ClockView {
  minutes: Minutes;
  /** milliseconds left at `serverNow` */
  remaining: Record<Side, number>;
  /** whose clock is ticking, or null */
  running: Side | null;
}

/** Everything about a room except the board (small, sent on every poll). */
export interface Meta {
  role: Role;
  version: number;
  connected: Record<Side, boolean>;
  full: boolean;
  resigned: Side | null;
  flagged: Side | null;
  rematch: Record<Side, boolean>;
  clock: ClockView;
  serverNow: number;
}
export interface RoomView extends Meta { code: string; state: GameState }

export type Req =
  | { op: 'create'; color: Side | 'random'; minutes: number; position?: unknown; first?: Side }
  | { op: 'join'; code: string; token?: string }
  | { op: 'poll'; code: string; token?: string; since?: number }
  | { op: 'move'; code: string; token: string; move: unknown; ply: number }
  | { op: 'resign'; code: string; token: string }
  | { op: 'rematch'; code: string; token: string };

export type Res =
  | { ok: true; token?: string | null; view: RoomView }
  | { ok: true; unchanged: true; meta: Meta }
  | { ok: false; error: string; gone?: boolean; stale?: boolean };

const KINDS: MoveKind[] = ['move', 'capture', 'smash', 'teleport', 'stack', 'spray'];

/** Strict shape check for a move received from the network (legality is checked by the engine). */
export function parseMove(x: unknown): Move | null {
  if (!x || typeof x !== 'object') return null;
  const m = x as Record<string, unknown>;
  if (!Number.isInteger(m.pieceId) || !Number.isInteger(m.row) || !Number.isInteger(m.col)) return null;
  if (!KINDS.includes(m.kind as MoveKind)) return null;
  if (m.dir !== undefined && m.dir !== -1 && m.dir !== 1) return null;
  const out: Move = { pieceId: m.pieceId as number, row: m.row as number, col: m.col as number, kind: m.kind as MoveKind };
  if (m.dir !== undefined) out.dir = m.dir as number;
  return out;
}
