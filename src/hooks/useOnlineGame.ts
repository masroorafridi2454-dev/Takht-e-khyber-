import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState, Move, Side } from '../engine/types';
import type { Position } from '../engine/position';
import type { ClockView, Meta, Minutes, Req, Res, Role } from '../online/protocol';
import { name, parse } from '../engine/coordinates';
import type { LastMove } from './useGame';

export type Link = 'idle' | 'busy' | 'ok' | 'lost' | 'failed';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface OnlineState {
  link: Link;
  code: string | null;
  role: Role | null;
  state: GameState | null;
  connected: Record<Side, boolean>;
  resigned: Side | null;
  flagged: Side | null;
  rematch: Record<Side, boolean>;
  full: boolean;
  clock: ClockView | null;
  error: string;
  last: LastMove | null;
  /** client time when the clock numbers were received, so the display can tick between polls */
  receivedAt: number;
  version: number;
}

export const DEFAULT_API = '/api/room';
const tokenKey = (code: string) => `theboard-online-${code}`;

/** What changed between two positions, for the slide and capture animations. */
export function lastBetween(prev: GameState | null, next: GameState): LastMove | null {
  if (!prev || next.history.length !== prev.history.length + 1) return null;
  const e = next.history[next.history.length - 1];
  const [fr, fc] = parse(e.from);
  const [tr, tc] = parse(e.to);
  const mover = prev.pieces.find((p) => p.row === fr && p.col === fc);
  if (!mover) return null;
  const gone = prev.pieces.filter((x) => x.side !== mover.side && !next.pieces.some((y) => y.id === x.id)).map((x) => name(x.row, x.col));
  const kind = e.special === 'Horse teleport' ? 'teleport' : e.special?.includes('Pawn') ? 'stack' : e.special === 'Diagonal spray' ? 'spray' : e.special === 'King Smash' ? 'smash' : 'move';
  return { pieceId: mover.id, from: [fr, fc], to: [tr, tc], kind, gone, seq: next.history.length };
}

const EMPTY: OnlineState = {
  link: 'idle', code: null, role: null, state: null, connected: { W: false, B: false }, resigned: null, flagged: null,
  rematch: { W: false, B: false }, full: false, clock: null, error: '', last: null, receivedAt: 0, version: 0,
};

/** How long to wait before asking the server for news again. Kept gentle to stay inside free hosting limits. */
export function pollDelay(s: OnlineState, hidden: boolean): number {
  if (hidden) return 10000;
  if (s.link === 'lost') return 3000;
  if (!s.full) return 3000;
  const over = !!s.state?.winner || !!s.resigned || !!s.flagged;
  if (over) return 4000;
  const myTurn = !!s.role && s.role !== 'spectator' && s.state?.turn === s.role;
  return myTurn ? 6000 : 2000;
}

/**
 * Talks to the room server with small requests. The server is the referee: this only sends requests and
 * shows what the server reports. `fast` shortens the polling pauses (used by tests).
 */
export function useOnlineGame(api: string = DEFAULT_API, store: Store | null = typeof localStorage === 'undefined' ? null : localStorage, fast = false) {
  const [v, setV] = useState<OnlineState>(EMPTY);
  const cur = useRef<OnlineState>(EMPTY);
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const token = useRef<string | null>(null);
  const busy = useRef(false);

  const set = (p: Partial<OnlineState> | ((o: OnlineState) => Partial<OnlineState>)) => {
    if (!alive.current) return;
    const next = { ...cur.current, ...(typeof p === 'function' ? p(cur.current) : p) };
    cur.current = next;
    setV(next);
  };

  const post = useCallback(async (body: Req): Promise<Res> => {
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return (await r.json()) as Res;
    } catch {
      return { ok: false, error: 'Could not reach the game server.' };
    }
  }, [api]);

  const meta = (m: Meta): Partial<OnlineState> => ({
    role: m.role, connected: m.connected, full: m.full, resigned: m.resigned, flagged: m.flagged, rematch: m.rematch,
    clock: m.clock, receivedAt: Date.now(), version: m.version,
  });

  const absorb = (res: Res, fromCode?: string): boolean => {
    if (!res.ok) {
      const gone = !!res.gone;
      set({ error: res.error, link: gone ? 'failed' : res.error.startsWith('Could not reach') ? (cur.current.code ? 'lost' : 'failed') : cur.current.link === 'idle' || cur.current.link === 'busy' ? (cur.current.code ? 'ok' : 'idle') : cur.current.link });
      return false;
    }
    if ('unchanged' in res) { set({ ...meta(res.meta), link: 'ok' }); return true; }
    const view = res.view;
    if (res.token) { token.current = res.token; try { store?.setItem(tokenKey(view.code), res.token); } catch { /* ignore */ } }
    set((o) => ({ ...meta(view), state: view.state, code: view.code, link: 'ok', error: '', last: lastBetween(o.state, view.state) ?? (o.code === view.code ? o.last : null) }));
    void fromCode;
    return true;
  };

  const schedule = useCallback((ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const s = cur.current;
      if (!alive.current || !s.code) return;
      if (!busy.current) {
        busy.current = true;
        const res = await post({ op: 'poll', code: s.code, token: token.current ?? undefined, since: s.version });
        busy.current = false;
        if (!alive.current) return;
        if (!res.ok && res.error.startsWith('Could not reach')) set({ link: 'lost', error: '' });
        else absorb(res);
      }
      if (cur.current.link !== 'failed') schedule(fast ? 60 : pollDelay(cur.current, typeof document !== 'undefined' && document.hidden));
    }, ms);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post, fast]);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; if (timer.current) clearTimeout(timer.current); };
  }, []);

  const enter = async (body: Req) => {
    set({ link: 'busy', error: '' });
    const res = await post(body);
    if (!alive.current) return;
    if (absorb(res)) schedule(fast ? 60 : 2000);
    else if (!cur.current.code) set({ link: 'failed' });
  };

  const act = async (body: Req) => {
    const res = await post(body);
    if (!alive.current) return;
    absorb(res);
    schedule(fast ? 60 : pollDelay(cur.current, false));
  };

  const code = () => cur.current.code ?? '';
  return {
    view: v,
    create: (color: Side | 'random', minutes: Minutes, setup?: { position: Position; first: Side }) =>
      enter({ op: 'create', color, minutes, ...(setup ? { position: setup.position, first: setup.first } : {}) }),
    join: (c: string) => {
      const upper = c.trim().toUpperCase();
      token.current = store?.getItem(tokenKey(upper)) ?? null;
      return enter({ op: 'join', code: upper, token: token.current ?? undefined });
    },
    move: (move: Move) => act({ op: 'move', code: code(), token: token.current ?? '', move, ply: cur.current.state?.history.length ?? 0 }),
    resign: () => act({ op: 'resign', code: code(), token: token.current ?? '' }),
    rematch: () => act({ op: 'rematch', code: code(), token: token.current ?? '' }),
    /** ask the server right now (used when a clock reaches zero) */
    refresh: () => schedule(0),
  };
}
