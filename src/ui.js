
/* ───────────── Interface and turn flow ───────────── */
{
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const { RES, COST, CARDS, MAPS, LIMIT, sum } = Rules, KEY = 'sloboda.v1', PREF = 'sloboda.prefs';
const wait = ms => new Promise(r => setTimeout(r, ms / W.speed));
const GLYPH = {
  road: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M7.500 3h3L8 21H3zM13.500 3h3L21 21h-5zM11 4h2v3h-2zM11 10h2v4h-2zM11 17h2v4h-2z"/></svg>',
  hutir: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 3l10 8.500h-3V21h-5v-6h-4v6H5v-9.500H2z"/></svg>',
  town: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M7.500 1l5.500 6h-1.500v4H16l6 5h-2v5h-5v-4h-3v4H3V7H2zM6 10v3h3v-3z"/></svg>',
  card: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M6 2h12a2 2 0 012 2v16a2 2 0 01-2 2H6a2 2 0 01-2-2V4a2 2 0 012-2zm6 5l-4 5 4 5 4-5z"/></svg>',
  swap: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h15l-4-4M20 16H5l4 4"/></svg>',
  guard: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2l8 3v6c0 5.500-3.400 9-8 11-4.600-2-8-5.500-8-11V5z"/></svg>',
  hand: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M3 7l8-3 5 13-8 3z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M14 5l7 1.500L18.500 19l-3-.6"/></svg>',
};
const NAME = { road: 'Шлях', hutir: 'Хутір', town: 'Містечко', card: 'Картка' };
let W, G = null, busy = false, mode = null, seen = -1, open = false, privacy = true, epoch = 0;

/* ── menu ── */
const cfg = { map: 'pidkova', goal: 10, seats: [['Оксана', 'h'], ['Тарас', 'h'], ['Мотря', 'b'], ['Остап', '-']] };
try { const p = JSON.parse(localStorage.getItem(PREF)); if (p?.seats?.length === 4 && MAPS[p.map]) { Object.assign(cfg, p); if (MAPS[cfg.map].old) cfg.map = 'velyka'; privacy = p.privacy !== false; Sound.on = p.sound !== false; } } catch {}
const prefs = () => { try { localStorage.setItem(PREF, JSON.stringify({ ...cfg, privacy, sound: Sound.on })); } catch {} };
const miniMap = rows => `<svg viewBox="-1 -1 ${rows[0].length * 1.73 + 2} ${rows.length * 1.5 + 1.5}" aria-hidden="true">${rows.map((r, j) => [...r].map((c, i) => { if (c !== '#') return ''; const x = 0.87 + i * 1.73 + (j & 1) * 0.87, y = 1 + j * 1.5, f = ['#4f7a3a', '#c98a2b', '#8aa84a', '#b65f38', '#a9c6d1'][(i * 3 + j * 2) % 5]; return `<path fill="${f}" d="${[0, 1, 2, 3, 4, 5].map(k => (k ? 'L' : 'M') + (x + Math.cos((60 * k - 30) * Math.PI / 180) * 0.94).toFixed(2) + ' ' + (y + Math.sin((60 * k - 30) * Math.PI / 180) * 0.94).toFixed(2)).join('')}Z"/>`; }).join('')).join('')}</svg>`;
function menu() {
  $('seats').innerHTML = cfg.seats.map(([n, t], i) => `<div class="seat ${t === '-' ? 'off' : ''}"><i style="background:${PLAYER[i].css}"></i><input id="nm${i}" maxlength="14" autocomplete="off" aria-label="Ім'я гравця ${i + 1}" value="${esc(n)}"><select id="ty${i}" aria-label="Хто керує гравцем ${i + 1}"><option value="h">Людина</option><option value="b">Комп'ютер</option><option value="-">Не грає</option></select></div>`).join('');
  cfg.seats.forEach(([, t], i) => { $('ty' + i).value = t; $('ty' + i).onchange = e => { cfg.seats[i][1] = e.target.value; e.target.parentNode.classList.toggle('off', e.target.value === '-'); check(); prefs(); }; $('nm' + i).oninput = e => { cfg.seats[i][0] = e.target.value; prefs(); }; });
  $('maps').innerHTML = Object.entries(MAPS).filter(([, m]) => !m.old).map(([k, m]) => `<button type="button" data-m="${k}" aria-pressed="${cfg.map === k}">${miniMap(m.rows)}<span>${m.name}</span><small>${m.note}</small></button>`).join('');
  $('goal').innerHTML = [[8, 'швидко'], [10, 'звично'], [12, 'довго']].map(([g, t]) => `<button type="button" data-g="${g}" aria-pressed="${cfg.goal === g}">${g} <small>${t}</small></button>`).join('');
  $('priv').checked = privacy; check();
}
const check = () => { const n = cfg.seats.filter(s => s[1] !== '-').length; if (W) { $('start').disabled = n < 2; $('wait').textContent = n < 2 ? 'Потрібно щонайменше два гравці.' : ''; } };
$('maps').onclick = e => { const b = e.target.closest('[data-m]'); if (b) { cfg.map = b.dataset.m; menu(); prefs(); } };
$('goal').onclick = e => { const b = e.target.closest('[data-g]'); if (b) { cfg.goal = +b.dataset.g; menu(); prefs(); } };
$('priv').onchange = e => { privacy = e.target.checked; prefs(); };
$('howto').onclick = () => rules();
$('setup').onsubmit = e => {
  e.preventDefault(); Sound.wake(); const players = cfg.seats.map(([n, t], i) => ({ name: n.trim() || 'Гравець ' + (i + 1), color: i, bot: t === 'b', t })).filter(p => p.t !== '-'); if (players.length < 2) return;
  begin(Object.assign(Rules.newGame({ map: cfg.map, goal: cfg.goal, players }), { log: [] }));
};
const saved = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); return s?.v === 1 && MAPS[s.map] && s.phase !== 'over' ? Rules.upgrade(s) : null; } catch { return null; } };
const save = () => { try { G.phase === 'over' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, JSON.stringify(G)); } catch {} };
$('resume').onclick = () => { Sound.wake(); const s = saved(); if (s) begin(s); };

