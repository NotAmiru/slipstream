// Static server that mimics GitHub Pages: the project lives under /setform/.
//   node tests/serve.mjs [port=8080]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const MOUNT = '/setform/';
const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

/** Resolves to { url, port, close() }. Port 0 picks a free port. */
export function startServer({ port = 0, root = PROJECT } = {}) {
  const base = path.resolve(root);
  const server = createServer(async (req, res) => {
    const send = (status, headers, body) => {
      res.writeHead(status, { 'Cache-Control': 'no-cache, no-store, must-revalidate', ...headers });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const plain = { 'Content-Type': 'text/plain; charset=utf-8' };
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, plain, 'Method not allowed');
      const [rawPath, query] = req.url.split('?');
      const pathname = decodeURIComponent(rawPath);
      if (pathname === MOUNT.slice(0, -1)) return send(301, { Location: MOUNT + (query ? `?${query}` : '') });
      if (!pathname.startsWith(MOUNT)) return send(404, plain, 'Not found');
      let file = path.resolve(base, `./${pathname.slice(MOUNT.length)}`);
      if (file !== base && !file.startsWith(base + path.sep)) return send(404, plain, 'Not found');
      if ((await stat(file)).isDirectory()) {
        if (!pathname.endsWith('/')) return send(301, { Location: `${rawPath}/` });
        file = path.join(file, 'index.html');
      }
      const body = await readFile(file);
      send(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream' }, body);
    } catch {
      send(404, plain, 'Not found');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const actual = server.address().port;
      resolve({
        port: actual,
        url: `http://localhost:${actual}${MOUNT}`,
        close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
      });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await startServer({ port: Number(process.argv[2] ?? 8080) });
  console.log(`Setform at ${url}`);
}
