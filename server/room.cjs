/* One room: four seats (six for a big party), a lobby and a game. The server owns the real state and sends each player only what they may see. */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { version } = require('../package.json');

const Rules = new Function(fs.readFileSync(path.join(__dirname, '../src/rules.js'), 'utf8') + ';return Rules')();

/* an error whose text is shown to the player */
class Fail extends Error { constructor(text, status) { super(text); this.status = status; } }

/* roughly how long clients spend showing an event, ms: computer players wait for it */
const SHOW = { dice: 2700, gain: 1700, seven: 800, raid: 4900, steal: 1000, buy: 600, play: 1000, take: 1000, bank: 800, trade: 1000, award: 1200, late: 900 };
const SHOW_BUILD = { road: 3300, hutir: 6000, town: 6600 };
const showTime = ev => ev.reduce((s, e) => s + (e.t === 'build' ? SHOW_BUILD[e.k] : SHOW[e.t] || 0), 450);

const GRACE = 4000;     // a page reload is not reported as a lost connection
const HISTORY = 160;    // events kept for players who come back
/* all in seconds of the game, see Room.second */
const TURN_TIMES = [0, 60, 90, 120];            // time for a turn, 0: no limit
const OFFER_TIME = 30;                          // time to answer an offer
const BETWEEN = 30;                             // time to build between the turns of a big party
const EXTRA = 15, EXTRA_MAX = 45;               // an offer prolongs the turn, up to this much in one turn
const OFFERS = { mine: 3, others: 1 };          // offers per turn: by the active player, by each of the others
const maps = Object.keys(Rules.MAPS).filter(k => !Rules.MAPS[k].old);
const NAMES = ['Мотря', 'Остап', 'Соломія', 'Панас', 'Ярина', 'Левко']; // computer players
const clean = (name, i) => String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 14) || 'Гравець ' + (i + 1);
const vec = v => Array.isArray(v) && v.length === 5 && v.every(n => Number.isInteger(n) && n >= 0 && n < 100);

class Room {
  constructor(code, { map, goal, time, even, pace = 1, second = 1000, onEmpty = () => {}, onChange = () => {} } = {}) {
    this.code = code; this.pace = pace; this.second = second; this.onEmpty = onEmpty; this.onChange = onChange; this.touched = Date.now();
    this.seats = [null, null, null, null]; this.owner = 0; this.G = null; this.seq = 0; this.history = [];
    this.offers = []; this.made = {}; this.turnKey = ''; this.clock = null; this.busy = 0; this.lastOffer = 0; // the table, see below
    this.timer = this.alarm = this.fade = null;
    this.map = 'kolo'; this.goal = 10; this.time = 90; this.even = true; this.setup({ map, goal, time, even });
  }
  setup({ map, goal, time, even }) {
    if (maps.includes(map) && map !== this.map) { // a big party has six seats
      const n = Rules.party(map)[1]; if (this.seats.slice(n).some(Boolean)) throw new Fail(`На цій землі лише ${n} місця: спершу звільніть решту`);
      this.map = map; this.seats = Array.from({ length: n }, (_, i) => this.seats[i] || null);
    }
    if ([8, 10, 12].includes(goal)) this.goal = goal; if (TURN_TIMES.includes(time)) this.time = time; if (typeof even === 'boolean') this.even = even;
  }

  /* ── saving ── connections are not saved: players reconnect by themselves; open offers are dropped, the clock goes on */
  toJSON() { const { code, map, goal, time, even, owner, touched, G, seq, history, made, turnKey } = this; return { code, map, goal, time, even, owner, touched, G, seq, history, made, turnKey, clock: this.clock && { rest: this.left(), extra: this.clock.extra, total: this.clock.total }, seats: this.seats.map(s => s && { name: s.name, token: s.token, bot: s.bot, auto: s.auto, player: s.player }) }; }
  static from(d, options) {
    const r = new Room(d.code, { ...options, map: d.map, goal: d.goal, even: d.even }); r.owner = d.owner; r.touched = d.touched; r.seq = d.seq; r.history = d.history; r.G = d.G && Rules.upgrade(d.G);
    if (Rules.MAPS[d.map]) r.map = d.map; r.seats = d.seats.map(s => s && { ...s, links: new Set(), away: null });
    r.time = d.time ?? 0; r.made = d.made || {}; r.turnKey = d.turnKey || ''; if (d.clock) r.clock = { ...d.clock, at: Infinity }; // stands still until somebody is back
    r.tend(); r.wake(4000); return r;
  }
  changed() { this.touched = Date.now(); this.onChange(this); }

