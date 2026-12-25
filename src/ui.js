
/* ───────────── Interface and turn flow ───────────── */
{
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const VERSION = '__VERSION__', { RES, COST, CARDS, MAPS, LIMIT, sum } = Rules, KEY = 'sloboda.v1', PREF = 'sloboda.prefs';
const wait = ms => new Promise(r => setTimeout(r, ms / W.speed));
const GLYPH = {
  road: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M7.500 3h3L8 21H3zM13.500 3h3L21 21h-5zM11 4h2v3h-2zM11 10h2v4h-2zM11 17h2v4h-2z"/></svg>',
  hutir: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 3l10 8.500h-3V21h-5v-6h-4v6H5v-9.500H2z"/></svg>',
  town: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M7.500 1l5.500 6h-1.500v4H16l6 5h-2v5h-5v-4h-3v4H3V7H2zM6 10v3h3v-3z"/></svg>',
  card: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M6 2h12a2 2 0 012 2v16a2 2 0 01-2 2H6a2 2 0 01-2-2V4a2 2 0 012-2zm6 5l-4 5 4 5 4-5z"/></svg>',
  swap: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h15l-4-4M20 16H5l4 4"/></svg>',
  guard: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2l8 3v6c0 5.500-3.400 9-8 11-4.600-2-8-5.500-8-11V5z"/></svg>',
  solo: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3a4 4 0 110 8 4 4 0 010-8zM4 21c0-5 3.500-8 8-8s8 3 8 8z"/></svg>',
  hot: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M8 4a3.500 3.500 0 110 7 3.500 3.500 0 010-7zM17 6a3 3 0 110 6 3 3 0 010-6zM1 20c0-5 3-7.500 7-7.500s7 2.500 7 7.500zM16.500 20c0-2.500-.6-4.500-1.700-6 4.300-1.300 8.200 1 8.200 6z"/></svg>',
  net: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"><path d="M2.500 9.500a13.500 13.500 0 0119 0M6 13.200a8.500 8.500 0 0112 0M9.300 16.700a3.800 3.800 0 015.400 0"/><circle cx="12" cy="20" r="1.300" fill="currentColor"/></svg>',
  hand: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M3 7l8-3 5 13-8 3z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M14 5l7 1.500L18.500 19l-3-.6"/></svg>',
};
const NAME = { road: 'Шлях', hutir: 'Хутір', town: 'Містечко', card: 'Картка' };
let W, G = null, busy = false, mode = null, seen = -1, open = false, privacy = true, epoch = 0, net = null, room = null, kind = '', reTrade = null;
let wish = null; const hush = new Set(); // building between the turns: who asked for the screen, and who does not want to be asked until their own turn

/* ── menu ── */
const LOOKS = [['auto', 'Авто'], ['best', 'Найчіткіша'], ['light', 'Легка']]; let look; // picture quality, see quality.js
const TIMES = [[0, 'Без <small>таймера</small>'], [60, '60 <small>секунд</small>'], [90, '90 <small>секунд</small>'], [120, '120 <small>секунд</small>']], timeText = t => (t ? `${t} секунд на хід` : 'без таймера');
const BIG = Object.keys(MAPS).find(k => MAPS[k].big), BOTS = ['Мотря', 'Остап', 'Соломія', 'Панас', 'Ярина', 'Левко'];
// big: a party for five or six on its own land; foes and seats are remembered for both sizes
const cfg = { mode: 'hot', name: '', big: false, foes: 2, bigFoes: 5, map: 'kolo', goal: 10, even: true, time: 90, look: 'auto', seats: [['Оксана', 'h'], ['Тарас', 'h'], ['Мотря', 'b'], ['Остап', '-'], ['Соломія', 'b'], ['Панас', 'b']] };
try { const p = JSON.parse(localStorage.getItem(PREF)); if (p?.seats?.length >= 4 && MAPS[p.map]) { Object.assign(cfg, p, { seats: p.seats.concat(cfg.seats.slice(p.seats.length)) }); if (MAPS[cfg.map].old || MAPS[cfg.map].big) cfg.map = 'velyka'; if (!TIMES.some(([t]) => t === cfg.time)) cfg.time = 90; if (!LOOKS.some(([l]) => l === cfg.look)) cfg.look = 'auto'; privacy = p.privacy !== false; Sound.on = p.sound !== false; } } catch {}
const prefs = () => { try { localStorage.setItem(PREF, JSON.stringify({ ...cfg, privacy, sound: Sound.on })); } catch {} };
const miniMap = rows => `<svg viewBox="-1 -1 ${rows[0].length * 1.73 + 2} ${rows.length * 1.5 + 1.5}" aria-hidden="true">${rows.map((r, j) => [...r].map((c, i) => { if (c !== '#') return ''; const x = 0.87 + i * 1.73 + (j & 1) * 0.87, y = 1 + j * 1.5, f = ['#4f7a3a', '#c98a2b', '#8aa84a', '#b65f38', '#a9c6d1'][(i * 3 + j * 2) % 5]; return `<path fill="${f}" d="${[0, 1, 2, 3, 4, 5].map(k => (k ? 'L' : 'M') + (x + Math.cos((60 * k - 30) * Math.PI / 180) * 0.94).toFixed(2) + ' ' + (y + Math.sin((60 * k - 30) * Math.PI / 180) * 0.94).toFixed(2)).join('')}Z"/>`; }).join('')).join('')}</svg>`;
const MODES = { solo: ['Проти комп’ютера', 'ви самі'], hot: ['Один екран', 'по черзі'], net: ['По мережі', 'кожен зі свого пристрою'] };
const pressed = (list, attr, now) => list.map(([v, text]) => `<button type="button" data-${attr}="${v}" aria-pressed="${v === now}">${text}</button>`).join('');
const landNow = () => (room ? room.map : cfg.big ? BIG : cfg.map);
function menu() {
  const m = cfg.mode, land = room || cfg, big = !!MAPS[landNow()].big; $('ver').textContent = 'Версія ' + VERSION;
  $('modes').innerHTML = Object.entries(MODES).map(([k, [t, n]]) => `<button type="button" data-mode="${k}" aria-pressed="${m === k}">${GLYPH[k]}<span>${t}</span><small>${n}</small></button>`).join('');
  $('paneSolo').hidden = m !== 'solo'; $('paneHot').hidden = $('privRow').hidden = m !== 'hot'; $('paneNet').hidden = m !== 'net'; $('paneLand').hidden = m === 'net' && (!Link.here || (room && room.you !== room.host));
  if (document.activeElement !== $('soloName')) $('soloName').value = cfg.name;
  $('paneParty').hidden = m === 'net' && $('paneLand').hidden; $('party').innerHTML = pressed([[false, 'Звичайна <small>2–4 гравці</small>'], [true, 'Велика <small>5–6 гравців</small>']], 'p', big);
  $('foes').innerHTML = pressed((big ? [4, 5] : [1, 2, 3]).map(n => [n, `${n} <small>${plural(n, 'суперник', 'суперники', 'суперників')}</small>`]), 'f', big ? cfg.bigFoes : cfg.foes);
  const seats = cfg.seats.slice(0, big ? 6 : 4); $('seats').innerHTML = seats.map(([n, t], i) => `<div class="seat ${t === '-' ? 'off' : ''}"><i style="background:${PLAYER[i].css}"></i><input id="nm${i}" maxlength="14" autocomplete="off" aria-label="Ім'я гравця ${i + 1}" value="${esc(n)}"><select id="ty${i}" aria-label="Хто керує гравцем ${i + 1}"><option value="h">Людина</option><option value="b">Комп'ютер</option><option value="-">Не грає</option></select></div>`).join('');
  seats.forEach(([, t], i) => { $('ty' + i).value = t; $('ty' + i).onchange = e => { cfg.seats[i][1] = e.target.value; e.target.parentNode.classList.toggle('off', e.target.value === '-'); check(); prefs(); }; $('nm' + i).oninput = e => { cfg.seats[i][0] = e.target.value; prefs(); }; });
  $('maps').className = big ? 'bigland' : 'maps'; $('maps').innerHTML = big ? `${miniMap(MAPS[BIG].rows)}<div><b>${MAPS[BIG].name}</b><p>${MAPS[BIG].note}. Коли хтось завершує хід, решта по черзі може будувати й купувати картки, а тоді кубики кидає наступний.</p></div>` : Object.entries(MAPS).filter(([, x]) => !x.old && !x.big).map(([k, x]) => `<button type="button" data-m="${k}" aria-pressed="${land.map === k}">${miniMap(x.rows)}<span>${x.name}</span><small>${x.note}</small></button>`).join('');
  $('goal').innerHTML = pressed([[8, '8 <small>швидко</small>'], [10, '10 <small>звично</small>'], [12, '12 <small>довго</small>']], 'g', land.goal);
  $('dice').innerHTML = pressed([[true, 'Рівні <small>колода з 36 кидків</small>'], [false, 'Звичайні <small>чиста випадковість</small>']], 'e', land.even);
  $('paneTime').hidden = m !== 'net'; $('time').innerHTML = pressed(TIMES, 't', land.time ?? 0);
  $('priv').checked = privacy; if (m === 'net') netPane(); check();
}
const check = () => {
  if (!W) return; const m = cfg.mode, [least, most] = Rules.party(landNow()), n = m === 'hot' ? cfg.seats.slice(0, most).filter(s => s[1] !== '-').length : m === 'net' && room ? room.seats.filter(Boolean).length : least, few = n < least, want = least > 2 ? `Для великої партії потрібно щонайменше п’ять гравців, зараз ${n}.` : '';
  const s = $('start'); s.disabled = few; s.hidden = m === 'net' && (!Link.here || !!(room && room.you !== room.host)); s.textContent = m === 'net' && !room ? 'Створити кімнату' : 'Почати партію';
  $('wait').textContent = few ? (m === 'net' ? `${want} Зачекайте на гравців або додайте комп’ютер.` : want || 'Потрібно щонайменше два гравці.') : ''; again();
};
/* the button that returns to an unfinished game */
const again = () => { const last = Link.here && !room && Link.seats().find(s => s.code !== asked); $('resume').hidden = cfg.mode === 'net' ? !last : cfg.mode === 'hot' ? !saved() || saved().solo : !saved()?.solo; $('resume').textContent = cfg.mode === 'net' ? 'Повернутися до кімнати ' + (last?.code || '') : 'Продовжити збережену'; };
$('modes').onclick = e => { const b = e.target.closest('[data-mode]'); if (!b || room) { if (b && b.dataset.mode !== 'net') $('wait').textContent = 'Спершу вийдіть із кімнати.'; return; } cfg.mode = b.dataset.mode; menu(); prefs(); };
$('party').onclick = e => { const b = e.target.closest('[data-p]'); if (!b) return; cfg.big = b.dataset.p === 'true'; prefs(); room ? ask('setup', { map: cfg.big ? BIG : cfg.map }) : menu(); };
$('foes').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { cfg[cfg.big ? 'bigFoes' : 'foes'] = +b.dataset.f; menu(); prefs(); } };
$('soloName').oninput = e => { cfg.name = e.target.value; prefs(); };

