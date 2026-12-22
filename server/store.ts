/** Where rooms are kept between requests. Rooms are small and expire by themselves. */
export interface Store {
  get(key: string): Promise<string | null>;
  /** Replace `old` with `next` only if the stored value is still `old` (null = must not exist). */
  cas(key: string, old: string | null, next: string, ttlSeconds: number): Promise<boolean>;
}

/** For tests and for running on one computer. Not suitable for Vercel, where each request may run elsewhere. */
export class MemoryStore implements Store {
  private m = new Map<string, { v: string; exp: number }>();
  private read(key: string): string | null {
    const e = this.m.get(key);
    if (!e || e.exp < Date.now()) { this.m.delete(key); return null; }
    return e.v;
  }
  async get(key: string): Promise<string | null> {
    await Promise.resolve();
    return this.read(key);
  }
  /** Compare and set in one step, like Redis running the script (no gap for another request to slip in). */
  async cas(key: string, old: string | null, next: string, ttl: number): Promise<boolean> {
    await Promise.resolve();
    if (this.read(key) !== old) return false;
    this.m.set(key, { v: next, exp: Date.now() + ttl * 1000 });
    return true;
  }
}

const CAS_SCRIPT =
  "local cur = redis.call('GET', KEYS[1]) " +
  "if (cur == false and ARGV[1] == '') or cur == ARGV[1] then " +
  "redis.call('SET', KEYS[1], ARGV[2], 'EX', tonumber(ARGV[3])) return 1 end return 0";

/** Upstash Redis over its plain HTTPS interface (no library needed). */
export class UpstashStore implements Store {
  constructor(private url: string, private token: string, private doFetch: typeof fetch = fetch) {}
  private async cmd(args: string[]): Promise<unknown> {
    const r = await this.doFetch(this.url, {
      method: 'POST', headers: { Authorization: `Bearer ${this.token}`, 'content-type': 'application/json' }, body: JSON.stringify(args),
    });
    if (!r.ok) throw new Error(`Store answered ${r.status}`);
    const j = (await r.json()) as { result?: unknown; error?: string };
    if (j.error) throw new Error(j.error);
    return j.result;
  }
  async get(key: string): Promise<string | null> {
    const v = await this.cmd(['GET', key]);
    return typeof v === 'string' ? v : null;
  }
  async cas(key: string, old: string | null, next: string, ttl: number): Promise<boolean> {
    return Number(await this.cmd(['EVAL', CAS_SCRIPT, '1', key, old ?? '', next, String(ttl)])) === 1;
  }
}

type Env = Record<string, string | undefined>;

/**
 * Picks the room store from the environment. Vercel adds the Upstash variables itself when you
 * connect an Upstash Redis database. Returns 'missing' on Vercel when that has not been done.
 */
export function storeFromEnv(env: Env, fallback: () => Store = () => new MemoryStore()): { store: Store | null; kind: 'upstash' | 'memory' | 'missing' } {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  if (url && token) return { store: new UpstashStore(url, token), kind: 'upstash' };
  if (env.VERCEL) return { store: null, kind: 'missing' };
  return { store: fallback(), kind: 'memory' };
}
