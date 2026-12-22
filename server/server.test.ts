import { describe, expect, it } from 'vitest';
import { handle } from './handler';
import { MemoryStore, UpstashStore, storeFromEnv } from './store';
import { createRoom, join, metaOf, move, rematch, resign, settle, timeLeft, viewOf, type Room } from '../src/online/roomLogic';
import { createGame, applyMove } from '../src/engine/gameState';
import { find } from '../src/engine/__tests__/helpers';
import type { Move } from '../src/engine/types';
import type { Res, RoomView } from '../src/online/protocol';

const T0 = 1_700_000_000_000;
const fresh = (minutes = 10) => createRoom('ABCDE', 'W', minutes, undefined, undefined, 'tokW', T0) as Room;
const seated = (minutes = 10) => join(fresh(minutes), undefined, T0, () => 'tokB').room;
const m = (from: string, to: string): Move => find(createGame(), from, to)!;

describe('room rules and the clock', () => {
  it('starts the clock only when both players are in, then counts only the side to move', () => {
    const r = fresh(10);
    expect(r.running).toBeNull();
    const full = join(r, undefined, T0 + 5000, () => 'tokB');
    expect(full.role).toBe('B');
    expect(full.room.running).toBe('W');
    expect(timeLeft(full.room, 'W', T0 + 5000 + 30000)).toBe(600000 - 30000);
    expect(timeLeft(full.room, 'B', T0 + 5000 + 30000)).toBe(600000);
  });
  it('a move spends the mover\'s time and starts the opponent\'s clock', () => {
    let r = seated(10);
    r = move(r, 'W', m('B6', 'C6'), 0, T0 + 20000).room;
    expect(r.remaining.W).toBe(600000 - 20000);
    expect(r.running).toBe('B');
    expect(r.state.history).toHaveLength(1);
    expect(timeLeft(r, 'B', T0 + 20000 + 7000)).toBe(600000 - 7000);
  });
  it('running out of time loses the game; the move is not played', () => {
    const r = seated(5);
    const late = T0 + 5 * 60000 + 1;
    const out = move(r, 'W', m('B6', 'C6'), 0, late);
    expect(out.error).toContain('ran out of time');
    expect(out.room.flagged).toBe('W');
    expect(out.room.state.history).toHaveLength(0);
    expect(settle(r, late).flagged).toBe('W');
    expect(settle(r, T0 + 1000)).toBe(r);
  });
  it('untimed games never run a clock', () => {
    let r = seated(0);
    expect(r.running).toBeNull();
    r = move(r, 'W', m('B6', 'C6'), 0, T0 + 99999999).room;
    expect(r.running).toBeNull();
    expect(settle(r, T0 + 999999999).flagged).toBeNull();
  });
  it('enforces seats, turns, stale screens and the real rules', () => {
    const r = seated(10);
    expect(move(r, 'spectator', m('B6', 'C6'), 0, T0).error).toContain('Spectators');
    expect(move(r, 'B', find(createGame(), 'J6', 'I6'), 0, T0).error).toContain('not your turn');
    expect(move(r, 'W', m('B6', 'C6'), 5, T0).stale).toBe(true);
    expect(move(r, 'W', { pieceId: 1, row: 5, col: 5, kind: 'move' }, 0, T0).error).toContain('not legal');
    expect(move(r, 'W', { pieceId: 'x' }, 0, T0).error).toContain('malformed');
    expect(move(fresh(10), 'W', m('B6', 'C6'), 0, T0).error).toContain('opponent');
    const played = move(r, 'W', m('B6', 'C6'), 0, T0).room;
    expect(played.state).toEqual(applyMove(createGame(), m('B6', 'C6')));
    // a duplicate of the same move (double tap, retry) is refused, not played twice
    expect(move(played, 'W', m('B6', 'C6'), 0, T0).error).toBeDefined();
  });
  it('resign, rematch with colours swapped, and clocks reset', () => {
    let r = seated(5);
    r = resign(r, 'B', T0 + 10000).room;
    expect(r.resigned).toBe('B');
    expect(r.running).toBeNull();
    expect(move(r, 'W', m('B6', 'C6'), 0, T0 + 11000).error).toContain('over');
    expect(rematch(seated(5), 'W', T0).error).toContain('not over');
    r = rematch(r, 'W', T0 + 20000).room;
    expect(r.state.history).toHaveLength(0);
    expect(r.rematch.W).toBe(true);
    r = rematch(r, 'B', T0 + 21000).room;
    expect(r.seats).toEqual({ W: 'tokB', B: 'tokW' });
    expect(r.resigned).toBeNull();
    expect(r.remaining).toEqual({ W: 300000, B: 300000 });
    expect(r.running).toBe('W');
  });
  it('a King capture ends the game and stops the clock', () => {
    const start = [
      { type: 'King', side: 'W', row: 0, col: 0 }, { type: 'King', side: 'B', row: 10, col: 10 }, { type: 'Rabbit', side: 'W', row: 10, col: 2 },
    ];
    let r = createRoom('ABCDE', 'W', 5, start, 'W', 'tokW', T0) as Room;
    r = join(r, undefined, T0, () => 'tokB').room;
    r = move(r, 'W', { pieceId: 3, row: 10, col: 10, kind: 'capture' }, 0, T0 + 4000).room;
    expect(r.state.winner).toBe('W');
    expect(r.running).toBeNull();
  });
  it('presence: a player counts as connected only shortly after they last asked for news', () => {
    const r = seated(10);
    expect(metaOf(r, 'W', T0 + 1000).connected).toEqual({ W: true, B: true });
    expect(metaOf(r, 'W', T0 + 60000).connected).toEqual({ W: false, B: false });
  });
  it('validates setups and time controls; the view never contains a seat token', () => {
    expect((createRoom('ABCDE', 'W', 7, undefined, undefined, 't', T0) as { error: string }).error).toContain('time control');
    expect((createRoom('ABCDE', 'W', 5, [{ type: 'Pawn', side: 'W', row: 1, col: 1 }], 'W', 't', T0) as { error: string }).error).toContain('not valid');
    const v = JSON.stringify(viewOf(seated(10), 'W', T0));
    expect(v).not.toContain('tokW');
    expect(v).not.toContain('tokB');
  });
});

