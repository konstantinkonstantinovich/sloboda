#!/usr/bin/env node
/* Game server: serves the page and keeps the rooms. No dependencies.
   npm start             → http://<your address>:8000
   PORT=9000 npm start   → another port

   Settings, all optional:
   PORT           port to listen on, 8000 by default
   DATA_DIR       folder for saved rooms; without it rooms live in memory only
   PUBLIC_URL     address shown in invitations when the server cannot know it, as inside a container
   PRIVATE_ROOMS  1: rooms are not listed, players join by link or code only (for the internet)
   TRUST_PROXY    1: take the player's address from the reverse proxy in front of the server
   MAX_ROOMS      40 by default */
const crypto = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Room, Fail } = require('./room.cjs');
const { Store } = require('./store.cjs');

const PAGE = path.join(__dirname, '../index.html');
/* files of the web app: what a phone needs to put the game on its home screen */
const APP = { 'manifest.webmanifest': 'application/manifest+json', 'icon.svg': 'image/svg+xml', 'icon-180.png': 'image/png', 'icon-512.png': 'image/png' };
const { version } = require('../package.json');
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ', MAX_BODY = 8192; // room codes use letters that are hard to mix up: no I and O
const LOBBY_IDLE = 20 * 60e3, GAME_IDLE = 6 * 3600e3;

/* addresses other devices on the network can open */
const lanAddresses = port => Object.values(os.networkInterfaces()).flat()
  .filter(a => a && a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
  .map(a => `http://${a.address}:${port}`);

/* counts requests from one address within a time window */
function limiter(max, ms) {
  const seen = new Map();
  const hit = who => { const now = Date.now(); let s = seen.get(who); if (!s || s.end < now) seen.set(who, s = { n: 0, end: now + ms }); return ++s.n <= max; };
  hit.sweep = () => { const now = Date.now(); seen.forEach((s, who) => { if (s.end < now) seen.delete(who); }); }; return hit;
}

function createServer({ pace = 1, second = 1000, dataDir = '', publicUrl = '', privateRooms = false, trustProxy = false, maxRooms = 40, limits = true } = {}) {
  const rooms = new Map(), store = dataDir ? new Store(dataDir) : null, started = Date.now();
  const options = code => ({ pace, second, onChange: r => store?.save(r), onEmpty: () => drop(code) });
  const drop = code => { rooms.delete(code); store?.remove(code); };
  store?.load().forEach(d => { try { rooms.set(d.code, Room.from(d, options(d.code))); } catch (e) { console.error('Could not restore room', d.code + ':', e.message); } });
  const newCode = () => { for (;;) { const c = Array.from({ length: privateRooms ? 6 : 4 }, () => CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)]).join(''); if (!rooms.has(c)) return c; } };
  // generous for a family behind one address, too slow for guessing room codes
  const busy = limiter(600, 60e3), search = limiter(60, 60e3), create = limiter(20, 600e3);
  const address = req => (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
  const allow = (rule, req) => { if (limits && !rule(address(req))) throw new Fail('Забагато запитів, зачекайте хвилину', 429); };
  const about = r => ({ code: r.code, host: r.seats[r.host]?.name, map: r.map, goal: r.goal, time: r.time, taken: r.seats.filter(Boolean).length, seats: r.seats.length }), open = r => !r.G && r.seats.includes(null);
  const foreign = req => { try { return new URL(req.headers.origin).host !== req.headers.host; } catch { return true; } };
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
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }); return res.end(html);
    }
    if (get && parts[0] === 'app' && parts.length === 2 && Object.hasOwn(APP, parts[1])) { res.writeHead(200, { 'content-type': APP[parts[1]], 'cache-control': 'public, max-age=3600', 'x-content-type-options': 'nosniff' }); return res.end(fs.readFileSync(path.join(__dirname, '../app', parts[1]))); }
    if (parts[0] !== 'api') { res.writeHead(404); return res.end(); }
    if (get && url.pathname === '/api/health') return json(res, 200, { ok: true, version, rooms: rooms.size, uptime: Math.round((Date.now() - started) / 1000) });
    allow(busy, req);
    // pages of other sites must not drive the local server
    if (req.headers.origin && foreign(req)) return json(res, 403, { error: 'Запит з іншого сайту відхилено' });
    if (get && url.pathname === '/api/rooms') return json(res, 200, { version, private: privateRooms, urls: publicUrl ? [publicUrl] : privateRooms ? [] : lanAddresses(server.address().port), rooms: privateRooms ? [] : [...rooms.values()].filter(open).map(about) });
    if (get && parts[1] === 'rooms' && parts.length === 3) { allow(search, req); const r = roomOf(parts[2]); if (!open(r)) throw new Fail(r.G ? 'Партія в цій кімнаті вже йде' : 'У кімнаті немає вільних місць'); return json(res, 200, about(r)); }
    if (get && parts[1] === 'rooms' && parts[3] === 'live') {
      const room = roomOf(parts[2]), i = room.find(url.searchParams.get('token')); if (i < 0) return json(res, 403, { error: 'Вашого місця в кімнаті вже немає' });
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' }); res.write('retry: 1500\n\n');
      const detach = room.attach(i, m => res.write('data: ' + JSON.stringify(m) + '\n\n')), beat = setInterval(() => res.write(': beat\n\n'), 15000);
      res.on('close', () => { clearInterval(beat); detach(); }); return;
    }
    if (req.method !== 'POST' || !/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 405, { error: 'Незрозумілий запит' });
    const body = await read(req);
    if (url.pathname === '/api/rooms') {
      allow(create, req); if (rooms.size >= maxRooms) throw new Fail('Забагато кімнат, спробуйте пізніше');
      const code = newCode(), room = new Room(code, { ...options(code), map: body.map, goal: body.goal, time: body.time, even: body.even }); rooms.set(code, room); return json(res, 200, room.join(body.name));
    }
    if (parts[1] === 'rooms' && parts[3] === 'join') { allow(search, req); return json(res, 200, roomOf(parts[2]).join(body.name)); }
    if (parts[1] === 'rooms' && parts[3] === 'do') { const room = roomOf(parts[2]), i = room.find(body.token); if (i < 0) return json(res, 403, { error: 'Вашого місця в кімнаті вже немає' }); room.do(i, body); return json(res, 200, { ok: true }); }
    json(res, 404, { error: 'Незрозумілий запит' });
  }
  const server = http.createServer((req, res) => route(req, res).catch(e => {
    if (!(e instanceof Fail)) console.error(e);
    if (res.headersSent) res.end(); else json(res, e instanceof Fail ? e.status || 400 : 500, { error: e instanceof Fail ? e.message : 'Помилка сервера' });
  }));
  const sweep = setInterval(() => { rooms.forEach((r, code) => { if (!r.seats.some(s => s?.links?.size) && Date.now() - r.touched > (r.G ? GAME_IDLE : LOBBY_IDLE)) { r.close(); drop(code); } }); [busy, search, create].forEach(l => l.sweep()); }, 60e3); sweep.unref();
  /* saves everything and lets go of the players: their browsers reconnect to the next server by themselves */
  server.stop = () => { clearInterval(sweep); rooms.forEach(r => { r.sleep(); store?.write(r); }); return new Promise(ok => { server.close(ok); server.closeAllConnections(); }); };
  server.rooms = rooms; return server;
}