  /* ── seats ── */
  join(name) {
    if (this.G) throw new Fail('Партія в цій кімнаті вже йде');
    const i = this.seats.indexOf(null); if (i < 0) throw new Fail('У кімнаті немає вільних місць');
    let nick = clean(name, i); for (let n = 2; this.seats.some(s => s?.name === nick); n++) nick = clean(name, i).slice(0, 12) + ' ' + n;
    this.seats[i] = { name: nick, token: crypto.randomBytes(16).toString('hex'), bot: false, auto: false, links: new Set(), away: null };
    this.lobby(); this.changed(); return { code: this.code, token: this.seats[i].token };
  }
  find(token) { return typeof token === 'string' ? this.seats.findIndex(s => s?.token === token) : -1; }
  online(s) { return !!s && (s.bot || s.links.size > 0 || !!s.away); }
  get host() { const ok = s => s && !s.bot && this.online(s); if (ok(this.seats[this.owner])) return this.owner; const i = this.seats.findIndex(ok); return i < 0 ? this.owner : i; }
  attach(i, send) {
    const s = this.seats[i]; clearTimeout(s.away); s.away = null; s.links.add(send); this.touched = Date.now();
    const back = s.auto || this.clock?.at === Infinity;
    if (s.auto) { s.auto = false; this.G.players[s.player].bot = false; this.tend(); }
    if (this.clock?.at === Infinity) { this.clock.at = Math.max(Date.now() + 2000 * this.pace, this.busy); this.arm(); }
    send(this.G ? this.game(i) : this.lobbyFor(i)); this.people(); if (back && this.G) this.showTable(); this.wake();
    return () => { s.links.delete(send); this.freeze(); if (!s.links.size && this.seats[i] === s) { clearTimeout(s.away); s.away = setTimeout(() => { s.away = null; this.people(); }, GRACE); s.away.unref?.(); } };
  }

  /* ── messages ── */
  send(i, m) { this.seats[i]?.links?.forEach(f => f(m)); }
  each(f) { this.seats.forEach((s, i) => { if (s?.links?.size) this.send(i, f(i, s)); }); }
  lobbyFor(i) { return { t: 'lobby', version, code: this.code, you: i, host: this.host, map: this.map, goal: this.goal, time: this.time, even: this.even, seats: this.seats.map(s => s && { name: s.name, bot: s.bot, online: this.online(s) }) }; }
  lobby() { this.each(i => this.lobbyFor(i)); }
  crowd() { return this.seats.filter(Boolean).map(s => ({ online: this.online(s), auto: s.auto, bot: s.bot || s.auto })); }
  people() { if (!this.G) return this.lobby(); this.each(() => ({ t: 'people', host: this.seats[this.host]?.player, crowd: this.crowd() })); }
  game(i) { const me = this.seats[i].player; return { t: 'game', version, code: this.code, seq: this.seq, me, host: this.seats[this.host]?.player, crowd: this.crowd(), table: this.table(me), history: this.history.map(e => Rules.eventFor(e, me)), G: Rules.view(this.G, me) }; }
  /* a short message for one player */
  note(player, text) { this.send(this.seats.findIndex(s => s && s.player === player), { t: 'note', text }); }

