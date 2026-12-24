/* One room: four seats, a lobby and a game. The server owns the real state and sends each player only what they may see. */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const Rules = new Function(fs.readFileSync(path.join(__dirname, '../src/rules.js'), 'utf8') + ';return Rules')();

/* an error whose text is shown to the player */
class Fail extends Error { constructor(text, status) { super(text); this.status = status; } }

/* roughly how long clients spend showing an event, ms: computer players wait for it */
const SHOW = { dice: 2700, gain: 1700, seven: 800, raid: 4200, steal: 1000, buy: 600, play: 1000, take: 1000, bank: 800, trade: 1000, award: 1200 };
const SHOW_BUILD = { road: 3800, hutir: 5600, town: 6200 };
const showTime = ev => ev.reduce((s, e) => s + (e.t === 'build' ? SHOW_BUILD[e.k] : SHOW[e.t] || 0), 450);

const GRACE = 4000;     // a page reload is not reported as a lost connection
const HISTORY = 160;    // events kept for players who come back
const maps = Object.keys(Rules.MAPS).filter(k => !Rules.MAPS[k].old);
const clean = (name, i) => String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 14) || 'Гравець ' + (i + 1);
const vec = v => Array.isArray(v) && v.length === 5 && v.every(n => Number.isInteger(n) && n >= 0 && n < 100);

class Room {
  constructor(code, { map, goal, pace = 1, onEmpty = () => {}, onChange = () => {} } = {}) {
    this.code = code; this.pace = pace; this.onEmpty = onEmpty; this.onChange = onChange; this.touched = Date.now();
    this.seats = [null, null, null, null]; this.owner = 0; this.G = null; this.seq = 0; this.history = []; this.offer = null; this.timer = null;
    this.map = 'kolo'; this.goal = 10; this.setup({ map, goal });
  }
  setup({ map, goal }) { if (maps.includes(map)) this.map = map; if ([8, 10, 12].includes(goal)) this.goal = goal; }

  /* ── saving ── connections and timers are not saved: players reconnect by themselves */
  toJSON() { const { code, map, goal, owner, touched, G, seq, history } = this; return { code, map, goal, owner, touched, G, seq, history, seats: this.seats.map(s => s && { name: s.name, token: s.token, bot: s.bot, auto: s.auto, player: s.player }) }; }
  static from(d, options) {
    const r = new Room(d.code, { ...options, map: d.map, goal: d.goal }); r.owner = d.owner; r.touched = d.touched; r.seq = d.seq; r.history = d.history; r.G = d.G && Rules.upgrade(d.G);
    if (Rules.MAPS[d.map]) r.map = d.map; r.seats = d.seats.map(s => s && { ...s, links: new Set(), away: null }); r.wake(4000); return r;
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
    if (s.auto) { s.auto = false; this.G.players[s.player].bot = false; }
    send(this.G ? this.game(i) : this.lobbyFor(i)); this.people(); this.wake();
    return () => { s.links.delete(send); if (!s.links.size && this.seats[i] === s) { clearTimeout(s.away); s.away = setTimeout(() => { s.away = null; this.people(); }, GRACE); s.away.unref?.(); } };
  }

  /* ── messages ── */
  send(i, m) { this.seats[i]?.links?.forEach(f => f(m)); }
  each(f) { this.seats.forEach((s, i) => { if (s?.links?.size) this.send(i, f(i, s)); }); }
  lobbyFor(i) { return { t: 'lobby', code: this.code, you: i, host: this.host, map: this.map, goal: this.goal, seats: this.seats.map(s => s && { name: s.name, bot: s.bot, online: this.online(s) }) }; }
  lobby() { this.each(i => this.lobbyFor(i)); }
  crowd() { return this.seats.filter(Boolean).map(s => ({ online: this.online(s), auto: s.auto, bot: s.bot || s.auto })); }
  people() { if (!this.G) return this.lobby(); this.each(() => ({ t: 'people', host: this.seats[this.host]?.player, crowd: this.crowd() })); }
  game(i) { const me = this.seats[i].player; return { t: 'game', code: this.code, seq: this.seq, me, host: this.seats[this.host]?.player, crowd: this.crowd(), offer: this.offer, history: this.history.map(e => Rules.eventFor(e, me)), G: Rules.view(this.G, me) }; }
  setOffer(o) { if (!o && !this.offer) return; this.offer = o; this.each(() => ({ t: 'offer', offer: o })); }

