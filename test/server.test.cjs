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
  const take = m => { me.seen.push(m); if (m.t === 'lobby') { me.room = m; me.G = null; } if (m.G) { me.G = m.G; me.seq = m.seq; if (m.t === 'game') me.me = m.me; } if (m.table) me.table = m.table; if (m.t === 'note') me.note = m.text; me.wait = me.wait.filter(w => !(w.ok(me) && (w.go(), true))); };
  (async () => { let buf = ''; const dec = new TextDecoder(); try { for await (const part of res.body) { buf += dec.decode(part, { stream: true }); let k; while ((k = buf.indexOf('\n\n')) >= 0) { const line = buf.slice(0, k); buf = buf.slice(k + 2); if (line.startsWith('data: ')) take(JSON.parse(line.slice(6))); } } } catch {} })();
  me.until = (ok, what) => (ok(me) ? Promise.resolve() : new Promise((go, no) => { const t = setTimeout(() => no(new Error('timed out: ' + what)), 5000); me.wait.push({ ok, go: () => { clearTimeout(t); go(); } }); }));
  await me.until(() => me.seen.length > 0, 'first message'); return me;
}
const table = async (api, map = 'pidkova', goal = 8) => {
  const a = await player(api, await api.post('/api/rooms', { name: 'Ann', map, goal })), b = await player(api, await api.post(`/api/rooms/${a.code}/join`, { name: 'Bob' }));
  await a.until(m => m.room.seats[1], 'second player'); return [a, b];
};

const folder = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sloboda-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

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

/* a game in the middle of the first player's turn, with known hands */
const dealt = async (t, hands, options = {}, bots = 0) => {
  const { time = 0, ...rest } = options, api = await start(t, rest), [a, b] = await table(api); if (hands.length > 2 + bots) assert.fail('too many hands'); for (let i = 0; i < bots; i++) await a.do('bot', { seat: 2 + i, on: true });
  await a.do('setup', { time }); await a.do('start'); await b.until(m => m.G, 'game'); await a.until(m => m.G, 'game'); const room = api.server.rooms.get(a.code);
  Object.assign(room.G, { phase: 'main', cur: 0, turn: 3, step: 9 }); hands.forEach((h, i) => { room.G.players[i].res = h; }); room.tend(); return { api, a, b, room };
};
const ok = async r => assert.equal((await r).error, undefined), refused = async (r, why) => assert.match((await r).error || 'accepted', why);

test('a trade needs the consent of the other player', async t => {
  const { a, b } = await dealt(t, [[2, 0, 0, 0, 0], [0, 1, 0, 0, 0]]), deal = { give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] }, trade = { action: { t: 'trade', with: 1, ...deal } };
  await refused(a.do('act', trade), /не погодився/); await ok(a.do('offer', deal)); await b.until(m => m.table.offers.length, 'the offer');
  await refused(a.do('act', trade), /не погодився/); await refused(b.do('answer', { id: 99, yes: true }), /вже немає/); await ok(b.do('answer', { id: b.table.offers[0].id, yes: true })); await a.until(m => m.table.offers[0]?.answers[1] === true, 'consent');
  await refused(a.do('act', { action: { ...trade.action, give: [2, 0, 0, 0, 0] } }), /не погодився/);
  await ok(a.do('act', trade)); await b.until(m => m.G.players[1].res[0] === 1, 'the trade'); assert.equal(b.G.players[0].res[0], 2); assert.equal(b.table.offers.length, 0);
});

test('anyone may offer a trade to the active player, and nobody else hears it', async t => {
  const { a, b, room } = await dealt(t, [[2, 0, 0, 0, 0], [0, 3, 0, 0, 0]]);
  const deal = { give: [0, 1, 0, 0, 0], get: [2, 0, 0, 0, 0] }; await ok(b.do('offer', deal)); await a.until(m => m.table.offers.length, 'the offer'); assert.equal(a.table.offers[0].to, 0);
  assert.deepEqual(room.table(2).offers, [], 'a third player does not see the offer');
  await refused(b.do('answer', { id: a.table.offers[0].id, yes: true }), /вже немає/); await refused(b.do('offer', deal), /лише одну/);
  await ok(a.do('answer', { id: a.table.offers[0].id, yes: true })); await b.until(m => m.G.players[1].res[0] === 2, 'the trade'); assert.deepEqual(b.G.players[1].res, [2, 2, 0, 0, 0]); assert.deepEqual(room.G.players[0].res, [0, 1, 0, 0, 0]);
  assert.equal(b.table.offers.length, 0);
});

