import type { GameState, Side } from '../engine/types';
import { applyMove, createGame } from '../engine/gameState';
import { buildGame, parsePositionLike, validateForMatch, type Position } from '../engine/position';
import { TIME_CONTROLS, parseMove, type Meta, type Minutes, type Role, type RoomView } from './protocol';

/**
 * The rules of a private room, as plain functions of (room, time). They hold no connection and no
 * timer, so they run the same on any host. Every move is checked by the real game engine, and the
 * clock is worked out from timestamps (a player's time is only ever counted by the server).
 */
export interface Room {
  code: string;
  /** bumps whenever the board, seats or result change */
  v: number;
  minutes: Minutes;
  state: GameState;
  start: { position: Position; first: Side } | null;
  /** secret seat tokens; never sent to anyone else */
  seats: Record<Side, string | null>;
  everSeated: Record<Side, boolean>;
  resigned: Side | null;
  flagged: Side | null;
  rematch: Record<Side, boolean>;
  /** time left (ms) for each side as of `since` */
  remaining: Record<Side, number>;
  running: Side | null;
  since: number;
  /** when each player last asked for news (presence) */
  seen: Record<Side, number>;
  created: number;
}

export const PRESENCE_MS = 25000;
const SEEN_THROTTLE_MS = 5000;
const SN: Record<Side, string> = { W: 'White', B: 'Brown' };
const foe = (s: Side): Side => (s === 'W' ? 'B' : 'W');

export interface Result { room: Room; error?: string; stale?: boolean }

export const isOver = (r: Room): boolean => !!(r.state.winner || r.resigned || r.flagged);
export const isFull = (r: Room): boolean => r.everSeated.W && r.everSeated.B;
export const roleOf = (r: Room, token: unknown): Role =>
  typeof token === 'string' && token ? (r.seats.W === token ? 'W' : r.seats.B === token ? 'B' : 'spectator') : 'spectator';

export function createRoom(
  code: string, color: Side, minutes: number, position: unknown, first: unknown, token: string, now: number,
): Room | { error: string } {
  if (!(TIME_CONTROLS as readonly number[]).includes(minutes)) return { error: 'Choose one of the listed time controls.' };
  let state = createGame();
  let start: Room['start'] = null;
  if (position !== undefined) {
    const pos = parsePositionLike(position);
    if (!pos || validateForMatch(pos).length) return { error: 'That custom setup is not valid.' };
    const f: Side = first === 'B' ? 'B' : 'W';
    state = buildGame(pos, f);
    start = { position: pos, first: f };
  }
  const ms = minutes * 60000;
  return {
    code, v: 1, minutes: minutes as Minutes, state, start,
    seats: { W: color === 'W' ? token : null, B: color === 'B' ? token : null },
    everSeated: { W: color === 'W', B: color === 'B' },
    resigned: null, flagged: null, rematch: { W: false, B: false },
    remaining: { W: ms, B: ms }, running: null, since: now,
    seen: { W: color === 'W' ? now : 0, B: color === 'B' ? now : 0 }, created: now,
  };
}

/** Time left for a side right now. */
export function timeLeft(r: Room, side: Side, now: number): number {
  return Math.max(0, r.remaining[side] - (r.running === side ? now - r.since : 0));
}

/** If the running clock has reached zero, that player has lost on time. */
export function settle(r: Room, now: number): Room {
  if (!r.running || isOver(r) || timeLeft(r, r.running, now) > 0) return r;
  return { ...r, v: r.v + 1, flagged: r.running, remaining: { ...r.remaining, [r.running]: 0 }, running: null, since: now };
}

/** Records that this player is present (at most every few seconds, to save writes). */
export function touch(r: Room, role: Role, now: number): Room {
  if (role === 'spectator' || now - r.seen[role] < SEEN_THROTTLE_MS) return r;
  return { ...r, seen: { ...r.seen, [role]: now } };
}

const startClock = (r: Room, now: number): Room =>
  r.minutes > 0 && !isOver(r) ? { ...r, running: r.state.turn, since: now } : { ...r, running: null, since: now };

