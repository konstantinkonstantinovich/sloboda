/* The rules are tested without a browser: src/rules.js does not depend on graphics. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const R = new Function(fs.readFileSync(path.join(__dirname, '../src/rules.js'), 'utf8') + ';return Rules')();
const maps = Object.keys(R.MAPS).filter(k => !R.MAPS[k].old);
const seats = n => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, color: i, bot: true }));
const game = (map, seed, n = 4) => R.newGame({ map, seed, goal: 10, players: seats(n) });

test('number of lands on each map', () => {
  assert.deepEqual(maps.map(m => [m, R.topo(m).tiles.length]), [['kolo', 19], ['pidkova', 18], ['skis', 17], ['velyka', 24]]);
});

for (const map of maps) test('even layout: ' + map, () => {
  const T = R.topo(map);
  for (let seed = 0; seed < 300; seed++) {
    const G = game(map, seed), count = {}, by = [[], [], [], [], []];
    G.tiles.forEach(t => { if (t.num) { count[t.num] = (count[t.num] || 0) + 1; by[t.land].push(R.pips(t.num)); } });
    for (const n of [4, 6, 8, 10]) assert.ok(count[n] <= 2, `number ${n} appears ${count[n]} times`);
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
    let G = game(maps[i % maps.length], i * 977 + 5, 2 + (Math.floor(i / maps.length) % 3)), steps = 0;
    while (G.phase !== 'over') {
      assert.ok(++steps < 20000, 'the game is stuck in a loop');
      R.act(G, R.bot(G));
      assert.ok(G.players.every(p => p.res.every(n => Number.isInteger(n) && n >= 0)));
      if (steps % 50 === 0) G = JSON.parse(JSON.stringify(G)); // the state must survive saving
    }
    assert.ok(R.score(G, G.winner) >= G.goal);
  }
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
  const U = R.upgrade(G);
  assert.equal(U.phase, 'raid');
  assert.ok(!U.deck.includes('mage') && U.players.every(p => p.guards === 0 && p.cards[0].k === 'guard'));
});
