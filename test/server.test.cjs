/* The LAN server is tested over real HTTP: players only know what the server sends them. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createServer } = require('../server/index.cjs');
const { Rules: R } = require('../server/room.cjs');

const start = async (t, options = {}) => {
  const server = createServer({ pace: 0, limits: false, ...options }); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.stop());
  const post = async (path, body, headers = {}) => { const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  return { server, base, post };
};
/* a client: keeps the latest view and lets a test wait for a condition */
async function player(api, seat) {
  const me = { ...seat, seen: [], wait: [] }, stop = new AbortController();
  const res = await fetch(`${api.base}/api/rooms/${seat.code}/live?token=${seat.token}`, { signal: stop.signal }); assert.equal(res.status, 200);
  me.do = (op, data) => api.post(`/api/rooms/${seat.code}/do`, { ...data, token: seat.token, op }); me.leave = () => stop.abort();
  const take = m => { me.seen.push(m); if (m.t === 'lobby') { me.room = m; me.G = null; } if (m.G) { me.G = m.G; me.seq = m.seq; if (m.t === 'game') me.me = m.me; } if (m.t === 'offer') me.offer = m.offer; me.wait = me.wait.filter(w => !(w.ok(me) && (w.go(), true))); };
  (async () => { let buf = ''; const dec = new TextDecoder(); try { for await (const part of res.body) { buf += dec.decode(part, { stream: true }); let k; while ((k = buf.indexOf('\n\n')) >= 0) { const line = buf.slice(0, k); buf = buf.slice(k + 2); if (line.startsWith('data: ')) take(JSON.parse(line.slice(6))); } } } catch {} })();
  me.until = (ok, what) => (ok(me) ? Promise.resolve() : new Promise((go, no) => { const t = setTimeout(() => no(new Error('timed out: ' + what)), 5000); me.wait.push({ ok, go: () => { clearTimeout(t); go(); } }); }));
  await me.until(() => me.seen.length > 0, 'first message'); return me;
}
const table = async (api, map = 'pidkova', goal = 8) => {
  const a = await player(api, await api.post('/api/rooms', { name: 'Ann', map, goal })), b = await player(api, await api.post(`/api/rooms/${a.code}/join`, { name: 'Bob' }));
  await a.until(m => m.room.seats[1], 'second player'); return [a, b];
};

test('lobby: seats, host rights and the room list', async t => {
  const api = await start(t), [a, b] = await table(api);
  assert.equal(b.room.you, 1); assert.equal(b.room.host, 0);
  assert.match((await b.do('start')).error, /господар/); assert.match((await b.do('setup', { map: 'velyka' })).error, /господар/);
  await a.do('setup', { map: 'velyka', goal: 12 }); await b.until(m => m.room.map === 'velyka' && m.room.goal === 12, 'new map');
  await a.do('bot', { seat: 2, on: true }); await b.until(m => m.room.seats[2]?.bot, 'computer player');
  let list = await (await fetch(api.base + '/api/rooms')).json(); assert.equal(list.rooms.length, 1); assert.equal(list.rooms[0].taken, 3);
  await a.do('start'); await b.until(m => m.G, 'game'); assert.equal(b.G.players.length, 3); assert.equal(b.me, 1);
  list = await (await fetch(api.base + '/api/rooms')).json(); assert.equal(list.rooms.length, 0);
  assert.match((await api.post(`/api/rooms/${a.code}/join`, { name: 'Late' })).error, /вже йде/);
});

