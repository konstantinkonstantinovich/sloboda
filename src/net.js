
/* ───────────── Link to the LAN server: requests over HTTP, live updates over server-sent events ───────────── */
class Link {
  /* the server marks the page it serves; elsewhere (GitHub Pages, a local file) network play is unavailable */
  static get here() { return document.documentElement.dataset.lan === '1'; }
  static async call(path, body) {
    try { const r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); return await r.json(); } catch { return { error: 'Немає зв’язку з сервером гри' }; }
  }
  static load() { try { return JSON.parse(localStorage.getItem('sloboda.net')); } catch { return null; } }
  static store(v) { try { v ? localStorage.setItem('sloboda.net', JSON.stringify(v)) : localStorage.removeItem('sloboda.net'); } catch {} }

  constructor({ code, token }, on) { this.code = code; this.token = token; this.on = on; this.queue = []; this.up = true; Link.store({ code, token }); this.open(); }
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
  close(forget) { this.dead = true; this.es?.close(); if (forget) Link.store(null); }
}