test('a refused offer disappears, an offer that cannot be paid is not accepted', async t => {
  const { a, b, room } = await dealt(t, [[0, 0, 0, 0, 1], [0, 3, 0, 0, 0]]); await ok(b.do('offer', { give: [0, 1, 0, 0, 0], get: [1, 0, 0, 0, 0] })); await a.until(m => m.table.offers.length, 'the offer');
  const id = a.table.offers[0].id; await refused(a.do('answer', { id, yes: true }), /бракує/); await ok(a.do('answer', { id, yes: false })); await b.until(m => /відмовляється/.test(m.note), 'the refusal'); assert.equal(room.offers.length, 0);
  await refused(b.do('offer', { give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] }), /неможлива/); await refused(a.do('offer', { give: [0, 0, 0, 0, 1], get: [0, 0, 0, 0, 1] }), /неможлива/);
});

test('three offers per turn, a new one replaces the old, the next turn starts anew', async t => {
  const { a, b, room } = await dealt(t, [[5, 0, 0, 0, 0], [0, 3, 0, 0, 0]]);
  for (let n = 1; n <= 3; n++) { await ok(a.do('offer', { give: [n, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] })); assert.equal(room.offers.length, 1); assert.equal(room.offers[0].give[0], n); }
  await refused(a.do('offer', { give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] }), /не більше 3/); await ok(a.do('act', { action: { t: 'end' } })); assert.equal(room.offers.length, 0); assert.deepEqual(room.made, {});
  await refused(a.do('offer', { give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] }), /кубики/); await b.until(m => m.G.cur === 1, 'the next turn');
});

test('an offer lives for thirty seconds, with or without the turn timer', async t => {
  const { a, b, room } = await dealt(t, [[5, 0, 0, 0, 0], [0, 3, 0, 0, 0]], { second: 5 }); await ok(a.do('offer', { give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] })); await b.until(m => m.table.offers.length, 'the offer');
  const from = Date.now(); assert.ok(b.table.offers[0].left <= 150 && b.table.offers[0].left > 60); await a.until(m => /Час пропозиції/.test(m.note), 'the end of the offer'); assert.ok(Date.now() - from < 600); assert.equal(room.offers.length, 0); assert.equal(room.clock, null); assert.equal(room.G.cur, 0);
});

test('an offer disappears when its owner has spent the resources', async t => {
  const { a, b, room } = await dealt(t, [[4, 0, 0, 0, 0], [0, 3, 0, 0, 0]]); await ok(a.do('offer', { give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] })); await b.until(m => m.table.offers.length, 'the offer');
  const r = R.rates(room.G, 0)[0]; room.G.players[0].res = [r, 0, 0, 0, 0]; await ok(a.do('act', { action: { t: 'bank', give: 0, get: 2 } })); await a.until(m => /бракує/.test(m.note), 'the note'); assert.equal(room.offers.length, 0);
});

test('computer players answer offers at once', async t => {
  const { a, b, room } = await dealt(t, [[0, 0, 0, 0, 5], [0, 5, 0, 0, 0], [2, 2, 2, 2, 2]], { pace: 1e6 }, 1);
  await ok(a.do('offer', { give: [0, 0, 0, 0, 3], get: [1, 0, 0, 0, 0] })); assert.equal(typeof room.offers[0].answers[2], 'boolean');
  Object.assign(room.G, { cur: 2, turn: 5 }); room.tend(); await ok(b.do('offer', { give: [0, 5, 0, 0, 0], get: [1, 0, 0, 0, 0] })); assert.equal(room.offers.length, 0, 'no waiting for a computer');
  assert.equal(room.G.players[1].res[0], 1, 'a generous offer is accepted');
});