test('a full game over HTTP, with secrets kept on the server', async t => {
  const api = await start(t), [a, b] = await table(api); await a.do('bot', { seat: 3, on: true }); await a.do('start'); await b.until(m => m.G, 'game'); await a.until(m => m.G, 'game');
  const room = api.server.rooms.get(a.code), players = [a, b]; let moves = 0;
  while (room.G.phase !== 'over') {
    assert.ok(++moves < 5000, 'the game is stuck'); const G = room.G, who = G.phase === 'discard' ? G.need.findIndex((n, i) => n > 0 && i < 2) : G.cur < 2 ? G.cur : -1;
    if (who < 0) { await new Promise(r => setTimeout(r, 1)); continue; }
    const p = players[who], seq = room.seq; await p.until(m => m.seq >= seq, 'own move'); if (room.seq !== seq || room.G.phase === 'over') continue;
    const r = await p.do('act', { action: R.bot(p.G, who) }); assert.equal(r.error, undefined, r.error); // decided from the player's own view
  }
  for (const p of players) {
    await p.until(m => m.G.phase === 'over', 'the end'); let checked = 0;
    for (const m of p.seen) {
      if (m.G) { assert.equal(m.G.rng, undefined); assert.equal(m.G.seed, undefined); assert.ok(m.G.deck.every(c => c === null)); if (m.G.phase !== 'over') m.G.players.forEach((q, i) => { if (i !== p.me) { assert.deepEqual(q.res.slice(1), [0, 0, 0, 0]); assert.ok(q.cards.every(c => c.k === null)); checked++; } }); }
      for (const e of m.ev || []) { if (e.t === 'steal' && e.from !== p.me && e.to !== p.me) assert.equal(e.r, undefined); if (e.t === 'buy' && e.p !== p.me) assert.equal(e.k, undefined); }
    }
    assert.ok(checked > 50);
  }
});

test('only the active player acts, malformed actions change nothing', async t => {
  const api = await start(t), [a, b] = await table(api); await a.do('start'); await b.until(m => m.G, 'game'); const room = api.server.rooms.get(a.code);
  assert.match((await b.do('act', { action: R.bot(room.G) })).error, /не ваш хід/);
  while (room.G.phase !== 'main') { const p = room.G.cur ? b : a; if (room.G.phase === 'raid' || room.G.phase === 'steal' || room.G.turn === 0 || room.G.phase === 'roll') { const r = await p.do('act', { action: R.bot(room.G) }); assert.equal(r.error, undefined); } else break; }
  const p = room.G.cur ? b : a, before = JSON.stringify(room.G);
  for (const action of [null, 7, {}, { t: 'roll' }, { t: 'bank', give: 0, get: 9 }, { t: 'bank', give: '__proto__', get: 0 }, { t: 'trade', with: 1, give: [0.5, 0, 0, 0, 0], get: [0, '1', 0, 0, 0] }, { t: 'raid', tile: '3' }, { t: 'discard', p: 1, res: 'x' }, { t: 'hutir', v: '0' }, { t: 'play', k: 'wagon', res: [0.5, 1.5, 0, 0, 0] }]) assert.ok((await p.do('act', { action })).error, JSON.stringify(action));
  assert.equal(JSON.stringify(room.G), before);
  assert.equal((await api.post(`/api/rooms/${a.code}/do`, { op: 'act', token: 'nope' })).status, 403);
  assert.equal((await api.post('/api/rooms', { name: 'Eve' }, { origin: 'http://evil.example' })).status, 403);
});

test('a trade needs the consent of the other player', async t => {
  const api = await start(t), [a, b] = await table(api); await a.do('start'); await b.until(m => m.G, 'game'); const G = api.server.rooms.get(a.code).G;
  Object.assign(G, { phase: 'main', cur: 0, turn: 3 }); G.players[0].res = [2, 0, 0, 0, 0]; G.players[1].res = [0, 1, 0, 0, 0];
  const deal = { give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] }, trade = { action: { t: 'trade', with: 1, ...deal } };
  assert.match((await a.do('act', trade)).error, /не погодився/); assert.equal((await a.do('offer', deal)).error, undefined); await b.until(m => m.offer, 'the offer');
  assert.match((await a.do('act', trade)).error, /не погодився/); await b.do('answer', { yes: true }); await a.until(m => m.offer?.answers[1] === true, 'consent');
  assert.equal((await a.do('act', trade)).error, undefined); await b.until(m => m.G.players[1].res[0] === 1, 'the trade'); assert.equal(b.G.players[0].res[0], 2);
});

test('a player can come back to the same seat', async t => {
  const api = await start(t), [a, b] = await table(api); await a.do('start'); await b.until(m => m.G, 'game'); b.leave();
  await new Promise(r => setTimeout(r, 30)); const again = await player(api, { code: b.code, token: b.token }); assert.equal(again.me, 1); assert.ok(again.G && !again.G.players[1].bot);
});

test('the page is marked as served by the LAN server', async t => {
  const api = await start(t), html = await (await fetch(api.base + '/')).text(); assert.match(html, /<html lang="uk" data-lan="1">/); assert.equal((await fetch(api.base + '/package.json')).status, 404); assert.equal((await fetch(api.base + '/../package.json')).status, 404);
});