function begin(g) {
  G = g; epoch++; busy = false; mode = null; seen = -1; open = false; W.idle = false; W.homeSave = null; W.dshow = 0; $('title').hidden = true; $('hud').hidden = false; draw(); W.setGame(G); size(); toast(''); save(); next();
}
function toMenu() { epoch++; G = null; W.anims.clear(); W.clearMarks(); W.dshow = 0; $('dlg').close(); $('hud').hidden = true; $('title').hidden = false; $('resume').hidden = !saved(); demo(); }
function demo() { // a settled land is shown behind the menu
  let g = Rules.newGame({ map: 'pidkova', goal: 10, seed: 2024, players: [0, 1, 2, 3].map(i => ({ name: '', color: i, bot: true })) }); while (g.turn < 60 && g.phase !== 'over') Rules.act(g, Rules.bot(g));
  W.setGame(g); W.idle = true; size();
}

/* ── drawing the interface ── */
const col = p => PLAYER[G.players[p].color], who = p => `<b style="color:${p >= 0 ? '#fff' : ''}">${esc(G.players[p].name)}</b>`;
const humans = () => G.players.map((p, i) => i).filter(i => !G.players[i].bot);
function viewer() { const h = humans(); if (h.length === 1) return h[0]; const a = Rules.actor(G); return !G.players[a].bot && (open || !privacy || G.turn === 0) ? a : -1; }
function draw() {
  if (!G) return; const setup = G.turn === 0; if ($('bar').hidden !== setup) { $('bar').hidden = setup; if (!setup) requestAnimationFrame(() => G && size()); }
  const a = Rules.actor(G), me = viewer(), c = col(a), R = document.documentElement.style; R.setProperty('--me', c.css); R.setProperty('--meink', c.ink);
  $('players').innerHTML = G.players.map((p, i) => { const k = col(i), t = Rules.score(G, i, i !== me); return `<div class="pl ${i === a ? 'on' : ''}" id="pl${i}" style="--c:${k.css};--ci:${k.ink}" title="${esc(p.name)}"><div class="sc" aria-label="Слава">${t}</div><div><div class="nm">${esc(p.name)}</div><div class="st"><span title="Ресурси в руці"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 8l8-4 8 4v9l-8 4-8-4z"/></svg><b>${sum(p.res)}</b></span><span class="opt" title="Картки">${GLYPH.card}<b>${p.cards.length}</b></span><span title="Найдовший шлях" class="${G.long === i ? 'has' : 'opt'}">${GLYPH.road}<b>${p.road}</b></span><span title="Зіграні дружинники" class="${G.guard === i ? 'has' : 'opt opt2'}">${GLYPH.guard}<b>${p.guards}</b></span></div></div></div>`; }).join('');
  const P = me >= 0 ? G.players[me] : null, mine = me === a && !busy, main = mine && G.phase === 'main' && G.cur === me && !G.free;
  $('hand').innerHTML = P ? P.res.map((n, i) => `<div class="${n ? '' : 'zero'}" id="hr${i}">${iconSVG(i)}<b>${n}</b>${RES[i]}</div>`).join('') : `<p>${G.players[a].bot ? 'Ходить ' + esc(G.players[a].name) + ', керує комп’ютер.' : 'Ресурси приховано.'}</p>`;
  $('builds').innerHTML = ['road', 'hutir', 'town', 'card'].map(k => {
    const left = k === 'card' ? G.deck.length : LIMIT[k] - (k === 'road' ? Rules.roadsOf(G, Math.max(0, me)) : Rules.count(G, Math.max(0, me), k === 'town'));
    const ok = main && Rules.can(G, me, k) && (k === 'card' ? G.deck.length : Rules.spots(G, me, k).length);
    const have = P ? P.res.slice() : null, cost = COST[k].flatMap((n, i) => Array.from({ length: n }, () => { const y = have && have[i]-- > 0; return iconSVG(i, y ? '' : 'no'); })).join('');
    return `<button data-b="${k}" ${ok ? '' : 'disabled'} aria-pressed="${mode === k}" aria-label="${NAME[k]}: ${COST[k].map((n, i) => (n ? n + ' ' + RES[i] : '')).filter(Boolean).join(', ')}">${GLYPH[k]}<span>${NAME[k]}</span><span class="cost">${cost}</span>${me >= 0 ? `<span class="n" title="Залишилось">${left}</span>` : ''}</button>`;
  }).join('') + `<button data-b="swap" ${main && sum(P.res) ? '' : 'disabled'}>${GLYPH.swap}<span>Обмін</span><span class="cost"></span></button><button data-b="mine" ${P && P.cards.length ? '' : 'disabled'}>${GLYPH.hand}<span>Мої картки</span><span class="cost">${P ? P.cards.length : ''}</span></button>`;
  const M = $('main'), hum = me === a; M.disabled = G.phase !== 'over' && !(hum && !busy && !mode && ['roll', 'main'].includes(G.phase) && !G.free);
  M.innerHTML = G.phase === 'over' ? 'Нова<br> партія' : G.phase === 'roll' ? 'Кинути<br> кубики' : G.phase === 'main' && hum ? 'Завершити<br> хід' : 'Зачекайте'; if (G.dice && !['roll', 'over'].includes(G.phase)) M.innerHTML += `<small>випало ${sum(G.dice)}</small>`;
}
let tt; function toast(html, ms = 3600) { clearTimeout(tt); $('toast').innerHTML = html; if (html) tt = setTimeout(() => { $('toast').innerHTML = ''; }, ms); }
const log = (p, text) => { (G.log ||= []).push([p, text]); if (G.log.length > 120) G.log.shift(); };
function say(p, text, html) { log(p, text); toast(html || `<b>${esc(G.players[p].name)}</b> ${esc(text)}`); }
function hint(text, cancel) { $('hint').hidden = !text; $('hint').firstElementChild.textContent = text || ''; $('cancel').hidden = !cancel; $('hint').style.paddingRight = cancel ? '' : '16px'; }

