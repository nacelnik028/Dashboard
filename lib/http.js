'use strict';
// Requests and answers, files of the panel and the encrypted connection. Knows nothing about what the panel does.
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const path = require('node:path');
const { hash, problem } = require('./util.js');
const { plainAddress } = require('./net.js');

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.ttf': 'font/ttf' };
const PAGES = { '/': 'index.html', '/editor': 'editor.html' };

function send(res, code, body, headers = {}) {
  const raw = Buffer.isBuffer(body);
  res.writeHead(code, { 'Content-Type': raw ? 'application/octet-stream' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', ...headers });
  res.end(raw ? body : JSON.stringify(body));
}
// An answer that is a picture.
const picture = (data, type, age) => ({ raw: data, headers: { 'Content-Type': type, ...(age ? { 'Cache-Control': `private, max-age=${age}` } : {}) } });

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      // The rest is read and thrown away: the browser hears the answer only after it has sent everything.
      if (size <= limit) parts.push(c); else if (size > limit * 20) { reject(problem(413, 'too-large')); req.destroy(); }
    });
    req.on('end', () => (size > limit ? reject(problem(413, 'too-large')) : resolve(Buffer.concat(parts))));
    req.on('error', reject);
  });
}
async function readBody(req, limit = 200000) {
  const raw = await readRaw(req, limit);
  let body;
  try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch { body = null; }
  if (!body || typeof body !== 'object') throw new Error('Neplatný požadavek.');
  return body;
}

// Everything in the folder is read once at the start, so new files on the disk never meet a server that does not know them yet.
function createFiles(folder) {
  const files = new Map();
  for (const f of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || !TYPES[path.extname(f.name)]) continue;
    const full = path.join(f.parentPath ?? f.path, f.name);
    files.set(path.relative(folder, full).replaceAll('\\', '/'), fs.readFileSync(full));
  }
  // Forms that the panel and the editor share are put into both pages here.
  for (const page of Object.values(PAGES)) {
    files.set(page, Buffer.from(files.get(page).toString('utf8').replace(/<!-- ([a-z]+\.html) -->/g, (all, part) => files.get(part)?.toString('utf8') ?? all)));
  }
  const shown = new Map([...files].filter(([f]) => !f.endsWith('.html')).map(([f]) => ['/' + f, f]));
  for (const [url, page] of Object.entries(PAGES)) shown.set(url, page);
  return {
    build: hash([...files].map(([f, data]) => `${f}:${hash(data)}`).sort().join('|')).slice(0, 12),
    has: (url) => shown.has(url),
    send(res, url) {
      const f = shown.get(url), type = path.extname(f);
      send(res, 200, files.get(f), { 'Content-Type': TYPES[type], ...(type === '.ttf' ? { 'Cache-Control': 'max-age=604800' } : {}),
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'" });
    },
  };
}

// One port for both: an encrypted connection starts with the byte 22, no plain request does.
// `most` is how many connections one device in the network may have; the panel needs about seven.
function createFront(handler, options, { most = 60, isThisPC = () => false, patience = {} } = {}) {
  const limits = { headersTimeout: 15000, requestTimeout: 60000, connectionsCheckingInterval: 5000, ...patience };
  const plain = http.createServer(limits, handler), secure = https.createServer({ handshakeTimeout: 15000, ...limits, ...options }, handler);
  // Node watches these limits only on a server that listens. These two get their connections from the shared port and never do.
  for (const s of [plain, secure]) s.emit('listening');
  secure.on('tlsClientError', () => {});
  const open = new Set();
  const front = net.createServer((socket) => {
    const from = plainAddress(socket);
    if (!isThisPC(from) && [...open].filter((s) => plainAddress(s) === from).length >= most) return socket.destroy();
    open.add(socket);
    socket.on('close', () => open.delete(socket));
    socket.on('error', () => {});
    const silent = setTimeout(() => socket.destroy(), 10000);
    (function first() {
      const byte = socket.read(1);
      if (!byte) return socket.once('readable', first);
      clearTimeout(silent);
      socket.unshift(byte);
      (byte[0] === 22 ? secure : plain).emit('connection', socket);
    })();
    socket.once('close', () => clearTimeout(silent));
  });
  return {
    front,
    renew: (next) => secure.setSecureContext(next),
    close: () => new Promise((done) => { front.close(done); plain.close(); secure.close(); for (const s of open) s.destroy(); }),
  };
}

module.exports = { send, picture, readRaw, readBody, createFiles, createFront };