const call = async (store: MemoryStore, body: unknown, now = T0): Promise<Res> => (await handle(body, store, now)).res;
const view = (r: Res): RoomView => { if (!('view' in r)) throw new Error('no view: ' + JSON.stringify(r)); return r.view; };

describe('request handler over a shared store (what the Vercel function runs)', () => {
  it('create, join, poll and play, exactly like two browsers', async () => {
    const store = new MemoryStore();
    const a = await call(store, { op: 'create', color: 'W', minutes: 10 });
    if (!('view' in a) || !a.token) throw new Error('create failed');
    const code = a.view.code;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    const b = await call(store, { op: 'join', code });
    if (!('view' in b) || !b.token) throw new Error('join failed');
    expect(b.view.role).toBe('B');
    expect(b.token).not.toBe(a.token);
    const pa = await call(store, { op: 'poll', code, token: a.token, since: 0 }, T0 + 1000);
    expect(view(pa).full).toBe(true);
    const mv = await call(store, { op: 'move', code, token: a.token, move: m('B6', 'C6'), ply: 0 }, T0 + 2000);
    expect(view(mv).state.history).toHaveLength(1);
    const same = await call(store, { op: 'poll', code, token: b.token, since: view(mv).version }, T0 + 3000);
    expect('unchanged' in same && same.unchanged).toBe(true);
    const news = await call(store, { op: 'poll', code, token: b.token, since: 1 }, T0 + 3000);
    expect(view(news).state.turn).toBe('B');
    expect(JSON.stringify([a.view, b.view, mv, news].map((x) => ('view' in x ? x.view : x)))).not.toContain(a.token);
  });
  it('rejects the wrong person: no token, wrong token, spectator, other side\'s turn', async () => {
    const store = new MemoryStore();
    const a = await call(store, { op: 'create', color: 'W', minutes: 0 });
    const code = view(a).code;
    const b = await call(store, { op: 'join', code });
    const spec = await call(store, { op: 'join', code });
    expect(view(spec).role).toBe('spectator');
    expect('token' in spec && spec.token).toBeNull();
    const mvBad = { op: 'move', code, move: m('B6', 'C6'), ply: 0 };
    expect((await call(store, { ...mvBad })) as { error: string }).toMatchObject({ ok: false });
    expect(((await call(store, { ...mvBad, token: 'guess' })) as { error: string }).error).toContain('not seated');
    expect(((await call(store, { ...mvBad, token: (b as { token: string }).token })) as { error: string }).error).toContain('not your turn');
    expect(((await call(store, { ...mvBad, token: (a as { token: string }).token, move: { pieceId: 1, row: 9, col: 9, kind: 'move' } })) as { error: string }).error).toContain('not legal');
  });
  it('two requests at the same moment cannot both change the board (no duplicate moves)', async () => {
    const store = new MemoryStore();
    const a = (await call(store, { op: 'create', color: 'W', minutes: 0 })) as { token: string; view: RoomView };
    await call(store, { op: 'join', code: a.view.code });
    const body = { op: 'move', code: a.view.code, token: a.token, move: m('B6', 'C6'), ply: 0 };
    const results = await Promise.all([call(store, body), call(store, body), call(store, body)]);
    expect(results.filter((r) => r.ok).length).toBe(1);
    const after = await call(store, { op: 'poll', code: a.view.code, token: a.token });
    expect(view(after).state.history).toHaveLength(1);
  });
  it('explains unknown rooms, bad codes, bad requests and bad setups', async () => {
    const store = new MemoryStore();
    expect(await call(store, { op: 'join', code: 'ZZZZZ' })).toMatchObject({ ok: false, gone: true });
    expect(await call(store, { op: 'join', code: 'bad' })).toMatchObject({ ok: false });
    expect(await call(store, { op: 'nonsense', code: 'ABCDE' })).toMatchObject({ ok: false });
    expect(await call(store, null)).toMatchObject({ ok: false });
    expect(await call(store, { op: 'create', color: 'W', minutes: 99 })).toMatchObject({ ok: false });
    expect(await call(store, { op: 'create', color: 'W', minutes: 5, position: [{ type: 'Pawn', side: 'W', row: 1, col: 1 }] })).toMatchObject({ ok: false });
  });
  it('the clock keeps running while someone is disconnected, and flags them when it reaches zero', async () => {
    const store = new MemoryStore();
    const a = (await call(store, { op: 'create', color: 'W', minutes: 5 })) as { token: string; view: RoomView };
    const b = (await call(store, { op: 'join', code: a.view.code }, T0)) as { token: string; view: RoomView };
    const later = await call(store, { op: 'poll', code: a.view.code, token: b.token }, T0 + 5 * 60000 + 500);
    const v = view(later);
    expect(v.flagged).toBe('W');
    expect(v.clock.remaining.W).toBe(0);
    expect(v.clock.running).toBeNull();
  });
});