/* ── rooms ── */
let rooms = null, poll = 0, asked = /^#[A-Z]{4,6}$/.test(location.hash) ? location.hash.slice(1) : '';
function netPane() {
  const el = $('paneNet'); if (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && !room) return netList();
  if (!Link.here) { el.innerHTML = `<h2>Як зіграти по мережі</h2><p>Один комп’ютер запускає сервер гри, решта під’єднується з телефонів чи ноутбуків у тому самому Wi-Fi. Ця сторінка відкрита без сервера, тож:</p><ol><li>Завантажте гру з <a href="https://github.com/konstantinkonstantinovich/sloboda" target="_blank" rel="noopener">GitHub</a> і встановіть Node.js.</li><li>У папці гри виконайте <code>npm start</code>.</li><li>Відкрийте на кожному пристрої адресу, яку покаже термінал.</li></ol>`; return; }
  if (!room) { el.innerHTML = `<label class="field">Ваше ім’я<input id="netName" maxlength="14" autocomplete="off" value="${esc(cfg.name)}"></label><h2 id="roomHead">Відкриті кімнати</h2><label class="field" id="codeRow" hidden>Код кімнати із запрошення<input id="roomCode" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(asked)}"></label><div id="roomList" style="margin-top:10px"></div>`; $('roomCode').oninput = e => { const v = e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); if (v.length === 6) { asked = v; again(); netPoll(); } else if (asked) { asked = ''; if (rooms) rooms.rooms = []; again(); netList(); } }; $('netName').oninput = e => { cfg.name = e.target.value; prefs(); }; netList(); return; }
  const host = room.you === room.host, url = (rooms?.urls?.find(u => u === location.origin) || (/localhost|127\.0\.0\.1/.test(location.hostname) && rooms?.urls?.[0]) || location.origin) + '/#' + room.code;
  el.innerHTML = `<h2>Кімната <span class="copy">${room.code}</span></h2><div class="invite"><div>${rooms?.private ? 'Надішліть це посилання друзям' : 'Відкрийте на іншому пристрої в цьому Wi-Fi'}<b class="copy">${esc(url)}</b></div><div id="qr"></div></div>
    ${room.seats.map((s, i) => `<div class="room ${s ? '' : 'free'}"><i style="background:${PLAYER[i].css}"></i><div>${s ? esc(s.name) : 'Вільне місце'}<small>${!s ? 'чекаємо на гравця' : [i === room.you && 'це ви', s.bot && 'комп’ютер', i === room.host && 'господар кімнати', !s.bot && !s.online && 'немає зв’язку'].filter(Boolean).join(', ') || 'на зв’язку'}</small></div>${!host || i === room.you ? '' : s ? `<button type="button" data-free="${i}">Звільнити</button>` : `<button type="button" data-bot="${i}">Комп’ютер</button>`}</div>`).join('')}
    ${host ? '' : `<p class="note">${esc(MAPS[room.map].name)}, до ${room.goal} слави, ${timeText(room.time)}, кубики ${room.even ? 'рівні' : 'звичайні'}. Партію почне ${esc(room.seats[room.host]?.name || 'господар')}.</p>`}<div class="acts"><button type="button" data-leave>Вийти з кімнати</button></div>`;
  qr(url);
}
function netList() {
  const el = $('roomList'); if (!el) return; const list = rooms?.rooms || [], hidden = !!rooms?.private;
  $('codeRow').hidden = !hidden; $('roomHead').textContent = hidden ? 'Приєднатися за кодом' : 'Відкриті кімнати';
  el.innerHTML = rooms?.error ? `<p class="note">${esc(rooms.error)}</p>` : list.map(r => `<div class="room"><i style="background:var(--ink)"></i><div>${esc(r.host || '?')}, кімната ${esc(r.code)}<small>${esc(MAPS[r.map]?.name || '')}, до ${+r.goal} слави, ${timeText(+r.time || 0)}, гравців: ${+r.taken} з ${+r.seats || 4}</small></div><button type="button" class="${r.code === asked ? 'go' : ''}" data-join="${esc(r.code)}">Приєднатися</button></div>`).join('') || `<p class="note">${rooms?.missing ? rooms.missing : !hidden ? 'Поки що немає. Створіть свою або зачекайте, доки її створить хтось інший.' : 'Відкрийте посилання-запрошення, впишіть код або створіть свою кімнату.'}</p>`;
}
async function netPoll() { clearTimeout(poll); if (cfg.mode === 'net' && Link.here && !G && !$('title').hidden) { const r = await Link.call('rooms'); if (asked && r.rooms && !r.rooms.some(x => x.code === asked)) { const found = await Link.call('rooms/' + asked); if (found.error) r.missing = `Кімната ${esc(asked)}: ${esc(found.error)}`; else r.rooms = [found]; } rooms = r; if (!room && !G) netList(); } poll = setTimeout(netPoll, 2500); }
let qrFor = '', qrSvg = '';
function qr(url) { // drawn by a small library from the CDN; without it the address alone is enough
  const put = () => { const el = $('qr'); if (el) el.innerHTML = qrSvg; }; if (qrFor === url) return put();
  const draw = () => { try { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`; qrFor = url; qrSvg = `<svg viewBox="0 0 ${n + 6} ${n + 6}" role="img" aria-label="QR-код з адресою кімнати" shape-rendering="crispEdges"><path fill="#14212b" d="${d}"/></svg>`; put(); } catch {} };
  if (window.qrcode) return draw(); const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'; s.onload = draw; document.head.append(s);
}
$('paneNet').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset; Sound.wake();
  if (d.join) return enter(await Link.call(`rooms/${d.join}/join`, { name: cfg.name }));
  if (d.bot) ask('bot', { seat: +d.bot, on: true }); if (d.free) ask('bot', { seat: +d.free, on: false });
  if ('leave' in d) { await net?.do('leave'); quit(true); menu(); }
};
/* sends a request to the room and shows the refusal, if any */
async function ask(op, data) { const r = await net.do(op, data); if (r.error) { G ? toast(esc(r.error)) : $('wait').textContent = r.error; } return !r.error; }
function enter(r) {
  if (!r || r.error) { $('wait').textContent = r?.error || ''; return; } net?.close(); net = new Link(r, heard);
  asked = r.code; if (location.hash !== '#' + r.code) history.replaceState(null, '', '#' + r.code); // the address names the room, so a reload returns to it and nowhere else
}
/* an invitation opened while the page is already running */
addEventListener('hashchange', () => {
  const code = /^#[A-Z]{4,6}$/.test(location.hash) ? location.hash.slice(1) : ''; if (!Link.here || !code || code === net?.code || !W) return;
  if (net) quit(false); if (G) leaveTable(); $('dlg').close(); if ($('curtain').open) $('curtain').close(); asked = code; cfg.mode = 'net'; menu(); const seat = Link.seat(code); seat ? enter(seat) : netPoll();
});
function quit(forget) { net?.close(forget); net = room = null; reTrade = null; if (location.hash) history.replaceState(null, '', location.pathname); asked = ''; }

/* ── messages from the server ── */
/* the server was updated while the page stayed open: load the new page, once per version */
function fresh(v) { try { if (sessionStorage.getItem('sloboda.fresh') === v) return false; sessionStorage.setItem('sloboda.fresh', v); } catch { return false; } location.reload(); return true; }
function heard(m) {
  if (m.version && m.version !== VERSION && fresh(m.version)) return;
  if (m.t === 'lobby') { if (G) leaveTable(); room = m; cfg.mode = 'net'; if (!rooms) Link.call('rooms').then(r => { rooms = r; if (room) netPane(); }); return menu(); }
  if (m.t === 'game') { room = null; if (G && net.seq === m.seq && !net.queue.length) { net.host = m.host; people(m.crowd); busy = false; next(); return tabled(m.table); } Object.assign(net, { me: m.me, seq: m.seq, host: m.host, crowd: m.crowd, table: null, queue: [], code: m.code }); G = m.G; const log = m.history.flatMap(lines); begin(Object.assign(m.G, { log })); return tabled(m.table); }
  if (m.t === 'act') { tabled(m.table); net.queue.push(m); return pump(); }
  if (m.t === 'people') { net.host = m.host; return people(m.crowd); }
  if (m.t === 'table') return tabled(m.table);
  if (m.t === 'note') return G && toast(esc(m.text));
  if (m.t === 'down') return G ? hint('Зв’язок утрачено, відновлюємо…') : ($('wait').textContent = 'Зв’язок утрачено, відновлюємо…');
  if (m.t === 'up') return G ? hint('') : check();
  if (m.t === 'closed') { quit(true); if (G) leaveTable(); menu(); $('wait').textContent = m.why || 'Кімнату закрито.'; }
}
function people(crowd) { if (!G) return; net.crowd = crowd; crowd.forEach((c, i) => { G.players[i].bot = c.bot; }); draw(); }
/* plays the received moves one after another; a device that fell far behind jumps to the latest state */
async function pump() {
  if (net.pumping) return; net.pumping = true; const me = epoch, mine = net;
  while (net === mine && net.queue.length && epoch === me) {
    if (net.queue.length > 8) { const all = net.queue.splice(0), last = all[all.length - 1], log = G.log; G = last.G; all.forEach(m => m.ev.forEach(x => log.push(...lines(x)))); net.seq = last.seq; G.log = log.slice(-120); net.pumping = false; return begin(G); }
    const m = net.queue.shift(), log = G.log; G = Object.assign(m.G, { log }); net.seq = m.seq; busy = true; if (m.ev.some(x => x.t === 'dice' || x.t === 'build')) hint('');
    const rush = net.queue.length > 2; for (const x of m.ev) { W.speed = W.base * (rush && x.t !== 'build' ? 3 : 1); await show(x); // construction is never hurried
      if (epoch !== me) { mine.pumping = false; return; } record(x); } W.speed = W.base;
    if (!net?.queue.length) { busy = false; next(); } if (reTrade && $('dlg').open) reTrade();
  }
  mine.pumping = false;
}
$('maps').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; if (room) return ask('setup', { map: b.dataset.m }); cfg.map = b.dataset.m; menu(); prefs(); };
$('goal').onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; if (room) return ask('setup', { goal: +b.dataset.g }); cfg.goal = +b.dataset.g; menu(); prefs(); };
$('dice').onclick = e => { const b = e.target.closest('[data-e]'); if (!b) return; cfg.even = b.dataset.e === 'true'; prefs(); room ? ask('setup', { even: cfg.even }) : menu(); };
$('time').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; cfg.time = +b.dataset.t; prefs(); room ? ask('setup', { time: cfg.time }) : menu(); };
$('priv').onchange = e => { privacy = e.target.checked; prefs(); };
$('howto').onclick = () => rules();
$('setup').onsubmit = async e => {
  e.preventDefault(); if ($('start').hidden || $('start').disabled) return; Sound.wake(); const m = cfg.mode;
  if (m === 'net') return room ? ask('start') : enter(await Link.call('rooms', { name: cfg.name, map: landNow(), goal: cfg.goal, even: cfg.even, time: cfg.time }));
  const map = landNow(), [least, most] = Rules.party(map), names = BOTS.filter(n => n !== cfg.name.trim());
  const players = m === 'solo' ? [{ name: cfg.name.trim() || 'Ви', color: 0, bot: false }, ...names.slice(0, cfg.big ? cfg.bigFoes : cfg.foes).map((name, i) => ({ name, color: i + 1, bot: true }))]
    : cfg.seats.slice(0, most).map(([n, t], i) => ({ name: n.trim() || 'Гравець ' + (i + 1), color: i, bot: t === 'b', t })).filter(p => p.t !== '-'); if (players.length < least) return;
  begin(Object.assign(Rules.newGame({ map, goal: cfg.goal, even: cfg.even, players }), { log: [], solo: m === 'solo' }));
};
const saved = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); return s?.v === 1 && MAPS[s.map] && s.phase !== 'over' ? Rules.upgrade(s) : null; } catch { return null; } };
const save = () => { if (net) return; try { G.phase === 'over' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, JSON.stringify(G)); } catch {} };
$('resume').onclick = () => { Sound.wake(); if (cfg.mode === 'net') return enter(Link.seats().find(s => s.code !== asked)); const s = saved(); if (s) begin(s); };

function begin(g) {
  look?.settle(1.5); // the first frames of a new land say nothing about the speed of the device
  G = g; epoch++; busy = false; mode = null; seen = -1; wish = null; hush.clear(); open = false; W.idle = false; W.homeSave = null; W.dshow = 0; $('title').hidden = true; $('hud').hidden = false; draw(); W.setGame(G); size(); toast(''); save(); next();
}
function toMenu() { if (net) quit(false); leaveTable(); menu(); }
function leaveTable() { epoch++; G = null; busy = false; W.anims.clear(); W.clearMarks(); W.dshow = 0; $('dlg').close(); $('hud').hidden = true; $('title').hidden = false; hint(''); toast(''); offers(); tick(); demo(); }
function demo() { // a settled land is shown behind the menu
  let g = Rules.newGame({ map: 'pidkova', goal: 10, seed: 2024, players: [0, 1, 2, 3].map(i => ({ name: '', color: i, bot: true })) }); while (g.turn < 60 && g.phase !== 'over') Rules.act(g, Rules.bot(g));
  W.setGame(g); W.idle = true; size();
}

/* ── drawing the interface ── */
const col = p => PLAYER[G.players[p].color], who = p => `<b style="color:${p >= 0 ? '#fff' : ''}">${esc(G.players[p].name)}</b>`;
const humans = () => G.players.map((p, i) => i).filter(i => !G.players[i].bot);
function viewer() { if (net) return net.me; const h = humans(); if (h.length === 1) return h[0]; const a = Rules.actor(G); return !G.players[a].bot && (open || !privacy || G.turn === 0) ? a : -1; }
function draw() {
  if (!G) return; const setup = G.turn === 0; if ($('bar').hidden !== setup) { $('bar').hidden = setup; if (!setup) requestAnimationFrame(() => G && size()); }
  const a = Rules.actor(G), me = viewer(), c = col(a), R = document.documentElement.style; R.setProperty('--me', c.css); R.setProperty('--meink', c.ink);
  $('players').classList.toggle('many', G.players.length > 4); $('players').innerHTML = G.players.map((p, i) => { const k = col(i), t = Rules.score(G, i, i !== me); return `<div class="pl ${i === a ? 'on' : ''} ${net && !net.crowd?.[i]?.online ? 'off' : ''}" id="pl${i}" style="--c:${k.css};--ci:${k.ink}" title="${esc(p.name)}"><div class="sc" aria-label="Слава">${t}</div><div><div class="nm">${esc(p.name)}</div><div class="st"><span title="Ресурси в руці"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 8l8-4 8 4v9l-8 4-8-4z"/></svg><b>${sum(p.res)}</b></span><span class="opt" title="Картки">${GLYPH.card}<b>${p.cards.length}</b></span><span title="Найдовший шлях" class="${G.long === i ? 'has' : 'opt opt2'}">${GLYPH.road}<b>${p.road}</b></span><span title="Зіграні дружинники" class="${G.guard === i ? 'has' : 'opt opt2'}">${GLYPH.guard}<b>${p.guards}</b></span></div></div></div>`; }).join('');
  const P = me >= 0 ? G.players[me] : null, mine = me === a && !busy, main = mine && G.phase === 'main' && G.cur === me && !G.free, between = G.phase === 'extra', lay = main || (mine && between);
  $('hand').innerHTML = P ? P.res.map((n, i) => `<div class="${n ? '' : 'zero'}" id="hr${i}">${iconSVG(i)}<b>${n}</b>${RES[i]}</div>`).join('') : `<p>${G.players[a].bot ? 'Ходить ' + esc(G.players[a].name) + ', керує комп’ютер.' : 'Ресурси приховано.'}</p>`;
  $('builds').innerHTML = ['road', 'hutir', 'town', 'card'].map(k => {
    const left = k === 'card' ? G.deck.length : LIMIT[k] - (k === 'road' ? Rules.roadsOf(G, Math.max(0, me)) : Rules.count(G, Math.max(0, me), k === 'town'));
    const ok = lay && Rules.can(G, me, k) && (k === 'card' ? G.deck.length : Rules.spots(G, me, k).length);
    // one icon per unit of the price: in colour when the player has it, grey when it is missing
    const cost = COST[k].map((n, i) => Array.from({ length: n }, (_, u) => `<span class="unit ${P && P.res[i] <= u ? 'lack' : ''}">${iconSVG(i)}</span>`).join('')).join('');
    const lack = P ? COST[k].map((n, i) => Math.max(0, n - P.res[i])) : [], miss = sum(lack) ? '. Бракує: ' + list(lack) : '';
    return `<button data-b="${k}" ${ok ? '' : 'disabled'} aria-pressed="${mode === k}" aria-label="${NAME[k]}: ${COST[k].map((n, i) => (n ? n + ' ' + RES[i] : '')).filter(Boolean).join(', ')}${miss}">${GLYPH[k]}<span>${NAME[k]}</span><span class="cost">${cost}</span>${me >= 0 ? `<span class="n" title="Залишилось">${left}</span>` : ''}</button>`;
  }).join('') + `<button data-b="swap" ${P && sum(P.res) && (main || (net && G.cur !== me && G.phase !== 'over')) ? '' : 'disabled'}>${GLYPH.swap}<span>Обмін</span><span class="cost"></span></button><button data-b="mine" ${P && P.cards.length ? '' : 'disabled'}>${GLYPH.hand}<span>Мої картки</span><span class="cost">${P ? P.cards.length : ''}</span></button>`;
  const M = $('main'), hum = me === a; M.disabled = G.phase !== 'over' && !(hum && !busy && !mode && ['roll', 'main', 'extra'].includes(G.phase) && !G.free);
  M.innerHTML = net && !hum && G.phase !== 'over' ? `${between ? 'Будує' : 'Ходить'}<br> ${esc(G.players[a].name)}` : G.phase === 'over' ? 'Нова<br> партія' : G.phase === 'roll' ? 'Кинути<br> кубики' : G.phase === 'main' && hum ? 'Завершити<br> хід' : between && hum ? 'Далі' : 'Зачекайте'; if (G.dice && !['roll', 'over'].includes(G.phase)) M.innerHTML += `<small>випало ${sum(G.dice)}</small>`; if (net) offers();
}
let tt; function toast(html, ms = 3600) { clearTimeout(tt); $('toast').innerHTML = html; if (html) tt = setTimeout(() => { $('toast').innerHTML = ''; }, ms); }
const log = (p, text) => { (G.log ||= []).push([p, text]); if (G.log.length > 120) G.log.shift(); };
/* the text of an event for the log: pairs of player and phrase */
const BUILT = { road: 'прокладає шлях', hutir: 'ставить хутір', town: 'розбудовує містечко' };
function lines(e) {
  const n = i => G.players[i].name;
  switch (e.t) {
    case 'build': return [[e.p, BUILT[e.k]]];
    case 'dice': return [[e.p ?? G.cur, 'кидає кубики: ' + sum(e.d)]];
    case 'gain': { const by = {}; e.list.forEach(o => { (by[o.p] ||= [0, 0, 0, 0, 0])[o.r] += o.n; }); return Object.entries(by).map(([p, r]) => [+p, 'отримує ' + list(r)]); }
    case 'seven': return [[e.p ?? G.cur, 'накликає набіг']];
    case 'raid': return [[e.p, 'проганяє печенігів на іншу землю']];
    case 'steal': return [[e.to, `забирає ресурс у гравця ${n(e.from)}`]];
    case 'discard': return [[e.p, `втрачає ${e.n} ${plural(e.n, 'ресурс', 'ресурси', 'ресурсів')} через набіг`]];
    case 'buy': return [[e.p, 'купує картку']];
    case 'play': return [[e.p, `грає картку «${CARDS[e.k].name}»`]];
    case 'bank': return [[e.p, `міняє в коморі ${e.r} ${Rules.RES_GEN[e.give]} на ${Rules.RES_ACC[e.get]}`]];
    case 'trade': return [[e.p, `віддає ${list(e.give)} і отримує ${list(e.get)} від гравця ${n(e.with)}`]];
    case 'late': return [[e.p, e.between ? 'не встигає збудувати щось між ходами' : 'не встигає, хід завершує гра']];
    case 'award': return e.p >= 0 ? [[e.p, e.k === 'long' ? 'має найдовший шлях: +2 слави' : 'здобуває звання «Захисник краю»: +2 слави']] : [];
    default: return [];
  }
}
const record = e => lines(e).forEach(([p, t]) => log(p, t));
const tell = e => { const l = lines(e)[0]; if (l) say(...l); };
function say(p, text, html) { toast(html || `<b>${esc(G.players[p].name)}</b> ${esc(text)}`); }
function hint(text, cancel, pass) { $('pass').hidden = !pass; $('hint').hidden = !text; $('hint').firstElementChild.textContent = text || ''; $('cancel').hidden = !cancel; $('hint').style.paddingRight = cancel || pass ? '' : '16px'; }

/* ── choosing a spot ── */
const ASK = { hutir: 'Оберіть перехрестя для хутора', road: 'Оберіть межу для шляху', town: 'Оберіть хутір, що стане містечком', raid: 'На яку землю прогнати печенігів?' };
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
const unchoose = () => { stopChoose(); draw(); if (G.phase === 'extra') act(); };
$('cancel').onclick = unchoose;
$('pass').onclick = () => { if (busy || G?.phase !== 'extra') return; hush.add(G.cur); dispatch({ t: 'end' }); };
addEventListener('keydown', e => {
  if (!G || $('hud').hidden || document.querySelector('dialog[open]') || /INPUT|SELECT/.test(e.target.tagName)) return;
  if (mode) { const n = W.marks.length; if (/^Arrow(Right|Down)$/.test(e.key)) { W.hot = (W.hot + 1) % n; e.preventDefault(); } else if (/^Arrow(Left|Up)$/.test(e.key)) { W.hot = (W.hot - 1 + n) % n; e.preventDefault(); } else if (e.key === 'Enter' && W.hot >= 0) { e.preventDefault(); place(W.hot); } else if (e.key === 'Escape' && !$('cancel').hidden) $('cancel').click(); return; }
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('main').click(); }
  const k = { 1: 'road', 2: 'hutir', 3: 'town', 4: 'card', 5: 'swap', 6: 'mine' }[e.key]; if (k) $('builds').querySelector(`[data-b=${k}]`).click();
});
$('builds').onclick = e => { const k = e.target.closest('button')?.dataset.b; if (!k || (busy && !(net && k === 'swap' && G.cur !== net.me))) return; if (k === 'swap') return trade(); if (k === 'mine') return cards(); if (mode === k) return unchoose(); if (k === 'card') { stopChoose(); return dispatch({ t: 'buy' }); } stopChoose(); choose(k, true); };
$('main').onclick = () => { if (busy || !G || $('main').disabled) return; if (G.phase === 'over') return toMenu(); Sound.wake(); dispatch({ t: G.phase === 'roll' ? 'roll' : 'end' }); };

/* ── actions and how they are shown ── */
async function dispatch(a) {
  if (busy || !G) return; const me = epoch; if (net) { busy = true; draw(); if (!await ask('act', { action: a }) && epoch === me && !net?.pumping) { busy = false; next(); } return; } let ev; try { ev = Rules.act(G, a); } catch (e) { toast(esc(e.message)); return next(); }
  busy = true; const after = G; save(); try { for (const x of ev) { await show(x); if (epoch !== me) return; record(x); } } finally { if (epoch === me) busy = false; } if (G === after) { save(); next(); }
}
function flyRes(r, from, to, delay = 0) {
  if (RM || !from || !to) return; const d = document.createElement('div'); d.className = 'fly'; d.innerHTML = iconSVG(r); document.body.append(d); const b = to.getBoundingClientRect(), x1 = b.left + b.width / 2 - 17, y1 = b.top + b.height / 2 - 17, mx = (from.x + x1) / 2, my = Math.min(from.y, y1) - 70;
  const an = d.animate([{ transform: `translate(${from.x - 17}px,${from.y - 17}px) scale(.2)`, opacity: 0 }, { transform: `translate(${from.x - 17}px,${from.y - 60}px) scale(1.35)`, opacity: 1, offset: 0.3 }, { transform: `translate(${mx}px,${my}px) scale(1.1)`, opacity: 1, offset: 0.62 }, { transform: `translate(${x1}px,${y1}px) scale(.55)`, opacity: 0.9 }], { duration: 1150 / W.speed, delay: delay / W.speed, easing: 'ease-in-out', fill: 'both' }); an.onfinish = () => { d.remove(); Sound.play('coin'); };
}
const cen = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
const slot = (p, r) => (p === viewer() && !$('bar').hidden ? $('hr' + r) : $('pl' + p));
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c);
const list = r => r.map((n, i) => (n ? `${n} ${n === 1 ? Rules.RES_ACC[i] : Rules.RES_GEN[i]}` : '')).filter(Boolean).join(', ');
async function show(e) {
  const T = Rules.topo(G.map);
  if (e.t === 'build') {
    const V = e.k === 'road' ? T.edges[e.at] : T.verts[e.at]; draw(); tell(e);
    W.watch(V.x, V.z, e.k); await W.build(e.k, G.players[e.p].color, e.at, true, false, W.follow ? 0.42 : 0); draw();
    if (!(e.k === 'hutir' && G.phase === 'setupR')) { await wait(260); W.unwatch(); }
  } else if (e.t === 'dice') { hint(''); document.querySelectorAll('#bar button').forEach(b => { b.disabled = true; }); await W.roll(e.d); toast(`<b>${esc(G.players[e.p].name)}</b>: випало ${sum(e.d)}`); await wait(720); W.hideDice(); await wait(200); }
  else if (e.t === 'gain') {
    if (e.hit.length) W.glow(e.hit.filter(h => !h.blocked).map(h => h.tile)); let k = 0;
    e.list.forEach(o => { const t = T.tiles[o.tile], s = W.project(t.x, 1.4, t.z); for (let i = 0; i < o.n; i++) flyRes(o.r, s, slot(o.p, o.r), 90 * k++); });
    if (e.hit.some(h => h.blocked)) toast('Цю землю тримають печеніги: врожаю немає'); else if (e.hit.length && !e.list.length) toast('На цих землях ще ніхто не живе'); if (k) { await wait(900 + 90 * k); } draw();
  } else if (e.t === 'seven') { toast('Випало 7: <b>печеніги</b> рушають у набіг'); Sound.play('horn'); await wait(700); }
  else if (e.t === 'raid') { tell(e); await W.raid(e.to); }
  else if (e.t === 'steal') { const v = viewer(), vis = e.r !== undefined && (v === e.to || v === e.from); if (e.r !== undefined) flyRes(e.r, cen($('pl' + e.from)), slot(e.to, e.r)); say(e.to, '', `<b>${esc(G.players[e.to].name)}</b> забирає ${vis ? Rules.RES_ACC[e.r] : 'ресурс'} у гравця <b>${esc(G.players[e.from].name)}</b>`); await wait(900); draw(); }
  else if (e.t === 'discard') { tell(e); draw(); }
  else if (e.t === 'buy') { draw(); tell(e); if (e.p === viewer() && e.k) toast(`Ваша картка: <b>${CARDS[e.k].name}</b>`, 5000); await wait(500); }
  else if (e.t === 'play') { tell(e); draw(); await wait(900); }
  else if (e.t === 'take') { let k = 0; e.res.forEach((n, i) => { while (n--) flyRes(i, { x: innerWidth / 2, y: innerHeight / 2 }, slot(e.p, i), 120 * k++); }); await wait(900); draw(); }
  else if (e.t === 'bank') { flyRes(e.get, { x: innerWidth / 2, y: innerHeight * 0.6 }, slot(e.p, e.get)); tell(e); draw(); await wait(700); }
  else if (e.t === 'trade') { tell(e); e.get.forEach((n, i) => { while (n--) flyRes(i, cen($('pl' + e.with)), slot(e.p, i)); }); e.give.forEach((n, i) => { while (n--) flyRes(i, cen($('pl' + e.p)), $('pl' + e.with), 150); }); await wait(900); draw(); }
  else if (e.t === 'late') { if (e.p === net?.me) { if ($('dlg').open && ['trade', 'discard', 'victim', 'cards'].includes(kind)) $('dlg').close(); stopChoose(); toast(e.between ? 'Час на будівництво вийшов' : 'Час вийшов: гра завершує ваш хід'); } else tell(e); await wait(800); }
  else if (e.t === 'award') { tell(e); draw(); await wait(1100); }
  else if (e.t === 'win') { Sound.play('win'); draw(); }
}

