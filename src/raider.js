
/* ───────────── The raid: a band of three Pecheneg riders ─────────────
   The figures are sculpted in code: smooth bodies swept along a path, hair and fur made of locks, armour made of plates.
   All three riders are one skinned mesh, so the whole band costs a single draw call. */
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
/* a smooth body along the points p; r: radius or [half-width to the side, half-depth] at every point; side: direction of the width */
function sweep(p, r, n = 10, sub = 2, side = [0, 0, 1]) {
  const last = p.length - 1, R = r.map(q => (Array.isArray(q) ? q : [q, q])), S = V3(...side), pos = [], uv = [], ix = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
  const get = (list, i, k) => (i < 0 ? 2 * list[0][k] - list[1][k] : i > last ? 2 * list[last][k] - list[last - 1][k] : list[i][k]), at = u => { const i = Math.min(last - 1, Math.floor(u)), t = u - i; return V3(...[0, 1, 2].map(k => cr(get(p, i - 1, k), p[i][k], p[i + 1][k], get(p, i + 2, k), t))); }, wide = (u, k) => { const i = Math.min(last - 1, Math.floor(u)), t = u - i, q = j => R[clamp(j, 0, last)][k]; return Math.max(0.0005, cr(q(i - 1), q(i), q(i + 1), q(i + 2), t)); };
  let len = 0, was; const rows = last * sub;
  for (let j = 0; j <= rows; j++) {
    const u = j / sub, c = at(u), T = at(Math.min(last, u + 0.05)).sub(at(Math.max(0, u - 0.05))).normalize(), A = S.clone().addScaledVector(T, -S.dot(T)).normalize(), B = V3().crossVectors(T, A), a = wide(u, 0), b = wide(u, 1); if (was) len += c.distanceTo(was); was = c;
    for (let k = 0; k <= n; k++) { const f = k / n * TAU, x = Math.cos(f) * a, y = Math.sin(f) * b; pos.push(c.x + A.x * x + B.x * y, c.y + A.y * x + B.y * y, c.z + A.z * x + B.z * y); uv.push(len, k / n * TAU * Math.max(a, b)); }
    if (j < rows) for (let k = 0; k < n; k++) { const q = j * (n + 1) + k; ix.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1); }
  }
  for (const j of [0, rows]) { if (R[j ? last : 0][0] < 0.004) continue; const o = j * (n + 1), c = at(j ? last : 0), m = pos.length / 3; pos.push(c.x, c.y, c.z); uv.push(0, 0); for (let k = 0; k < n; k++) j ? ix.push(m, o + k, o + k + 1) : ix.push(m, o + k + 1, o + k); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  const N = g.attributes.normal; for (let j = 0; j <= rows; j++) { const a = j * (n + 1), b = a + n; _v.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, _v.x, _v.y, _v.z); N.setXYZ(b, _v.x, _v.y, _v.z); } // no seam
  return g.toNonIndexed();
}
/* a lock of hair from a through b to the tip c: nine triangles */
function lock(a, b, c, r) {
  const A = V3(...a), B = V3(...b), C = V3(...c), pos = [], nor = [], uv = [], ring = (P, T, k) => { const X = V3(0.31, 0.17, 0.93).cross(T).normalize(), Y = V3().crossVectors(T, X); return [0, 1, 2].map(i => { const f = i / 3 * TAU, d = X.clone().multiplyScalar(Math.cos(f)).addScaledVector(Y, Math.sin(f)); return [P.clone().addScaledVector(d, k), d]; }); };
  const T = B.clone().sub(A).normalize(), T2 = C.clone().sub(A).normalize(), p = ring(A, T, r), q = ring(B, T2, r * 0.8), l = A.distanceTo(B), put = (...vs) => vs.forEach(([v, d, u]) => { pos.push(v.x, v.y, v.z); nor.push(d.x, d.y, d.z); uv.push(u, d.x * 0.03); });
  for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; put([...p[i], 0], [...p[j], 0], [...q[i], l]); put([...p[j], 0], [...q[j], l], [...q[i], l]); put([...q[i], l], [...q[j], l], [C, q[i][1].clone().add(q[j][1]).normalize(), 2 * l]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
const bead = (r, k = 0) => { const g = new THREE.IcosahedronGeometry(r, k), p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, _v.x, _v.y, _v.z); } return finish(g, () => [0, 0]); };
/* a plate of armour at p facing n: the front, the lower edge and one side */
function plate(p, n, w, h, d = 0.007) {
  const N = V3(...n).normalize(), X = V3(0, 1, 0).cross(N).normalize(), Y = N.clone().cross(X), at = (x, y, z) => V3(...p).addScaledVector(X, x * w / 2).addScaledVector(Y, y * h / 2).addScaledVector(N, z * d), pos = [], quad = (...q) => [0, 1, 2, 0, 2, 3].forEach(i => pos.push(q[i].x, q[i].y, q[i].z));
  quad(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 0.3), at(-1, 1, 0.3)); quad(at(-1, -1, 0), at(1, -1, 0), at(1, -1, 1), at(-1, -1, 1)); quad(at(1, -1, 1), at(1, -1, 0), at(1, 1, 0), at(1, 1, 0.3));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return finish(g, () => [0, 0]);
}
const torus = (r, t, n = 18, k = 5) => still(new THREE.TorusGeometry(r, t, k, n)), stiff = g => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 0); return g; }; // stiff: cloth that does not flutter

/* colours: green and ochre of the steppe, none of them belongs to a player */
const RAID = { green: 0x17695f, ochre: 0xc99a3e, bone: 0xe6dcc4, brass: 0xc08a3a, leather: 0x4a2c18, strap: 0x2c1a11, hair: 0x1d1410, skin: 0xb9835a };
const HORSES = [
  { coat: 0xd3cdc2, points: 0x3a3634, belly: 0xe8e2d6, muzzle: 0x4a4442, sock: 0x4a4644, dapple: 0xffffff, cloth: [RAID.green, RAID.ochre, RAID.bone] },
  { coat: 0xc79a58, points: 0x24170e, belly: 0xe6d3ae, cloth: [0x5a3020, RAID.ochre, RAID.bone] },
  { coat: 0x7a4524, points: 0x17100c, belly: 0xb98a5c, cloth: [0x3a3a28, RAID.ochre, RAID.bone] },
];
const RIDERS = [
  { arms: 'lance', kaftan: 0x24332f, trim: RAID.ochre, trim2: RAID.bone, trousers: 0x3a2e24, boots: 0x3b2416, fur: 0x4a382a, armour: 0xa2978a, lace: 0x3a2014, lean: 0.03 },
  { arms: 'bow', kaftan: 0x7d5a30, trim: RAID.bone, trim2: RAID.green, trousers: 0x2f3a36, boots: 0x3b2416, fur: 0x6b543c, cap: 0x4a2f1c, lean: 0.05 },
  { arms: 'torch', kaftan: 0x55603f, trim: RAID.ochre, trim2: RAID.bone, trousers: 0x3a2e24, boots: 0x2c1c12, fur: 0x2c231c, cap: RAID.green, lean: 0.04 },
];
/* outline of the horse's trunk: x, top, bottom, half-width */
const TRUNK = [[-0.51, 0.90, 0.80, 0.035], [-0.47, 0.96, 0.70, 0.105], [-0.40, 1.0, 0.62, 0.155], [-0.29, 1.02, 0.60, 0.178], [-0.15, 0.995, 0.585, 0.176], [0.0, 0.965, 0.56, 0.186], [0.13, 0.975, 0.56, 0.18], [0.24, 1.02, 0.585, 0.162], [0.34, 1.03, 0.62, 0.156], [0.43, 0.97, 0.67, 0.13], [0.485, 0.89, 0.74, 0.075], [0.5, 0.84, 0.79, 0.02]];
const POSTS = [[0, 1.85, 0], [0.72, 2.2, 0.12], [-0.68, 2.25, -0.14]], SIZE = 1.12; // where the riders stand: angle from the middle of the band, distance from the number, turn
const turn = a => Math.atan2(Math.sin(a), Math.cos(a));

