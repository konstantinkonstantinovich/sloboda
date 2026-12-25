/* The rules are tested without a browser: src/rules.js does not depend on graphics. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const R = new Function(fs.readFileSync(path.join(__dirname, '../src/rules.js'), 'utf8') + ';return Rules')();
const maps = Object.keys(R.MAPS).filter(k => !R.MAPS[k].old);
const seats = n => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, color: i, bot: true }));
const few = map => R.party(map)[0], many = map => R.party(map)[1];
const game = (map, seed, n = many(map)) => R.newGame({ map, seed, goal: 10, players: seats(n) });

test('number of lands on each map', () => {
  assert.deepEqual(maps.map(m => [m, R.topo(m).tiles.length]), [['kolo', 19], ['pidkova', 18], ['skis', 17], ['velyka', 24], ['step', 30]]);
});

for (const map of maps) test('even layout: ' + map, () => {
  const T = R.topo(map);
  for (let seed = 0; seed < 300; seed++) {
    const G = game(map, seed), count = {}, by = [[], [], [], [], []];
    G.tiles.forEach(t => { if (t.num) { count[t.num] = (count[t.num] || 0) + 1; by[t.land].push(R.pips(t.num)); } });
    for (const n of [4, 6, 8, 10]) assert.ok(count[n] <= (R.MAPS[map].big ? 3 : 2), `number ${n} appears ${count[n]} times`);
    assert.ok(Math.max(...Object.values(count)) <= (T.tiles.length > 21 ? 3 : 2));
    T.tiles.forEach(t => t.n.forEach(o => {
      const a = G.tiles[t.id].num, b = G.tiles[o].num;
      if (!a || !b) return;
      assert.notEqual(a, b, 'identical numbers are adjacent');
      assert.ok(!(R.pips(a) === 5 && R.pips(b) === 5), '6 and 8 are adjacent');
    }));
    const avg = by.map(l => R.sum(l) / l.length);
    assert.ok(Math.max(...avg) - Math.min(...avg) < 1, 'resource odds are uneven');
  }
});

test('games finish and resources never go negative', () => {
  for (let i = 0; i < 300; i++) {
    const map = maps[i % maps.length], sizes = many(map) - few(map) + 1; let G = game(map, i * 977 + 5, few(map) + (Math.floor(i / maps.length) % sizes)), steps = 0;
    while (G.phase !== 'over') {
      assert.ok(++steps < 20000, 'the game is stuck in a loop');
      R.act(G, R.bot(G));
      assert.ok(G.players.every(p => p.res.every(n => Number.isInteger(n) && n >= 0)));
      if (steps % 50 === 0) G = JSON.parse(JSON.stringify(G)); // the state must survive saving
    }
    assert.ok(R.score(G, G.winner) >= G.goal);
  }
});

/* recounts every harvest on its own: 1 for a homestead, 2 for a town, nothing under the raider */
test('a land gives 1 to a homestead and 2 to a town, whoever rolled', () => {
  let shared = 0;
  for (let i = 0; i < 80; i++) {
    const map = maps[i % maps.length], T = R.topo(map), G = game(map, i * 53 + 9, R.MAPS[map].big ? 5 : 3);
    while (G.phase !== 'over') {
      const before = JSON.parse(JSON.stringify(G)), ev = R.act(G, R.bot(G)), gain = ev.find(e => e.t === 'gain'), dice = ev.find(e => e.t === 'dice');
      if (!gain || !dice) continue;
      const want = {}, got = {};
      T.tiles.forEach(t => {
        if (before.tiles[t.id].num !== R.sum(dice.d) || before.raider === t.id) return;
        const own = t.v.filter(v => before.owner[v]); own.forEach(v => { want[t.id + '|' + v] = before.owner[v].town ? 2 : 1; });
        if (new Set(own.map(v => before.owner[v].p)).size > 1) shared++;
      });
      gain.list.forEach(o => { got[o.tile + '|' + o.v] = (got[o.tile + '|' + o.v] || 0) + o.n; });
      assert.deepEqual(got, want);
    }
  }
  assert.ok(shared > 100, 'several players on one land were covered');
});

/* a game where everyone holds 15 resources */
const rich = () => { const G = game('kolo', 4, 3); while (G.turn === 0) R.act(G, R.bot(G)); G.players.forEach(p => { p.res = [3, 3, 3, 3, 3]; p.bot = false; }); return G; };
const victimLand = G => R.topo(G.map).tiles.find(t => t.id !== G.raider && t.v.some(v => G.owner[v] && G.owner[v].p !== G.cur)).id;
const hands = G => G.players.map(p => R.sum(p.res));