/* ── whose turn it is ── */
async function next() {
  const me = epoch; stopChoose(); draw(); if (G.phase === 'over') return finale(); if (net) return netNext(); const a = Rules.actor(G), P = G.players[a];
  if (G.phase === 'roll') hush.delete(a);
  if (P.bot) { stopChoose(); await wait(G.phase === 'roll' ? 650 : 380); if (epoch === me && !busy && G && G.players[Rules.actor(G)].bot) dispatch(Rules.bot(G)); return; }
  if (G.phase === 'extra') { // building between the turns: one question for the whole table instead of a curtain for everybody
    if (hush.has(a)) return dispatch({ t: 'end' });
    if (humans().length > 1) {
      if (wish?.turn !== G.turn || (wish.p >= 0 && wish.p !== a && !G.line.includes(wish.p))) { open = false; draw(); const p = await builders([a, ...G.line.filter(q => !G.players[q].bot && Rules.able(G, q))]); if (epoch !== me) return; wish = { turn: G.turn, p }; }
      if (wish.p !== a) return dispatch({ t: 'end' });
    } else if (seen !== a) Sound.play('turn');
    seen = a;
  }
  if (seen !== a) {
    open = false; seen = a; stopChoose();
    if (privacy && humans().length > 1 && G.turn > 0) { draw(); await curtain(a, G.phase === 'discard'); if (epoch !== me) return; } else { toast(`Хід: <b>${esc(P.name)}</b>`); } Sound.play('turn');
  }
  open = true; draw(); act();
}
/* over the network everyone sees the table all the time and waits for their own turn */
function netNext() {
  const a = Rules.actor(G), me = net.me; open = true;
  if (G.phase === 'discard') { if (G.need[me] > 0) { if (kind !== 'discard' || !$('dlg').open) discard(me); } else hint(`Чекаємо, поки ${G.players[a].name} віддасть половину ресурсів`); return; }
  if (G.phase === 'roll') hush.delete(a);
  if (G.phase === 'extra') { seen = a; if (a !== me) return; if (hush.has(me)) return dispatch({ t: 'end' }); if (net.asked !== G.turn) { net.asked = G.turn; Sound.play('turn'); navigator.vibrate?.(30); } return act(); }
  if (seen !== a || (seen === a && a === me && net.told !== G.turn)) { seen = a; net.told = G.turn; toast(a === me ? '<b>Ваш хід</b>' : `Хід: <b>${esc(G.players[a].name)}</b>`); if (a === me) { Sound.play('turn'); navigator.vibrate?.(60); } }
  if (a === me) act();
}
/* offers the active player what the phase calls for */
function act() {
  const a = Rules.actor(G);
  if (G.phase === 'setupH') choose('hutir'); else if (G.phase === 'setupR') choose('road'); else if (G.phase === 'raid') choose('raid'); else if (G.phase === 'steal') victim(); else if (G.phase === 'discard') discard(a); else if (G.free > 0) choose('road'); else if (G.phase === 'extra') hint('Між ходами можна будувати й купувати картки', false, !!net || humans().length < 2);
}
/* one screen, building between the turns: whoever wants to build presses their own name */
function builders(list) {
  const d = $('curtain'); document.documentElement.style.setProperty('--me', 'var(--ink)'); document.documentElement.style.setProperty('--meink', '#fff');
  d.innerHTML = `<h2>Хто будує між ходами?</h2><p>Хід завершено: ${esc(G.players[G.whose].name)}. Візьміть екран і натисніть своє ім’я, щоб побачити ресурси.</p><div class="who">${list.map(q => `<button data-q="${q}" style="--c:${col(q).css};--ci:${col(q).ink}">${esc(G.players[q].name)}</button>`).join('')}<button data-q="-1" class="none">Ніхто, граємо далі</button></div>`;
  d.oncancel = e => e.preventDefault(); d.showModal(); return new Promise(r => { d.querySelectorAll('button').forEach(b => { b.onclick = () => { d.close(); Sound.wake(); r(+b.dataset.q); }; }); });
}
function curtain(p, storm) {
  const d = $('curtain'), c = col(p); document.documentElement.style.setProperty('--me', c.css); document.documentElement.style.setProperty('--meink', c.ink);
  d.innerHTML = `<h2>${esc(G.players[p].name)}</h2><p>${storm ? 'Печеніги грабують комори. ' : 'Ваш хід. '}Передайте екран цьому гравцеві.</p><button autofocus>Це я, показати ресурси</button>`; d.oncancel = e => e.preventDefault(); d.showModal();
  return new Promise(r => { d.querySelector('button').onclick = () => { d.close(); Sound.wake(); r(); }; });
}