/* ── choosing a spot ── */
const ASK = { hutir: 'Оберіть перехрестя для хутора', road: 'Оберіть межу для шляху', town: 'Оберіть хутір, що стане містечком', raid: 'На яку землю прогнати печеніга?' };
function choose(k, cancel) { mode = k; W.setMarks(k, Rules.spots(G, G.cur, k), k === 'raid' ? -1 : G.players[G.cur].color); hint(ASK[k] + (G.free > 0 && k === 'road' ? `, безкоштовно ще ${G.free}` : ''), cancel); draw(); }
function stopChoose() { mode = null; W.clearMarks(); hint(''); }
function place(i) { const id = W.marks[i]?.id, k = mode; if (id === undefined) return; stopChoose(); dispatch(k === 'road' ? { t: 'road', e: id } : k === 'raid' ? { t: 'raid', tile: id } : { t: k, v: id }); }
{
  const cv = $('view'); let down = null;
  cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; Sound.wake(); });
  cv.addEventListener('pointermove', e => { if (!mode || e.pointerType === 'touch') return; W.hot = W.pickMark(e.offsetX, e.offsetY, mode === 'raid' ? 70 : 46); cv.style.cursor = W.hot >= 0 ? 'pointer' : ''; });
  cv.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 7 || e.button || !mode) return; const i = W.pickMark(e.offsetX, e.offsetY, mode === 'raid' ? 80 : 50); if (i < 0) return;
    if (e.pointerType === 'touch' && W.hot !== i) { W.hot = i; hint('Торкніться ще раз, щоб підтвердити', !$('cancel').hidden); return; } cv.style.cursor = ''; place(i);
  });
}
$('cancel').onclick = () => { stopChoose(); draw(); };
addEventListener('keydown', e => {
  if (!G || $('hud').hidden || document.querySelector('dialog[open]') || /INPUT|SELECT/.test(e.target.tagName)) return;
  if (mode) { const n = W.marks.length; if (/^Arrow(Right|Down)$/.test(e.key)) { W.hot = (W.hot + 1) % n; e.preventDefault(); } else if (/^Arrow(Left|Up)$/.test(e.key)) { W.hot = (W.hot - 1 + n) % n; e.preventDefault(); } else if (e.key === 'Enter' && W.hot >= 0) { e.preventDefault(); place(W.hot); } else if (e.key === 'Escape' && !$('cancel').hidden) $('cancel').click(); return; }
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('main').click(); }
  const k = { 1: 'road', 2: 'hutir', 3: 'town', 4: 'card', 5: 'swap', 6: 'mine' }[e.key]; if (k) $('builds').querySelector(`[data-b=${k}]`).click();
});
$('builds').onclick = e => { const k = e.target.closest('button')?.dataset.b; if (!k || busy) return; if (k === 'swap') return trade(); if (k === 'mine') return cards(); if (mode === k) { stopChoose(); return draw(); } if (k === 'card') { stopChoose(); return dispatch({ t: 'buy' }); } stopChoose(); choose(k, true); };
$('main').onclick = () => { if (busy || !G || $('main').disabled) return; if (G.phase === 'over') return toMenu(); Sound.wake(); dispatch({ t: G.phase === 'roll' ? 'roll' : 'end' }); };