  /* ── the game ── */
  act(a) {
    const back = JSON.stringify(this.G); let ev;
    try { ev = Rules.act(this.G, a); } catch (e) { this.G = JSON.parse(back); throw e.constructor === Error ? new Fail(e.message) : new Fail('Така дія неможлива'); }
    this.seq++; this.history.push(...ev.filter(e => e.t !== 'pay' && e.t !== 'turn')); this.history.splice(0, Math.max(0, this.history.length - HISTORY)); this.changed();
    this.offer = null; this.each((i, s) => ({ t: 'act', seq: this.seq, ev: ev.map(e => Rules.eventFor(e, s.player)), G: Rules.view(this.G, s.player) }));
    this.wake(showTime(ev)); return ev;
  }
  /* the computer moves for its own seats and for players replaced while away */
  wake(delay = 700) {
    clearTimeout(this.timer); const G = this.G; if (!G || G.phase === 'over') return;
    const who = G.phase === 'discard' ? G.need.findIndex((n, i) => n > 0 && G.players[i].bot) : G.players[G.cur].bot ? G.cur : -1; if (who < 0) return;
    this.timer = setTimeout(() => { try { this.act(Rules.bot(this.G, who)); } catch (e) { console.error('Computer player failed:', e.message); if (this.G.phase === 'main') this.act({ t: 'end' }); } }, delay * this.pace); this.timer.unref?.();
  }
  do(i, m) {
    const s = this.seats[i], host = i === this.host, boss = () => { if (!host) throw new Fail('Це може зробити лише господар кімнати'); }, before = () => { if (this.G) throw new Fail('Партія вже почалася'); }, during = () => { if (!this.G || this.G.phase === 'over') throw new Fail('Партія зараз не йде'); };
    switch (m.op) {
      case 'setup': boss(); before(); this.setup(m); this.lobby(); break;
      case 'bot': { boss(); before(); const q = this.seats[m.seat]; if (!Number.isInteger(m.seat) || m.seat < 0 || m.seat > 3) throw new Fail('Такого місця немає');
        if (m.on) { if (q) throw new Fail('Це місце вже зайняте'); const free = ['Мотря', 'Остап', 'Соломія', 'Панас'].find(n => !this.seats.some(x => x?.name === n)); this.seats[m.seat] = { name: free, bot: true, auto: false, links: new Set() }; }
        else if (q && m.seat !== i) { q.links.forEach(f => f({ t: 'closed', why: 'Господар звільнив ваше місце' })); this.seats[m.seat] = null; }
        this.lobby(); break; }
      case 'start': { boss(); before(); const list = this.seats.filter(Boolean); if (list.length < 2) throw new Fail('Потрібно щонайменше два гравці');
        this.G = Rules.newGame({ map: this.map, goal: this.goal, seed: crypto.randomInt(2 ** 31), players: this.seats.flatMap((q, c) => (q ? [{ name: q.name, color: c, bot: q.bot }] : [])) });
        this.G.look = crypto.randomInt(2 ** 31); // scenery seed: the real one would give the dice away
        list.forEach((q, n) => { q.player = n; }); this.seq = 0; this.history = []; this.offer = null; this.each(n => this.game(n)); this.wake(2500); break; }
      case 'act': { during(); const a = m.action; if (!a || typeof a !== 'object') throw new Fail('Така дія неможлива');
        if (a.t === 'discard') { if (a.p !== s.player) throw new Fail('Це не ваші ресурси'); } else if (this.G.cur !== s.player) throw new Fail('Зараз не ваш хід');
        if (a.t === 'trade') { const o = this.offer; if (!o || o.from !== s.player || o.answers[a.with] !== true || JSON.stringify([o.give, o.get]) !== JSON.stringify([a.give, a.get])) throw new Fail('Гравець ще не погодився на цю угоду'); }
        this.act(a); break; }
      case 'offer': { during(); if (this.G.cur !== s.player || this.G.phase !== 'main') throw new Fail('Пропонувати обмін можна лише у свій хід'); const { give, get } = m, P = this.G.players[s.player];
        if (!vec(give) || !vec(get) || !Rules.sum(give) || !Rules.sum(get) || give.some((n, k) => n > P.res[k] || (n && get[k]))) throw new Fail('Така угода неможлива');
        const answers = {}; this.G.players.forEach((q, k) => { if (k !== s.player && q.bot) answers[k] = Rules.wouldAccept(this.G, k, give, get); }); this.setOffer({ from: s.player, give, get, answers }); break; }
      case 'answer': { during(); const o = this.offer; if (!o || o.from === s.player) throw new Fail('Цієї пропозиції вже немає');
        if (m.yes && !o.get.every((n, k) => this.G.players[s.player].res[k] >= n)) throw new Fail('Вам бракує ресурсів для цієї угоди'); this.setOffer({ ...o, answers: { ...o.answers, [s.player]: !!m.yes } }); break; }
      case 'cancel': if (this.offer?.from === s.player) this.setOffer(null); break;
      case 'auto': { boss(); during(); const q = this.seats.find(x => x && x.player === m.player); if (!q || q.bot || this.online(q)) throw new Fail('Цей гравець на зв’язку'); q.auto = true; this.G.players[q.player].bot = true; this.people(); this.wake(); break; }
      case 'again': boss(); if (this.G?.phase !== 'over') throw new Fail('Партія ще триває'); clearTimeout(this.timer); this.G = null; this.seats.forEach((q, n) => { if (q) q.auto = false; if (q && !q.bot && !this.online(q)) this.seats[n] = null; }); this.lobby(); break;
      case 'leave': before(); clearTimeout(s.away); this.seats[i] = null; this.lobby(); if (!this.seats.some(q => q && !q.bot)) this.onEmpty(); break;
      default: throw new Fail('Невідома дія');
    }
    if (this.seats.some(q => q && !q.bot)) this.changed();
  }
  close(why) { clearTimeout(this.timer); this.seats.forEach(s => { clearTimeout(s?.away); s?.links?.forEach(f => f({ t: 'closed', why })); }); }
}
module.exports = { Room, Fail, Rules };