export function join(r: Room, token: unknown, now: number, mkToken: () => string): { room: Room; role: Role; token: string | null } {
  const role = roleOf(r, token);
  if (role !== 'spectator') return { room: touch(r, role, now), role, token: token as string };
  const free = (['W', 'B'] as const).find((s) => r.seats[s] === null);
  if (!free) return { room: r, role: 'spectator', token: null };
  const t = mkToken();
  let room: Room = {
    ...r, v: r.v + 1, seats: { ...r.seats, [free]: t }, everSeated: { ...r.everSeated, [free]: true }, seen: { ...r.seen, [free]: now },
  };
  if (isFull(room)) room = startClock(room, now); // the clock starts when both players are in
  return { room, role: free, token: t };
}

const spend = (r: Room, side: Side, now: number): Room['remaining'] =>
  r.running === side ? { ...r.remaining, [side]: Math.max(0, r.remaining[side] - (now - r.since)) } : r.remaining;

export function move(r0: Room, role: Role, rawMove: unknown, ply: unknown, now: number): Result {
  const r = settle(r0, now);
  if (role === 'spectator') return { room: r, error: 'Spectators cannot move.' };
  if (r.flagged) return { room: r, error: `${SN[r.flagged]} ran out of time.` };
  if (isOver(r)) return { room: r, error: 'This game is over.' };
  if (!isFull(r)) return { room: r, error: 'Wait for your opponent to join.' };
  if (r.state.turn !== role) return { room: r, error: 'It is not your turn.' };
  if (ply !== r.state.history.length) return { room: r, error: 'Your screen was out of date. Try again.', stale: true };
  const mv = parseMove(rawMove);
  if (!mv) return { room: r, error: 'That move is malformed.' };
  const next = applyMove(r.state, mv); // the one real rules engine
  if (next === r.state) return { room: r, error: 'That move is not legal.' };
  const remaining = spend(r, role, now);
  const over = !!next.winner;
  return {
    room: {
      ...r, v: r.v + 1, state: next, remaining, rematch: { W: false, B: false },
      running: r.minutes > 0 && !over ? foe(role) : null, since: now,
    },
  };
}

export function resign(r0: Room, role: Role, now: number): Result {
  const r = settle(r0, now);
  if (role === 'spectator' || isOver(r)) return { room: r };
  return { room: { ...r, v: r.v + 1, resigned: role, remaining: spend(r, role, now), running: null, since: now } };
}

/** Both players agree: new game, colours swapped, same setup and time control. */
export function rematch(r0: Room, role: Role, now: number): Result {
  const r = settle(r0, now);
  if (role === 'spectator') return { room: r };
  if (!isOver(r)) return { room: r, error: 'The game is not over yet.' };
  const flags = { ...r.rematch, [role]: true };
  if (!(flags.W && flags.B)) return { room: { ...r, v: r.v + 1, rematch: flags } };
  const ms = r.minutes * 60000;
  const fresh: Room = {
    ...r, v: r.v + 1, seats: { W: r.seats.B, B: r.seats.W }, seen: { W: r.seen.B, B: r.seen.W },
    state: r.start ? buildGame(r.start.position, r.start.first) : createGame(),
    resigned: null, flagged: null, rematch: { W: false, B: false }, remaining: { W: ms, B: ms },
  };
  return { room: startClock(fresh, now) };
}

export function metaOf(r: Room, role: Role, now: number): Meta {
  return {
    role, version: r.v,
    connected: { W: now - r.seen.W < PRESENCE_MS, B: now - r.seen.B < PRESENCE_MS },
    full: isFull(r), resigned: r.resigned, flagged: r.flagged, rematch: r.rematch,
    clock: { minutes: r.minutes, remaining: { W: timeLeft(r, 'W', now), B: timeLeft(r, 'B', now) }, running: r.running },
    serverNow: now,
  };
}

export const viewOf = (r: Room, role: Role, now: number): RoomView => ({ ...metaOf(r, role, now), code: r.code, state: r.state });
