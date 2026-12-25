
/* ───────────── Link to the LAN server: requests over HTTP, live updates over server-sent events ───────────── */
class Link {
  /* the server marks the page it serves; elsewhere (GitHub Pages, a local file) network play is unavailable */
  static get here() { return document.documentElement.dataset.lan === '1'; }
  static async call(path, body) {
    try { const r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); return await r.json(); } catch { return { error: 'Немає зв’язку з сервером гри' }; }
  }
  /* seats this browser holds, the latest first: leaving one game must not get in the way of joining another */
  static seats() {
    try { const old = JSON.parse(localStorage.getItem('sloboda.net')), list = JSON.parse(localStorage.getItem('sloboda.seats')) || []; return old?.token && !list.some(s => s.code === old.code) ? [...list, old] : list; } catch { return []; }
  }
  static seat(code) { return Link.seats().find(s => s.code === code); }
  static write(list) { try { localStorage.setItem('sloboda.seats', JSON.stringify(list.slice(0, 8))); localStorage.removeItem('sloboda.net'); } catch {} }
  static keep(s) { Link.write([s, ...Link.seats().filter(x => x.code !== s.code)]); }
  static forget(code) { Link.write(Link.seats().filter(x => x.code !== code)); }

  constructor({ code, token }, on) { this.code = code; this.token = token; this.on = on; this.queue = []; this.up = true; Link.keep({ code, token }); this.open(); }
  open() {
    if (this.dead) return;
    const s = this.es = new EventSource(`/api/rooms/${this.code}/live?token=${this.token}`);
    s.onmessage = e => { if (!this.dead) this.on(JSON.parse(e.data)); };
    s.onopen = () => { if (!this.up) { this.up = true; this.on({ t: 'up' }); } };
    s.onerror = async () => {
      if (this.dead) return; if (this.up) { this.up = false; this.on({ t: 'down' }); }
      if (s.readyState !== 2) return; // the browser reconnects by itself
      const r = await Link.call(`rooms/${this.code}/do`, { token: this.token, op: 'cancel' }); // is the seat still ours?
      if (r.error && !/зв’язку/.test(r.error)) this.on({ t: 'closed', why: r.error }); else setTimeout(() => this.open(), 1500);
    };
  }
  do(op, data) { return Link.call(`rooms/${this.code}/do`, { ...data, token: this.token, op }); }
  close(forget) { this.dead = true; this.es?.close(); if (forget) Link.forget(this.code); }
}
