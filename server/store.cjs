/* Keeps rooms on disk, one file per room, so that games survive a restart of the server. */
const fs = require('node:fs');
const path = require('node:path');

class Store {
  constructor(dir, delay = 400) { this.dir = path.join(dir, 'rooms'); this.delay = delay; this.waiting = new Map(); fs.mkdirSync(this.dir, { recursive: true }); }
  file(code) { return path.join(this.dir, code + '.json'); }
  /* several changes in a row are written once */
  save(room) { if (this.waiting.has(room.code)) return; const t = setTimeout(() => this.write(room), this.delay); t.unref?.(); this.waiting.set(room.code, { room, t }); }
  /* written aside and renamed: a crash never leaves half a file */
  write(room) {
    clearTimeout(this.waiting.get(room.code)?.t); this.waiting.delete(room.code);
    try { const f = this.file(room.code), tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(room), { mode: 0o600 }); fs.renameSync(tmp, f); } catch (e) { console.error('Could not save room', room.code + ':', e.message); }
  }
  remove(code) { clearTimeout(this.waiting.get(code)?.t); this.waiting.delete(code); fs.rmSync(this.file(code), { force: true }); }
  flush() { [...this.waiting.values()].forEach(w => this.write(w.room)); }
  load() {
    return fs.readdirSync(this.dir).filter(f => /^[A-Z]{4,6}\.json$/.test(f)).flatMap(f => {
      try { return [JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8'))]; } catch (e) { console.error('Skipped a damaged room file', f + ':', e.message); return []; }
    });
  }
}
module.exports = { Store };
