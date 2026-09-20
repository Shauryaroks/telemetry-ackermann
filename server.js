// Live telemetry server. Run: npm install && npm run build && npm start
// It does two jobs:
//   1. serves the built web page  so any phone or laptop on the same Wi-Fi can open it
//   2. streams telemetry to every connected browser over a WebSocket on the path /ws
// There is no live radio from the car yet, so it replays LOG_03.CSV row by row as if it were live.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import * as Core from './src/core.js';
import { openDb, ingest, listSessions, getCsv } from './db.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));   // folder this file is in
const DIST = path.join(HERE, 'dist');                          // output of `npm run build`
const PORT = Number(process.env.PORT) || 8765;
const SPEEDUP = 5;                // the logger records 1 row per second; replay 5x faster

// browsers need the right Content-Type to run JS/CSS files
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.csv': 'text/csv', '.svg': 'image/svg+xml', '.png': 'image/png' };

// ---- database: every uploaded CSV is kept in data/oorja.db ----
fs.mkdirSync(path.join(HERE, 'data'), { recursive: true });
const db = openDb(path.join(HERE, 'data', 'oorja.db'));
const MAX_UPLOAD = 20 * 1024 * 1024;   // 20 MB: refuse anything bigger instead of filling memory

const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

// REST API:  POST /api/sessions?name=x.csv  (body = CSV text)  -> store it
//            GET  /api/sessions                                -> list stored sessions
//            GET  /api/sessions/7/csv                          -> the original file of session 7
function api(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/sessions') return json(res, 200, listSessions(db));

  const m = url.pathname.match(/^\/api\/sessions\/(\d+)\/csv$/);
  if (req.method === 'GET' && m) {
    const s = getCsv(db, Number(m[1]));
    if (!s) return json(res, 404, { error: 'no such session' });
    res.writeHead(200, { 'Content-Type': 'text/csv' }); return res.end(s.csv);
  }

  if (req.method === 'POST' && url.pathname === '/api/sessions') {
    let body = '', size = 0;
    req.setEncoding('utf8');
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_UPLOAD) { json(res, 413, { error: 'file too large' }); req.destroy(); }
      else body += chunk;
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      try { json(res, 200, ingest(db, url.searchParams.get('name') || 'upload.csv', body)); }
      catch (e) { json(res, 400, { error: e.message }); }   // bad CSV: tell the browser, don't crash
    });
    return;
  }
  json(res, 404, { error: 'unknown endpoint' });
}

// ---- 1. serve files from dist/ (and /api/ requests to the database) ----
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split('?')[0]); }   // turn %20 etc. back into characters
  catch { res.writeHead(400); res.end(); return; }               // badly encoded URL
  const name = urlPath === '/' ? 'index.html' : urlPath;
  // Path traversal guard: resolve the full path, then refuse anything that is not inside dist/.
  // e.g. /../server.js resolves outside dist, so it gets 403.
  const file = path.normalize(path.join(DIST, name));
  if (!file.startsWith(DIST + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

// ---- 2. stream one row at a time to everyone connected ----
const wss = new WebSocketServer({ server, path: '/ws' });
const rows = Core.parseCSV(fs.readFileSync(path.join(HERE, 'public', 'LOG_03.CSV'), 'utf8'));
let i = rows.findIndex(r => r.Lap === 1);   // skip the idle rows before lap 1

setInterval(() => {
  const msg = JSON.stringify(rows[i]);
  wss.clients.forEach(client => client.send(msg));
  i = (i + 1) % rows.length;      // loop back to the start at the end of the log
}, 1000 / SPEEDUP);

server.listen(PORT, () => console.log(`telemetry live: http://localhost:${PORT}/#teleop  (phone: http://<this-laptop-ip>:${PORT}/#teleop)`));
