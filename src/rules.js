/* ───────────── Game rules: plain state and actions, no graphics ───────────── */
const Rules = (() => {
  const S = 4, R3 = Math.sqrt(3);
  // resources: 0 timber, 1 clay, 2 grain, 3 honey, 4 salt
  const RES = ['дерево', 'глина', 'зерно', 'мед', 'сіль'];
  const RES_GEN = ['дерева', 'глини', 'зерна', 'меду', 'солі'];  // several of
  const RES_ACC = ['дерево', 'глину', 'зерно', 'мед', 'сіль'];   // gives, takes one
  const LAND = ['forest', 'ravine', 'field', 'meadow', 'pans', 'barrow'];
  const LAND_UA = ['Праліс', 'Глинище', 'Лан', 'Пасіка', 'Солончак', 'Курган'];
  const COST = {
    road: [1, 1, 0, 0, 0],
    hutir: [1, 1, 1, 1, 0],
    town: [0, 1, 2, 0, 2],
    card: [0, 0, 1, 1, 1],
  };
  const LIMIT = { road: 15, hutir: 5, town: 4 };
  const CARDS = { // n: how many in the deck, more: how many the big map adds
    guard: { n: 12, more: 6, name: 'Дружинник', text: 'Прожени печенігів на іншу землю й забери один ресурс у сусіда. Троє дружинників дають звання «Захисник краю».' },
    toloka: { n: 3, more: 1, name: 'Толока', text: 'Громада допомагає: проклади два шляхи безкоштовно.' },
    wagon: { n: 3, more: 1, name: 'Чумацький віз', text: 'Візьми з комори два будь-які ресурси.' },
    carol: { n: 3, more: 1, name: 'Щедрування', text: 'Кожен суперник дарує тобі один випадковий ресурс.' },
    bard: { n: 3, more: 0, name: 'Пісня кобзаря', text: 'Таємна картка: 1 слава. Відкривається сама, коли вистачає для перемоги.' },
  };
  // map shapes: rows of hexes, odd rows are shifted half a hex to the right
  const MAPS = {
    kolo: { name: 'Коло', note: '19 земель, класичний розмір', rows: ['.###.', '####.', '#####', '####.', '.###.'] },
    pidkova: { name: 'Підкова', note: '18 земель довкола затоки', rows: ['.###.', '####.', '##.##', '##.#.', '##.##', '.....'] },
    skis: { name: 'Навскіс', note: '17 земель, острів по діагоналі', rows: ['###..', '####.', '.####', '.###.', '..###', '.....'] },
    velyka21: { old: true, name: 'Велика земля', note: '21 земля', rows: ['.####', '#####', '#####', '####.', '.###.'] },
    velyka: { name: 'Велика земля', note: '24 землі, просторо для чотирьох', rows: ['.####.', '#####.', '######', '#####.', '.####.'] },
    // big: a mode of its own for five or six players, with building between the turns
    step: { big: true, name: 'Широкий степ', note: '30 земель, два кургани', rows: ['..###.', '.####.', '.#####', '######', '.#####', '.####.', '..###.'] },
  };
  const party = map => (MAPS[map].big ? [5, 6] : [2, 4]); // fewest and most players
  const sum = a => a.reduce((x, y) => x + y, 0);
  const pips = n => (n ? 6 - Math.abs(7 - n) : 0);

  /* map topology: lands, crossings, borders and the coast for fairs */
  const cache = {};
  function topo(id) {
    if (cache[id]) return cache[id];
    const tiles = [];
    MAPS[id].rows.forEach((row, r) => [...row].forEach((c, k) => {
      if (c === '#') tiles.push({ q: k - (r - (r & 1)) / 2, r });
    }));
    tiles.forEach(t => { t.x = S * R3 * (t.q + t.r / 2); t.z = S * 1.5 * t.r; });
    const xs = tiles.map(t => t.x), zs = tiles.map(t => t.z);
    const ox = (Math.min(...xs) + Math.max(...xs)) / 2, oz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const verts = [], edges = [], vm = new Map(), em = new Map();
    tiles.forEach((t, i) => {
      t.id = i; t.x -= ox; t.z -= oz; t.v = []; t.e = [];
      for (let k = 0; k < 6; k++) {
        const a = (60 * k - 30) * Math.PI / 180, x = t.x + S * Math.cos(a), z = t.z + S * Math.sin(a);
        const key = Math.round(x * 20) + '|' + Math.round(z * 20);
        let v = vm.get(key);
        if (v === undefined) for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) { // guards against rounding
          const k2 = (Math.round(x * 20) + dx) + '|' + (Math.round(z * 20) + dz);
          if (v === undefined && vm.has(k2)) v = vm.get(k2);
        }
        if (v === undefined) { v = verts.length; verts.push({ id: v, x, z, t: [], adj: [], e: [] }); vm.set(key, v); }
        verts[v].t.push(i); t.v.push(v);
      }
      for (let k = 0; k < 6; k++) {
        const a = t.v[k], b = t.v[(k + 1) % 6], key = Math.min(a, b) + '|' + Math.max(a, b);
        let e = em.get(key);
        if (e === undefined) {
          e = edges.length; em.set(key, e);
          const A = verts[a], B = verts[b];
          edges.push({ id: e, a, b, x: (A.x + B.x) / 2, z: (A.z + B.z) / 2, t: [] });
          A.adj.push(b); B.adj.push(a); A.e.push(e); B.e.push(e);
        }
        edges[e].t.push(i); t.e.push(e);
      }
    });
    tiles.forEach(t => { t.n = [...new Set(t.e.flatMap(e => edges[e].t))].filter(i => i !== t.id); });
    // borders facing the water, in walking order
    const coast = edges.filter(e => e.t.length === 1);
    coast.forEach(e => {
      const t = tiles[e.t[0]], l = Math.hypot(e.x - t.x, e.z - t.z);
      e.nx = (e.x - t.x) / l; e.nz = (e.z - t.z) / l;
      e.free = Math.min(...tiles.filter(o => o !== t).map(o => Math.hypot(o.x - e.x - e.nx * 4.2, o.z - e.z - e.nz * 4.2)));
    });
    const loop = []; let cur = coast[0], at = cur.b;
    const left = new Set(coast);
    while (cur) { loop.push(cur); left.delete(cur); const nx = [...left].find(e => e.a === at || e.b === at); if (nx) at = nx.a === at ? nx.b : nx.a; cur = nx; }
    return cache[id] = { id, ox, oz, tiles, verts, edges, coast: loop };
  }

  /* randomness lives in the state, so a saved game resumes fairly */
  function rnd(G) {
    let t = (G.rng = (G.rng + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const pick = (G, a) => a[Math.floor(rnd(G) * a.length)];
  function shuffle(G, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(G) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  /* How unfair a layout is (0 = even): hot or identical numbers side by side, a number repeated within one resource,
     a resource with too low or too high odds, a crossing far stronger than the rest */
  function unfair(T, lands, num) {
    let bad = 0; const by = [[], [], [], [], []];
    T.tiles.forEach(t => {
      const n = num[t.id]; if (!n) return; by[lands[t.id]].push(n);
      t.n.forEach(o => {
        if (o < t.id || !num[o]) return;
        if (pips(n) === 5 && pips(num[o]) === 5) bad += 10;
        if (n === num[o]) bad += 8;
        if (pips(n) === 1 && pips(num[o]) === 1) bad += 4;
      });
    });
    const all = by.flat(), mean = all.reduce((s, n) => s + pips(n), 0) / all.length;
    by.forEach(l => {
      bad += 6 * (l.length - new Set(l).size);
      bad += 10 * Math.max(0, Math.abs(l.reduce((s, n) => s + pips(n), 0) / l.length - mean) - 0.4);
    });
    T.verts.forEach(v => { bad += 3 * Math.max(0, v.t.reduce((s, t) => s + pips(num[t]), 0) - 12); });
    return bad;
  }

  /* games saved before the raider existed still open */
  function upgrade(G) {
    if ('whirl' in G) {
      const card = k => (k === 'mage' ? 'guard' : k);
      G.raider = G.whirl; G.guard = G.winds; delete G.whirl; delete G.winds;
      if (G.phase === 'whirl') G.phase = 'raid';
      G.deck = G.deck.map(card); G.players.forEach(p => { p.guards = p.mages; delete p.mages; p.cards.forEach(c => { c.k = card(c.k); }); });
    }
    G.tiles.forEach(t => { delete t.rich; }); // a land freed from the raider used to give one more
    return G;
  }

  /* Two dice. Normally each is thrown on its own. An even game has a bag: all 36 possible throws are shuffled like a deck of cards
     and each comes up once. The last five are never seen, the bag is filled anew before them, so nobody can count what is left */
  function toss(G) {
    if (!G.bag) return [1 + Math.floor(rnd(G) * 6), 1 + Math.floor(rnd(G) * 6)];
    if (G.bag.length <= 5) G.bag = shuffle(G, Array.from({ length: 36 }, (_, i) => i));
    const k = G.bag.pop(); return [1 + Math.floor(k / 6), 1 + k % 6];
  }

  function newGame({ map = 'kolo', goal = 10, even = false, players, seed = (Math.random() * 2 ** 31) | 0 }) {
    const T = topo(map), N = T.tiles.length, big = !!MAPS[map].big;
    const G = { v: 1, map, goal, seed, rng: seed, players: players.map(p => ({ name: p.name, color: p.color, bot: !!p.bot, res: [0, 0, 0, 0, 0], cards: [], guards: 0, road: 0 })) };
    const lands = big ? [5, 5] : [5], M = N - lands.length, w = [0, 2, 3, 1, 4]; // one barrow, on the big map two; the rest split evenly
    for (let i = 0; lands.length < N; i++) lands.push(w[i % 5]);
    /* Every number appears twice. On smaller maps one of each rare number goes (2, 12, 3, 11);
       on larger maps only 5, 9 and 3 are added a third time, so there are always two tens, sixes and eights.
       The big map needs 28 numbers: everything but 2 and 12 appears three times. */
    const nums = [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].flatMap(n => (big && n > 2 && n < 12 ? [n, n, n] : [n, n]));
    for (const n of [2, 12, 3, 11]) if (nums.length > M) nums.splice(nums.indexOf(n), 1);
    for (const n of [5, 9, 3]) if (nums.length < M) nums.push(n);
    // neighbouring lands mostly differ
    for (let tries = 0; tries < 800; tries++) {
      shuffle(G, lands);
      if (T.tiles.every(t => t.n.filter(o => lands[o] === lands[t.id]).length <= (tries > 200 ? 2 : 1) && !(lands[t.id] === 5 && t.n.some(o => lands[o] === 5)))) break;
    }
    const slots = T.tiles.map(t => t.id).filter(i => lands[i] !== 5), num = Array(N).fill(0);
    shuffle(G, nums); slots.forEach((id, k) => { num[id] = nums[k]; });
    let bad = unfair(T, lands, num); // swap numbers until the layout is even
    for (let k = 0; bad > 0 && k < (big ? 20000 : 6000); k++) {
      const a = pick(G, slots), b = pick(G, slots);
      if (num[a] === num[b]) continue;
      [num[a], num[b]] = [num[b], num[a]];
      const now = unfair(T, lands, num);
      if (now <= bad) bad = now; else [num[a], num[b]] = [num[b], num[a]];
    }
    G.tiles = T.tiles.map((t, i) => ({ land: lands[i], num: num[i] }));
    G.raider = G.tiles.findIndex(t => t.land === 5);
    // fairs: spread evenly along the coast, sharing no crossings
    const kinds = shuffle(G, [0, 1, 2, 3, 4, -1, -1, -1].concat(big ? [3, -1, -1] : N > 20 ? [-1] : []));
    const open = T.coast.map((e, i) => ({ e, i })).filter(o => o.e.free > 5.2), L = open.length, off = Math.floor(rnd(G) * L);
    G.fairs = []; const used = new Set();
    kinds.forEach((k, i) => {
      for (let s = 0; s < L; s++) {
        const { e } = open[(off + Math.floor(i * L / kinds.length) + s) % L];
        if (used.has(e.a) || used.has(e.b)) continue;
        used.add(e.a); used.add(e.b); G.fairs.push({ e: e.id, k }); break;
      }
    });
    G.owner = {};            // crossing → {p, town}
    G.roads = {};            // border → player
    G.deck = shuffle(G, Object.entries(CARDS).flatMap(([k, c]) => Array(c.n + (big ? c.more : 0)).fill(k)));
    G.cur = 0; G.turn = 0; G.step = 0; G.phase = 'setupH'; G.free = 0; G.played = false;
    G.dice = null; G.long = -1; G.guard = -1; G.need = null; G.back = null; G.victims = null; G.winner = -1; G.last = -1;
    G.stats = { rolls: Array(13).fill(0) };
    if (even) G.bag = [];    // filled at the first throw
    if (big) { G.line = []; G.whose = 0; } // who may still build between the turns, and whose turn has just ended
    return G;
  }

  /* ── queries ── */
  const count = (G, p, town) => Object.values(G.owner).filter(o => o.p === p && o.town === town).length;
  const roadsOf = (G, p) => Object.values(G.roads).filter(o => o === p).length;
  const can = (G, p, k) => COST[k].every((c, i) => G.players[p].res[i] >= c);
  const actor = G => (G.phase === 'discard' ? G.need.findIndex(n => n > 0) : G.cur);
  function score(G, p, open) {
    return count(G, p, false) + 2 * count(G, p, true) + (G.long === p ? 2 : 0) + (G.guard === p ? 2 : 0) +
      (open ? 0 : G.players[p].cards.filter(c => c.k === 'bard').length);
  }
  function rates(G, p) {
    const r = [4, 4, 4, 4, 4], T = topo(G.map);
    G.fairs.forEach(f => {
      const e = T.edges[f.e];
      if (G.owner[e.a]?.p !== p && G.owner[e.b]?.p !== p) return;
      if (f.k < 0) r.forEach((x, i) => { r[i] = Math.min(x, 3); }); else r[f.k] = 2;
    });
    return r;
  }
  const freeSpot = (G, T, v) => !G.owner[v] && T.verts[v].adj.every(a => !G.owner[a]);
  function spots(G, p, kind) {
    const T = topo(G.map);
    if (kind === 'hutir') {
      if (count(G, p, false) >= LIMIT.hutir) return [];
      const setup = G.phase === 'setupH';
      return T.verts.filter(v => freeSpot(G, T, v.id) && (setup || v.e.some(e => G.roads[e] === p))).map(v => v.id);
    }
    if (kind === 'town') return count(G, p, true) >= LIMIT.town ? [] : Object.keys(G.owner).map(Number).filter(v => G.owner[v].p === p && !G.owner[v].town);
    if (kind === 'road') {
      if (roadsOf(G, p) >= LIMIT.road) return [];
      if (G.phase === 'setupR') return T.verts[G.last].e.filter(e => G.roads[e] === undefined);
      return T.edges.filter(e => G.roads[e.id] === undefined && [e.a, e.b].some(v => {
        const o = G.owner[v];
        if (o) return o.p === p;
        return T.verts[v].e.some(x => G.roads[x] === p);
      })).map(e => e.id);
    }
    if (kind === 'raid') return T.tiles.map(t => t.id).filter(i => i !== G.raider);
    return [];
  }
  /* whether a player can pay for anything at all and has where to put it */
  const able = (G, p) => ['town', 'hutir', 'road'].some(k => can(G, p, k) && spots(G, p, k).length) || (can(G, p, 'card') && G.deck.length > 0);
  function longest(G, p) {
    const T = topo(G.map), used = new Set(); let best = 0;
    const walk = (v, len) => {
      best = Math.max(best, len);
      if (len && G.owner[v] && G.owner[v].p !== p) return;
      for (const e of T.verts[v].e) if (G.roads[e] === p && !used.has(e)) {
        used.add(e); walk(T.edges[e].a === v ? T.edges[e].b : T.edges[e].a, len + 1); used.delete(e);
      }
    };
    new Set(T.edges.filter(e => G.roads[e.id] === p).flatMap(e => [e.a, e.b])).forEach(v => walk(v, 0));
    return best;
  }

  /* ── actions ── returns a list of events for the animations and the log */
  function act(G, a) {
    const ev = [], T = topo(G.map), p = G.cur, P = G.players[p];
    const no = why => { throw new Error(why); };
    // actions may come over the network, so malformed values are rejected before anything changes
    const vec = v => Array.isArray(v) && v.length === 5 && v.every(n => Number.isInteger(n) && n >= 0);
    const need = (...ph) => ph.includes(G.phase) || no('Зараз цього зробити не можна');
    const pay = k => { can(G, p, k) || no('Бракує ресурсів'); COST[k].forEach((c, i) => { P.res[i] -= c; }); ev.push({ t: 'pay', p, res: COST[k].slice() }); };
    const awards = () => {
      G.players.forEach((q, i) => { q.road = longest(G, i); });
      const top = Math.max(...G.players.map(q => q.road)), lead = G.players.map((q, i) => i).filter(i => G.players[i].road === top);
      let L = G.long;
      if (top < 5) L = -1; else if (!(L >= 0 && G.players[L].road === top)) L = lead.length === 1 ? lead[0] : -1;
      if (L !== G.long) { G.long = L; ev.push({ t: 'award', k: 'long', p: L }); }
    };
    const produce = n => {
      const list = [], hit = [];
      T.tiles.forEach(t => {
        const g = G.tiles[t.id];
        if (g.num !== n) return;
        if (G.raider === t.id) { hit.push({ tile: t.id, blocked: true }); return; }
        const mine = t.v.filter(v => G.owner[v]);
        hit.push({ tile: t.id });
        mine.forEach(v => { const o = G.owner[v], c = o.town ? 2 : 1; G.players[o.p].res[g.land] += c; list.push({ p: o.p, tile: t.id, v, r: g.land, n: c }); });
      });
      ev.push({ t: 'gain', hit, list });
    };
    const steal = q => {
      const Q = G.players[q], bag = Q.res.flatMap((n, i) => Array(n).fill(i));
      if (bag.length) { const r = pick(G, bag); Q.res[r]--; P.res[r]++; ev.push({ t: 'steal', from: q, to: p, r }); }
    };
    /* On the big map everybody waits long for their turn, so between the turns the others may build and buy cards, one after another
       from the left of the player who has finished. There is no trade, no bank and no playing cards then, and nobody wins before
       their own turn. Those who cannot afford anything are not asked, and neither is a computer that has no plans */
    const rest = () => {
      while (G.line?.length) { const q = G.line.shift(); if (able(G, q) && !(G.players[q].bot && extra(G, q).t === 'end')) { G.cur = q; G.phase = 'extra'; ev.push({ t: 'extra', p: q }); return; } }
      G.cur = ((G.line ? G.whose : p) + 1) % G.players.length; G.turn++; G.phase = 'roll'; ev.push({ t: 'turn', p: G.cur });
    };
    const done = () => { if (G.phase === 'extra' && !able(G, p)) rest(); };
    const calm = () => { G.phase = G.back || 'main'; G.back = null; G.victims = null; };

    switch (a.t) {
      case 'hutir': {
        need('setupH', 'main', 'extra'); spots(G, p, 'hutir').includes(a.v) || no('Тут хутір не поставити');
        if (G.phase !== 'setupH') pay('hutir');
        G.owner[a.v] = { p, town: false }; ev.push({ t: 'build', k: 'hutir', p, at: a.v });
        if (G.phase === 'setupH') {
          G.last = a.v; G.phase = 'setupR';
          if (G.step >= G.players.length) {
            const list = T.verts[a.v].t.filter(t => G.tiles[t].land < 5).map(t => ({ p, tile: t, v: a.v, r: G.tiles[t].land, n: 1 }));
            list.forEach(o => { P.res[o.r]++; }); ev.push({ t: 'gain', hit: [], list });
          }
        } else { awards(); done(); }
        break;
      }
      case 'road': {
        need('setupR', 'main', 'extra'); spots(G, p, 'road').includes(a.e) || no('Тут шлях не прокласти');
        const setup = G.phase === 'setupR';
        if (!setup) { if (G.free > 0) G.free--; else pay('road'); }
        G.roads[a.e] = p; ev.push({ t: 'build', k: 'road', p, at: a.e }); awards();
        if (G.free > 0 && !spots(G, p, 'road').length) G.free = 0;
        if (setup) {
          const n = G.players.length; G.step++;
          if (G.step >= 2 * n) { G.cur = 0; G.phase = 'roll'; G.turn = 1; }
          else { G.cur = G.step < n ? G.step : 2 * n - 1 - G.step; G.phase = 'setupH'; }
          ev.push({ t: 'turn', p: G.cur });
        } else done();
        break;
      }
      case 'town':
        need('main', 'extra'); spots(G, p, 'town').includes(a.v) || no('Містечко постає лише з власного хутора');
        pay('town'); G.owner[a.v] = { p, town: true }; ev.push({ t: 'build', k: 'town', p, at: a.v }); done();
        break;
      case 'roll': {
        need('roll');
        const d = toss(G), n = d[0] + d[1];
        G.dice = d; G.stats.rolls[n]++; ev.push({ t: 'dice', p, d });
        if (n === 7) {
          // only the one who rolled pays, and moving the raider never makes anyone discard
          G.need = G.players.map((q, i) => (i === p && sum(q.res) > 7 ? Math.floor(sum(q.res) / 2) : 0));
          G.back = 'main'; G.phase = G.need.some(x => x) ? 'discard' : 'raid'; ev.push({ t: 'seven', p });
        } else { G.phase = 'main'; produce(n); }
        break;
      }
      case 'discard': {
        need('discard'); const q = a.p, Q = G.players[q];
        (Number.isInteger(q) && vec(a.res) && G.need[q] > 0 && sum(a.res) === G.need[q] && a.res.every((n, i) => n >= 0 && n <= Q.res[i])) || no('Невірна кількість');
        a.res.forEach((n, i) => { Q.res[i] -= n; }); G.need[q] = 0; ev.push({ t: 'discard', p: q, n: sum(a.res) });
        if (!G.need.some(x => x)) G.phase = 'raid';
        break;
      }
      case 'raid': {
        need('raid'); (Number.isInteger(a.tile) && a.tile !== G.raider && T.tiles[a.tile]) || no('Печеніг має піти на іншу землю');
        const from = G.raider; G.raider = a.tile;
        ev.push({ t: 'raid', p, from, to: a.tile });
        const vic = [...new Set(T.tiles[a.tile].v.map(v => G.owner[v]?.p))].filter(q => q !== undefined && q !== p && sum(G.players[q].res) > 0);
        if (vic.length > 1) { G.phase = 'steal'; G.victims = vic; } else { if (vic.length) steal(vic[0]); calm(); }
        break;
      }
      case 'steal': need('steal'); G.victims.includes(a.p) || no('Оберіть сусіда цієї землі'); steal(a.p); calm(); break;
      case 'buy': {
        need('main', 'extra'); G.deck.length || no('Картки скінчилися'); pay('card');
        const k = G.deck.pop(); P.cards.push({ k, turn: G.turn }); ev.push({ t: 'buy', p, k }); done();
        break;
      }
      case 'play': {
        need('main', ...(a.k === 'guard' ? ['roll'] : []));
        G.played && no('За хід можна зіграти лише одну картку');
        const i = P.cards.findIndex(c => c.k === a.k && c.turn < G.turn); (i >= 0 && a.k !== 'bard') || no('Цю картку ще не можна зіграти');
        if (a.k === 'toloka' && !spots(G, p, 'road').length) no('Немає де прокладати шлях');
        if (a.k === 'wagon' && !(vec(a.res) && sum(a.res) === 2)) no('Оберіть два ресурси');
        P.cards.splice(i, 1); G.played = true; ev.push({ t: 'play', p, k: a.k });
        if (a.k === 'guard') {
          P.guards++; G.back = G.phase; G.phase = 'raid';
          const h = G.guard;
          if (P.guards >= 3 && h !== p && (h < 0 || P.guards > G.players[h].guards)) { G.guard = p; ev.push({ t: 'award', k: 'guard', p }); }
        }
        if (a.k === 'toloka') G.free = Math.min(2, LIMIT.road - roadsOf(G, p));
        if (a.k === 'wagon') { a.res.forEach((n, j) => { P.res[j] += n; }); ev.push({ t: 'take', p, res: a.res }); }
        if (a.k === 'carol') G.players.forEach((q, j) => { if (j !== p) steal(j); });
        break;
      }
      case 'bank': {
        need('main'); [a.give, a.get].every(i => Number.isInteger(i) && RES[i]) || no('Такого ресурсу немає'); const r = rates(G, p)[a.give];
        (a.give !== a.get && P.res[a.give] >= r) || no('Для обміну треба ' + r + ' ' + RES_GEN[a.give]);
        P.res[a.give] -= r; P.res[a.get]++; ev.push({ t: 'bank', p, give: a.give, get: a.get, r });
        break;
      }
      case 'trade': {
        need('main'); const Q = G.players[a.with];
        (Number.isInteger(a.with) && a.with !== p && Q && vec(a.give) && vec(a.get) && sum(a.give) && sum(a.get) && a.give.every((n, i) => n >= 0 && P.res[i] >= n) && a.get.every((n, i) => n >= 0 && Q.res[i] >= n) && a.give.every((n, i) => !(n && a.get[i]))) || no('Така угода неможлива');
        a.give.forEach((n, i) => { P.res[i] -= n; Q.res[i] += n; }); a.get.forEach((n, i) => { P.res[i] += n; Q.res[i] -= n; });
        ev.push({ t: 'trade', p, with: a.with, give: a.give, get: a.get });
        break;
      }
      case 'end':
        need('main', 'extra');
        if (G.phase === 'main') { G.free = 0; G.played = false; G.dice = null; if (G.line) { G.whose = p; G.line = G.players.map((q, i) => (p + 1 + i) % G.players.length).slice(0, -1); } }
        rest(); break;
      default: no('Невідома дія');
    }
    if (G.turn && G.winner < 0 && score(G, G.cur) >= G.goal && ['main', 'roll'].includes(G.phase)) { G.winner = G.cur; G.phase = 'over'; ev.push({ t: 'win', p: G.cur }); }
    return ev;
  }

  /* ── computer player ── */
  function income(G, p) {
    const T = topo(G.map), r = [0, 0, 0, 0, 0];
    Object.entries(G.owner).forEach(([v, o]) => { if (o.p === p) T.verts[v].t.forEach(t => { const g = G.tiles[t]; if (g.land < 5) r[g.land] += pips(g.num) * (o.town ? 2 : 1); }); });
    return r;
  }
  function vval(G, v, p) {
    const T = topo(G.map), inc = income(G, p), seen = new Set(); let s = 0;
    T.verts[v].t.forEach(t => { const g = G.tiles[t]; if (g.land > 4) return; s += pips(g.num) * [1.05, 1.05, 1.1, 0.95, 1][g.land]; if (!inc[g.land] && !seen.has(g.land)) { s += 1.6; seen.add(g.land); } });
    G.fairs.forEach(f => { const e = T.edges[f.e]; if (e.a === v || e.b === v) s += f.k < 0 ? 1 : 0.6 + 0.12 * inc[f.k]; });
    return s;
  }
  const best = (list, f) => list.reduce((b, x) => { const s = f(x); return s > b[1] ? [x, s] : b; }, [undefined, -Infinity])[0];
  function roadVal(G, e, p) { // value of the crossings this road leads to
    const T = topo(G.map), E = T.edges[e]; let s = 0;
    [E.a, E.b].forEach(v => {
      if (G.owner[v] && G.owner[v].p !== p) return;
      if (freeSpot(G, T, v)) s = Math.max(s, vval(G, v, p) + 4);
      T.verts[v].adj.forEach(w => { if (w !== E.a && w !== E.b && freeSpot(G, T, w)) s = Math.max(s, vval(G, w, p)); });
    });
    return s;
  }
  function target(G, p) {
    if (spots(G, p, 'hutir').length) return 'hutir';
    if (spots(G, p, 'town').length && (count(G, p, false) >= 2 || income(G, p)[4] > 0 || roadsOf(G, p) > 9)) return 'town';
    if (count(G, p, false) < 5 && spots(G, p, 'road').some(e => roadVal(G, e, p) > 3)) return 'road';
    return spots(G, p, 'town').length ? 'town' : 'card';
  }
  /* building between the turns: the same plans as in the main part, but only with what is in hand */
  function extra(G, p) {
    const P = G.players[p], tw = spots(G, p, 'town'), hs = spots(G, p, 'hutir'), rs = spots(G, p, 'road'), goal = target(G, p);
    if (tw.length && can(G, p, 'town')) return { t: 'town', v: best(tw, v => vval(G, v, p)) };
    if (hs.length && can(G, p, 'hutir')) return { t: 'hutir', v: best(hs, v => vval(G, v, p)) };
    if (goal === 'road' && rs.length && can(G, p, 'road')) { const e = best(rs, x => roadVal(G, x, p)); if (roadVal(G, e, p) > 3) return { t: 'road', e }; }
    if (can(G, p, 'card') && G.deck.length && (goal === 'card' || sum(P.res) > 7)) return { t: 'buy' };
    return { t: 'end' };
  }
  function bot(G, p = actor(G)) {
    const P = G.players[p], T = topo(G.map);
    if (G.phase === 'discard') {
      const have = P.res.slice(), out = [0, 0, 0, 0, 0], keep = COST[target(G, p)];
      for (let n = G.need[p]; n > 0; n--) { const i = best([0, 1, 2, 3, 4].filter(i => have[i] > 0), i => have[i] - 1.5 * keep[i]); have[i]--; out[i]++; }
      return { t: 'discard', p, res: out };
    }
    if (G.phase === 'setupH') return { t: 'hutir', v: best(spots(G, p, 'hutir'), v => vval(G, v, p) + 0.01 * (v % 7)) };
    if (G.phase === 'setupR') return { t: 'road', e: best(spots(G, p, 'road'), e => roadVal(G, e, p)) };
    if (G.phase === 'raid') return { t: 'raid', tile: best(spots(G, p, 'raid'), i => {
      let s = 0; T.tiles[i].v.forEach(v => { const o = G.owner[v]; if (!o) return; const w = pips(G.tiles[i].num) * (o.town ? 2 : 1); s += o.p === p ? -2.2 * w : w * (0.6 + 0.12 * score(G, o.p, true)) + (sum(G.players[o.p].res) ? 0.5 : 0); }); return s - (G.tiles[i].land > 4 ? 1 : 0);
    }) };
    if (G.phase === 'steal') return { t: 'steal', p: best(G.victims, q => score(G, q, true) + 0.2 * sum(G.players[q].res)) };
    if (G.phase === 'extra') return extra(G, p);
    const ready = k => !G.played && P.cards.some(c => c.k === k && c.turn < G.turn);
    const hurt = T.tiles[G.raider].v.some(v => G.owner[v]?.p === p);
    if (G.phase === 'roll') return ready('guard') && hurt ? { t: 'play', k: 'guard' } : { t: 'roll' };
    // main part of the turn
    if (G.free > 0) return { t: 'road', e: best(spots(G, p, 'road'), e => roadVal(G, e, p)) };
    const tw = spots(G, p, 'town'), hs = spots(G, p, 'hutir'), rs = spots(G, p, 'road');
    if (tw.length && can(G, p, 'town')) return { t: 'town', v: best(tw, v => vval(G, v, p)) };
    if (hs.length && can(G, p, 'hutir')) return { t: 'hutir', v: best(hs, v => vval(G, v, p)) };
    if (ready('guard') && (hurt || P.guards >= 1 || score(G, p) >= G.goal - 4)) return { t: 'play', k: 'guard' };
    if (ready('toloka') && rs.length) return { t: 'play', k: 'toloka' };
    if (ready('carol')) return { t: 'play', k: 'carol' };
    const goal = target(G, p), miss = COST[goal].map((c, i) => Math.max(0, c - P.res[i]));
    if (ready('wagon') && sum(miss) > 0) { const r = [0, 0, 0, 0, 0]; let n = 2; miss.forEach((m, i) => { while (m-- > 0 && n) { r[i]++; n--; } }); while (n--) r[4]++; return { t: 'play', k: 'wagon', res: r }; }
    const rt = rates(G, p), lack = miss.findIndex(m => m > 0);
    if (lack >= 0) { const gv = [0, 1, 2, 3, 4].find(i => P.res[i] - COST[goal][i] >= rt[i]); if (gv !== undefined) return { t: 'bank', give: gv, get: lack }; }
    if (rs.length && can(G, p, 'road')) {
      const e = best(rs, x => roadVal(G, x, p)), race = G.long !== p && P.road >= 4 && roadsOf(G, p) < 14;
      if (goal === 'road' && roadVal(G, e, p) > 3) return { t: 'road', e };
      if (race && (goal !== 'hutir' || sum(P.res) > 6)) return { t: 'road', e };
    }
    if (can(G, p, 'card') && G.deck.length && (goal === 'card' || (goal === 'town' ? P.res[2] > 2 || sum(P.res) > 6 : sum(P.res) > 5))) return { t: 'buy' };
    return { t: 'end' };
  }
  /* whether the computer accepts: give is what it receives, get is what it hands over */
  function wouldAccept(G, q, give, get, from = G.cur) {
    const Q = G.players[q]; if (!get.every((n, i) => Q.res[i] >= n)) return false;
    if (score(G, from, true) >= G.goal - 2) return false; // nobody helps a player about to win
    const c = COST[target(G, q)], w = i => (Q.res[i] < c[i] ? 2.2 : 1) + (income(G, q)[i] ? 0 : 0.5);
    const loss = i => (Q.res[i] - get[i] < c[i] ? 2.2 : 0.8);
    return give.reduce((s, n, i) => s + n * w(i), 0) > get.reduce((s, n, i) => s + n * loss(i), 0) + 0.15;
  }

  /* what player me may know: no random state, no deck order, only totals for the other hands */
  function view(G, me) {
    const V = JSON.parse(JSON.stringify(G)); delete V.rng; delete V.seed; V.deck = V.deck.map(() => null); if (V.bag) V.bag = [];
    if (G.phase !== 'over') V.players.forEach((p, i) => { if (i !== me) { p.res = [sum(p.res), 0, 0, 0, 0]; p.cards = p.cards.map(() => ({ k: null, turn: 0 })); } });
    return V;
  }
  function eventFor(e, me) {
    const { r, k, ...rest } = e;
    if (e.t === 'steal' && me !== e.from && me !== e.to) return { ...rest };
    if (e.t === 'buy' && me !== e.p) return { ...rest };
    return e;
  }
  return { S, upgrade, view, eventFor, RES, RES_GEN, RES_ACC, LAND, LAND_UA, COST, LIMIT, CARDS, MAPS, party, able, topo, newGame, act, bot, actor, score, rates, spots, can, count, roadsOf, longest, pips, sum, wouldAccept };
})();