/* ── dialogs ── */
function dialog(html, lock, k = '') { const d = $('dlg'), top = d.open && k && k === kind ? d.scrollTop : 0; kind = k; if (k !== 'trade') reTrade = null; d.innerHTML = html; d.oncancel = e => { if (lock) e.preventDefault(); }; d.onclick = e => { if (e.target.closest('[data-x]')) d.close(); }; if (!d.open) d.showModal(); d.scrollTop = top; return d; }
const steppers = (id, v, max, label) => `<div class="row5" data-s="${id}">${v.map((n, i) => `<div class="stp">${iconSVG(i)}<b>${n}</b>${label ? label(i) : RES[i]}<div><button data-i="${i}" data-d="-1" ${n ? '' : 'disabled'} aria-label="Менше: ${RES[i]}">−</button><button data-i="${i}" data-d="1" ${n < max(i) ? '' : 'disabled'} aria-label="Більше: ${RES[i]}">+</button></div></div>`).join('')}</div>`;
const onStep = (d, id, v, redraw) => { d.querySelector(`[data-s=${id}]`).onclick = e => { const b = e.target.closest('[data-d]'); if (b) { v[b.dataset.i] += +b.dataset.d; redraw(); d.querySelector(`[data-s=${id}] [data-i="${b.dataset.i}"][data-d="${b.dataset.d}"]:not(:disabled)`)?.focus(); } }; };
function discard(p) {
  const v = [0, 0, 0, 0, 0], need = G.need[p], P = G.players[p], re = () => { const left = need - sum(v), d = dialog(`<h2>${esc(P.name)}, печеніги грабують комору</h2><p>Випало 7, а у вас понад 7 ресурсів, тож половину доведеться віддати. ${left ? `Оберіть ще ${left}.` : 'Готово.'}</p><h3>Що віддаєте</h3>${steppers('a', v, i => (left ? P.res[i] : v[i]), i => 'з ' + P.res[i])}<div class="acts"><button class="go" id="ok" ${left ? 'disabled' : ''}>Віддати</button></div>`, true, 'discard'); onStep(d, 'a', v, re); $('ok').onclick = () => { d.close(); dispatch({ t: 'discard', p, res: v }); }; }; re();
}
function victim() { const d = dialog(`<h2>У кого забрати ресурс?</h2>${G.victims.map(q => `<div class="deal"><i style="background:${col(q).css}"></i><div>${esc(G.players[q].name)}<small>ресурсів: ${sum(G.players[q].res)}</small></div><button data-q="${q}">Забрати</button></div>`).join('')}`, true, 'victim'); d.querySelectorAll('[data-q]').forEach(b => { b.onclick = () => { d.close(); dispatch({ t: 'steal', p: +b.dataset.q }); }; }); }
/* the bank deal hidden in a pair of amounts, if there is one */
function bankDeal(give, get, r) { const gi = give.map((n, i) => i).filter(i => give[i]), ti = get.map((n, i) => i).filter(i => get[i]); return gi.length === 1 && ti.length === 1 && sum(get) === 1 && give[gi[0]] === r[gi[0]] ? { t: 'bank', give: gi[0], get: ti[0] } : null; }
const bankRow = (r, ok) => `<div class="deal"><i style="background:var(--ink)"></i><div>Комора<small>Один ресурс за: ${r.map((n, i) => `${n} ${Rules.RES_GEN[i]}`).join(', ')}</small></div><button data-w="bank" ${ok ? '' : 'disabled'}>Обміняти</button></div>`;
/* one screen: the players agree aloud and press the button */
function trade() {
  if (net) return tradeNet(); stopChoose(); draw(); const p = G.cur, P = G.players[p], give = [0, 0, 0, 0, 0], get = [0, 0, 0, 0, 0], r = Rules.rates(G, p);
  const re = () => {
    const bank = bankDeal(give, get, r), full = sum(give) && sum(get), row = (q, i) => {
      if (i === p) return ''; const has = full && get.every((n, k) => q.res[k] >= n), yes = q.bot ? has && Rules.wouldAccept(G, i, give, get) : has;
      return `<div class="deal"><i style="background:${col(i).css}"></i><div>${esc(q.name)}<small>${!full ? 'чекає на пропозицію' : !has ? 'не має таких ресурсів' : q.bot ? (yes ? 'згоден на угоду' : 'відмовляється') : 'натисніть, якщо гравець погодився вголос'}</small></div><button data-w="${i}" ${yes ? '' : 'disabled'}>Укласти угоду</button></div>`;
    };
    const d = dialog(`<h2>Обмін</h2><h3>Віддаєте</h3>${steppers('g', give, i => (get[i] ? 0 : P.res[i]), i => 'з ' + P.res[i])}<h3>Отримуєте</h3>${steppers('t', get, i => (give[i] ? 0 : 9))}
      <h3>З ким</h3>${bankRow(r, bank)}${G.players.map(row).join('')}<div class="acts"><button data-x>Закрити</button></div>`, false, 'trade');
    onStep(d, 'g', give, re); onStep(d, 't', get, re);
    d.querySelectorAll('[data-w]').forEach(b => { b.onclick = () => { d.close(); dispatch(b.dataset.w === 'bank' ? bank : { t: 'trade', with: +b.dataset.w, give, get }); }; });
  }; re();
}
/* over the network: the active player offers to everyone, the others only to the active player. The draft survives
   closing the window and the change of turns, so an offer can be prepared while waiting */