if (require.main === module) {
  const first = Number(process.env.PORT) || 8000; let port = first; const on = v => v === '1' || v === 'true', E = process.env;
  const settings = { dataDir: E.DATA_DIR, publicUrl: (E.PUBLIC_URL || '').replace(/\/+$/, ''), privateRooms: on(E.PRIVATE_ROOMS), trustProxy: on(E.TRUST_PROXY), maxRooms: Number(E.MAX_ROOMS) || 40 };
  const server = createServer(settings);
  server.on('error', e => { if (e.code === 'EADDRINUSE' && port < first + 10) server.listen(++port, '0.0.0.0'); else { console.error(e.message); process.exit(1); } });
  server.on('listening', () => {
    if (settings.publicUrl || settings.privateRooms) return console.log(`Sloboda ${version} is listening on port ${port}, rooms restored: ${server.rooms.size}`);
    const lan = lanAddresses(port);
    console.log(`\nSloboda ${version}\n\n  On this computer:  http://localhost:${port}`);
    console.log(lan.length ? lan.map(u => `  On the network:    ${u}`).join('\n') : '  No local network found: connect to Wi-Fi so that others can join.');
    console.log('\nOpen a network address on every device connected to the same Wi-Fi. Press Ctrl+C to stop.\n');
  });
  server.listen(port, '0.0.0.0');
  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { if (stopping) return; stopping = true; console.log(`\n${signal}: saving ${server.rooms.size} rooms and stopping`); server.stop().then(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });
}
module.exports = { createServer };