test('on a seven only the one who rolled gives up half', () => {
  for (const [have, pays] of [[7, 0], [8, 4], [9, 4], [15, 7]]) {
    let G; for (let seed = 0; ; seed++) { G = rich(); G.rng = seed; G.players[G.cur].res = [have, 0, 0, 0, 0]; if (R.act(G, { t: 'roll' }).some(e => e.t === 'seven')) break; }
    const p = G.cur; assert.deepEqual(G.need, G.players.map((q, i) => (i === p ? pays : 0)), `with ${have} resources`);
    if (pays) { assert.equal(G.phase, 'discard'); assert.equal(R.actor(G), p); R.act(G, { t: 'discard', p, res: [pays, 0, 0, 0, 0] }); }
    assert.equal(G.phase, 'raid'); assert.deepEqual(hands(G), G.players.map((q, i) => (i === p ? have - pays : 15)));
  }
});

test('moving the raider takes one resource and nothing more', () => {
  const G = rich(), p = G.cur; G.players[p].cards = [{ k: 'guard', turn: -1 }]; R.act(G, { t: 'play', k: 'guard' });
  R.act(G, { t: 'raid', tile: victimLand(G) }); if (G.phase === 'steal') R.act(G, { t: 'steal', p: G.victims[0] });
  const after = hands(G); assert.equal(after[p], 16); assert.deepEqual(after.filter((n, i) => i !== p).sort(), [14, 15]);
});

test('illegal actions are rejected', () => {
  const G = game('pidkova', 3, 2);
  for (const a of [{ t: 'roll' }, { t: 'road', e: 0 }, { t: 'end' }, { t: 'buy' }, { t: 'hutir', v: 999 }, { t: 'nope' }]) assert.throws(() => R.act(G, a));
});

test('a save with the old field names still opens', () => {
  const G = game('velyka', 1, 2);
  G.whirl = G.raider; G.winds = G.guard; delete G.raider; delete G.guard;
  G.phase = 'whirl'; G.deck = G.deck.map(k => (k === 'guard' ? 'mage' : k));
  G.players.forEach(p => { p.mages = p.guards; delete p.guards; p.cards = [{ k: 'mage', turn: 0 }]; });
  G.tiles.forEach(t => { t.rich = true; });
  const U = R.upgrade(G);
  assert.equal(U.phase, 'raid');
  assert.ok(U.tiles.every(t => !('rich' in t)));
  assert.ok(!U.deck.includes('mage') && U.players.every(p => p.guards === 0 && p.cards[0].k === 'guard'));
});

/* ── the big party ── */
test('the big land: two barrows apart, 28 numbers, 11 fairs, a larger deck', () => {
  assert.deepEqual(R.party('step'), [5, 6]); assert.deepEqual(R.party('kolo'), [2, 4]);
  for (let seed = 0; seed < 100; seed++) {
    const G = game('step', seed), T = R.topo('step'), barrows = G.tiles.map((t, i) => i).filter(i => G.tiles[i].land === 5), count = {};
    assert.equal(barrows.length, 2); assert.ok(!T.tiles[barrows[0]].n.includes(barrows[1]), 'the barrows are neighbours'); assert.ok(barrows.includes(G.raider));
    G.tiles.forEach(t => { if (t.num) count[t.num] = (count[t.num] || 0) + 1; });
    assert.deepEqual(count, { 2: 2, 3: 3, 4: 3, 5: 3, 6: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 2 });
    assert.equal(G.fairs.length, 11); assert.equal(new Set(G.fairs.flatMap(f => [T.edges[f.e].a, T.edges[f.e].b])).size, 22);
    const deck = {}; G.deck.forEach(k => { deck[k] = (deck[k] || 0) + 1; }); assert.deepEqual(deck, { guard: 18, toloka: 4, wagon: 4, carol: 4, bard: 3 });
  }
});
/* a big game after the settling; everyone is a person and has nothing in hand, the one to move is in the main part */
const wide = (n = 6) => { const G = game('step', 11, n); while (G.turn === 0) R.act(G, R.bot(G)); G.players.forEach(p => { p.res = [0, 0, 0, 0, 0]; p.bot = false; }); G.phase = 'main'; G.dice = [1, 2]; return G; };

