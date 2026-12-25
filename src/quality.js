/* Keeps the picture sharp on fast devices and smooth on slow ones. Knows nothing about graphics: it gets the time between frames
   and answers which quality to draw with, so it can be tested without a browser.

   A level is { px, detail }: canvas pixels per CSS pixel, and how rich the scenery is (2: everything, 1 and 0: thinner grass, rarer
   shadows). Sharpness goes last, because a blurred picture is worse than thinner grass, and nothing is given up while the game shows
   about 30 frames a second: this is a game of turns, not of reactions.

   A phone that saves its battery shows only 30 frames a second however little there is to draw. To tell this from a slow device, the
   display is asked first: for a few frames nothing is drawn and the time between them is measured. */
const Quality = (() => {
  const SHARP = 3, FRAMES = 40, ASK = 11, FAST = 1 / 60, SLOW = 0.036;
  function levels(density) {
    const top = Math.min(SHARP, Math.max(1, density || 1)), px = (...list) => list.map(([p, detail]) => ({ px: Math.min(top, p), detail }));
    const all = top > 2.3 ? px([top, 2], [2.5, 2], [2.5, 1], [2, 1], [2, 0], [1.6, 0], [1.25, 0]) : top > 1.4 ? px([top, 2], [top, 1], [Math.max(1.5, top * 0.86), 1], [Math.max(1.5, top * 0.86), 0], [1.5, 0], [1.2, 0]) : px([top, 2], [top, 1], [top, 0], [0.85, 0], [0.75, 0]);
    return all.filter((l, i) => !i || l.px !== all[i - 1].px || l.detail !== all[i - 1].detail);
  }
  const middle = list => { const s = list.slice().sort((a, b) => a - b), n = Math.floor(s.length * 0.2), m = s.slice(n, s.length - n); return m.reduce((a, b) => a + b, 0) / m.length; };
  return class {
    /* mode: auto, best (always the first level) or light (the last level that is still sharp enough) */
    constructor(density, mode = 'auto') { this.levels = levels(density); this.last = this.levels.length - 1; this.i = 0; this.t = 0; this.base = FAST; this.asked = -1e9; this.next = 0; this.hold = 20; this.climbed = -1e9; this.fps = 0; this.long = 0; this.set(mode); }
    get now() { return this.levels[this.i]; }
    set(mode) { this.mode = mode; if (mode === 'best') this.i = 0; if (mode === 'light') this.i = Math.max(1, this.last - 1); this.settle(1); }
    /* forget what was measured: loading, a new game, a change of level */
    settle(s = 0.6) { this.rest = s; this.list = []; this.slow = 0; this.good = 0; this.probe = null; }
    /* called for every frame with the time since the previous one, in seconds; false: do not draw this frame */
    step(dt) {
      this.t += dt; if (dt > 0.25) { // the page was hidden, something was loading, or the device is hopelessly slow
        this.list = []; this.probe = null; if (++this.long > 4 && this.mode === 'auto' && this.i < this.last) { this.i = Math.min(this.last, this.i + 2); this.next = this.t + this.hold; this.settle(); } return true;
      }
      this.long = 0;
      if (this.probe) { this.probe.push(dt); if (this.probe.length < ASK) return false; this.base = Math.max(FAST, middle(this.probe.slice(3))); this.asked = this.t; this.probe = null; this.list = []; this.rest = 0.2; return true; }
      if (this.rest > 0) { this.rest -= dt; return true; }
      this.list.push(dt); if (this.list.length < FRAMES) return true;
      const avg = middle(this.list), span = this.list.reduce((a, b) => a + b, 0); this.list = []; this.fps = Math.round(1 / avg); if (this.mode !== 'auto') return true;
      if (avg < this.base * 0.9) this.base = Math.max(FAST, avg); // battery saving was switched off
      if (avg > Math.max(SLOW, this.base * 1.25)) {
        this.good = 0; if (this.t - this.asked > 15) { this.probe = []; return false; }
        if ((++this.slow > 1 || avg > this.base * 2.4) && this.i < this.last && (this.i < this.last - 1 || avg > 0.055)) { // the blurred last level is for devices that cannot do otherwise
          if (this.t - this.climbed < 12) this.hold = Math.min(this.hold * 2, 300); this.next = this.t + this.hold; this.i++; this.settle();
        }
      } else {
        this.slow = 0; if (!this.i || this.t < this.next) return true;
        if (avg < Math.max(1 / 52, this.base * 1.08)) { if ((this.good += span) > 4) { this.i--; this.climbed = this.t; this.settle(); } }
        else if (this.t - this.asked > 30) { this.probe = []; return false; } // is it the device that is slow, or the display?
      }
      return true;
    }
  };
})();