describe('storage', () => {
  it('Upstash store speaks the plain HTTPS commands and its compare-and-set works', async () => {
    const data = new Map<string, string>();
    const seen: string[][] = [];
    const fakeFetch = (async (_url: string, init: { body: string; headers: Record<string, string> }) => {
      expect(init.headers.Authorization).toBe('Bearer secret');
      const [cmd, ...args] = JSON.parse(init.body) as string[];
      seen.push([cmd, ...args]);
      let result: unknown = null;
      if (cmd === 'GET') result = data.get(args[0]) ?? null;
      if (cmd === 'EVAL') {
        const [, , key, old, next] = args; // args: script, numkeys, key, old, next, ttl
        const cur = data.get(key);
        if ((cur === undefined && old === '') || cur === old) { data.set(key, next); result = 1; } else result = 0;
      }
      return { ok: true, json: async () => ({ result }) } as Response;
    }) as unknown as typeof fetch;
    const s = new UpstashStore('https://x.upstash.io', 'secret', fakeFetch);
    expect(await s.get('k')).toBeNull();
    expect(await s.cas('k', null, 'one', 60)).toBe(true);
    expect(await s.cas('k', null, 'two', 60)).toBe(false);
    expect(await s.cas('k', 'one', 'two', 60)).toBe(true);
    expect(await s.get('k')).toBe('two');
    expect(await s.cas('k', 'one', 'three', 60)).toBe(false);
    expect(seen.some((c) => c[0] === 'EVAL' && c[2] === '1')).toBe(true);
  });
  it('picks the right store from the environment', () => {
    expect(storeFromEnv({ UPSTASH_REDIS_REST_URL: 'u', UPSTASH_REDIS_REST_TOKEN: 't' }).kind).toBe('upstash');
    expect(storeFromEnv({ KV_REST_API_URL: 'u', KV_REST_API_TOKEN: 't' }).kind).toBe('upstash');
    expect(storeFromEnv({ VERCEL: '1' }).kind).toBe('missing'); // rooms would be lost between requests
    expect(storeFromEnv({}).kind).toBe('memory');
  });
});
