import type { IncomingMessage, ServerResponse } from 'node:http';
import { handle } from './handler';
import { storeFromEnv, type Store } from './store';

/**
 * The single Vercel function (api/room.js is this file, bundled). POST = a game request;
 * GET = a health check that tells you whether the database is connected.
 */
const MAX_BODY = 64 * 1024;
let cached: ReturnType<typeof storeFromEnv> | null = null;
const env = (): ReturnType<typeof storeFromEnv> => (cached ??= storeFromEnv(process.env));

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error('too large');
    chunks.push(c as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse): Promise<void> {
  try {
    const { store, kind } = env();
    if (req.method === 'GET') { send(res, 200, { ok: true, storage: kind, ready: kind !== 'missing' }); return; }
    if (req.method !== 'POST') { send(res, 405, { ok: false, error: 'Use POST.' }); return; }
    if (!store) {
      send(res, 200, { ok: false, error: 'Online play is not set up yet: connect an Upstash Redis database to this project (see the README).' });
      return;
    }
    let body: unknown;
    try { body = await readBody(req); } catch { send(res, 400, { ok: false, error: 'Unreadable request.' }); return; }
    const out = await handle(body, store as Store);
    send(res, out.status, out.res);
  } catch (e) {
    send(res, 500, { ok: false, error: 'The game server had a problem. Try again.' });
    console.error(e);
  }
}