class Band {
  constructor(world) {
    this.w = world; this.bones = []; this.parts = []; this.g = new THREE.Group(); this.fires = []; this.busy = false; this.phi = 0; this.wait = 0;
    this.men = HORSES.map((h, i) => { const root = this.bone(this.g, 0, 0, 0), body = this.bone(root, 0, 0, 0); root.rotation.order = 'YZX'; root.scale.setScalar(SIZE); return { root, body, ph: i * 2.1, ...this.horse(body, h, 5 + i), man: this.rider(body, RIDERS[i], 8 + i) }; });
    const m = this.mesh = new THREE.SkinnedMesh(mergeParts(this.parts, false, true), buildingMaterial()); this.parts.forEach(q => q.g.dispose()); this.parts = null;
    m.bind(new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4())), new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.g.add(m); world.scene.add(this.g);
  }
  bone(to, x, y, z) { const b = new THREE.Bone(); b.position.set(x, y, z); b.no = this.bones.length; this.bones.push(b); to.add(b); return b; }
  /* returns a function that adds a part to the bone b: surface, colour, geometry, place, turn, colour by point */
  adder(b) { return (k, c, g, p, r, cf) => this.parts.push({ k, c, g, p, r, cf, n: b.no }); }
  fur(add, c, x, y, z, rx, rz, n, len, r) { // a ring of tufts
    add('hay', mix(c, 0x000000, 0.35), stiff(new THREE.TorusGeometry(1, 0.32, 5, 16).rotateX(Math.PI / 2).scale(rx, len * 1.5, rz).toNonIndexed()), [x, y, z]);
    for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) { const a = (i + j * 0.37) / n * TAU + r() * 0.2, X = Math.cos(a), Z = Math.sin(a), h = [-0.6, 0, 0.55][j] * len, o = len * (0.55 + 0.3 * r()); add('hay', mix(c, r() < 0.5 ? 0x000000 : 0xffffff, r() * 0.25), lock([x + X * rx * 0.86, y - h * 0.2, z + Z * rz * 0.86], [x + X * (rx + len * 0.35), y + h * 0.4, z + Z * (rz + len * 0.35)], [x + X * (rx + o), y + h - len * 0.18, z + Z * (rz + o)], len * 0.3)); }
  }
  /* a steppe horse with its harness */
  horse(body, look, seed) {
    const r = mulberry(seed), H = look.coat, D = look.points, sock = look.sock ?? D, dark = (c, k) => mix(c, 0x120c08, k), { brass, leather, strap } = RAID; let add = this.adder(body);
    const coat = (x, y, z) => { const back = smooth(0.93, 1.03, y) * smooth(0.06, 0.0, Math.abs(z)), spot = look.dapple ? smooth(0.55, 0.75, vn(x * 17 + 9, y * 17 + z * 13 + 70)) * smooth(0.6, 0.8, y) : 0; let c = mix(H, dark(H, 0.5), 0.1 + 0.18 * vn(x * 9 + 40, y * 9 + z * 7 + 40)); c = mix(c, look.belly, smooth(0.68, 0.56, y) * 0.45); c = mix(c, D, back * 0.8); return spot ? mix(c, look.dapple, spot * 0.5) : c; };
    add('hide', H, sweep(TRUNK.map(([x, a, b]) => [x, (a + b) / 2, 0]), TRUNK.map(([, a, b, w]) => [w, (a - b) / 2]), 16, 2), 0, 0, coat);
    for (const s of [-1, 1]) { add('hide', H, sweep([[0.27, 0.98, s * 0.07], [0.32, 0.84, s * 0.125], [0.3, 0.7, s * 0.12], [0.27, 0.6, s * 0.1]], [[0.03, 0.05], [0.055, 0.1], [0.05, 0.085], [0.035, 0.05]], 10, 2), 0, 0, coat); add('hide', H, sweep([[-0.3, 0.98, s * 0.07], [-0.34, 0.86, s * 0.125], [-0.33, 0.72, s * 0.13], [-0.3, 0.58, s * 0.115]], [[0.04, 0.07], [0.065, 0.135], [0.06, 0.13], [0.04, 0.07]], 10, 2), 0, 0, coat); }
    add('hide', H, sweep([[0.24, 0.87, 0], [0.35, 0.93, 0], [0.46, 1.06, 0], [0.55, 1.2, 0], [0.62, 1.31, 0], [0.65, 1.35, 0]], [[0.12, 0.17], [0.118, 0.175], [0.09, 0.145], [0.068, 0.115], [0.056, 0.085], [0.03, 0.04]], 14, 2), 0, 0, (x, y, z) => mix(coat(x, 0.8, z), dark(H, 0.4), smooth(1.0, 1.35, y) * 0.35));
    const crest = u => [lerp(0.24, 0.61, u) - 0.03, lerp(1.02, 1.385, u ** 0.92)]; // mane
    for (let i = 0; i < 48; i++) { const u = i / 47, [x, y] = crest(u), s = r() < 0.72 ? 1 : -1, L = 0.17 + r() * 0.1; add('hay', mix(D, r() < 0.5 ? 0x000000 : 0x6b5238, r() * 0.35), lock([x + 0.015, y, 0], [x - 0.02, y - L * 0.35, s * (0.07 + 0.035 * (1 - u))], [x - 0.05 - r() * 0.03, y - L, s * (0.085 + 0.05 * (1 - u))], 0.023 + r() * 0.01)); }
    for (let i = 0; i < 16; i++) { const [x, y] = crest(i / 15); add('hay', D, lock([x + 0.02, y - 0.02, 0], [x, y + 0.045, 0], [x - 0.07, y + 0.035, 0.01], 0.026)); }
    // saddle cloth with a border and tassels, saddle with two high arches, girth and straps with brass
    const hug = (x, a, k = 1.05) => { const i = TRUNK.findIndex(t => t[0] > x), A = TRUNK[i - 1], B = TRUNK[i], u = (x - A[0]) / (B[0] - A[0]), top = lerp(A[1], B[1], u), bot = lerp(A[2], B[2], u); return [x, (top + bot) / 2 + Math.cos(a) * (top - bot) / 2 * k, Math.sin(a) * lerp(A[3], B[3], u) * k]; }, q = look.cloth;
    const sheet = (x0, x1, a1, k, c) => { const pos = [], ix = [], m = 6, n = 18; for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) { const a = lerp(-a1, a1, j / n); pos.push(...hug(lerp(x0, x1, i / m), a, k + 0.02 * Math.sin(i * 2) * Math.abs(a / a1) ** 3 + 0.03 * Math.abs(a / a1) ** 4)); if (i < m && j < n) { const o = i * (n + 1) + j; ix.push(o, o + 1, o + n + 1, o + 1, o + n + 2, o + n + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); add('cloth', c, still(g)); };
    sheet(-0.27, 0.19, 1.95, 1.07, q[0]); sheet(-0.24, 0.16, 1.72, 1.085, q[1]); sheet(-0.215, 0.135, 1.6, 1.1, q[0]);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const x = lerp(-0.245, 0.165, i / 8), b = hug(x, s * 1.95, 1.1); add('cloth', q[2], still(new THREE.OctahedronGeometry(0.017)), hug(x, s * 1.86, 1.12)); add('hay', q[1], lock(b, [b[0], b[1] - 0.03, b[2] + s * 0.006], [b[0], b[1] - 0.075, b[2]], 0.013)); }
    add('hide', leather, sweep([[-0.19, 1.02, 0], [-0.1, 1.0, 0], [0.02, 0.995, 0], [0.1, 1.02, 0]], [[0.1, 0.03], [0.115, 0.035], [0.1, 0.035], [0.08, 0.03]], 10, 2));
    for (const [x, h, t] of [[0.115, 0.13, 0.12], [-0.205, 0.1, -0.25]]) { const arch = u => [x - t * (1 - u * u) * h, 0.985 + h * (1 - u * u) ** 0.8, u * 0.095]; add('wood', 0x6b3d20, sweep([-1, -0.6, 0, 0.6, 1].map(arch), [0.022, 0.024, 0.026, 0.024, 0.022], 7, 2, [1, 0, 0])); for (const u of [-0.55, 0, 0.55]) { const p = arch(u); add('metal', brass, bead(0.012), [p[0] + 0.024, p[1], p[2]]); } }
    const belt = (x, a0, a1, w, k) => add('hide', strap, sweep([0, 1, 2, 3, 4, 5, 6].map(i => hug(x(i / 6), lerp(a0, a1, i / 6), k)), Array(7).fill([w, 0.006]), 4, 1, [1, 0, 0]));
    for (const s of [-1, 1]) { belt(() => 0.05, s * 1.4, s * Math.PI, 0.02, 1.09); belt(u => lerp(-0.2, -0.45, u), s, s * 1.2, 0.012, 1.09); belt(u => lerp(0.14, 0.455, u), s * 1.1, s * 1.75, 0.016, 1.13); for (let i = 1; i < 4; i++) for (const e of [hug(lerp(0.14, 0.455, i / 4), s * lerp(1.1, 1.75, i / 4), 1.16), hug(lerp(-0.2, -0.45, i / 4), s * lerp(1, 1.2, i / 4), 1.12)]) { add('metal', brass, bead(0.017), e); add('hay', q[2], lock(e, [e[0], e[1] - 0.03, e[2] + s * 0.008], [e[0], e[1] - 0.08, e[2]], 0.012)); } }
    // head
    const head = this.bone(body, 0.62, 1.31, 0), skin = (x, y, z) => mix(mix(H, dark(H, 0.55), 0.18 + 0.15 * vn(x * 14 + 5, y * 14 + 9)), look.muzzle ?? D, smooth(0.17, 0.27, x) * 0.85); add = this.adder(head);
    add('hide', H, sweep([[-0.045, 0.02, 0], [0.01, 0.015, 0], [0.065, -0.035, 0], [0.13, -0.105, 0], [0.19, -0.17, 0], [0.24, -0.225, 0], [0.268, -0.262, 0], [0.278, -0.278, 0]], [[0.03, 0.045], [0.058, 0.078], [0.062, 0.088], [0.05, 0.066], [0.04, 0.05], [0.043, 0.048], [0.036, 0.036], [0.01, 0.012]], 12, 2), 0, 0, skin);
    for (const s of [-1, 1]) {
      add('hide', H, sweep([[0.0, -0.055, s * 0.03], [0.045, -0.085, s * 0.042], [0.09, -0.12, s * 0.03]], [0.03, 0.044, 0.02], 8, 2), 0, 0, skin);
      add('hide', dark(H, 0.25), sweep([[-0.03, 0.06, s * 0.036], [-0.035, 0.11, s * 0.05], [-0.02, 0.155, s * 0.044], [-0.005, 0.185, s * 0.036]], [[0.018, 0.012], [0.026, 0.015], [0.018, 0.01], 0.002], 6, 2)); add('plaster', 0x2a1a12, lock([-0.018, 0.08, s * 0.05], [-0.016, 0.12, s * 0.06], [-0.006, 0.16, s * 0.047], 0.009));
      add('hide', dark(H, 0.5), ell(0.026, 0.019, 0.012, 8), [0.062, 0.006, s * 0.054], [0, 0, -0.7]); add('glass', 0x0c0705, bead(0.0145, 1), [0.064, 0.003, s * 0.059]); add('hide', dark(D, 0.3), bead(0.01), [0.246, -0.215, s * 0.036]);
      add('hide', strap, sweep([[-0.01, 0.075, s * 0.03], [0.02, 0.03, s * 0.064], [0.1, -0.09, s * 0.062], [0.19, -0.2, s * 0.047]], Array(4).fill([0.004, 0.011]), 4, 2)); add('metal', brass, bead(0.014), [0.19, -0.2, s * 0.05]); add('metal', brass, bead(0.012), [0.025, 0.025, s * 0.066]);
      add('hide', strap, sweep([[0.19, -0.2, s * 0.05], [0.06, -0.24, s * 0.09], [-0.12, -0.2, s * 0.11], [-0.33, -0.09, s * 0.06]], Array(4).fill([0.005, 0.009]), 4, 3)); // reins
    }
    for (const [x, y, a, b] of [[0.145, -0.115, 0.058, 0.072], [0.03, 0.025, 0.066, 0.085]]) add('hide', strap, stiff(new THREE.TorusGeometry(1, 0.1, 4, 16).scale(a, b, 0.09).rotateY(Math.PI / 2).toNonIndexed()), [x, y, 0], [0, 0, 0.86]);
    for (let i = 0; i < 9; i++) add('hay', mix(D, 0, r() * 0.3), lock([-0.025, 0.075, (r() - 0.5) * 0.04], [0.035, 0.065, (r() - 0.5) * 0.05], [0.075 + r() * 0.04, -0.01 - r() * 0.05, (r() - 0.5) * 0.06], 0.016));
    const tail = this.bone(body, -0.49, 0.93, 0); add = this.adder(tail); for (let i = 0; i < 30; i++) { const a = r() * TAU, w = 0.05 * Math.sqrt(r()), X = Math.cos(a) * w, Z = Math.sin(a) * w; add('hay', mix(D, r() < 0.5 ? 0x000000 : 0x6b5238, r() * 0.35), sweep([[0.02, 0, 0], [-0.07, -0.02, Z * 0.5], [-0.12 + X * 0.6, -0.2, Z], [-0.13 + X * 1.2, -0.4, Z * 1.3], [-0.12 + X, -0.5 - r() * 0.16, Z]], [0.022, 0.026, 0.022, 0.015, 0.002], 3, 1)); }
    // legs: forearm or thigh, then cannon, fetlock with feathers and hoof
    const legs = [[0.29, 0.1, 0], [0.26, -0.1, 0.5], [-0.33, 0.11, 3.3], [-0.31, -0.11, 3.8]].map(([x, z, ph], i) => {
      const rear = i > 1, up = this.bone(body, x, 0.68, z), low = this.bone(up, rear ? -0.065 : 0.005, -0.33, 0), shade = (a, b, y) => mix(coat(0.1, 0.75, z), sock, smooth(a, b, y));
      this.adder(up)('hide', H, rear ? sweep([[0, 0.12, 0], [0.02, 0.0, 0], [0.03, -0.12, 0], [-0.02, -0.24, 0], [-0.068, -0.33, 0], [-0.065, -0.37, 0]], [[0.05, 0.09], [0.066, 0.115], [0.052, 0.082], [0.034, 0.05], [0.031, 0.045], [0.026, 0.034]], 9, 2) : sweep([[-0.01, 0.12, 0], [0, 0, 0], [0.002, -0.12, 0], [0.004, -0.24, 0], [0.008, -0.33, 0], [0.004, -0.37, 0]], [[0.045, 0.075], [0.054, 0.08], [0.042, 0.056], [0.03, 0.038], [0.034, 0.041], [0.026, 0.03]], 9, 2), 0, 0, (a, y) => shade(-0.12, -0.34, y));
      add = this.adder(low); add('hide', sock, sweep([[0, 0.03, 0], [0, -0.03, 0], [0.002, -0.13, 0], [0, -0.215, 0], [0.012, -0.255, 0], [0.03, -0.295, 0]], [[0.028, 0.036], [0.027, 0.034], [0.02, 0.026], [0.027, 0.033], [0.023, 0.026], [0.03, 0.032]], 8, 2)); add('wood', 0x2a211b, sweep([[0.03, -0.285, 0], [0.04, -0.315, 0], [0.05, -0.352, 0]], [[0.032, 0.034], [0.037, 0.041], [0.042, 0.05]], 10, 1));
      for (let j = 0; j < 8; j++) { const a = (j / 7 - 0.5) * 2.6 + Math.PI, X = Math.cos(a), Z = Math.sin(a); add('hay', mix(sock, 0x8a6b4a, r() * 0.25), lock([X * 0.022, -0.2, Z * 0.022], [X * 0.045, -0.25, Z * 0.04], [X * 0.04, -0.31, Z * 0.035], 0.015)); }
      return { up, low, ph, rear };
    });
    return { head, tail, legs };
  }
  /* a rider: clothes, armour or kaftan, face, hat and arms */
  rider(body, look, seed) {
    const man = this.bone(body, -0.03, 1.02, 0), add = this.adder(man), r = mulberry(seed), C = look.kaftan, { trim, fur } = look, { brass, leather, strap, skin, hair } = RAID, lean = y => look.lean * smooth(0, 0.5, y), fold = (c, k = 0.24) => (x, y, z) => mix(c, 0x000000, k * vn(Math.atan2(z, x) * 5 + 20, y * 6 + 20)), sew = (c, g, k) => add('cloth', c, stiff(g), 0, 0, fold(c, k));
    for (const s of [-1, 1]) { // wide trousers, boots with turned-up toes, stirrups
      sew(look.trousers, sweep([[-0.02, 0.05, s * 0.06], [0.08, 0.02, s * 0.14], [0.18, -0.07, s * 0.205], [0.17, -0.17, s * 0.225], [0.12, -0.25, s * 0.225]], [[0.07, 0.07], [0.078, 0.075], [0.066, 0.066], [0.06, 0.062], [0.046, 0.046]], 10, 2));
      add('hide', look.boots, sweep([[0.13, -0.2, s * 0.225], [0.115, -0.28, s * 0.225], [0.1, -0.36, s * 0.222], [0.115, -0.405, s * 0.222]], [[0.05, 0.05], [0.044, 0.046], [0.034, 0.038], [0.032, 0.04]], 8, 2)); add('hide', look.boots, sweep([[0.085, -0.405, s * 0.222], [0.14, -0.41, s * 0.224], [0.2, -0.405, s * 0.228], [0.235, -0.375, s * 0.23]], [[0.026, 0.026], [0.032, 0.024], [0.024, 0.018], 0.003], 8, 2)); add('cloth', trim, stiff(sweep([[0.133, -0.2, s * 0.225], [0.128, -0.222, s * 0.225]], [0.053, 0.053], 10, 1)));
      add('hide', strap, sweep([[0.05, 0.0, s * 0.19], [0.13, -0.2, s * 0.262], [0.15, -0.36, s * 0.25]], Array(3).fill([0.004, 0.01]), 4, 2)); add('metal', brass, torus(0.048, 0.007, 14, 4), [0.15, -0.395, s * 0.228], [0, Math.PI / 2, 0]); add('metal', brass, box(0.035, 0.008, 0.09), [0.15, -0.44, s * 0.228]);
      // skirts of the kaftan over the thighs
      sew(C, sweep([[-0.08, 0.12, s * 0.05], [0.02, 0.075, s * 0.13], [0.12, 0.0, s * 0.215], [0.165, -0.1, s * 0.25]], [[0.085, 0.075], [0.1, 0.075], [0.1, 0.05], [0.085, 0.018]], 10, 2)); add('cloth', trim, stiff(sweep([[0.06, -0.075, s * 0.243], [0.15, -0.112, s * 0.262], [0.24, -0.08, s * 0.245]], Array(3).fill([0.008, 0.014]), 5, 2)));
    }
    sew(C, sweep([[-0.16, 0.06, 0], [-0.1, 0.05, 0], [0, 0.06, 0]], [[0.17, 0.06], [0.18, 0.07], [0.12, 0.06]], 10, 1));
    const torso = [[0.03, 0.125, 0.1], [0.11, 0.118, 0.095], [0.17, 0.108, 0.086], [0.26, 0.128, 0.1], [0.35, 0.14, 0.106], [0.42, 0.128, 0.09], [0.465, 0.07, 0.062]], girth = (y, k) => { const i = clamp(torso.findIndex(t => t[0] > y), 1, 6), A = torso[i - 1], B = torso[i], u = (y - A[0]) / (B[0] - A[0]); return [lerp(A[1], B[1], u) * k, lerp(A[2], B[2], u) * k]; }; sew(C, sweep(torso.map(([y]) => [lean(y), y, 0]), torso.map(([, w, d]) => [w, d]), 14, 2), 0.3);
    if (look.armour) { // rows of laced plates on the chest, shoulders and thighs
      const steel = () => mix(look.armour, r() < 0.3 ? 0x5a4a38 : 0xffffff, r() * 0.18);
      for (let j = 0; j < 8; j++) { const y = 0.105 + j * 0.04, [w, d] = girth(y, 1.09), n = 24; for (let i = 0; i < n; i++) { const a = (i + (j % 2) * 0.5) / n * TAU, X = Math.cos(a), Z = Math.sin(a); add('metal', steel(), plate([X * d + lean(y), y, Z * w], [X, 0.12, Z], 0.034, 0.05)); } const [w2, d2] = girth(y + 0.012, 1.14); add('hide', look.lace, stiff(new THREE.TorusGeometry(1, 0.03, 3, 20).rotateX(Math.PI / 2).scale(d2, 0.1, w2).toNonIndexed()), [lean(y), y + 0.012, 0]); }
      for (const s of [-1, 1]) for (let j = 0; j < 5; j++) { for (let i = 0; i < 7; i++) { const a = ((i + (j % 2) * 0.5) / 6.5 - 0.5) * 2.9, R = 0.066 + j * 0.003; add('metal', steel(), plate([lean(0.4) + Math.sin(a) * R, 0.462 - j * 0.03 - (1 - Math.cos(a)) * 0.014, s * (0.1 + j * 0.013 + Math.cos(a) * R)], [Math.sin(a), 0.95 - j * 0.18, s * Math.cos(a)], 0.036, 0.046)); } for (let i = 0; i < 6; i++) { const u = (i + (j % 2) * 0.5) / 6; add('metal', steel(), plate([-0.05 + u * 0.2 + j * 0.012, 0.09 - u * 0.07 - j * 0.032, s * (0.165 + u * 0.05 + j * 0.018)], [0.25, 0.5 - j * 0.08, s], 0.037, 0.046)); } }
    } else { // a border along the wrap, buttons, embroidery on the chest
      for (let i = 0; i < 14; i++) { const u = i / 13, y = lerp(0.12, 0.45, u), a = lerp(-0.7, 0.25, u), [w, d] = girth(y, 1.04), at = k => [lean(y) + Math.cos(a) * d * k, y, Math.sin(a) * w * k]; add('cloth', trim, stiff(box(0.012, 0.03, 0.036)), at(1), [0, -a, 0]); if (i % 3 === 1) add('metal', brass, bead(0.009), at(1.08)); }
      for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, [w, d] = girth(0.4, 1.05); add('cloth', i % 2 ? trim : look.trim2, still(new THREE.OctahedronGeometry(0.014)), [lean(0.4) + Math.cos(a) * d, 0.4, Math.sin(a) * w]); }
    }
    { const [w, d] = girth(0.165, 1.16); add('hide', strap, stiff(finish(new THREE.CylinderGeometry(1, 1, 0.034, 16).scale(d, 1, w), () => [0, 0])), [lean(0.16), 0.165, 0]); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; add('metal', brass, plate([lean(0.16) + Math.cos(a) * d, 0.165, Math.sin(a) * w], [Math.cos(a), 0, Math.sin(a)], 0.022, 0.026)); } }
    this.fur(add, fur, lean(0.46), 0.462, 0, 0.062, 0.078, 24, 0.05, r);
    // face: skull, nose, brows, eyes, cheekbones, ears with rings, long moustache, beard, braids
    const hx = lean(0.6) + 0.01, hy = 0.585; add('hide', skin, sweep([[hx - 0.002, hy - 0.13, 0], [hx + 0.012, hy - 0.08, 0], [hx + 0.01, hy - 0.035, 0], [hx, hy + 0.02, 0], [hx - 0.008, hy + 0.07, 0], [hx - 0.01, hy + 0.095, 0]], [[0.042, 0.042], [0.05, 0.062], [0.064, 0.075], [0.069, 0.082], [0.058, 0.07], [0.02, 0.025]], 14, 2), 0, 0, (x, y) => mix(skin, 0x8c4a34, 0.35 * smooth(0.05, 0.075, x - hx) * smooth(hy + 0.02, hy - 0.02, y)));
    add('hide', mix(skin, 0x9c5a3c, 0.25), sweep([[hx + 0.074, hy + 0.028, 0], [hx + 0.09, hy, 0], [hx + 0.098, hy - 0.02, 0], [hx + 0.076, hy - 0.03, 0]], [0.008, 0.012, 0.016, 0.006], 6, 2));
    for (const s of [-1, 1]) {
      add('hay', hair, lock([hx + 0.078, hy + 0.031, s * 0.01], [hx + 0.077, hy + 0.041, s * 0.032], [hx + 0.054, hy + 0.033, s * 0.056], 0.008)); add('plaster', 0xd9c9b4, ell(0.006, 0.0052, 0.011, 6), [hx + 0.072, hy + 0.016, s * 0.03]); add('glass', 0x120b07, bead(0.006), [hx + 0.0765, hy + 0.0155, s * 0.03]); add('hide', mix(skin, 0x7a3c28, 0.3), bead(0.018, 1), [hx + 0.056, hy - 0.012, s * 0.042]); add('hide', skin, ell(0.012, 0.02, 0.008, 6), [hx - 0.005, hy, s * 0.071]); add('metal', brass, torus(0.012, 0.003, 8, 3), [hx - 0.003, hy - 0.032, s * 0.072]);
      add('hay', hair, sweep([[hx + 0.088, hy - 0.036, s * 0.004], [hx + 0.086, hy - 0.044, s * 0.026], [hx + 0.076, hy - 0.075, s * 0.04], [hx + 0.072, hy - 0.115, s * 0.042]], [0.008, 0.011, 0.008, 0.002], 4, 1)); for (let i = 0; i < 6; i++) add('hay', hair, bead(0.013 - i * 0.001), [hx - 0.06 - i * 0.004, hy - 0.05 - i * 0.02, s * (0.045 + i * 0.004)]);
    }
    for (let i = 0; i < 16; i++) { const a = (i / 15 - 0.5) * 2.4, X = Math.cos(a) * 0.07, Z = Math.sin(a) * 0.06; add('hay', mix(hair, 0x4a3420, r() * 0.4), lock([hx + X, hy - 0.066, Z], [hx + X * 1.12, hy - 0.1, Z * 0.95], [hx + X * 0.9 + 0.01, hy - 0.135 - 0.05 * Math.cos(a), Z * 0.55], 0.015)); }
    const top = hx - 0.006, turned = (m, k, n) => finish(new THREE.LatheGeometry(m.map(([a, b]) => new THREE.Vector2(a * k, b)), n), (x, y, z) => [y, x + z]);
    if (look.armour) { // segmented helmet with brass ribs, a mail curtain and a horsehair plume
      const m = [[1.0, 0], [1.0, 0.035], [0.93, 0.075], [0.74, 0.12], [0.45, 0.165], [0.2, 0.2], [0.11, 0.225]]; add('metal', 0xa9adb0, turned(m, 0.086, 8), [top, hy + 0.045, 0]);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, X = Math.sin(a), Z = Math.cos(a); add('metal', brass, sweep(m.map(([k, b]) => [top + X * k * 0.088, hy + 0.045 + b, Z * k * 0.088]), m.map(() => [0.009, 0.004]), 4, 1, [Z, 0, -X])); for (const j of [1, 3]) add('metal', brass, bead(0.0055), [top + Math.sin(a + 0.12) * m[j][0] * 0.089, hy + 0.045 + m[j][1], Math.cos(a + 0.12) * m[j][0] * 0.089]); }
      add('metal', brass, stiff(finish(new THREE.TorusGeometry(0.089, 0.009, 5, 20).rotateX(Math.PI / 2), () => [0, 0])), [top, hy + 0.05, 0]); add('metal', brass, cyl(0.008, 0.012, 0.05, 7), [top, hy + 0.29, 0]); add('metal', brass, box(0.012, 0.06, 0.016), [hx + 0.086, hy + 0.02, 0]);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 17; i++) { const a = lerp(0.9, TAU - 0.9, (i + (j % 2) * 0.5) / 17), k = 0.086 + j * 0.006; add('metal', mix(0x7d8083, 0x2a2a2a, r() * 0.4), plate([top + Math.cos(a) * k, hy + 0.03 - j * 0.025, Math.sin(a) * k], [Math.cos(a), 0.1, Math.sin(a)], 0.029, 0.032, 0.005)); }
      for (let i = 0; i < 22; i++) { const a = r() * TAU; add('hay', mix(0x1a1410, 0x000000, r() * 0.4), lock([top, hy + 0.31, 0], [hx - 0.05 + Math.cos(a) * 0.025, hy + 0.33, Math.sin(a) * 0.03], [hx - 0.11 + Math.cos(a) * 0.03, hy + 0.2 - r() * 0.05, Math.sin(a) * 0.045], 0.013)); }
    } else { // felt cap with a fur band and ear flaps
      const m = [[1.0, 0], [1.02, 0.03], [0.9, 0.08], [0.6, 0.14], [0.3, 0.185], [0.1, 0.205]]; add('cloth', look.cap, stiff(turned(m, 0.08, 14)), [top, hy + 0.05, 0], [0, 0, 0.12]); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4, X = Math.sin(a), Z = Math.cos(a); add('cloth', trim, stiff(sweep(m.map(([k, b]) => [top + X * k * 0.082 - b * 0.12, hy + 0.05 + b, Z * k * 0.082]), m.map(() => [0.006, 0.004]), 4, 1, [Z, 0, -X]))); }
      this.fur(add, fur, top, hy + 0.062, 0, 0.078, 0.078, 26, 0.062, r); add('metal', brass, bead(0.013), [hx - 0.035, hy + 0.26, 0]); for (const s of [-1, 1]) add('hay', fur, lock([hx - 0.01, hy + 0.05, s * 0.082], [hx - 0.012, hy - 0.02, s * 0.095], [hx - 0.01, hy - 0.09, s * 0.08], 0.03));
    }
    const SX = lean(0.4), arm = (s, el, ha) => { // sleeve, bracer, hand; the side vector is the normal of the arm, so the sleeve never twists
      const nm = V3(...el).sub(V3(SX, 0.4, s * 0.155)).cross(V3(...ha).sub(V3(...el))).normalize().toArray(), d = V3(...ha).sub(V3(...el)).normalize(), at = k => V3(...ha).addScaledVector(d, k).toArray(), sh = [SX, 0.4, s * 0.155], way = (a, b, u) => a.map((v, i) => lerp(v, b[i], u));
      sew(C, sweep([[SX - 0.005, 0.425, s * 0.1], sh, way(sh, el, 0.55), el, way(el, ha, 0.5), way(el, ha, 0.86)], [0.05, 0.062, 0.05, 0.047, 0.04, 0.034], 10, 2, nm), 0.3); add('hide', leather, sweep([at(-0.11), at(-0.03)], [0.041, 0.034], 10, 1, nm)); for (const k of [-0.1, -0.045]) add('metal', brass, sweep([at(k - 0.005), at(k + 0.005)], [0.042, 0.041], 10, 1, nm));
      add('hide', skin, sweep([at(-0.035), at(0), at(0.03), at(0.045)], [[0.02, 0.022], [0.026, 0.03], [0.022, 0.026], 0.006], 8, 1, nm)); for (let i = 0; i < 4; i++) add('hide', mix(skin, 0x8c4a34, 0.2), bead(0.0095), V3(...at(0.018)).add(V3(0.012, -0.018 + i * 0.013, s * 0.012)).toArray());
    };
    const sabre = (a, b) => { const way = u => [lerp(a[0], b[0], u), lerp(a[1], b[1], u) - 0.14 * u * (1 - u), lerp(a[2], b[2], u)], h = V3(...a).addScaledVector(V3(...a).sub(V3(...b)).normalize(), 0.1).add(V3(0.012, 0.012, 0)).toArray(); add('hide', strap, sweep([a, way(0.5), b], [[0.012, 0.024], [0.011, 0.021], [0.008, 0.014]], 6, 3)); for (const u of [0.12, 0.45, 0.9]) add('metal', brass, bead(0.021), way(u)); add('wood', 0x2a1a12, sweep([a, h], [0.011, 0.012], 6, 1)); add('metal', brass, sweep([[a[0] + 0.03, a[1] + 0.045, a[2]], [a[0] - 0.03, a[1] - 0.045, a[2]]], [0.008, 0.008], 5, 1)); add('metal', brass, bead(0.016), h); };
    const quiver = (x, y, z) => { const way = u => [lerp(x + 0.06, x - 0.04, u), lerp(y - 0.2, y + 0.14, u), z]; add('hide', leather, sweep([way(0), way(0.5), way(1)], [[0.03, 0.042], [0.035, 0.05], [0.04, 0.056]], 10, 1)); for (const u of [0.1, 0.5, 0.92]) add('hide', trim, sweep([way(u - 0.025), way(u + 0.025)], Array(2).fill([0.037 + u * 0.007, 0.049 + u * 0.01]), 10, 1)); for (let i = 0; i < 9; i++) { const a = [x - 0.04 + (i % 3 - 1) * 0.022, y + 0.12, z + (Math.floor(i / 3) - 1) * 0.02], b = [a[0] - 0.055 - r() * 0.02, a[1] + 0.13 + r() * 0.03, a[2]]; add('wood', 0xb98f5a, sweep([a, b], [0.004, 0.004], 3, 1)); for (const w of [0, 1]) add('plaster', i % 3 ? 0xe9e2d2 : trim, box(0.05, w ? 0.002 : 0.014, w ? 0.014 : 0.002), [lerp(a[0], b[0], 0.8), lerp(a[1], b[1], 0.8), a[2]], [0, 0, 1.96]); } };
    if (look.arms === 'lance') {
      arm(1, [0.07, 0.24, 0.235], [0.2, 0.3, 0.2]); arm(-1, [0.05, 0.22, -0.215], [0.23, 0.17, -0.09]); sabre([-0.03, 0.13, -0.15], [-0.36, -0.1, -0.23]);
      const at = u => [lerp(0.13, 0.32, u), lerp(-0.42, 1.32, u), lerp(0.235, 0.15, u)]; add('wood', 0x5a3c22, sweep([at(0), at(1)], [0.014, 0.011], 7, 1)); for (const u of [0.36, 0.45, 0.9]) add('hide', strap, sweep([at(u), at(u + 0.03)], [0.018, 0.018], 7, 1)); add('metal', 0xc9cdd0, sweep([at(1), at(1.02), at(1.05), at(1.12)], [[0.012, 0.012], [0.034, 0.008], [0.028, 0.007], 0.002], 6, 1)); add('metal', brass, bead(0.02), at(0.985));
      const p = at(0.965), q = at(0.87); for (let i = 0; i < 30; i++) { const f = r() * TAU, X = Math.cos(f), Z = Math.sin(f); add('hay', mix(0x1a1410, 0x000000, r() * 0.45), lock(p, [p[0] + X * 0.045 - 0.02, p[1] - 0.05, p[2] + Z * 0.045], [p[0] + X * 0.03 - 0.05, p[1] - 0.24 - r() * 0.1, p[2] + Z * 0.03], 0.015)); } // horsetail
      for (const [y, c, w] of [[0, RAID.green, 0.62], [-0.1, RAID.ochre, 0.54], [-0.2, RAID.green, 0.62]]) add('cloth', c, finish(new THREE.BoxGeometry(w, 0.101, 0.006, 8, 1, 1).translate(w / 2, 0, 0), x => [x, 0]).rotateY(Math.PI), [q[0], q[1] + y, q[2]]);
      // round shield behind the thigh
      const M = new THREE.Matrix4().compose(V3(-0.2, 0.05, 0.245), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.12, 0, 0.25, 'YXZ')), V3(1, 1, 1)), R = 0.185, B = 0.42, S = (k, c, g, x = 0, y = 0, z = 0) => { g.translate(x, y, z).applyMatrix4(M); add(k, c, g); }, cap = (R, a, b, c, d, n, m) => stiff(finish(new THREE.SphereGeometry(R, n, m, a, b, c, d), () => [0, 0]));
      S('wood', 0x6b4a2c, cap(B, 0, TAU, 0, Math.asin(R / B), 20, 3), 0, 0.045 - B); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; S('cloth', i % 2 ? RAID.green : RAID.bone, cap(B + 0.004, a, TAU / 12 * 0.94, Math.asin(0.055 / B), Math.asin(R / B) * 0.62, 3, 3), 0, 0.045 - B); S('metal', brass, bead(0.009), Math.cos(a) * R * 0.95, 0.008, Math.sin(a) * R * 0.95); }
      S('metal', 0x8b8f92, stiff(finish(new THREE.TorusGeometry(R, 0.011, 5, 26).rotateX(Math.PI / 2), () => [0, 0]))); S('metal', brass, cap(0.048, 0, TAU, 0, 1.4, 12, 5), 0, 0.035); S('metal', brass, cone(0.012, 0.05, 6), 0, 0.1);
    } else if (look.arms === 'bow') {
      const grip = [0.36, 0.4, 0.12], pull = [0.06, 0.445, 0.135]; arm(1, [-0.09, 0.4, 0.26], pull); arm(-1, [0.16, 0.38, -0.12], grip); quiver(-0.13, 0.06, 0.225); sabre([-0.03, 0.13, -0.15], [-0.36, -0.1, -0.23]);
      const B = [[0.27, 0.8], [0.315, 0.765], [0.3, 0.66], [0.345, 0.53], [0.365, 0.4], [0.345, 0.27], [0.3, 0.14], [0.315, 0.035], [0.27, 0]].map(([x, y]) => [x + 0.01, y, 0.12]); add('wood', 0x8a4f24, sweep(B, [0.004, 0.01, 0.013, 0.015, 0.016, 0.015, 0.013, 0.01, 0.004], 6, 2)); for (const i of [2, 4, 6]) add('hide', strap, sweep([[B[i][0], B[i][1] + 0.02, 0.12], [B[i][0], B[i][1] - 0.02, 0.12]], [0.018, 0.018], 6, 1));
      for (const e of [B[1], B[7]]) add('plaster', 0xe6dcc6, sweep([e, pull], [0.0025, 0.0025], 3, 1)); add('wood', 0xc49a62, sweep([[0.05, 0.445, 0.128], [0.47, 0.398, 0.108]], [0.0045, 0.0045], 4, 1)); add('metal', 0xc9cdd0, sweep([[0.465, 0.3985, 0.108], [0.48, 0.397, 0.108], [0.525, 0.392, 0.106]], [[0.004, 0.004], [0.014, 0.005], 0.001], 5, 1)); for (const w of [0, 1]) add('plaster', 0xe9e2d2, box(0.06, w ? 0.002 : 0.02, w ? 0.02 : 0.002), [0.095, 0.44, 0.126], [0, 0.05, -0.11]);
      for (let i = 0; i < 150; i++) { const u = r(), y = 0.45 - u * 0.36, [w, d] = girth(Math.max(0.05, y), 1.12), a = Math.PI + (r() - 0.5) * 2 * (1.25 - u * 0.5), p = [lean(y) + Math.cos(a) * d * 1.05, y, Math.sin(a) * w * 1.05]; add('hay', mix(fur, r() < 0.5 ? 0x15100c : 0xe8dcc8, r() * 0.3), lock(p, [p[0] - 0.02, p[1] - 0.04, p[2] * 1.08], [p[0] - 0.012, p[1] - 0.085, p[2] * 1.04], 0.016)); } // wolf skin
    } else {
      arm(1, [0.06, 0.32, 0.27], [0.2, 0.47, 0.25]); arm(-1, [0.05, 0.22, -0.215], [0.23, 0.17, -0.09]); quiver(-0.13, 0.06, 0.225); sabre([-0.03, 0.13, -0.15], [-0.36, -0.1, -0.23]);
      add('wood', 0x5a3c22, sweep([[0.18, 0.36, 0.25], [0.25, 0.72, 0.26]], [0.013, 0.016], 7, 1)); add('hide', 0x2a1d14, sweep([[0.24, 0.68, 0.26], [0.252, 0.74, 0.26], [0.262, 0.79, 0.26]], [0.024, 0.036, 0.02], 8, 1)); this.torch = { man, at: V3(0.262, 0.82, 0.26) };
    }
    return man;
  }

  /* ── where the band stands ── a ring around the number, on the side away from the camera, so the number stays readable */
  post(i, phi, j) { const t = this.w.T.tiles[i], [d, q] = POSTS[j], a = phi + d, k = this.w.tok[i], s = k ? -1 : 1, r = q + (k ? 0.32 * clamp(k.g.position.y - 0.9, 0, 1.4) : 0); // further back when the number stands high, as in a forest
    return [t.x + Math.sin(a) * r * s, t.z + Math.cos(a) * r * s]; }
  /* the best place near the wanted angle: away from mills, houses and rocks */
  choose(i, yaw) {
    const w = this.w, t = w.T.tiles[i], solid = w.solids.concat(t.v.flatMap(v => { const q = w.sites['v' + v]; return q ? [{ x: w.T.verts[v].x, z: w.T.verts[v].z, r: q.kind === 'town' ? 1.5 : 1.3, k: 9 }] : []; })).filter(o => Math.hypot(o.x - t.x, o.z - t.z) < 5.5); let best = yaw, low = 1e9;
    for (let k = -11; k <= 11; k++) { const phi = yaw + k * 0.09; let c = Math.abs(k) * 0.05; for (let j = 0; j < 3; j++) { const [x, z] = this.post(i, phi, j); for (const o of solid) c += o.k * Math.max(0, o.r + 0.6 - Math.hypot(o.x - x, o.z - z)); } if (c < low) { low = c; best = phi; } } return best;
  }
  put(m, x, z, ry, air = 0) { // the horse follows the slope of the ground
    const w = this.w, c = Math.cos(ry) * 0.3, s = -Math.sin(ry) * 0.3, a = Math.max(-0.25, w.y(x + c, z + s)), b = Math.max(-0.25, w.y(x - c, z - s)); m.root.position.set(x, (a + b) / 2 + air, z); m.root.rotation.y = ry; m.root.rotation.z = Math.atan2(a - b, 0.6) * (air ? 0.3 : 0.8);
  }
  rest(m) { m.body.rotation.set(0, 0, 0); m.body.position.y = 0; m.man.rotation.z = 0; m.tail.rotation.set(0, 0, 0); m.legs.forEach((l, i) => { const tip = m.ph > 1 && i === 3; l.up.rotation.z = tip ? 0.16 : 0; l.low.rotation.z = tip ? -0.42 : 0; }); } // two of the horses rest a hind leg
  stride(m, f, k) { // gallop when k is 1, trot when less
    m.body.position.y = Math.abs(Math.sin(f / 2)) * 0.13 * k; m.body.rotation.z = Math.sin(f) * 0.09 * k; m.head.rotation.z = -Math.sin(f) * 0.14 * k - 0.12 * k; m.tail.rotation.z = (-0.75 + Math.sin(f) * 0.15) * k; m.man.rotation.z = -0.14 * k - Math.sin(f) * 0.05 * k;
    m.legs.forEach(l => { l.up.rotation.z = 0.1 * k + (0.3 + 0.55 * k) * Math.sin(f + l.ph); l.low.rotation.z = -Math.max(0, (0.6 + 0.65 * k) * Math.cos(f + l.ph)); });
  }
  place(i) {
    this.w.scorch(i); this.at = i; this.busy = false; this.phi = this.choose(i, this.w.o.getAzimuthalAngle()); this.men.forEach((m, j) => { this.rest(m); this.put(m, ...this.post(i, this.phi, j), this.phi + 0.3 + POSTS[j][2]); }); this.settle();
  }
  settle() { // trampled ground and two fires at the sides, where the smoke does not cover the number
    const w = this.w, t = w.T.tiles[this.at]; w.trample(this.men.map(m => { const p = m.root.position, a = m.root.rotation.y; return [p.x + Math.cos(a) * 0.14, p.z - Math.sin(a) * 0.14, Math.cos(a) * 0.5, -Math.sin(a) * 0.5]; }));
    this.fires = [1.42, -1.38].map(a => { const x = t.x - Math.sin(this.phi + a) * 2.45, z = t.z - Math.cos(this.phi + a) * 2.45; return { x, y: w.y(x, z), z, t: 0, s: 0 }; });
  }
  frame(dt) {
    const w = this.w, T = w.time, flame = (x, y, z, s) => w.puff(x, y, z, { n: 1, s, spread: s * 0.55, vy: 1.3, v: 0.12, life: 0.6, gr: -0.55, a: 0.9, c: Math.random() < 0.6 ? 0xff5a0a : 0xff9a1a, hot: 1.9 });
    if ((this.spark = (this.spark || 0) - dt) < 0) { this.spark = 0.06; _v.copy(this.torch.at); this.torch.man.localToWorld(_v); flame(_v.x, _v.y, _v.z, 0.2); }
    this.fires.forEach(f => { f.t -= dt; f.s -= dt; if (f.t < 0) { f.t = 0.09; flame(f.x, f.y + 0.06, f.z, 0.42); } if (f.s < 0) { f.s = 0.24; w.puff(f.x, f.y + 0.6, f.z, { n: 1, s: 0.55, spread: 0.14, vy: 1.5, v: 0.15, life: 3, gr: 3.4, a: 0.5, c: 0x2b2623 }); } });
    if (this.busy) return;
    this.men.forEach((m, j) => { const t = T + m.ph * 3; m.head.rotation.z = 0.04 + 0.08 * Math.sin(t * 0.9) - 0.34 * Math.max(0, Math.sin(t * 0.31)) ** 10; m.tail.rotation.x = 0.22 * Math.sin(t * 1.7); m.man.rotation.z = 0.02 * Math.sin(t * 1.3); if (j) { const k = Math.max(0, Math.sin(t * 0.43)) ** 16; m.legs[j - 1].up.rotation.z = k * 0.55; m.legs[j - 1].low.rotation.z = -k * (0.9 + 0.3 * Math.sin(t * 9)); } }); // nodding, swishing, pawing the ground
    // when the player turns the land, the band rides round the number to the far side again
    const off = turn(w.o.getAzimuthalAngle() - this.phi); this.wait = Math.abs(off) > 1.15 && !w.homeSave && !w.idle ? this.wait + dt : 0; if (this.wait > 0.5) this.circle();
  }
  circle() {
    this.wait = 0; this.busy = true; const w = this.w, i = this.at, a = this.phi, b = a + turn(this.choose(i, w.o.getAzimuthalAngle()) - a), dir = Math.sign(b - a), dur = Math.max(0.8, Math.abs(b - a) * 1.15), r0 = this.men.map(m => m.root.rotation.y); this.fires = []; w.trample();
    return w.anim(dur + 0.3, t => {
      if (this.at !== i) return; const k = clamp(t / dur), phi = lerp(a, b, smooth(0, 1, k)), e = Math.min(smooth(0, 0.18, k), 1 - smooth(0.82, 1, k)), s = w.tok[i] ? 1 : -1;
      this.men.forEach((m, j) => { const go = phi + POSTS[j][0] + (dir * s > 0 ? Math.PI : 0), end = b + 0.3 + POSTS[j][2], from = k < 0.5 ? r0[j] : end; this.put(m, ...this.post(i, phi, j), from + turn(go - from) * e); this.stride(m, t * 11 + m.ph, 0.45 * e); if (Math.random() < 0.3 * e) w.puff(m.root.position.x, m.root.position.y + 0.05, m.root.position.z, { n: 1, s: 0.34, v: 0.8, a: 0.35, spread: 0.3 }); }); w.dirty = 2;
    }).then(() => { if (this.at === i && this.busy) this.place(i); });
  }
  /* how far to swing aside on the way, so that the band rides round towns, mills and numbers */
  bend(a, b, d) {
    const w = this.w, T = w.T, n = V3(b.z - a.z, 0, a.x - b.x).normalize(), walls = [...Object.entries(w.sites).filter(([, q]) => q.kind !== 'road').map(([, q]) => [q.g.position.x, q.g.position.z, q.kind === 'town' ? 1.7 : 1.5]), ...w.solids.filter(o => o.k > 5).map(o => [o.x, o.z, 1.1]), ...T.tiles.filter(t => w.tok[t.id]).map(t => [t.x, t.z, 1.5])]; let best = 0, low = 1e9;
    for (let k = -8; k <= 8; k++) { const h = k * 0.05 * d; let c = Math.abs(k) * 0.12; for (let i = 2; i < 19; i++) { const s = i / 20, x = lerp(a.x, b.x, s) + n.x * Math.sin(s * Math.PI) * h, z = lerp(a.z, b.z, s) + n.z * Math.sin(s * Math.PI) * h; for (const [X, Z, r] of walls) c += Math.max(0, r - Math.hypot(X - x, Z - z)); if (w.y(x, z) < 0.05) c += 0.1; } if (c < low) { low = c; best = h; } }
    return n.multiplyScalar(best);
  }
  /* the raid: the leader rears, the band gallops to another land one after another, and the leader rears again */
  ride(i) {
    const w = this.w, phi = this.choose(i, w.o.getAzimuthalAngle()), A = this.men.map(m => m.root.position.clone()), B = this.men.map((m, j) => { const [x, z] = this.post(i, phi, j); return V3(x, 0, z); }), d = Math.hypot(A[0].x - B[0].x, A[0].z - B[0].z), side = this.bend(A[0], B[0], d), dur = 0.9 + d * 0.1, late = [0, 0.16, 0.3]; let beat = 0; this.at = i; this.busy = true;
    const rear = () => w.anim(0.7, (t, k) => this.men.forEach((m, j) => { const s = Math.sin(clamp(k * 1.15 - j * 0.07) * Math.PI) * [1, 0.35, 0.5][j]; m.body.rotation.z = s * 0.5; m.body.position.y = s * 0.16; m.legs.forEach(l => { l.up.rotation.z = l.rear ? -s * 0.45 : s * 1.2; l.low.rotation.z = l.rear ? 0 : -s * 1.5; }); w.dirty = 2; }));
    this.fires = []; Sound.play('horn'); const r0 = this.men.map(m => m.root.rotation.y);
    return rear().then(() => { w.trample(); w.scorch(-1); return w.anim(dur + late[2], t => {
      this.men.forEach((m, j) => {
        const k = clamp((t - late[j]) / dur), s = smooth(0, 1, k), at = q => V3().lerpVectors(A[j], B[j], q).addScaledVector(side, Math.sin(q * Math.PI)), q = at(s), n = at(Math.min(1, s + 0.02)), e = Math.min(smooth(0, 0.12, k), 1 - smooth(0.88, 1, k)), end = phi + 0.3 + POSTS[j][2], go = n.distanceTo(q) > 1e-4 ? Math.atan2(-(n.z - q.z), n.x - q.x) : end, from = k < 0.5 ? r0[j] : end;
        this.put(m, q.x, q.z, from + turn(go - from) * e); this.stride(m, t * 15 + m.ph, Math.max(0.05, e)); const wet = w.y(q.x, q.z) < 0.1; if (k > 0 && k < 1) w.puff(q.x, Math.max(0.05, m.root.position.y) + 0.06, q.z, wet ? { n: 3, s: 0.16, v: 1.6, vy: 2, g: 5, a: 0.8, c: 0xe8f2f2, gr: 0.3, life: 0.7, spread: 0.3 } : { n: 1, s: 0.42, v: 1.0, a: 0.4, spread: 0.3 });
      });
      if ((beat -= 1) < 0) { beat = 3; Sound.play('hoof'); } w.dirty = 2;
    }); }).then(rear).then(() => { if (this.at === i) this.place(i); });
  }
}