/* ── actions and how they are shown ── */
async function dispatch(a) {
  if (busy || !G) return; const me = epoch; let ev; try { ev = Rules.act(G, a); } catch (e) { toast(esc(e.message)); return next(); }
  busy = true; const after = G; save(); try { for (const x of ev) { await show(x, a); if (epoch !== me) return; } } finally { if (epoch === me) busy = false; } if (G === after) { save(); next(); }
}
function flyRes(r, from, to, delay = 0) {
  if (RM || !from || !to) return; const d = document.createElement('div'); d.className = 'fly'; d.innerHTML = iconSVG(r); document.body.append(d); const b = to.getBoundingClientRect(), x1 = b.left + b.width / 2 - 17, y1 = b.top + b.height / 2 - 17, mx = (from.x + x1) / 2, my = Math.min(from.y, y1) - 70;
  const an = d.animate([{ transform: `translate(${from.x - 17}px,${from.y - 17}px) scale(.2)`, opacity: 0 }, { transform: `translate(${from.x - 17}px,${from.y - 60}px) scale(1.35)`, opacity: 1, offset: 0.3 }, { transform: `translate(${mx}px,${my}px) scale(1.1)`, opacity: 1, offset: 0.62 }, { transform: `translate(${x1}px,${y1}px) scale(.55)`, opacity: 0.9 }], { duration: 1150 / W.speed, delay: delay / W.speed, easing: 'ease-in-out', fill: 'both' }); an.onfinish = () => { d.remove(); Sound.play('coin'); };
}
const cen = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
const slot = (p, r) => (p === viewer() && !$('bar').hidden ? $('hr' + r) : $('pl' + p));
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c);
const list = r => r.map((n, i) => (n ? `${n} ${n === 1 ? RES[i] : Rules.RES_GEN[i]}` : '')).filter(Boolean).join(', ');
async function show(e, act) {
  const T = Rules.topo(G.map);
  if (e.t === 'build') {
    const V = e.k === 'road' ? T.edges[e.at] : T.verts[e.at]; draw(); say(e.p, { road: 'прокладає шлях', hutir: 'ставить хутір', town: 'розбудовує містечко' }[e.k]);
    W.watch(V.x, V.z); if (W.follow) await wait(420); await W.build(e.k, G.players[e.p].color, e.at); draw();
    if (!(e.k === 'hutir' && G.phase === 'setupR')) { await wait(260); W.unwatch(); }
  } else if (e.t === 'dice') { hint(''); document.querySelectorAll('#bar button').forEach(b => { b.disabled = true; }); await W.roll(e.d); toast(`<b>${esc(G.players[G.cur].name)}</b>: випало ${sum(e.d)}`); log(G.cur, 'кидає кубики: ' + sum(e.d)); await wait(720); W.hideDice(); await wait(200); }
  else if (e.t === 'gain') {
    if (e.hit.length) W.glow(e.hit.filter(h => !h.blocked).map(h => h.tile)); e.hit.filter(h => h.rich).forEach(h => W.setRich(h.tile, false)); let k = 0;
    e.list.forEach(o => { const t = T.tiles[o.tile], s = W.project(t.x, 1.4, t.z); for (let i = 0; i < o.n; i++) flyRes(o.r, s, slot(o.p, o.r), 90 * k++); });
    const by = {}; e.list.forEach(o => { (by[o.p] ||= [0, 0, 0, 0, 0])[o.r] += o.n; }); Object.entries(by).forEach(([p, r]) => log(+p, 'отримує ' + list(r)));
    if (e.hit.some(h => h.blocked)) toast('Цю землю тримає печеніг: врожаю немає'); else if (e.hit.length && !e.list.length) toast('На цих землях ще ніхто не живе'); if (k) { await wait(900 + 90 * k); } draw();
  } else if (e.t === 'seven') { say(G.cur, 'накликає набіг', 'Випало 7: <b>печеніг</b> рушає в набіг'); Sound.play('horn'); await wait(700); }
  else if (e.t === 'raid') { say(e.p, 'проганяє печеніга на іншу землю'); await W.raid(e.to); if (G.tiles[e.from].num) { W.setRich(e.from, true); toast('Звільнена земля родить щедріше: наступний врожай там більший на 1'); await wait(500); } }
  else if (e.t === 'steal') { const v = viewer(), vis = v === e.to || v === e.from; flyRes(e.r, cen($('pl' + e.from)), slot(e.to, e.r)); say(e.to, `забирає ресурс у гравця ${G.players[e.from].name}`, `<b>${esc(G.players[e.to].name)}</b> забирає ${vis ? RES[e.r] : 'ресурс'} у гравця <b>${esc(G.players[e.from].name)}</b>`); await wait(900); draw(); }
  else if (e.t === 'discard') say(e.p, `втрачає ${e.n} ${plural(e.n, 'ресурс', 'ресурси', 'ресурсів')} через набіг`);
  else if (e.t === 'buy') { draw(); say(e.p, 'купує картку'); if (e.p === viewer()) toast(`Ваша картка: <b>${CARDS[e.k].name}</b>`, 5000); await wait(500); }
  else if (e.t === 'play') { say(e.p, `грає картку «${CARDS[e.k].name}»`); draw(); await wait(900); }
  else if (e.t === 'take') { let k = 0; e.res.forEach((n, i) => { while (n--) flyRes(i, { x: innerWidth / 2, y: innerHeight / 2 }, slot(e.p, i), 120 * k++); }); await wait(900); draw(); }
  else if (e.t === 'bank') { flyRes(e.get, { x: innerWidth / 2, y: innerHeight * 0.6 }, slot(e.p, e.get)); say(e.p, `міняє в коморі ${e.r} ${Rules.RES_GEN[e.give]} на ${RES[e.get]}`); draw(); await wait(700); }
  else if (e.t === 'trade') { say(e.p, `віддає ${list(e.give)} і отримує ${list(e.get)} від гравця ${G.players[e.with].name}`); e.get.forEach((n, i) => { while (n--) flyRes(i, cen($('pl' + e.with)), slot(e.p, i)); }); e.give.forEach((n, i) => { while (n--) flyRes(i, cen($('pl' + e.p)), $('pl' + e.with), 150); }); await wait(900); draw(); }
  else if (e.t === 'award') { if (e.p >= 0) say(e.p, e.k === 'long' ? 'має найдовший шлях: +2 слави' : 'здобуває звання «Захисник краю»: +2 слави'); draw(); await wait(1100); }
  else if (e.t === 'win') { Sound.play('win'); draw(); }
}