  /* ── the table: offers and the clock ──
     Everyone may offer a trade to the active player, and the active player to everyone. An offer lives for a while and is
     answered by { id, yes }. The clock belongs to one turn (or one step of the settling, or building between the turns) of a person; it stands still
     until clock.at, while the players are watching the moves, and for as long as nobody at all is connected. */
  left(now = Date.now()) { return this.clock ? Math.max(0, this.clock.rest - Math.max(0, now - this.clock.at)) : 0; }
  table(me) {
    const now = Date.now(), c = this.clock;
    return { limits: OFFERS, made: this.made, clock: c && { p: this.G.cur, left: this.left(now), hold: c.at === Infinity ? 0 : Math.max(0, c.at - now), total: c.total ?? this.time * this.second },
      offers: this.offers.filter(o => o.to === null || o.to === me || o.from === me).map(({ until, ...o }) => ({ ...o, left: Math.max(0, until - now) })) };
  }
  showTable() { this.arm(); this.each((i, s) => ({ t: 'table', table: this.table(s.player) })); }
  freeze() { if (this.clock && !this.seats.some(s => s?.links?.size)) { this.clock = { ...this.clock, rest: this.left(), at: Infinity }; this.arm(); } }
  has(p, res) { return res.every((n, k) => this.G.players[p].res[k] >= n); }
  /* after every move: a new turn gets a clock of its own, offers that no longer make sense disappear */
  tend(show = 0) {
    const G = this.G, now = Date.now(); this.busy = Math.max(now, this.busy) + show;
    if (!G || G.phase === 'over') { this.offers = []; this.clock = null; return this.arm(); }
    const between = G.phase === 'extra', key = G.turn + ':' + G.step + (between ? ':' + G.cur : ''); if (this.turnKey !== key) { this.turnKey = key; this.offers = []; this.made = {}; this.clock = null; }
    this.offers = this.offers.filter(o => { const ok = this.has(o.from, o.give); if (!ok) this.note(o.from, 'Пропозицію скасовано: вам уже бракує ресурсів'); return ok; });
    if (!this.time || G.players[G.cur].bot) this.clock = null;
    else if (!this.clock) { const total = (between ? BETWEEN : this.time) * this.second; this.clock = { rest: total, total, at: this.busy, extra: 0 }; }
    else if (show && this.clock.at !== Infinity) this.clock = { ...this.clock, rest: this.left(now), at: this.busy };
    this.arm(); this.freeze();
  }
  arm() {
    clearTimeout(this.alarm); clearTimeout(this.fade); const now = Date.now();
    if (this.clock && this.clock.at !== Infinity) { this.alarm = setTimeout(() => this.timeUp(), Math.min(1e9, Math.max(0, this.clock.at - now) + this.left(now) + 20)); this.alarm.unref?.(); }
    if (this.offers.length) { this.fade = setTimeout(() => this.expire(), Math.max(0, Math.min(...this.offers.map(o => o.until)) - now) + 20); this.fade.unref?.(); }
  }
  expire() { const now = Date.now(); this.offers = this.offers.filter(o => { if (o.until > now) return true; this.note(o.from, 'Час пропозиції вийшов'); return false; }); this.showTable(); }
  /* the turn is over: the game does what the rules demand, then ends the turn; it builds and buys nothing */
  timeUp() {
    if (!this.G || !this.clock) return; if (this.left() > 0) return this.arm(); const key = this.turnKey; this.report({ t: 'late', p: this.G.cur, between: this.G.phase === 'extra' });
    try { for (let n = 0; n < 30 && this.G.phase !== 'over' && this.turnKey === key; n++) this.act(this.G.phase === 'roll' ? { t: 'roll' } : ['main', 'extra'].includes(this.G.phase) ? { t: 'end' } : Rules.bot(this.G)); } catch (e) { console.error('Could not finish a turn:', e.message); if (this.clock) { this.clock = { rest: this.time * this.second, at: Date.now(), extra: 0 }; this.showTable(); } }
  }
  offer(p, { give, get }) {
    const G = this.G, mine = p === G.cur, limit = mine ? OFFERS.mine : OFFERS.others;
    if (G.phase !== 'main') throw new Fail('Обмін можливий, коли кубики вже кинуто');
    if (!vec(give) || !vec(get) || !Rules.sum(give) || !Rules.sum(get) || !this.has(p, give) || give.some((n, k) => n && get[k])) throw new Fail('Така угода неможлива');
    if ((this.made[p] || 0) >= limit) throw new Fail(mine ? `За хід можна зробити не більше ${limit} пропозицій` : 'За чужий хід можна зробити лише одну пропозицію');
    this.made[p] = (this.made[p] || 0) + 1; this.offers = this.offers.filter(o => o.from !== p);
    if (this.clock) { const now = Date.now(), add = Math.min(EXTRA * this.second, EXTRA_MAX * this.second - this.clock.extra); this.clock = { rest: this.left(now) + add, at: Math.max(now, this.clock.at), extra: this.clock.extra + add }; }
    const answers = {}, to = mine ? null : G.cur;
    if (mine) G.players.forEach((q, k) => { if (k !== p && q.bot) answers[k] = Rules.wouldAccept(G, k, give, get, p); });
    else if (G.players[to].bot) { if (Rules.wouldAccept(G, to, give, get, p)) this.act({ t: 'trade', with: p, give: get, get: give }); else { this.note(p, `${G.players[to].name} відмовляється від обміну`); this.showTable(); } return; }
    this.offers.push({ id: ++this.lastOffer, from: p, to, give, get, answers, until: Date.now() + OFFER_TIME * this.second }); this.showTable();
  }
  answer(p, { id, yes }) {
    const o = this.offers.find(x => x.id === id), G = this.G; if (!o || o.from === p || (o.to !== null && o.to !== p)) throw new Fail('Цієї пропозиції вже немає');
    if (yes && !this.has(p, o.get)) throw new Fail('Вам бракує ресурсів для цієї угоди');
    if (o.to === null) { o.answers[p] = !!yes; if (G.players.every((q, k) => k === o.from || o.answers[k] === false)) this.note(o.from, 'Усі відмовилися від обміну'); return this.showTable(); }
    if (!yes) { this.offers = this.offers.filter(x => x !== o); this.note(o.from, `${G.players[p].name} відмовляється від обміну`); return this.showTable(); }
    if (G.phase !== 'main') throw new Fail('Спершу проженіть печенігів');
    this.deal(o, { t: 'trade', with: o.from, give: o.get, get: o.give });
  }
  /* the offer leaves the table together with the trade, or stays if the trade fails */
  deal(o, a) { const all = this.offers; this.offers = all.filter(x => x !== o); try { this.act(a); } catch (e) { this.offers = all; throw e; } }