test('the host chooses the time for a turn before the game', async t => {
  const api = await start(t), a = await player(api, await api.post('/api/rooms', { name: 'Ann', time: 60 })), b = await player(api, await api.post(`/api/rooms/${a.code}/join`, { name: 'Bob' })); assert.equal(b.room.time, 60);
  await refused(b.do('setup', { time: 0 }), /господар/); await ok(a.do('setup', { time: 45 })); assert.equal(api.server.rooms.get(a.code).time, 60, 'only the offered values'); await ok(a.do('setup', { time: 120 })); await b.until(m => m.room.time === 120, 'new time');
  assert.equal((await (await fetch(api.base + '/api/rooms')).json()).rooms[0].time, 120); await ok(a.do('start')); await b.until(m => m.G, 'game'); assert.equal(b.table.clock.total, 120000); assert.equal(b.table.clock.p, 0); await refused(a.do('setup', { time: 0 }), /вже почалася/);
});

test('the host chooses the dice, even ones by default, and their order stays on the server', async t => {
  const api = await start(t), [a, b] = await table(api); assert.equal(b.room.even, true); assert.match((await b.do('setup', { even: false })).error, /господар/);
  await ok(a.do('setup', { even: false })); await b.until(m => m.room.even === false, 'ordinary dice'); await ok(a.do('setup', { even: 'yes' })); assert.equal(api.server.rooms.get(a.code).even, false); await ok(a.do('setup', { even: true }));
  await ok(a.do('start')); await b.until(m => m.G, 'game'); const room = api.server.rooms.get(a.code); room.G.players.forEach(p => { p.bot = true; }); room.wake(0); await b.until(m => m.G.turn > 6, 'a few turns');
  assert.ok(room.G.bag.length > 5); assert.ok(b.seen.filter(m => m.G).every(m => m.G.bag.length === 0)); assert.equal(room.toJSON().even, true);
});
test('an offer prolongs the turn, up to 45 seconds in all', async t => {
  const { a, b, room } = await dealt(t, [[5, 0, 0, 0, 0], [0, 3, 0, 0, 0]], { time: 60 }), left = () => Math.round(room.left() / 1000);
  assert.equal(left(), 60); await ok(b.do('offer', { give: [0, 1, 0, 0, 0], get: [1, 0, 0, 0, 0] })); assert.equal(left(), 75);
  for (const [n, sum] of [[1, 90], [2, 105], [3, 105]]) { await ok(a.do('offer', { give: [n, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] })); assert.equal(left(), sum); }
  await ok(a.do('act', { action: { t: 'end' } })); assert.equal(left(), 60, 'the next turn has a clock of its own'); assert.equal(room.table(0).clock.p, 1);
});

test('when the time is up the game finishes the turn and spends nothing', async t => {
  const { a, b, room } = await dealt(t, [[5, 5, 5, 5, 5], [0, 0, 0, 0, 0]], { time: 60, second: 2 }); await b.until(m => m.G.cur === 1, 'the end of the turn');
  assert.ok(room.G.players[0].res.every(n => n >= 5), 'nothing was spent'); assert.ok(room.history.some(e => e.t === 'late' && e.p === 0)); a.leave();
});

test('a game nobody plays goes on by the clock: only what the rules demand', async t => {
  const api = await start(t, { second: 0.2 }), [a, b] = await table(api); await a.do('setup', { time: 60 }); await a.do('start'); const room = api.server.rooms.get(a.code); await b.until(m => m.G?.turn > 40, 'forty turns');
  room.sleep(); const G = room.G; G.players.forEach((q, i) => { assert.equal(R.count(G, i, false) + R.count(G, i, true), 2, 'only the first homesteads'); assert.equal(R.roadsOf(G, i), 2); assert.equal(q.cards.length, 0); });
});

test('a player who has left does not stop the game', async t => {
  const { a, b, room } = await dealt(t, [[1, 0, 0, 0, 0], [1, 0, 0, 0, 0]], { time: 60, second: 2 }); b.leave(); await ok(a.do('act', { action: { t: 'end' } })); await a.until(m => m.G.cur === 0 && m.G.turn === 5, 'own turn again');
  assert.ok(room.history.some(e => e.t === 'late' && e.p === 1)); a.leave();
});

