import { CODE_ALPHABET, CODE_LENGTH, isCode, type Req, type Res } from '../src/online/protocol';
import { createRoom, join, metaOf, move, rematch, resign, roleOf, settle, touch, viewOf, type Result, type Room } from '../src/online/roomLogic';
import type { Role } from '../src/online/protocol';
import type { Side } from '../src/engine/types';
import type { Store } from './store';

/**
 * Handles one request from a browser. Stateless: the room is read from the store, changed by the pure
 * room rules, and written back only if nobody else changed it in the meantime.
 */
const TTL_SECONDS = 6 * 60 * 60;
const key = (code: string) => `board:room:${code}`;

const bytes = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));
const randomToken = (): string => [...bytes(16)].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomCode = (): string => [...bytes(CODE_LENGTH)].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');

export interface Out { status: number; res: Res }
const fail = (error: string, extra: { gone?: boolean; stale?: boolean } = {}): Out => ({ status: 200, res: { ok: false, error, ...extra } });

/** Read-modify-write with a few retries when two requests collide. */
async function update<T extends { room: Room }>(store: Store, code: string, fn: (r: Room) => T): Promise<T | 'gone' | 'busy'> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const raw = await store.get(key(code));
    if (!raw) return 'gone';
    const room = JSON.parse(raw) as Room;
    const out = fn(room);
    if (out.room === room) return out;
    if (await store.cas(key(code), raw, JSON.stringify(out.room), TTL_SECONDS)) return out;
  }
  return 'busy';
}

const GONE = 'No game with that code. It may have ended or expired.';

export async function handle(body: unknown, store: Store, now: number = Date.now()): Promise<Out> {
  if (!body || typeof body !== 'object') return fail('Unreadable request.');
  const req = body as Record<string, unknown> & Partial<Req>;
  const op = req.op;

  if (op === 'create') {
    const color: Side = req.color === 'B' ? 'B' : req.color === 'W' ? 'W' : bytes(1)[0] % 2 ? 'W' : 'B';
    for (let i = 0; i < 10; i++) {
      const code = randomCode();
      const token = randomToken();
      const room = createRoom(code, color, Number(req.minutes), req.position, req.first, token, now);
      if ('error' in room) return fail(room.error);
      if (await store.cas(key(code), null, JSON.stringify(room), TTL_SECONDS)) return { status: 200, res: { ok: true, token, view: viewOf(room, color, now) } };
    }
    return fail('Could not create a room. Try again.');
  }

  if (!isCode(req.code)) return fail('That room code is not valid.');
  const code = req.code;
  const token = typeof req.token === 'string' ? req.token : '';

  if (op === 'join') {
    const out = await update(store, code, (r0) => {
      const r = settle(r0, now);
      const j = join(r, token, now, randomToken);
      return { room: j.room, role: j.role, token: j.token };
    });
    if (out === 'gone') return fail(GONE, { gone: true });
    if (out === 'busy') return fail('The server is busy. Try again.');
    return { status: 200, res: { ok: true, token: out.token, view: viewOf(out.room, out.role, now) } };
  }

  if (op === 'poll') {
    const out = await update(store, code, (r0) => {
      const role = roleOf(r0, token);
      return { room: touch(settle(r0, now), role, now), role };
    });
    if (out === 'gone') return fail(GONE, { gone: true });
    if (out === 'busy') return fail('The server is busy. Try again.');
    if (req.since === out.room.v) return { status: 200, res: { ok: true, unchanged: true, meta: metaOf(out.room, out.role, now) } };
    return { status: 200, res: { ok: true, view: viewOf(out.room, out.role, now) } };
  }

  if (op === 'move' || op === 'resign' || op === 'rematch') {
    const out = await update(store, code, (r0): { room: Room; role: Role } & Result => {
      const role = roleOf(r0, token);
      if (role === 'spectator') return { room: r0, role, error: 'You are not seated in this game.' };
      const r = op === 'move' ? move(r0, role, req.move, req.ply, now) : op === 'resign' ? resign(r0, role, now) : rematch(r0, role, now);
      return { ...r, role };
    });
    if (out === 'gone') return fail(GONE, { gone: true });
    if (out === 'busy') return fail('The server is busy. Try again.');
    if (out.error) return fail(out.error, { stale: out.stale });
    return { status: 200, res: { ok: true, view: viewOf(out.room, out.role, now) } };
  }

  return fail('Unknown request.');
}