  /* ── the game ── */
  act(a) {
    const back = JSON.stringify(this.G); let ev;
    try { ev = Rules.act(this.G, a); } catch (e) { this.G = JSON.parse(back); throw e.constructor === Error ? new Fail(e.message) : new Fail('Така дія неможлива'); }
    this.seq++; this.history.push(...ev.filter(e => !['pay', 'turn', 'extra'].includes(e.t))); this.history.splice(0, Math.max(0, this.history.length - HISTORY)); this.changed();
    this.tend(showTime(ev) * this.pace); this.each((i, s) => ({ t: 'act', seq: this.seq, ev: ev.map(e => Rules.eventFor(e, s.player)), G: Rules.view(this.G, s.player), table: this.table(s.player) }));
    this.wake(showTime(ev)); return ev;
  }
  /* an event that is not a move */
  report(e) { this.seq++; this.history.push(e); this.busy = Math.max(Date.now(), this.busy) + showTime([e]) * this.pace; this.each((i, s) => ({ t: 'act', seq: this.seq, ev: [e], G: Rules.view(this.G, s.player), table: this.table(s.player) })); }
  /* the computer moves for its own seats and for players replaced while away */
  wake(delay = 700) {
    clearTimeout(this.timer); const G = this.G; if (!G || G.phase === 'over') return;
    const who = G.phase === 'discard' ? G.need.findIndex((n, i) => n > 0 && G.players[i].bot) : G.players[G.cur].bot ? G.cur : -1; if (who < 0) return;
    this.timer = setTimeout(() => { try { this.act(Rules.bot(this.G, who)); } catch (e) { console.error('Computer player failed:', e.message); if (['main', 'extra'].includes(this.G.phase)) this.act({ t: 'end' }); } }, delay * this.pace); this.timer.unref?.();
  }
  do(i, m) {
    const s = this.seats[i], host = i === this.host, boss = () => { if (!host) throw new Fail('Це може зробити лише господар кімнати'); }, before = () => { if (this.G) throw new Fail('Партія вже почалася'); }, during = () => { if (!this.G || this.G.phase === 'over') throw new Fail('Партія зараз не йде'); };
    switch (m.op) {
      case 'setup': boss(); before(); this.setup(m); this.lobby(); break;
      case 'bot': { boss(); before(); const q = this.seats[m.seat]; if (!Number.isInteger(m.seat) || m.seat < 0 || m.seat >= this.seats.length) throw new Fail('Такого місця немає');
        if (m.on) { if (q) throw new Fail('Це місце вже зайняте'); const free = NAMES.find(n => !this.seats.some(x => x?.name === n)); this.seats[m.seat] = { name: free, bot: true, auto: false, links: new Set() }; }
        else if (q && m.seat !== i) { q.links.forEach(f => f({ t: 'closed', why: 'Господар звільнив ваше місце' })); this.seats[m.seat] = null; }
        this.lobby(); break; }
      case 'start': { boss(); before(); const list = this.seats.filter(Boolean), [least] = Rules.party(this.map); if (list.length < least) throw new Fail(least > 2 ? 'Велика партія починається від п’яти гравців' : 'Потрібно щонайменше два гравці');
        this.G = Rules.newGame({ map: this.map, goal: this.goal, even: this.even, seed: crypto.randomInt(2 ** 31), players: this.seats.flatMap((q, c) => (q ? [{ name: q.name, color: c, bot: q.bot }] : [])) });
        this.G.look = crypto.randomInt(2 ** 31); // scenery seed: the real one would give the dice away
        list.forEach((q, n) => { q.player = n; }); this.seq = 0; this.history = []; this.turnKey = ''; this.busy = 0; this.tend(2500 * this.pace); this.each(n => this.game(n)); this.wake(2500); break; }
      case 'act': { during(); const a = m.action; if (!a || typeof a !== 'object') throw new Fail('Така дія неможлива');
        if (a.t === 'discard') { if (a.p !== s.player) throw new Fail('Це не ваші ресурси'); } else if (this.G.cur !== s.player) throw new Fail('Зараз не ваш хід');
        if (a.t === 'trade') { const o = this.offers.find(x => x.from === s.player && x.to === null && x.answers[a.with] === true && JSON.stringify([x.give, x.get]) === JSON.stringify([a.give, a.get])); if (!o) throw new Fail('Гравець ще не погодився на цю угоду'); this.deal(o, a); break; }
        this.act(a); break; }
      case 'offer': during(); this.offer(s.player, m); break;
      case 'answer': during(); this.answer(s.player, m); break;
      case 'cancel': if (this.G) { this.offers = this.offers.filter(o => o.from !== s.player); this.showTable(); } break;
      case 'ping': return; // is the seat still mine?
      case 'auto': { boss(); during(); const q = this.seats.find(x => x && x.player === m.player); if (!q || q.bot || this.online(q)) throw new Fail('Цей гравець на зв’язку'); q.auto = true; this.G.players[q.player].bot = true; this.tend(); this.people(); this.showTable(); this.wake(); break; }
      case 'again': boss(); if (this.G?.phase !== 'over') throw new Fail('Партія ще триває'); clearTimeout(this.timer); this.G = null; this.tend(); this.seats.forEach((q, n) => { if (q) q.auto = false; if (q && !q.bot && !this.online(q)) this.seats[n] = null; }); this.lobby(); break;
      case 'leave': before(); clearTimeout(s.away); this.seats[i] = null; this.lobby(); if (!this.seats.some(q => q && !q.bot)) this.onEmpty(); break;
      default: throw new Fail('Невідома дія');
    }
    if (this.seats.some(q => q && !q.bot)) this.changed();
  }
  sleep() { [this.timer, this.alarm, this.fade, ...this.seats.map(s => s?.away)].forEach(t => clearTimeout(t)); }
  close(why) { this.sleep(); this.seats.forEach(s => { s?.links?.forEach(f => f({ t: 'closed', why })); }); }
}
module.exports = { Room, Fail, Rules };
