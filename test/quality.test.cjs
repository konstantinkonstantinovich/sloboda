/* The choice of picture quality is tested on imaginary devices: src/quality.js does not depend on graphics. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Quality = new Function(fs.readFileSync(path.join(__dirname, '../src/quality.js'), 'utf8') + ';return Quality')();
/* cost(level, time): seconds the device needs for a frame; tick: how often its display shows a new one */
const run = (q, seconds, cost, tick = 1 / 60) => { let t = 0, drawn = true; const seen = []; while (t < seconds) { const work = drawn ? cost(q.now, t) : 0, dt = Math.max(1, Math.ceil(work / tick - 0.02)) * tick; t += dt; drawn = q.step(dt); if (seen[seen.length - 1] !== q.i) seen.push(q.i); } return seen; };
const phone = k => l => k * (0.35 + l.px * l.px * 0.11 + l.detail * 0.12); // relative cost of a frame: pixels and scenery

test('a fast phone always draws with the full density of its screen', () => {
  const q = new Quality(3); assert.equal(q.now.px, 3); assert.deepEqual(run(q, 60, phone(0.01)), [0]); assert.equal(q.fps, 60);
});

test('battery saving, 30 frames a second, does not blur the picture', () => {
  const q = new Quality(3); assert.deepEqual(run(q, 120, phone(0.01), 1 / 30), [0]); assert.equal(q.now.px, 3); assert.equal(q.now.detail, 2);
});

test('a stutter at the start is forgotten', () => {
  const q = new Quality(3); run(q, 90, (l, t) => (t < 12 ? 0.09 : 0.008)); assert.equal(q.now.px, 3); assert.equal(q.now.detail, 2);
});

test('a stutter at the start is forgotten with battery saving too', () => {
  const q = new Quality(3); run(q, 120, (l, t) => (t < 12 ? 0.09 : 0.008), 1 / 30); assert.equal(q.now.px, 3); assert.equal(q.now.detail, 2);
});

test('a slow phone stays sharp and keeps 30 frames a second', () => {
  const q = new Quality(3); run(q, 60, phone(0.026)); assert.ok(q.now.px >= 2, `px ${q.now.px}`); assert.ok(q.fps >= 30, `${q.fps} fps`);
});

test('only a very slow phone goes below 1.5 pixels', () => {
  const weak = new Quality(3); run(weak, 90, phone(0.045)); assert.ok(weak.now.px >= 1.5, `px ${weak.now.px}`);
  const old = new Quality(3); run(old, 90, phone(0.16)); assert.equal(old.now.px, 1.25);
});

test('quality comes back and does not swing to and fro', () => {
  const q = new Quality(3), limit = l => (l.px > 2.6 ? 0.03 : 0.012), seen = run(q, 600, limit); assert.ok(q.i <= 1); assert.ok(seen.length < 14, `${seen.length} changes in ten minutes`);
});

test('levels for ordinary, dense and very dense screens', () => {
  for (const d of [1, 1.25, 1.5, 2, 2.625, 3, 4, undefined]) { const l = new Quality(d).levels; assert.equal(l[0].px, Math.min(3, d || 1)); assert.equal(l[0].detail, 2); l.slice(1).forEach((x, i) => { assert.ok(x.px <= l[i].px && x.detail <= l[i].detail); assert.ok(x.px < l[i].px || x.detail < l[i].detail); }); }
});

test('the player can choose the best or the light picture', () => {
  const best = new Quality(3, 'best'); run(best, 60, () => 0.08); assert.equal(best.i, 0); const light = new Quality(3, 'light'); run(light, 60, () => 0.004); assert.equal(light.now.px, 1.6); light.set('auto'); run(light, 200, () => 0.004); assert.equal(light.i, 0);
});