test('the clock stands still while nobody is connected and goes on after a restart', async t => {
  const dataDir = folder(t), one = await start(t, { dataDir }), [a, b] = await table(one); await a.do('setup', { time: 90 }); await a.do('start'); await b.until(m => m.G, 'game'); const room = one.server.rooms.get(a.code); room.clock.rest = 40000; room.clock.at = Date.now() - 1000;
  assert.ok(Math.abs(room.left() - 39000) < 200); b.leave(); await new Promise(r => setTimeout(r, 40)); assert.notEqual(room.clock.at, Infinity, 'one of the players is still here'); a.leave(); await new Promise(r => setTimeout(r, 40)); assert.equal(room.clock.at, Infinity); const rest = room.left(); await one.server.stop();
  const two = await start(t, { dataDir }), again = two.server.rooms.get(a.code); await new Promise(r => setTimeout(r, 60)); assert.equal(again.left(), rest); assert.equal(again.time, 90);
  const back = await player(two, { code: a.code, token: a.token }); assert.ok(back.table.clock.left <= rest && back.table.clock.left > rest - 500); assert.notEqual(again.clock.at, Infinity);
});

test('a player can come back to the same seat', async t => {
  const api = await start(t), [a, b] = await table(api); await a.do('start'); await b.until(m => m.G, 'game'); b.leave();
  await new Promise(r => setTimeout(r, 30)); const again = await player(api, { code: b.code, token: b.token }); assert.equal(again.me, 1); assert.ok(again.G && !again.G.players[1].bot);
});

test('the page is marked as served by the LAN server', async t => {
  const api = await start(t), html = await (await fetch(api.base + '/')).text(); assert.match(html, /<html lang="uk" data-lan="1">/); assert.equal((await fetch(api.base + '/package.json')).status, 404); assert.equal((await fetch(api.base + '/../package.json')).status, 404);
});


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

test('the files of the web app are served, and nothing else', async t => {
  const api = await start(t), get = p => fetch(api.base + p), man = await get('/app/manifest.webmanifest'); assert.match(man.headers.get('content-type'), /manifest/); const m = await man.json();
  for (const i of m.icons) { const r = await get('/app/' + i.src); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), i.type); assert.ok((await r.arrayBuffer()).byteLength > 1000); }
  assert.equal(new URL(m.start_url, api.base + '/app/manifest.webmanifest').pathname, '/'); const html = await (await get('/')).text(); for (const [, href] of html.matchAll(/href="(app\/[^"]+)"/g)) assert.equal((await get('/' + href)).status, 200, href);
  for (const p of ['/app/', '/app/../package.json', '/app/%2e%2e%2fpackage.json', '/app/constructor', '/server/index.cjs']) assert.equal((await get(p)).status, 404, p);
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