/* ── whose turn it is ── */
async function next() {
  const me = epoch; stopChoose(); draw(); if (G.phase === 'over') return finale(); const a = Rules.actor(G), P = G.players[a];
  if (P.bot) { stopChoose(); await wait(G.phase === 'roll' ? 650 : 380); if (epoch === me && !busy && G && G.players[Rules.actor(G)].bot) dispatch(Rules.bot(G)); return; }
  if (seen !== a) {
    open = false; seen = a; stopChoose();
    if (privacy && humans().length > 1 && G.turn > 0) { draw(); await curtain(a, G.phase === 'discard'); if (epoch !== me) return; } else { toast(`Хід: <b>${esc(P.name)}</b>`); } Sound.play('turn');
  }
  open = true; draw();
  if (G.phase === 'setupH') choose('hutir'); else if (G.phase === 'setupR') choose('road'); else if (G.phase === 'raid') choose('raid'); else if (G.phase === 'steal') victim(); else if (G.phase === 'discard') discard(a); else if (G.free > 0) choose('road');
}
function curtain(p, storm) {
  const d = $('curtain'), c = col(p); document.documentElement.style.setProperty('--me', c.css); document.documentElement.style.setProperty('--meink', c.ink);
  d.innerHTML = `<h2>${esc(G.players[p].name)}</h2><p>${storm ? 'Печеніг грабує комори. ' : 'Ваш хід. '}Передайте екран цьому гравцеві.</p><button autofocus>Це я, показати ресурси</button>`; d.oncancel = e => e.preventDefault(); d.showModal();
  return new Promise(r => { d.querySelector('button').onclick = () => { d.close(); Sound.wake(); r(); }; });
}

