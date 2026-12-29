#!/usr/bin/env node
/* Local preview server for SanjanaIAS (zero dependencies).
 *
 * Mirrors the Vercel SPA behaviour: static files are served directly, and
 * any unknown path falls back to index.html so the client-side router works.
 * Intentionally does NOT send X-Frame-Options so the app can be embedded in
 * the Arena preview iframe.
 *
 *   node scripts/preview-server.js [port]
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.argv[2] || process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

function safeJoin(urlPath) {
  // Strip query string and decode, then normalise to prevent traversal.
  let p = decodeURIComponent(urlPath.split('?')[0]);
  if (p === '/') p = '/index.html';
  const abs = path.join(ROOT, path.normalize(p));
  return abs.startsWith(ROOT) ? abs : null;
}

const server = http.createServer((req, res) => {
  try {
    const file = safeJoin(req.url || '/');
    if (file && fs.existsSync(file) && fs.statSync(file).isFile()) {
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      fs.createReadStream(file).pipe(res);
      return;
    }
    // SPA fallback → index.html (client router handles the path).
    const index = path.join(ROOT, 'index.html');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    fs.createReadStream(index).pipe(res);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Server error: ' + (e && e.message));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`SanjanaIAS preview → http://localhost:${PORT}`);
});