const draft = { give: [0, 0, 0, 0, 0], get: [0, 0, 0, 0, 0] };
function tradeNet() {
  if (G.cur === net.me) { stopChoose(); draw(); } let refused = '';
  const re = () => {
    const me = net.me, P = G.players[me], soon = G.phase === 'extra', turn = soon ? (G.whose + 1) % G.players.length : G.cur, mine = turn === me, to = G.players[turn], { give, get } = draft, t = net.table, max = mine ? t.limits.mine : t.limits.others, left = Math.max(0, max - (t.made[me] || 0));
    give.forEach((n, i) => { give[i] = Math.min(n, P.res[i]); }); const r = Rules.rates(G, me), bank = mine && G.phase === 'main' && !busy && bankDeal(give, get, r), ready = left && G.phase === 'main' && sum(give) && sum(get), waiting = t.offers.filter(o => o.from !== me && !(me in o.answers)).length;
    const note = refused || (!left ? 'на цей хід пропозиції вичерпано' : G.phase !== 'main' ? 'пропонувати можна після кидка кубиків' : mine ? `пропозицій на цей хід: ${left} з ${max}` : 'одна пропозиція за чужий хід');
    const d = dialog(`<h2>Обмін</h2>${waiting ? `<div class="deal"><i></i><div>Вам пропонують обмін</div><button data-x>Переглянути</button></div>` : ''}${mine ? '' : `<p>${soon ? 'Наступним' : 'Зараз'} ходить ${esc(to.name)}, тож обмін можливий лише з цим гравцем. Ресурсів на руках: ${sum(to.res)}.</p>`}<h3>Віддаєте</h3>${steppers('g', give, i => (get[i] ? 0 : P.res[i]), i => 'з ' + P.res[i])}<h3>Отримуєте</h3>${steppers('t', get, i => (give[i] ? 0 : 9))}
      <h3>З ким</h3>${mine ? bankRow(r, bank) : ''}<div class="deal"><i style="background:${mine ? 'var(--line)' : col(turn).css}"></i><div>${mine ? 'Усі гравці' : esc(to.name)}<small role="status">${esc(note)}</small></div><button id="propose" class="go" ${ready ? '' : 'disabled'}>Запропонувати</button></div><div class="acts"><button data-x>Закрити</button></div>`, false, 'trade');
    reTrade = re; const step = () => { refused = ''; re(); }; onStep(d, 'g', give, step); onStep(d, 't', get, step); const clear = () => { give.fill(0); get.fill(0); };
    $('propose').onclick = async () => { $('propose').disabled = true; const a = await net.do('offer', { give, get }); if (a.error) { refused = a.error; if (kind === 'trade' && d.open) re(); return; } clear(); if (kind === 'trade') d.close(); };
    if (mine) d.querySelector('[data-w=bank]').onclick = () => { d.close(); clear(); dispatch(bank); };
  }; re();
}

