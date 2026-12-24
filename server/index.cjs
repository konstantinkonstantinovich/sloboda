#!/usr/bin/env node
/* LAN server: serves the page and keeps the rooms. No dependencies.
   npm start            → http://<your address>:8000
   PORT=9000 npm start  → another port */
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Room, Fail } = require('./room.cjs');

const PAGE = path.join(__dirname, '../index.html');
const { version } = require('../package.json');
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ', MAX_ROOMS = 40, MAX_BODY = 8192;
const LOBBY_IDLE = 20 * 60e3, GAME_IDLE = 6 * 3600e3;

/* addresses other devices on the network can open */
const lanAddresses = port => Object.values(os.networkInterfaces()).flat()
  .filter(a => a && a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
  .map(a => `http://${a.address}:${port}`);

function createServer({ pace = 1 } = {}) {
  const rooms = new Map();
  const newCode = () => { for (;;) { const c = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join(''); if (!rooms.has(c)) return c; } };
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const read = req => new Promise((ok, no) => {
    let size = 0; const parts = [];
    req.on('data', d => { size += d.length; if (size > MAX_BODY) { no(new Fail('Завеликий запит')); req.destroy(); } else parts.push(d); });
    req.on('end', () => { try { const b = JSON.parse(Buffer.concat(parts).toString() || '{}'); ok(b && typeof b === 'object' ? b : {}); } catch { no(new Fail('Незрозумілий запит')); } }); req.on('error', no);
  });
  const roomOf = code => { const r = rooms.get(String(code).toUpperCase()); if (!r) throw new Fail('Такої кімнати немає'); return r; };

  async function route(req, res) {
    const url = new URL(req.url, 'http://local'), parts = url.pathname.split('/').filter(Boolean), get = req.method === 'GET';
    if (get && (url.pathname === '/' || url.pathname === '/index.html')) {
      // the mark tells the page that network play is available here
      const html = fs.readFileSync(PAGE, 'utf8').replace('<html lang="uk">', '<html lang="uk" data-lan="1">');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(html);
    }
    if (parts[0] !== 'api') { res.writeHead(404); return res.end(); }
    // pages of other sites must not drive the local server
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res, 403, { error: 'Запит з іншого сайту відхилено' });
    if (get && url.pathname === '/api/rooms') return json(res, 200, { version, urls: lanAddresses(server.address().port), rooms: [...rooms.values()].filter(r => !r.G && r.seats.includes(null)).map(r => ({ code: r.code, host: r.seats[r.host]?.name, map: r.map, goal: r.goal, taken: r.seats.filter(Boolean).length })) });
    if (get && parts[1] === 'rooms' && parts[3] === 'live') {
      const room = roomOf(parts[2]), i = room.find(url.searchParams.get('token')); if (i < 0) return json(res, 403, { error: 'Вашого місця в кімнаті вже немає' });
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' }); res.write('retry: 1500\n\n');
      const detach = room.attach(i, m => res.write('data: ' + JSON.stringify(m) + '\n\n')), beat = setInterval(() => res.write(': beat\n\n'), 15000);
      res.on('close', () => { clearInterval(beat); detach(); }); return;
    }
    if (req.method !== 'POST' || !/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 405, { error: 'Незрозумілий запит' });
    const body = await read(req);
    if (url.pathname === '/api/rooms') {
      if (rooms.size >= MAX_ROOMS) throw new Fail('Забагато кімнат, закрийте зайві');
      const code = newCode(), room = new Room(code, { map: body.map, goal: body.goal, pace, onEmpty: () => rooms.delete(code) }); rooms.set(code, room); return json(res, 200, room.join(body.name));
    }
    if (parts[1] === 'rooms' && parts[3] === 'join') return json(res, 200, roomOf(parts[2]).join(body.name));
    if (parts[1] === 'rooms' && parts[3] === 'do') { const room = roomOf(parts[2]), i = room.find(body.token); if (i < 0) return json(res, 403, { error: 'Вашого місця в кімнаті вже немає' }); room.do(i, body); return json(res, 200, { ok: true }); }
    json(res, 404, { error: 'Незрозумілий запит' });
  }
  const server = http.createServer((req, res) => route(req, res).catch(e => {
    if (!(e instanceof Fail)) console.error(e);
    if (res.headersSent) res.end(); else json(res, e instanceof Fail ? 400 : 500, { error: e instanceof Fail ? e.message : 'Помилка сервера' });
  }));
  const sweep = setInterval(() => rooms.forEach((r, code) => { if (!r.seats.some(s => s?.links?.size) && Date.now() - r.touched > (r.G ? GAME_IDLE : LOBBY_IDLE)) { r.close(); rooms.delete(code); } }), 60e3); sweep.unref();
  server.on('close', () => { clearInterval(sweep); rooms.forEach(r => r.close()); });
  server.rooms = rooms; return server;
}

if (require.main === module) {
  const first = Number(process.env.PORT) || 8000; let port = first; const server = createServer();
  server.on('error', e => { if (e.code === 'EADDRINUSE' && port < first + 10) server.listen(++port, '0.0.0.0'); else { console.error(e.message); process.exit(1); } });
  server.on('listening', () => {
    const lan = lanAddresses(port);
    console.log(`\nSloboda ${version}\n\n  On this computer:  http://localhost:${port}`);
    console.log(lan.length ? lan.map(u => `  On the network:    ${u}`).join('\n') : '  No local network found: connect to Wi-Fi so that others can join.');
    console.log('\nOpen a network address on every device connected to the same Wi-Fi. Press Ctrl+C to stop.\n');
  });
  server.listen(port, '0.0.0.0');
}
module.exports = { createServer };
