import { afterEach, describe, expect, it, vi } from 'vitest';
import { Readable } from 'node:stream';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// Tests the real bundled file that Vercel will run (api/room.js, made by `npm run build:api`).
const file = join(__dirname, '..', 'api', 'room.js');
const run = existsSync(file) ? describe : describe.skip;

function fakeReq(method: string, body?: unknown) {
  const r = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as Readable & { method: string; headers: Record<string, string> };
  r.method = method;
  r.headers = {};
  return r;
}
function fakeRes() {
  const out = { status: 0, headers: {} as Record<string, string>, body: '' };
  const res = {
    set statusCode(v: number) { out.status = v; },
    setHeader: (k: string, v: string) => { out.headers[k.toLowerCase()] = v; },
    end: (b: string) => { out.body = b; },
  };
  return { res, out };
}
async function call(handler: (q: never, s: never) => Promise<void>, method: string, body?: unknown) {
  const { res, out } = fakeRes();
  await handler(fakeReq(method, body) as never, res as never);
  return { status: out.status, headers: out.headers, json: out.body ? JSON.parse(out.body) : null };
}
const load = async (env: Record<string, string>) => {
  vi.resetModules();
  for (const k of ['VERCEL', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) delete process.env[k];
  Object.assign(process.env, env);
  const path = file;
  return (await import(/* @vite-ignore */ path)).default as (q: never, s: never) => Promise<void>;
};
afterEach(() => { vi.unstubAllGlobals(); for (const k of ['VERCEL', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[k]; });

run('the Vercel function (api/room.js)', () => {
  it('says plainly when the database is not connected yet, and never loses rooms silently', async () => {
    const h = await load({ VERCEL: '1' });
    const g = await call(h, 'GET');
    expect(g.json).toMatchObject({ storage: 'missing', ready: false });
    const p = await call(h, 'POST', { op: 'create', color: 'W', minutes: 0 });
    expect(p.json.ok).toBe(false);
    expect(p.json.error).toContain('Upstash');
  });
  it('plays a game through the Upstash commands it sends (fake Upstash behind fetch)', async () => {
    const data = new Map<string, string>();
    vi.stubGlobal('fetch', async (_u: string, init: { body: string; headers: Record<string, string> }) => {
      expect(init.headers.Authorization).toBe('Bearer tok');
      const [cmd, ...a] = JSON.parse(init.body) as string[];
      let result: unknown = null;
      if (cmd === 'GET') result = data.get(a[0]) ?? null;
      else if (cmd === 'EVAL') {
        const [, , key, old, next] = a;
        const cur = data.get(key);
        if ((cur === undefined && old === '') || cur === old) { data.set(key, next); result = 1; } else result = 0;
      }
      return { ok: true, json: async () => ({ result }) };
    });
    const h = await load({ VERCEL: '1', UPSTASH_REDIS_REST_URL: 'https://x.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'tok' });
    expect((await call(h, 'GET')).json).toMatchObject({ storage: 'upstash', ready: true });
    const a = (await call(h, 'POST', { op: 'create', color: 'W', minutes: 5 })).json;
    expect(a.ok).toBe(true);
    const b = (await call(h, 'POST', { op: 'join', code: a.view.code })).json;
    expect(b.view.role).toBe('B');
    expect(b.view.clock.running).toBe('W');
    const pawn = b.view.state.pieces.find((p: { type: string; side: string; row: number; col: number }) => p.type === 'Pawn' && p.side === 'W' && p.row === 1 && p.col === 5);
    const mv = (await call(h, 'POST', { op: 'move', code: a.view.code, token: a.token, move: { pieceId: pawn.id, row: 2, col: 5, kind: 'move' }, ply: 0 })).json;
    expect(mv.ok).toBe(true);
    expect(mv.view.clock.running).toBe('B');
    expect([...data.keys()].every((k) => k.startsWith('board:room:'))).toBe(true);
  });
  it('refuses odd requests without crashing', async () => {
    const h = await load({});
    expect((await call(h, 'PUT')).status).toBe(405);
    const bad = await call(h, 'POST', undefined);
    expect(bad.status).toBe(400);
    expect((await call(h, 'POST', { op: 'zzz', code: 'ABCDE' })).json.ok).toBe(false);
    expect((await call(h, 'POST', { op: 'create', color: 'W', minutes: 5 })).headers['cache-control']).toBe('no-store');
  });
});