/* ── the table over the network: offers and the clock of the turn ── */
function tabled(t) {
  if (!net || !t) return; const known = new Set(net.table?.offers.map(o => o.id)), me = net.me; t.got = performance.now(); net.table = t;
  t.offers.forEach(o => { if (!known.has(o.id) && o.from !== me && G && !(me in o.answers)) { toast(`<b>${esc(G.players[o.from].name)}</b> пропонує вам обмін`); Sound.play('offer'); navigator.vibrate?.(40); } });
  offers(); tick(); if (reTrade && $('dlg').open) reTrade();
}
let shown = ''; // what the offer cards show now: they are redrawn only when something changes, so a press is never lost
function offers() {
  const t = G && net?.table, me = net?.me, P = t && G.players[me], name = i => esc(G.players[i].name), bag = (v, own) => v.map((n, i) => (n ? `<span class="chip ${own && P.res[i] < n ? 'lack' : ''}" title="${RES[i]}">${iconSVG(i)}<b>${own && P.res[i] < n ? P.res[i] + '/' : ''}${n}</b></span>` : '')).join('');
  const card = o => {
    const mine = o.from === me, said = o.answers[me]; if (!mine && said === false) return ''; const [plus, minus] = mine ? [o.get, o.give] : [o.give, o.get], can = P.res.every((n, i) => n >= minus[i]), ready = G.cur === me && G.phase === 'main' && !busy;
    const rows = !mine ? (said ? `<p>Ви погодилися, рішення за гравцем ${name(o.from)}.</p>` : '') : o.to !== null ? `<p>Чекаємо на відповідь: ${name(o.to)}.</p>` : G.players.map((q, i) => (i === me ? '' : `<div class="ans"><i style="background:${col(i).css}"></i><span>${name(i)}</span>${o.answers[i] ? `<button class="go" data-deal="${i}" ${ready ? '' : 'disabled'}>Обміняти</button>` : `<small>${o.answers[i] === false ? 'відмова' : 'думає'}</small>`}</div>`)).join('');
    return `<section class="offer" data-id="${o.id}" style="--c:${col(o.from).css}" aria-label="Пропозиція обміну"><header><b>${mine ? 'Ваша пропозиція' : name(o.from) + ' пропонує'}</b><time></time></header><div class="bags"><div><small>Отримаєте</small>${bag(plus)}</div><div><small>Віддасте</small>${bag(minus, true)}</div></div>${rows}
      <div class="acts">${mine ? '<button data-off>Скасувати</button>' : said ? '<button data-say="">Передумати</button>' : `<button class="go" data-say="1" ${can ? '' : 'disabled'}>${can ? 'Погодитися' : 'Бракує ресурсів'}</button><button data-say="">Відмовити</button>`}</div></section>`;
  };
  const html = t && G.phase !== 'over' ? t.offers.map(card).join('') : ''; if (html !== shown) { $('offers').innerHTML = shown = html; tick(); }
}
$('offers').onclick = e => {
  const b = e.target.closest('button'), o = b && net?.table?.offers.find(x => x.id === +b.closest('.offer').dataset.id); if (!o) return; Sound.wake(); const d = b.dataset;
  if ('off' in d) ask('cancel'); else if ('say' in d) ask('answer', { id: o.id, yes: !!d.say }); else if (!busy) { stopChoose(); dispatch({ t: 'trade', with: +d.deal, give: o.give, get: o.get }); }
};
let beat = 0; const clockText = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function tick() {
  const t = G && net?.table, c = G?.phase !== 'over' && t?.clock, el = $('clock'); el.hidden = !c; if (!t) return; const gone = performance.now() - t.got;
  document.querySelectorAll('#offers .offer').forEach(x => { const o = t.offers.find(q => q.id === +x.dataset.id); if (o) x.querySelector('time').textContent = clockText(Math.max(0, o.left - gone)); });
  if (!c) return; const left = Math.max(0, c.left - Math.max(0, gone - c.hold)), s = Math.ceil(left / 1000), mine = c.p === net.me, late = s <= 10;
  el.style.setProperty('--c', col(c.p).css); el.style.setProperty('--part', Math.min(1, left / c.total)); el.classList.toggle('late', late); el.querySelector('b').textContent = clockText(left); el.querySelector('span').textContent = mine ? (G.phase === 'extra' ? 'Ви будуєте' : 'Ваш хід') : G.players[c.p].name;
  if (late && mine && s && beat !== s) Sound.play('tick'); if (s === 10 && beat !== 10 && mine) toast('Лишилося 10 секунд'); beat = s;
}
setInterval(tick, 250);
function cards() {
  const me = viewer(), P = G.players[me], take = [0, 0, 0, 0, 0], re = () => {
    const kinds = [...new Set(P.cards.map(c => c.k))], d = dialog(`<h2>Ваші картки</h2><p>За хід можна зіграти одну. Щойно куплена чекає до наступного ходу.</p>${kinds.map(k => {
      const n = P.cards.filter(c => c.k === k).length, ready = P.cards.some(c => c.k === k && c.turn < G.turn), ok = !busy && G.cur === me && !G.played && ready && k !== 'bard' && !G.free && (G.phase === 'main' || (k === 'guard' && G.phase === 'roll')) && (k !== 'wagon' || sum(take) === 2);
      return `<div class="crd"><div><h3 style="margin:0">${CARDS[k].name}${n > 1 ? ' ×' + n : ''}</h3><p>${CARDS[k].text}</p></div>${k === 'bard' ? '' : `<button class="go" data-k="${k}" ${ok ? '' : 'disabled'}>Зіграти</button>`}${k === 'wagon' && ready ? steppers('w', take, i => (sum(take) < 2 ? 2 : take[i])) : ''}</div>`;
    }).join('')}<div class="acts"><button data-x>Закрити</button></div>`, false, 'cards');
    if (d.querySelector('[data-s=w]')) onStep(d, 'w', take, re); d.querySelectorAll('[data-k]').forEach(b => { b.onclick = () => { d.close(); stopChoose(); dispatch({ t: 'play', k: b.dataset.k, res: take }); }; });
  }; re();
}
function rules() {
  const price = k => COST[k].flatMap((n, i) => Array(n).fill(iconSVG(i))).join('');
  dialog(`<h2>Як грати</h2><p>Перемагає той, хто у свій хід першим набере потрібну славу. На початку кожен двічі ставить хутір і шлях від нього; другий хутір одразу дає ресурси з довколишніх земель.</p>
  <h3>Хід</h3><p>Киньте кубики. Землі з таким числом дають ресурс кожному хутору на їхніх кутах і два містечку. Що довша дуга довкола числа, то частіше воно випадає. Потім будуйте й міняйтеся, скільки забажаєте, і завершуйте хід.</p>
  <h3>Кубики</h3><p>Перед партією можна обрати, як випадають числа. Рівні кубики: усі 36 можливих кидків перемішано, як колоду, і кожен випадає один раз, тож сімка прийде шість разів, а двійка один. Останні п’ять кидків ніхто не побачить: колоду перед ними перемішують знову. Звичайні: два незалежні кубики, тож за одну партію якесь число може випасти значно частіше або рідше, ніж мало б. На числа не впливає ані те, хто ходить, ані те, людина це чи комп’ютер.</p>
  <h3>Землі</h3><div class="rul">${[0, 1, 2, 3, 4].map(i => `<span>${iconSVG(i)}</span><div>${Rules.LAND_UA[i]}: ${RES[i]}</div>`).join('')}</div>
  <h3>Будівництво</h3><div class="rul"><span>${price('road')}</span><div>Шлях, лягає на межу земель</div><span>${price('hutir')}</span><div>Хутір, 1 слава. Стоїть біля вашого шляху, а сусідні перехрестя мають бути вільні</div><span>${price('town')}</span><div>Містечко, 2 слави. Виростає з хутора</div><span>${price('card')}</span><div>Картка з колоди</div></div>
  <h3>Печеніги</h3><p>Хто кинув 7 і має понад 7 ресурсів, віддає половину; інші не втрачають нічого. Потім він проганяє печенігів на іншу землю й забирає один ресурс у когось із її сусідів. Дружинник робить те саме без втрат. Загарбана земля не родить, доки їх не проженуть.</p>
  <h3>Обмін</h3><p>У коморі чотири однакові ресурси міняють на один. Хутір біля ярмарку знижує ціну до 3 : 1 або 2 : 1. Із гравцями домовляйтеся вільно, але міняється завжди той, хто ходить.</p>
  <h3>Гра по мережі</h3><p>Той, хто ходить, може зробити три пропозиції за хід усім гравцям. Решта може раз за хід запропонувати обмін йому. Пропозиція діє 30 секунд. Якщо в кімнаті ввімкнено таймер, кожна додає до ходу 15 секунд, разом не більше 45. Коли час вийде, гра зробить лише обов’язкове й передасть хід далі.</p>
  <h3>Велика партія</h3><p>Для п’яти або шести гравців на 30 землях. Коли хтось завершує хід, решта по черзі, починаючи з наступного, може будувати й купувати картки. Обмінів, комори й зіграних карток тоді немає, а перемогти можна лише у свій хід. Гра питає тільки тих, кому на щось вистачає; кнопка «Не питати до мого ходу» пропускає всі такі запити.</p>
  <h3>Додаткова слава</h3><p>+2 за найдовший шлях, від 5 відрізків поспіль. +2 за звання «Захисник краю», від 3 зіграних дружинників.</p>
  <h3>Керування</h3><p>Перетягуйте, щоб обертати землю, коліщатком або двома пальцями наближайте, правою кнопкою зсувайте. Клавіші: пробіл кидає кубики й завершує хід, 1–6 відповідають кнопкам унизу, стрілки та Enter обирають місце.</p>
  <div class="acts"><button data-x class="go">Зрозуміло</button></div>`);
}
$('tLog').onclick = () => { const m = Math.max(1, ...G.stats.rolls); dialog(`<h2>Літопис</h2><h3>Скільки разів випадало число</h3><div class="freq">${G.stats.rolls.slice(2).map((n, i) => `<div>${n || ''}<i style="height:${n / m * 46}px"></i>${i + 2}</div>`).join('')}</div><p class="note" style="color:var(--mute);margin-top:6px">${G.bag ? 'Рівні кубики: колода з 36 кидків' : 'Звичайні кубики: чиста випадковість'}. Усього кидків: ${sum(G.stats.rolls)}.</p><h3>Події</h3><ul class="logl">${(G.log || []).slice().reverse().map(([p, t]) => `<li style="--c:${col(p).css}"><b>${esc(G.players[p].name)}</b> ${esc(t)}</li>`).join('') || '<li>Ще нічого не сталося</li>'}</ul><div class="acts"><button data-x>Закрити</button></div>`); };
/* ── the whole screen on a phone or a tablet ── Android and iPad have a call for it. Safari on iPhone keeps it for video only,
   but a page added to the home screen opens without the browser around it, so there the button explains how to do that */