/* ── dialogs ── */
function dialog(html, lock) { const d = $('dlg'); d.innerHTML = html; d.oncancel = e => { if (lock) e.preventDefault(); }; d.onclick = e => { if (e.target.closest('[data-x]')) d.close(); }; if (!d.open) d.showModal(); d.scrollTop = 0; return d; }
const steppers = (id, v, max, label) => `<div class="row5" data-s="${id}">${v.map((n, i) => `<div class="stp">${iconSVG(i)}<b>${n}</b>${label ? label(i) : RES[i]}<div><button data-i="${i}" data-d="-1" ${n ? '' : 'disabled'} aria-label="Менше: ${RES[i]}">−</button><button data-i="${i}" data-d="1" ${n < max(i) ? '' : 'disabled'} aria-label="Більше: ${RES[i]}">+</button></div></div>`).join('')}</div>`;
const onStep = (d, id, v, redraw) => { d.querySelector(`[data-s=${id}]`).onclick = e => { const b = e.target.closest('[data-d]'); if (b) { v[b.dataset.i] += +b.dataset.d; redraw(); d.querySelector(`[data-s=${id}] [data-i="${b.dataset.i}"][data-d="${b.dataset.d}"]:not(:disabled)`)?.focus(); } }; };
function discard(p) {
  const v = [0, 0, 0, 0, 0], need = G.need[p], P = G.players[p], re = () => { const left = need - sum(v), d = dialog(`<h2>${esc(P.name)}, печеніг грабує комору</h2><p>У вас понад 7 ресурсів, тож половину доведеться віддати. ${left ? `Оберіть ще ${left}.` : 'Готово.'}</p><h3>Що віддаєте</h3>${steppers('a', v, i => (left ? P.res[i] : v[i]), i => 'з ' + P.res[i])}<div class="acts"><button class="go" id="ok" ${left ? 'disabled' : ''}>Віддати</button></div>`, true); onStep(d, 'a', v, re); $('ok').onclick = () => { d.close(); dispatch({ t: 'discard', p, res: v }); }; }; re();
}
function victim() { const d = dialog(`<h2>У кого забрати ресурс?</h2>${G.victims.map(q => `<div class="deal"><i style="background:${col(q).css}"></i><div>${esc(G.players[q].name)}<small>ресурсів: ${sum(G.players[q].res)}</small></div><button data-q="${q}">Забрати</button></div>`).join('')}`, true); d.querySelectorAll('[data-q]').forEach(b => { b.onclick = () => { d.close(); dispatch({ t: 'steal', p: +b.dataset.q }); }; }); }
function trade() {
  stopChoose(); draw(); const p = G.cur, P = G.players[p], give = [0, 0, 0, 0, 0], get = [0, 0, 0, 0, 0], r = Rules.rates(G, p);
  const re = () => {
    const gi = give.map((n, i) => i).filter(i => give[i]), ti = get.map((n, i) => i).filter(i => get[i]), bank = gi.length === 1 && ti.length === 1 && sum(get) === 1 && give[gi[0]] === r[gi[0]], full = sum(give) && sum(get);
    const d = dialog(`<h2>Обмін</h2><h3>Віддаєте</h3>${steppers('g', give, i => (get[i] ? 0 : P.res[i]), i => 'з ' + P.res[i])}<h3>Отримуєте</h3>${steppers('t', get, i => (give[i] ? 0 : 9))}
      <h3>З ким</h3><div class="deal"><i style="background:var(--ink)"></i><div>Комора<small>Один ресурс за: ${r.map((n, i) => `${n} ${Rules.RES_GEN[i]}`).join(', ')}</small></div><button data-w="bank" ${bank ? '' : 'disabled'}>Обміняти</button></div>
      ${G.players.map((q, i) => { if (i === p) return ''; const has = full && get.every((n, k) => q.res[k] >= n), yes = q.bot ? has && Rules.wouldAccept(G, i, give, get) : has; return `<div class="deal"><i style="background:${col(i).css}"></i><div>${esc(q.name)}<small>${!full ? 'чекає на пропозицію' : !has ? 'не має таких ресурсів' : q.bot ? (yes ? 'згоден на угоду' : 'відмовляється') : 'натисніть, якщо гравець погодився вголос'}</small></div><button data-w="${i}" ${yes ? '' : 'disabled'}>Укласти угоду</button></div>`; }).join('')}
      <div class="acts"><button data-x>Закрити</button></div>`);
    onStep(d, 'g', give, re); onStep(d, 't', get, re); d.querySelectorAll('[data-w]').forEach(b => { b.onclick = () => { d.close(); dispatch(b.dataset.w === 'bank' ? { t: 'bank', give: gi[0], get: ti[0] } : { t: 'trade', with: +b.dataset.w, give, get }); }; });
  }; re();
}
function cards() {
  const me = viewer(), P = G.players[me], take = [0, 0, 0, 0, 0], re = () => {
    const kinds = [...new Set(P.cards.map(c => c.k))], d = dialog(`<h2>Ваші картки</h2><p>За хід можна зіграти одну. Щойно куплена чекає до наступного ходу.</p>${kinds.map(k => {
      const n = P.cards.filter(c => c.k === k).length, ready = P.cards.some(c => c.k === k && c.turn < G.turn), ok = !busy && G.cur === me && !G.played && ready && k !== 'bard' && !G.free && (G.phase === 'main' || (k === 'guard' && G.phase === 'roll')) && (k !== 'wagon' || sum(take) === 2);
      return `<div class="crd"><div><h3 style="margin:0">${CARDS[k].name}${n > 1 ? ' ×' + n : ''}</h3><p>${CARDS[k].text}</p></div>${k === 'bard' ? '' : `<button class="go" data-k="${k}" ${ok ? '' : 'disabled'}>Зіграти</button>`}${k === 'wagon' && ready ? steppers('w', take, i => (sum(take) < 2 ? 2 : take[i])) : ''}</div>`;
    }).join('')}<div class="acts"><button data-x>Закрити</button></div>`);
    if (d.querySelector('[data-s=w]')) onStep(d, 'w', take, re); d.querySelectorAll('[data-k]').forEach(b => { b.onclick = () => { d.close(); stopChoose(); dispatch({ t: 'play', k: b.dataset.k, res: take }); }; });
  }; re();
}
function rules() {
  const price = k => COST[k].flatMap((n, i) => Array(n).fill(iconSVG(i))).join('');
  dialog(`<h2>Як грати</h2><p>Перемагає той, хто у свій хід першим набере потрібну славу. На початку кожен двічі ставить хутір і шлях від нього; другий хутір одразу дає ресурси з довколишніх земель.</p>
  <h3>Хід</h3><p>Киньте кубики. Землі з таким числом дають ресурс кожному хутору на їхніх кутах і два містечку. Що довша дуга довкола числа, то частіше воно випадає. Потім будуйте й міняйтеся, скільки забажаєте, і завершуйте хід.</p>
  <h3>Землі</h3><div class="rul">${[0, 1, 2, 3, 4].map(i => `<span>${iconSVG(i)}</span><div>${Rules.LAND_UA[i]}: ${RES[i]}</div>`).join('')}</div>
  <h3>Будівництво</h3><div class="rul"><span>${price('road')}</span><div>Шлях, лягає на межу земель</div><span>${price('hutir')}</span><div>Хутір, 1 слава. Стоїть біля вашого шляху, а сусідні перехрестя мають бути вільні</div><span>${price('town')}</span><div>Містечко, 2 слави. Виростає з хутора</div><span>${price('card')}</span><div>Картка з колоди</div></div>
  <h3>Печеніг</h3><p>На сімці кожен, хто має понад 7 ресурсів, віддає половину. Той, хто кинув, проганяє печеніга на іншу землю й забирає ресурс у когось із її сусідів. Загарбана земля не родить, зате після звільнення наступний врожай там більший на 1.</p>
  <h3>Обмін</h3><p>У коморі чотири однакові ресурси міняють на один. Хутір біля ярмарку знижує ціну до 3 : 1 або 2 : 1. Із гравцями домовляйтеся вільно.</p>
  <h3>Додаткова слава</h3><p>+2 за найдовший шлях, від 5 відрізків поспіль. +2 за звання «Захисник краю», від 3 зіграних дружинників.</p>
  <h3>Керування</h3><p>Перетягуйте, щоб обертати землю, коліщатком або двома пальцями наближайте, правою кнопкою зсувайте. Клавіші: пробіл кидає кубики й завершує хід, 1–6 відповідають кнопкам унизу, стрілки та Enter обирають місце.</p>
  <div class="acts"><button data-x class="go">Зрозуміло</button></div>`);
}
$('tLog').onclick = () => { const m = Math.max(1, ...G.stats.rolls); dialog(`<h2>Літопис</h2><h3>Скільки разів випадало число</h3><div class="freq">${G.stats.rolls.slice(2).map((n, i) => `<div>${n || ''}<i style="height:${n / m * 46}px"></i>${i + 2}</div>`).join('')}</div><h3>Події</h3><ul class="logl">${(G.log || []).slice().reverse().map(([p, t]) => `<li style="--c:${col(p).css}"><b>${esc(G.players[p].name)}</b> ${esc(t)}</li>`).join('') || '<li>Ще нічого не сталося</li>'}</ul><div class="acts"><button data-x>Закрити</button></div>`); };
$('tCam').onclick = () => { W.homeSave = null; W.fit(false); };
const snd = () => { $('tSnd').setAttribute('aria-pressed', Sound.on); $('tSnd').querySelector('.w').style.opacity = Sound.on ? 1 : 0; };
$('tSnd').onclick = () => { Sound.on = !Sound.on; Sound.wake(); snd(); prefs(); };
$('tMenu').onclick = () => {
  const d = dialog(`<h2>Меню</h2><label class="check"><input type="checkbox" id="oFol" ${W.follow ? 'checked' : ''}> Камера під'їжджає до будівництва</label><label class="check"><input type="checkbox" id="oFast" ${W.speed > 1 ? 'checked' : ''}> Прискорити анімації вдвічі</label><label class="check"><input type="checkbox" id="oPriv" ${privacy ? 'checked' : ''}> Ховати ресурси між ходами</label><div class="acts"><button id="oRul">Правила</button><button id="oEnd">Вийти в головне меню</button><button class="go" data-x>До гри</button></div><p style="color:var(--mute);margin-top:12px">Партія зберігається в цьому браузері сама.</p>`);
  $('oFol').onchange = e => { W.follow = e.target.checked; }; $('oFast').onchange = e => { W.speed = e.target.checked ? 2 : 1; }; $('oPriv').onchange = e => { privacy = e.target.checked; prefs(); draw(); }; $('oRul').onclick = rules; $('oEnd').onclick = toMenu;
};
function finale() {
  stopChoose(); save(); W.fit(false); const rank = G.players.map((p, i) => i).sort((a, b) => Rules.score(G, b) - Rules.score(G, a));
  dialog(`<h2>${esc(G.players[G.winner].name)} перемагає</h2><p>Партія тривала ${Math.ceil(G.turn / G.players.length)} ${plural(Math.ceil(G.turn / G.players.length), 'коло', 'кола', 'кіл')}.</p><div class="rank">${rank.map(i => { const h = Rules.count(G, i, false), t = Rules.count(G, i, true), b = G.players[i].cards.filter(c => c.k === 'bard').length; return `<i style="background:${col(i).css}"></i><div>${esc(G.players[i].name)}<small>хутори ${h}, містечка ${t}${G.long === i ? ', найдовший шлях' : ''}${G.guard === i ? ', Захисник краю' : ''}${b ? ', пісні кобзаря ' + b : ''}</small></div><b>${Rules.score(G, i)}</b>`; }).join('')}</div><div class="acts"><button class="go" id="again">Нова партія</button><button data-x>Роздивитися землю</button></div>`);
  $('again').onclick = toMenu;
}

