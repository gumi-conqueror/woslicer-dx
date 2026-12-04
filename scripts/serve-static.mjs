#!/usr/bin/env node
/**
 * Tiny stdlib-only static server for the UI tests.
 *
 * Serves one directory over loopback http (127.0.0.1 is a secure context, so
 * clipboard and WebAssembly work without TLS).
 *
 * Usage: node scripts/serve-static.mjs <rootDir> <port>
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const [directory, port] = process.argv.slice(2);
if (!directory || !port || !existsSync(join(directory, 'index.html'))) {
  console.error('Usage: node scripts/serve-static.mjs <directory with index.html> <port>');
  process.exit(1);
}
const root = resolve(directory);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const file = resolve(root, rel);
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, {
    'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
  });
  createReadStream(file).pipe(res);
});

// A busy port is an error: the tests look for the server on this port only.
server.listen(Number(port), '127.0.0.1', () => {
  console.log(`woslicer-dx web: http://127.0.0.1:${port}/`);
});
