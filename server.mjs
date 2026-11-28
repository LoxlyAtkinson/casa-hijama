import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApi } from './server/api.mjs';
import { databaseConfigured, readyDb } from './server/db.mjs';
import { startOutboxWorker } from './server/notifications.mjs';
import { startTestPaymentWorker } from './server/payment-checkout.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), 'dist');
const pageRoutes = new Set(['/', '/products', '/cupping-therapy', '/more-information', '/admin', '/super-admin', '/order-payment']);
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webm': 'video/webm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function fileFor(pathname) {
  const route = pathname.replace(/\/$/, '') || '/';
  const relative = pageRoutes.has(route) ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = resolve(root, relative);
  return file === root || file.startsWith(root + sep) ? file : null;
}

function byteRange(value, size) {
  if (!value) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) return false;
  let start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  let end = match[2] && match[1] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || start > end) return false;
  end = Math.min(end, size - 1);
  return { start, end };
}

const server = createServer(async (request, response) => {
  let pathname;
  let url;
  try {
    url = new URL(request.url, 'http://localhost');
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }

  if (pathname.includes('\\') || pathname.includes('\0')) {
    response.writeHead(400).end();
    return;
  }

  if (pathname.startsWith('/api/')) {
    await handleApi(request, response, url);
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  const file = fileFor(pathname);
  if (!file) {
    response.writeHead(403).end();
    return;
  }

  let metadata;
  try {
    metadata = await stat(file);
    if (!metadata.isFile()) throw new Error('Not a file');
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }

  const range = byteRange(request.headers.range, metadata.size);
  if (range === false) {
    response.writeHead(416, { 'Content-Range': `bytes */${metadata.size}` }).end();
    return;
  }

  const start = range?.start ?? 0;
  const end = range?.end ?? metadata.size - 1;
  const headers = {
    'Accept-Ranges': 'bytes',
    'Content-Length': String(end - start + 1),
    'Content-Type': mimeTypes[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Cache-Control': extname(file).toLowerCase() === '.html' ? 'no-cache' : 'public, max-age=3600',
    ...(pathname === '/order-payment' ? { 'Referrer-Policy': 'no-referrer' } : {}),
  };
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${metadata.size}`;
  response.writeHead(range ? 206 : 200, headers);
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  createReadStream(file, { start, end }).on('error', () => response.destroy()).pipe(response);
});

const port = Number(process.env.PORT ?? 3000);
// A restored database must be inspected without opening public routes or workers.
if (databaseConfigured()) await readyDb();
server.listen(port, '0.0.0.0', () => {
  console.log(`Casa Hijama listening on ${port}`);
  startOutboxWorker(readyDb);
  startTestPaymentWorker(readyDb);
});