/* ── the big party ── */
const crowd = async (api, n, opt = {}) => { const all = [await player(api, await api.post('/api/rooms', { name: 'P0', map: 'step', goal: 8, ...opt }))]; for (let i = 1; i < n; i++) all.push(await player(api, await api.post(`/api/rooms/${all[0].code}/join`, { name: 'P' + i }))); await all[0].until(m => m.room.seats.filter(Boolean).length === n, 'everyone'); return all; };
test('a big party has six seats and starts with five players', async t => {
  const api = await start(t), all = await crowd(api, 4), [a] = all; assert.equal(a.room.seats.length, 6);
  let list = await (await fetch(api.base + '/api/rooms')).json(); assert.deepEqual([list.rooms[0].taken, list.rooms[0].seats, list.rooms[0].map], [4, 6, 'step']);
  assert.match((await a.do('start')).error, /п’яти/); await ok(a.do('bot', { seat: 5, on: true })); assert.match((await a.do('bot', { seat: 6, on: true })).error, /немає/);
  assert.match((await a.do('setup', { map: 'kolo' })).error, /звільніть/); assert.equal(api.server.rooms.get(a.code).map, 'step');
  await ok(a.do('bot', { seat: 5, on: false })); await ok(a.do('setup', { map: 'kolo' })); await a.until(m => m.room.seats.length === 4 && m.room.map === 'kolo', 'four seats');
  assert.match((await api.post(`/api/rooms/${a.code}/join`, { name: 'Late' })).error, /немає вільних/);
  await ok(a.do('setup', { map: 'step' })); await ok(a.do('bot', { seat: 4, on: true })); await ok(a.do('bot', { seat: 5, on: true })); await ok(a.do('start')); await a.until(m => m.G, 'game');
  assert.equal(a.G.players.length, 6); assert.deepEqual(a.G.players.map(p => p.color), [0, 1, 2, 3, 4, 5]); assert.equal(new Set(a.G.players.map(p => p.name)).size, 6);
});
/* a big game that has come to the end of the first player's turn */
const eve = async (t, opt, time = 0) => {
  const api = await start(t, opt), all = await crowd(api, 5, { time }); await ok(all[0].do('start')); await Promise.all(all.map(p => p.until(m => m.G, 'game'))); const room = api.server.rooms.get(all[0].code);
  while (room.G.turn === 0) { const p = room.G.cur, seq = room.seq; await all[p].until(m => m.seq >= seq, 'own move'); await ok(all[p].do('act', { action: R.bot(room.G) })); }
  const G = room.G; G.phase = 'main'; G.dice = [1, 2]; G.players.forEach(p => { p.res = [0, 0, 0, 0, 0]; }); return { api, all, room };
};
test('between the turns the server lets only the one whose word it is build, and nobody trade', async t => {
  const { all, room } = await eve(t), [a, b, c, d] = all; room.G.players[1].res = [2, 2, 1, 1, 1]; room.G.players[3].res = [1, 1, 0, 0, 0];
  await ok(a.do('act', { action: { t: 'end' } })); await b.until(m => m.G.phase === 'extra', 'building between the turns'); assert.equal(b.G.cur, 1);
  assert.match((await d.do('act', { action: { t: 'road', e: R.spots(room.G, 3, 'road')[0] } })).error, /не ваш хід/); assert.match((await c.do('offer', { give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] })).error, /кубики/);
  assert.match((await b.do('offer', { give: [1, 0, 0, 0, 0], get: [0, 0, 1, 0, 0] })).error, /кубики/); await ok(b.do('act', { action: { t: 'buy' } })); await ok(b.do('act', { action: { t: 'road', e: R.spots(room.G, 1, 'road')[0] } }));
  assert.equal(room.G.cur, 1, 'one more road'); await ok(b.do('act', { action: { t: 'end' } })); assert.deepEqual([room.G.phase, room.G.cur], ['extra', 3]); // the third player had nothing
  await ok(d.do('act', { action: { t: 'road', e: R.spots(room.G, 3, 'road')[0] } })); assert.deepEqual([room.G.phase, room.G.cur, room.G.turn], ['roll', 1, 2]);
});
test('building between the turns has a short clock of its own', async t => {
  const { all, room } = await eve(t, { second: 10 }, 120), [a, b] = all; room.G.players[1].res = [2, 2, 0, 0, 0]; room.G.players[2].res = [1, 1, 0, 0, 0];
  await ok(a.do('act', { action: { t: 'end' } })); await b.until(m => m.G.phase === 'extra', 'building'); assert.equal(b.table.clock.p, 1); assert.equal(b.table.clock.total, 300); assert.ok(b.table.clock.left <= 300);
  const from = Date.now(); await b.until(m => m.G.cur === 2 && m.G.phase === 'extra', 'the next one'); assert.ok(Date.now() - from < 900); assert.equal(R.sum(room.G.players[1].res), 4, 'nothing was spent'); assert.ok(b.seen.some(m => m.ev?.some(e => e.t === 'late' && e.p === 1 && e.between)));
  await b.until(m => m.G.phase === 'roll', 'the next turn'); assert.equal(b.table.clock.p, 1); assert.equal(b.table.clock.total, 1200);
});
test('a big game goes to the end by itself when everyone is away', async t => {
  const { all, room } = await eve(t); all.forEach(p => p.leave()); room.G.players.forEach(p => { p.bot = true; }); room.wake(0);
  for (let n = 0; room.G.phase !== 'over'; n++) { assert.ok(n < 4000, 'the game is stuck'); await new Promise(r => setTimeout(r, 2)); } assert.ok(R.score(room.G, room.G.winner) >= 8);
});
