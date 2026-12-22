import { createServer, type Server } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import handler from './vercel';

/** Runs the same room function plus the built web app on one computer: `npm run build:all && npm start`. */
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.map': 'application/json',
};

export function startDevServer(port = 8080, staticDir = 'dist'): Promise<{ server: Server; port: number; close: () => Promise<void> }> {
  const root = resolve(staticDir);
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === '/api/room') { await handler(req, res); return; }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
      const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
      let file = join(root, rel);
      if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
      let st = await stat(file).catch(() => null);
      if (st?.isDirectory()) { file = join(file, 'index.html'); st = await stat(file).catch(() => null); }
      if (!st && !extname(rel)) { file = join(root, 'index.html'); st = await stat(file).catch(() => null); }
      if (!st) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(await readFile(file));
    } catch { res.writeHead(500).end(); }
  });
  return new Promise((ok) => server.listen(port, () => {
    const a = server.address();
    const p = typeof a === 'object' && a ? a.port : port;
    ok({ server, port: p, close: () => new Promise<void>((d) => server.close(() => d())) });
  }));
}

const isMain = typeof process !== 'undefined' && process.argv[1] && /dev\.m?js$/.test(process.argv[1]) && !process.env.VITEST;
if (isMain) startDevServer(Number(process.env.PORT ?? 8080), process.env.STATIC_DIR ?? 'dist').then((s) => console.log(`TAKHT-E-KHYBER running on http://localhost:${s.port}`));