const folder = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sloboda-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('games survive a restart of the server', async t => {
  const dataDir = folder(t), one = await start(t, { dataDir, pace: 1e6 }), [a, b] = await table(one); await a.do('bot', { seat: 2, on: true }); await a.do('start'); await b.until(m => m.G, 'game');
  for (let i = 0; i < 2; i++) assert.equal((await a.do('act', { action: R.bot(one.server.rooms.get(a.code).G) })).error, undefined);
  const before = JSON.stringify(one.server.rooms.get(a.code).G); await one.server.stop();
  assert.equal(fs.statSync(path.join(dataDir, 'rooms', a.code + '.json')).mode & 0o077, 0, 'seat tokens must not be readable by others');
  const two = await start(t, { dataDir, pace: 1e6 }); assert.equal(JSON.stringify(two.server.rooms.get(a.code).G), before);
  const again = await player(two, { code: b.code, token: b.token }); assert.equal(again.me, 1); assert.equal((await again.do('act', { action: R.bot(two.server.rooms.get(a.code).G) })).error, undefined, 'the game goes on');
});

test('damaged room files are skipped, closed rooms are removed from disk', async t => {
  const dataDir = folder(t); fs.mkdirSync(path.join(dataDir, 'rooms')); fs.writeFileSync(path.join(dataDir, 'rooms', 'ABCD.json'), '{"code":'); const quiet = t.mock.method(console, 'error', () => {});
  const api = await start(t, { dataDir }), a = await player(api, await api.post('/api/rooms', { name: 'Ann' })); assert.equal(api.server.rooms.size, 1); assert.equal(quiet.mock.callCount(), 1);
  const file = path.join(dataDir, 'rooms', a.code + '.json'); await new Promise(r => setTimeout(r, 500)); assert.ok(fs.existsSync(file)); await a.do('leave'); assert.ok(!fs.existsSync(file)); await new Promise(r => setTimeout(r, 500)); assert.ok(!fs.existsSync(file));
});

test('private rooms are found only by code', async t => {
  const api = await start(t, { privateRooms: true, publicUrl: 'https://game.example' }), a = await player(api, await api.post('/api/rooms', { name: 'Ann' })), get = async p => (await fetch(api.base + p)).json();
  assert.match(a.code, /^[A-HJ-NP-Z]{6}$/); const list = await get('/api/rooms'); assert.deepEqual([list.private, list.rooms, list.urls], [true, [], ['https://game.example']]);
  assert.equal((await get('/api/rooms/' + a.code.toLowerCase())).host, 'Ann'); assert.match((await get('/api/rooms/ZZZZZZ')).error, /немає/);
});

test('guessing codes and flooding are slowed down', async t => {
  const api = await start(t, { limits: true, trustProxy: true }), from = (ip, p = '/api/rooms/ZZZZ') => fetch(api.base + p, { headers: { 'x-forwarded-for': 'spoofed, ' + ip } }).then(r => r.status); let last;
  for (let i = 0; i < 61; i++) last = await from('10.0.0.1'); assert.equal(last, 429); assert.equal(await from('10.0.0.2'), 400, 'other players are not affected'); assert.equal(await from('10.0.0.1', '/api/health'), 200);
});

test('the process saves the rooms on SIGTERM and reports its health', async t => {
  const dataDir = folder(t), port = 20000 + Math.floor(Math.random() * 20000), p = spawn(process.execPath, [path.join(__dirname, '../server/index.cjs')], { env: { ...process.env, PORT: port, DATA_DIR: dataDir, PRIVATE_ROOMS: '1' } }); t.after(() => p.kill('SIGKILL'));
  const base = `http://127.0.0.1:${port}`; let health; for (let i = 0; i < 100 && !health; i++) { await new Promise(r => setTimeout(r, 50)); health = await fetch(base + '/api/health').then(r => r.json()).catch(() => null); } assert.equal(health.ok, true); assert.equal(health.version, require('../package.json').version);
  const seat = await (await fetch(base + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"Ann"}' })).json(), exit = new Promise(r => p.on('exit', r)); p.kill('SIGTERM'); assert.equal(await exit, 0); assert.ok(fs.existsSync(path.join(dataDir, 'rooms', seat.code + '.json')));
});