const root = document.documentElement, goFull = root.requestFullscreen || root.webkitRequestFullscreen, isFull = () => document.fullscreenElement || document.webkitFullscreenElement, installed = navigator.standalone || matchMedia('(display-mode:standalone),(display-mode:fullscreen)').matches;
const fullButtons = () => {
  const show = matchMedia('(pointer:coarse)').matches && !installed, on = !!isFull(); $('tFull').hidden = $('full').hidden = !show;
  $('tFull').querySelector('path').setAttribute('d', on ? 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5' : 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'); const name = on ? 'Вийти з повного екрана' : 'На весь екран'; $('tFull').ariaLabel = $('tFull').title = $('full').textContent = name;
};
async function full() {
  if (isFull()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  if (goFull && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) try { return await goFull.call(root, { navigationUI: 'hide' }); } catch (e) { console.warn('Full screen refused:', e.message); }
  dialog(`<h2>На весь екран</h2><p>Цей браузер не дозволяє сайтам ховати свої панелі. Зате гру можна додати на початковий екран: вона матиме власну іконку й відкриватиметься без браузера.</p>
    <ol class="steps"><li>Натисніть «Поділитися» <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/></svg>. Якщо кнопки не видно, вона під трьома крапками біля адреси.</li><li>Виберіть «На початковий екран» (Add to Home Screen).</li><li>Якщо є перемикач Open as Web App, залиште його ввімкненим, і натисніть «Додати».</li></ol>
    ${net || room ? `<p>Гра на початковому екрані не пам’ятає кімнат із браузера. Розпочату партію закінчіть тут, а до нової заходьте вже з іконки за кодом кімнати.</p>` : '<p>Збережена партія лишиться в цьому браузері, а в новій іконці гра почнеться з чистого аркуша.</p>'}<div class="acts"><button class="go" data-x>Зрозуміло</button></div>`);
}
$('tFull').onclick = $('full').onclick = full; ['fullscreenchange', 'webkitfullscreenchange'].forEach(n => document.addEventListener(n, fullButtons)); fullButtons();
$('tCam').onclick = () => { W.homeSave = null; W.fit(false); };
const snd = () => { $('tSnd').setAttribute('aria-pressed', Sound.on); $('tSnd').querySelector('.w').style.opacity = Sound.on ? 1 : 0; };
$('tSnd').onclick = () => { Sound.on = !Sound.on; Sound.wake(); snd(); prefs(); };
$('tMenu').onclick = () => {
  const boss = net && net.host === net.me, lost = net ? G.players.map((p, i) => i).filter(i => net.crowd[i] && !net.crowd[i].online && !net.crowd[i].auto) : [];
  dialog(`<h2>Меню</h2>${lost.map(i => `<div class="deal"><i style="background:${col(i).css}"></i><div>${esc(G.players[i].name)}<small>немає зв’язку</small></div>${boss ? `<button data-auto="${i}">Хай грає комп’ютер</button>` : ''}</div>`).join('')}<label class="check"><input type="checkbox" id="oFol" ${W.follow ? 'checked' : ''}> Камера під'їжджає до будівництва</label><label class="check"><input type="checkbox" id="oFast" ${W.base > 1 ? 'checked' : ''}> Прискорити анімації вдвічі</label>${net ? '' : `<label class="check"><input type="checkbox" id="oPriv" ${privacy ? 'checked' : ''}> Ховати ресурси між ходами</label>`}<h3>Картинка</h3><div class="seg" id="oLook">${pressed(LOOKS, 'l', cfg.look)}</div><p class="note" id="oNow" style="color:var(--mute);margin-top:6px"></p><div class="acts"><button id="oRul">Правила</button><button id="oEnd">Вийти в головне меню</button><button class="go" data-x>До гри</button></div><p style="color:var(--mute);margin-top:12px">${net ? `Кімната ${esc(net.code)}. Після виходу можна повернутися з цього ж пристрою.` : 'Партія зберігається в цьому браузері сама.'} Версія ${VERSION}.</p>`);
  const now = () => { if ($('oNow')) $('oNow').textContent = `Зараз чіткість ${Math.round(100 * look.now.px / Math.min(devicePixelRatio || 1, 3))} %, рослини ${['рідші', 'трохи рідші', 'густі'][look.now.detail]}${look.fps ? `, ${look.fps} ${plural(look.fps, 'кадр', 'кадри', 'кадрів')} за секунду` : ''}.`; else clearInterval(tickNow); }, tickNow = setInterval(now, 1000); now();
  $('oLook').onclick = e => { const b = e.target.closest('[data-l]'); if (!b) return; cfg.look = b.dataset.l; prefs(); look.set(cfg.look); $('oLook').innerHTML = pressed(LOOKS, 'l', cfg.look); now(); };
  $('oFol').onchange = e => { W.follow = e.target.checked; }; $('oFast').onchange = e => { W.speed = W.base = e.target.checked ? 2 : 1; }; if ($('oPriv')) $('oPriv').onchange = e => { privacy = e.target.checked; prefs(); draw(); }; $('oRul').onclick = rules; $('oEnd').onclick = () => { $('dlg').close(); toMenu(); };
  $('dlg').querySelectorAll('[data-auto]').forEach(b => { b.onclick = () => { $('dlg').close(); ask('auto', { player: +b.dataset.auto }); }; });
};
function finale() {
  stopChoose(); save(); W.fit(false); const rank = G.players.map((p, i) => i).sort((a, b) => Rules.score(G, b) - Rules.score(G, a));
  dialog(`<h2>${esc(G.players[G.winner].name)} перемагає</h2><p>Партія тривала ${Math.ceil(G.turn / G.players.length)} ${plural(Math.ceil(G.turn / G.players.length), 'коло', 'кола', 'кіл')}.</p><div class="rank">${rank.map(i => { const h = Rules.count(G, i, false), t = Rules.count(G, i, true), b = G.players[i].cards.filter(c => c.k === 'bard').length; return `<i style="background:${col(i).css}"></i><div>${esc(G.players[i].name)}<small>хутори ${h}, містечка ${t}${G.long === i ? ', найдовший шлях' : ''}${G.guard === i ? ', Захисник краю' : ''}${b ? ', пісні кобзаря ' + b : ''}</small></div><b>${Rules.score(G, i)}</b>`; }).join('')}</div><div class="acts">${net && net.host !== net.me ? '' : `<button class="go" id="again">${net ? 'Ще партія в цій кімнаті' : 'Нова партія'}</button>`}<button data-x>Роздивитися землю</button></div>`);
  if ($('again')) $('again').onclick = () => { $('dlg').close(); net ? ask('again') : toMenu(); };
}

/* ── start-up ── */
const size = () => { const b = $('bar'); W.pad = G ? [$('topbar').offsetHeight + 14, (b.offsetHeight || 40) + 16] : [0, 0]; const v = $('view'); W.resize(v.clientWidth || innerWidth, v.clientHeight || innerHeight); };
async function boot(hot) {
  if (asked && Link.here) cfg.mode = 'net'; menu(); snd(); try { await Promise.race([Promise.all([document.fonts.load('700 100px Podkova', '0123456789'), document.fonts.load('600 16px "Golos Text"', 'Слобода')]), new Promise(r => setTimeout(r, 2500))]); } catch {}
  await new Promise(r => setTimeout(r, 30));
  try { W = new World($('view')); } catch (e) { console.error(e); $('wait').textContent = 'Цей браузер не показує 3D-графіку (WebGL). Спробуйте інший браузер або ввімкніть апаратне прискорення.'; return; }
  W.base = W.speed; new ResizeObserver(size).observe($('view')); check(); netPoll();
  if (hot?.G && MAPS[hot.G.map]) begin(Rules.upgrade(hot.G)); else demo();
  if (Link.here && asked && Link.seat(asked)) enter(Link.seat(asked)); // only the room named in the address, never another unfinished one
  look = new Quality(devicePixelRatio, cfg.look); W.setQuality(look.now); let last = performance.now(), level = look.now; const loop = now => { if (!W.pause) { const dt = (now - last) / 1000, drawn = look.step(dt); if (look.now !== level) W.setQuality(level = look.now); W.frame(dt, !drawn); } last = now; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  window.sloboda = { get W() { return W; }, get G() { return G; }, dispatch, begin };
}
const hot = window.claude?.hot; hot?.snapshot?.(() => (G && !net ? { G } : {}));
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
}