/* ── start-up ── */
const size = () => { const b = $('bar'); W.pad = G ? [$('topbar').offsetHeight + 14, (b.offsetHeight || 40) + 16] : [0, 0]; W.resize(innerWidth, innerHeight); };
async function boot(hot) {
  menu(); snd(); try { await Promise.race([Promise.all([document.fonts.load('700 100px Podkova', '0123456789'), document.fonts.load('600 16px "Golos Text"', 'Слобода')]), new Promise(r => setTimeout(r, 2500))]); } catch {}
  await new Promise(r => setTimeout(r, 30));
  try { W = new World($('view')); } catch (e) { console.error(e); $('wait').textContent = 'Цей браузер не показує 3D-графіку (WebGL). Спробуйте інший браузер або ввімкніть апаратне прискорення.'; return; }
  addEventListener('resize', size); check(); $('resume').hidden = !saved();
  if (hot?.G && MAPS[hot.G.map]) begin(Rules.upgrade(hot.G)); else demo();
  let last = performance.now(), slow = 0, n = 0; const loop = now => { if (!W.pause) { const dt = (now - last) / 1000; if (dt < 0.5) { slow += dt; if (++n === 50) { if (slow / n > 0.03 && W.dpr > 0.8) { W.dpr = Math.max(0.75, W.dpr * 0.8); W.r.setPixelRatio(W.dpr); W.pm.uniforms.h.value = W.r.domElement.height / (2 * Math.tan(W.cam.fov * Math.PI / 360)); } slow = n = 0; } } W.frame(dt); } last = now; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  window.sloboda = { get W() { return W; }, get G() { return G; }, dispatch, begin };
}
const hot = window.claude?.hot; hot?.snapshot?.(() => (G ? { G } : {}));
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
}