test('between the turns the others build one after another, then the next one rolls', () => {
  const G = wide(), p = G.cur, at = k => (p + k) % 6, turn = G.turn;
  G.players[at(1)].res = [0, 0, 1, 1, 1]; G.players[at(3)].res = [2, 2, 0, 0, 0]; G.players[at(5)].res = [0, 0, 2, 2, 2];
  R.act(G, { t: 'end' }); assert.deepEqual([G.phase, G.cur, G.turn], ['extra', at(1), turn]); assert.equal(R.actor(G), at(1));
  R.act(G, { t: 'buy' }); // that was all the player could afford, so the word passes on, over the empty-handed
  assert.deepEqual([G.phase, G.cur], ['extra', at(3)]);
  R.act(G, { t: 'road', e: R.spots(G, at(3), 'road')[0] }); assert.equal(G.cur, at(3), 'one more road is still possible');
  R.act(G, { t: 'end' }); assert.equal(G.cur, at(5)); R.act(G, { t: 'end' });
  assert.deepEqual([G.phase, G.cur, G.turn], ['roll', at(1), turn + 1]);
});
test('between the turns there is no trade, no bank, no playing cards and no dice', () => {
  const G = wide(5), q = (G.cur + 1) % 5; G.players.forEach(x => { x.res = [5, 5, 5, 5, 5]; }); G.players[q].cards = [{ k: 'guard', turn: -1 }];
  R.act(G, { t: 'end' }); assert.equal(G.cur, q); const before = JSON.stringify(G);
  for (const a of [{ t: 'roll' }, { t: 'bank', give: 0, get: 1 }, { t: 'trade', with: (q + 1) % 5, give: [1, 0, 0, 0, 0], get: [0, 1, 0, 0, 0] }, { t: 'play', k: 'guard' }, { t: 'raid', tile: 0 }]) { assert.throws(() => R.act(G, a), a.t); assert.equal(JSON.stringify(G), before); }
});
test('nobody wins before their own turn', () => {
  const G = wide(), p = G.cur, q = (p + 1) % 6; G.goal = R.score(G, q) + 1; const v = R.spots(G, q, 'town')[0]; G.players[q].res = [0, 5, 5, 0, 5];
  R.act(G, { t: 'end' }); R.act(G, { t: 'town', v }); assert.ok(R.score(G, q) >= G.goal); assert.notEqual(G.phase, 'over');
  while (G.phase === 'extra') R.act(G, { t: 'end' }); assert.equal(G.phase, 'over'); assert.equal(G.winner, q);
});
test('a normal game has no building between the turns', () => {
  const G = game('kolo', 4, 4); while (G.turn === 0) R.act(G, R.bot(G)); G.players.forEach(p => { p.res = [5, 5, 5, 5, 5]; }); G.phase = 'main'; const p = G.cur;
  R.act(G, { t: 'end' }); assert.deepEqual([G.phase, G.cur], ['roll', (p + 1) % 4]);
});

/* ── the dice ── */
const throws = (even, seed, count, map = 'kolo') => { // the dice of whole games with their players
  const out = []; for (let g = 0; out.length < count; g++) { let G = R.newGame({ map, goal: 12, even, seed: seed + g * 101, players: seats(many(map)) }), n = 0; const own = []; while (G.phase !== 'over') { const bot = G.players[G.cur].bot, p = G.cur, e = R.act(G, R.bot(G)).find(x => x.t === 'dice'); if (e) own.push({ d: e.d, p, bot, even: !!G.bag }); if (++n % 40 === 0) G = JSON.parse(JSON.stringify(G)); } out.push(...own.map((t, i) => ({ ...t, i }))); } return out;
};
const odds = n => (6 - Math.abs(7 - n)) / 36;
for (const even of [false, true]) test(`${even ? 'even' : 'ordinary'} dice follow the odds of two dice, for every player alike`, () => {
  const all = throws(even, 7, 60000); assert.ok(all.every(t => t.even === even && t.d.length === 2 && t.d.every(x => Number.isInteger(x) && x >= 1 && x <= 6)));
  const near = (list, tell) => { for (let n = 2; n < 13; n++) { const share = list.filter(t => R.sum(t.d) === n).length / list.length, off = 4.5 * Math.sqrt(odds(n) * (1 - odds(n)) / list.length); assert.ok(Math.abs(share - odds(n)) < off, `${tell}: ${n} comes up ${share}`); } };
  near(all, 'everyone'); for (let p = 0; p < 4; p++) near(all.filter(t => t.p === p), 'player ' + p);
});
test('in an even game each of the 36 throws comes up once before the deck is shuffled', () => {
  const all = throws(true, 3, 4000); let deck = new Set();
  all.forEach(t => { if (t.i % 31 === 0) deck = new Set(); const k = t.d.join(); assert.ok(!deck.has(k), 'a throw came up twice'); deck.add(k); });
});
test('the deck of throws is a secret, and old games go on with ordinary dice', () => {
  const G = R.newGame({ map: 'kolo', goal: 10, even: true, seed: 5, players: seats(3) }); while (G.turn < 3) R.act(G, R.bot(G));
  assert.ok(G.bag.length > 5); assert.deepEqual(R.view(G, 0).bag, []); assert.equal(R.view(G, 0).rng, undefined);
  const old = game('kolo', 5, 3); assert.ok(!('bag' in old)); assert.ok(!('bag' in R.upgrade(old)));
});
