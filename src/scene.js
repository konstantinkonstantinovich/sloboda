import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* ───────────── 3D world: terrain, water, plants, buildings, animations ───────────── */
const { S } = Rules, R3 = Math.sqrt(3), INR = S * R3 / 2;
const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mulberry = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const PLAYER = [
  { name: 'Poppy', css: '#cf1f2e', ink: '#fff', hex: 0xc4161f },
  { name: 'Cornflower', css: '#1f5ed6', ink: '#fff', hex: 0x1648c4 },
  { name: 'Sunflower', css: '#ffb81c', ink: '#231a04', hex: 0xffa400 },
  { name: 'Plum', css: '#7d2ba6', ink: '#fff', hex: 0x6a1b98 },
];
const RM = matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ── noise ── */
const PERM = new Uint8Array(512); { const r = mulberry(11), a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) PERM[i] = a[i & 255]; }
function vn(x, y, per = 256) { // tileable value noise, 0..1
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, m = v => ((v % per) + per) % per & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const h = (a, b) => PERM[PERM[m(a)] + m(b)] / 255;
  return lerp(lerp(h(X, Y), h(X + 1, Y), u), lerp(h(X, Y + 1), h(X + 1, Y + 1), u), v);
}
const fbm = (x, y, o = 4) => { let s = 0, a = 0.5, n = 0; while (o--) { s += a * vn(x, y); n += a; a *= 0.5; x = x * 2 + 17.3; y = y * 2 + 9.1; } return s / n; };
function noiseTexture() { // R: soft fbm, G: fine fbm, B: cracks, A: grain
  const N = 256, d = new Uint8Array(N * N * 4), r = mulberry(5), C = 12, pts = [...Array(C * C)].map(() => [r(), r()]);
  const tile = (x, y, f, o) => { let s = 0, a = 0.5, n = 0; while (o--) { s += a * vn(x * f, y * f, f); n += a; a *= 0.55; f *= 2; } return s / n; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / N, y = j / N, k = (j * N + i) * 4, cx = Math.floor(x * C), cy = Math.floor(y * C); let f1 = 9, f2 = 9;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const p = pts[((cy + b + C) % C) * C + ((cx + a + C) % C)], D = Math.hypot(cx + a + p[0] - x * C, cy + b + p[1] - y * C); if (D < f1) { f2 = f1; f1 = D; } else if (D < f2) f2 = D; }
    d[k] = 255 * clamp((tile(x, y, 4, 5) - 0.2) * 1.6); d[k + 1] = 255 * clamp((tile(x + 0.3, y + 0.7, 16, 4) - 0.2) * 1.6);
    d[k + 2] = 255 * clamp((f2 - f1) * 1.8); d[k + 3] = 255 * r();
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

/* ── uniforms shared by the materials ── */
const U = { t: { value: 0 }, n: { value: null }, wind: { value: 1 } };
const CLOUD = `float cloudShade(vec2 p){float c=texture2D(uN,p*.0085+vec2(uT*.0035,uT*.0016)).r;return mix(.7,1.06,smoothstep(.34,.6,c));}`;

/* ── building geometry: every part carries a colour, a surface kind and uv in world units along the grain ── */
const KIND = { plaster: 0, wood: 1, shingle: 2, stone: 3, metal: 4, hay: 5, cloth: 6, glass: 7, ashlar: 8, hide: 9 };
function finish(g, uvf) {
  g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const [u, v] = uvf(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)); uv[2 * i] = u; uv[2 * i + 1] = v; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
const box = (w, h, d) => { const L = w >= h && w >= d ? 0 : h >= d ? 1 : 2; return finish(new THREE.BoxGeometry(w, h, d), (x, y, z, a, b, c) => { const q = [x, y, z], o = [0, 1, 2].filter(i => i !== (Math.abs(a) > 0.5 ? 0 : Math.abs(b) > 0.5 ? 1 : 2)); const m = o.includes(L) ? L : o[0]; return [q[m], q[o.find(i => i !== m)]]; }); };
const cyl = (a, b, h, n = 8) => finish(new THREE.CylinderGeometry(a, b, h, n), (x, y, z) => [y, Math.atan2(z, x) * Math.max(a, b)]);
const cone = (r, h, n = 4) => { const g = new THREE.ConeGeometry(r, h, n, 1); if (n === 4) g.rotateY(Math.PI / 4); const f = g.toNonIndexed(); f.computeVertexNormals(); return finish(f, (x, y, z, a, b, c) => [(h / 2 - y) * 1.2, Math.abs(a) > Math.abs(c) ? z : x]); };
const ball = (r, n = 10) => finish(new THREE.SphereGeometry(r, n, Math.ceil(n * 0.7)), (x, y, z) => [x, y + z]);
const gable = (w, h, d) => { // triangular prism: a gable
  const g = new THREE.BufferGeometry(), a = w / 2, b = d / 2;
  const v = [[-a, 0, b], [a, 0, b], [0, h, b], [a, 0, -b], [-a, 0, -b], [0, h, -b]], f = [[0, 1, 2], [3, 4, 5], [1, 3, 5], [1, 5, 2], [4, 0, 2], [4, 2, 5]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap(i => v[i]), 3)); g.computeVertexNormals(); return finish(g, (x, y, z) => [x, y]);
};
const still = g => finish(g, () => [0, 0]); // cloth that does not flutter
const ell = (a, b, c, n = 14) => finish(new THREE.SphereGeometry(1, n, Math.ceil(n * 0.7)).scale(a, b, c), (x, y, z) => [x, y + z]);
function limb(a, b, r1, r2) { // tapered cylinder between two points with a rounded start
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), L = d.length(), g = new THREE.LatheGeometry([[0, -r1 * 0.8], [r1 * 0.7, -r1 * 0.55], [r1, 0], [lerp(r1, r2, 0.5) * 1.03, L / 2], [r2, L], [r2 * 0.7, L + r2 * 0.55], [0, L + r2 * 0.8]].map(p => new THREE.Vector2(...p)), 10);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a); return finish(g, (x, y, z) => [y, x + z]);
}
function hip(w, d, w2, d2, h) { // truncated pyramid: one tier of a thatched roof
  const v = [[-w / 2, -h / 2, d / 2], [w / 2, -h / 2, d / 2], [w / 2, -h / 2, -d / 2], [-w / 2, -h / 2, -d / 2], [-w2 / 2, h / 2, d2 / 2], [w2 / 2, h / 2, d2 / 2], [w2 / 2, h / 2, -d2 / 2], [-w2 / 2, h / 2, -d2 / 2]];
  const f = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [3, 2, 1, 0]].flatMap(([a, b, c, e]) => [a, b, c, a, c, e]), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(f.flatMap(i => v[i]), 3)); g.computeVertexNormals(); return finish(g, (x, y, z, a, b, c) => [y * 1.5, Math.abs(a) > Math.abs(c) ? z : x]);
}
const _c = new THREE.Color();
const mix = (a, b, t) => new THREE.Color(a).lerp(_c.set(b), t).getHex();

/* Construction is animated in the vertex shader: the whole site is one mesh, and every vertex knows when and how its part gets
   into place. ba: start, duration, motion, end of a temporary part; bp: the point a part grows from; bx: a lift or a direction.
   Motions: 0 a part is lowered into place, 1 it swells, 2 it is drawn out along bx. Parts never turn on the way. */
const PLACE_IN = 'attribute vec4 ba;attribute vec3 bp,bx;uniform float uB,uCut;', PLACE = `if(ba.y>0.){float k=clamp((uB-ba.x)/ba.y,0.,1.),q=ba.w>0.?clamp((uB-ba.w)/.3,0.,1.):0.;
  if(k<=0.||q>=1.)transformed=bp;else{
    if(ba.z<.5){float e=(1.-k)*(1.-k);transformed=bp+(transformed-bp)*min(1.,.5+k*1.7)+bx*e;}
    else if(ba.z<1.5){float f=k-1.;transformed=bp+(transformed-bp)*(1.+f*f*(2.4*f+1.4));}
    else transformed-=bx*max(0.,dot(transformed-bp,bx)/dot(bx,bx)-k*(2.-k));
    transformed=mix(transformed,bp,q);}}
  transformed.y=min(transformed.y,uCut);`;
const DEPTH = u => { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.defines = { BUILD: 1 }; m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + PLACE_IN).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + PLACE); }; return m; };
function buildingMaterial(u) { // u: { uB: time of the construction, uCut: height above which everything is taken down }
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }); if (u) m.defines.BUILD = 1;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uN: U.n, uT: U.t }, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float kind;varying float vK;varying vec2 vG;varying vec3 vW;uniform float uT;\n#ifdef BUILD\n${PLACE_IN}vec3 raw;\n#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvK=kind;vG=uv;
        if(kind>5.5&&kind<6.5){float a=max(uv.x,0.);transformed.z+=sin(uT*5.5+uv.x*9.+modelMatrix[3].x)*a*.22;transformed.y+=sin(uT*4.1+uv.x*6.)*a*.06;}
#ifdef BUILD\nraw=transformed;${PLACE}if(ba.y<=0.||ba.z>1.5)raw=transformed;\n#endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n#ifdef BUILD\nvW=(modelMatrix*vec4(raw,1.)).xyz;\n#else\nvW=(modelMatrix*vec4(transformed,1.)).xyz;\n#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vK;varying vec2 vG;varying vec3 vW;uniform sampler2D uN;uniform float uT;float rgh;float met;${CLOUD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        rgh=.86;met=0.;float k=floor(vK+.5);vec3 c=diffuseColor.rgb;
        if(k<.5){float n=texture2D(uN,vG*.5+vW.xz*.03).r,g=texture2D(uN,vG*2.1).g;c*=.86+.18*n+.06*g;rgh=.95;}
        else if(k<1.5){float g=texture2D(uN,vec2(vG.x*.22,vG.y*2.3)+floor(vW.xz*3.)*.13).g,h=texture2D(uN,vec2(vG.x*.6,vG.y*7.)).r;c*=.55+.62*g+.2*h;rgh=.8;}
        else if(k<2.5){float r=vG.x*7.,row=floor(r),q=fract(vG.y*5.+row*.37),s=fract(r);float id=texture2D(uN,vec2(row*.31,floor(vG.y*5.+row*.37)*.17)).a;
          c*=(.72+.4*id)*mix(.55,1.,smoothstep(0.,.25,s))*mix(.6,1.,smoothstep(.0,.08,q)*smoothstep(1.,.92,q));rgh=.7;}
        else if(k<3.5){float b=texture2D(uN,vG*.55+vW.y*.1).b,n=texture2D(uN,vG*1.3).g;c*=mix(.45,1.,smoothstep(.02,.16,b))*(.7+.5*n);rgh=.92;}
        else if(k<4.5){rgh=.24;met=1.;}
        else if(k<5.5){float g=texture2D(uN,vec2(vG.x*.4,vG.y*5.)).g,h=texture2D(uN,vec2(vG.x*1.4,vG.y*12.)).a;c*=.6+.5*g+.25*h;rgh=1.;}
        else if(k<6.5){c*=.9+.2*texture2D(uN,vG*4.).g;rgh=.75;}
        else if(k<7.5){rgh=.12;met=.2;}
        else if(k<8.5){vec3 N=abs(normalize(cross(dFdx(vW),dFdy(vW))));float u=N.y>.6?vW.x:(N.x>N.z?vW.z:vW.x),v=N.y>.6?vW.z:vW.y,r=v*8.5,row=floor(r),q=u*4.2+row*.5,id=texture2D(uN,vec2(floor(q)*.173,row*.29)).a,a=fract(r),b=fract(q);
          float m=smoothstep(0.,.1,a)*smoothstep(1.,.9,a)*smoothstep(0.,.05,b)*smoothstep(1.,.95,b);c*=(.74+.34*id)*mix(.5,1.,m)*(.82+.3*texture2D(uN,vec2(u,v)*1.7).g);rgh=.93;}
        else {c*=.82+.3*texture2D(uN,vG*2.).g;rgh=.55;}
        diffuseColor.rgb=c*cloudShade(vW.xz);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rgh;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=met;');
  };
  return m;
}
const bareGeo = (g, kind, color) => { // adds the color and kind attributes
  const n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3), k = new Float32Array(n).fill(KIND[kind]);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('kind', new THREE.BufferAttribute(k, 1)); return g;
};
function mergeMeshes(list) {
  const names = { position: 3, normal: 3, uv: 2, color: 3, kind: 1 }, out = new THREE.BufferGeometry(), gs = list.map(m => { m.updateMatrix(); return m.geometry.clone().applyMatrix4(m.matrix); });
  for (const k in names) { const a = new Float32Array(gs.reduce((s, g) => s + g.attributes[k].array.length, 0)); let o = 0; gs.forEach(g => { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }); out.setAttribute(k, new THREE.BufferAttribute(a, names[k])); }
  return out;
}

/* one geometry from many parts { k: kind, c: colour, g: geometry or b: size of a block, p: place, r: turn }; with moving on,
   the attributes for PLACE are added from { t: start, d: duration, m: motion, l: lift, v: point to grow from, a: direction } */
const CUBE = box(1, 1, 1), ONE = [1, 1, 1], ZERO = [0, 0, 0], UP = [0, 1, 0], LIFT = [0, 0.16, 0];
function mergeParts(parts, moving) {
  const n = parts.reduce((s, q) => s + (q.g || CUBE).attributes.position.count, 0), size = { position: 3, normal: 3, uv: 2, color: 3, kind: 1, ...(moving && { ba: 4, bp: 3, bx: 3 }) }, A = {}, out = new THREE.BufferGeometry();
  for (const k in size) out.setAttribute(k, new THREE.BufferAttribute(A[k] = new Float32Array(n * size[k]), size[k])); let o = 0;
  for (const q of parts) {
    const g = (q.g || CUBE).attributes, P = g.position.array, N = g.normal.array, m = g.position.count, [x, y, z] = q.p || ZERO, [w, h, d] = q.b || ONE, [rx, ry, rz] = q.r || ZERO, e = _m.makeRotationFromEuler(_e.set(rx, ry, rz)).elements, D = A.position, M = A.normal, C = A.color, kind = KIND[q.k], a = q.a || UP; let lo = 1e9, hi = -1e9; _c.set(q.c);
    for (let i = 0; i < m; i++) {
      const j = (o + i) * 3, f = i * 3, X = P[f] * w, Y = P[f + 1] * h, Z = P[f + 2] * d, u = N[f], v = N[f + 1], t = N[f + 2], px = D[j] = e[0] * X + e[4] * Y + e[8] * Z + x, py = D[j + 1] = e[1] * X + e[5] * Y + e[9] * Z + y, pz = D[j + 2] = e[2] * X + e[6] * Y + e[10] * Z + z;
      M[j] = e[0] * u + e[4] * v + e[8] * t; M[j + 1] = e[1] * u + e[5] * v + e[9] * t; M[j + 2] = e[2] * u + e[6] * v + e[10] * t; C[j] = _c.r; C[j + 1] = _c.g; C[j + 2] = _c.b; A.kind[o + i] = kind;
      if (moving) { const s = px * a[0] + py * a[1] + pz * a[2]; if (s < lo) lo = s; if (s > hi) hi = s; }
    }
    A.uv.set(g.uv.array, o * 2);
    if (moving) {
      const draw = q.m === 'draw', s = lo - (x * a[0] + y * a[1] + z * a[2]), from = draw ? [x + a[0] * s, y + a[1] * s, z + a[2] * s] : q.v || [x, y, z], way = draw ? a.map(v => v * (hi - lo)) : q.l || LIFT, mode = draw ? 2 : q.m === 'pop' ? 1 : 0;
      const { ba, bp, bx } = A, off = q.off || 0; for (let i = o, j = o * 3, l = o * 4; i < o + m; i++, j += 3, l += 4) { ba[l] = q.t; ba[l + 1] = q.d; ba[l + 2] = mode; ba[l + 3] = off; bp[j] = from[0]; bp[j + 1] = from[1]; bp[j + 2] = from[2]; bx[j] = way[0]; bx[j + 1] = way[1]; bx[j + 2] = way[2]; }
    }
    o += m;
  }
  return out;
}

/* ── resource icons, shared by the interface and the 3D scene ── */
const ICON = { // viewBox 0 0 64 64: [colour, path]
  0: [['#7b4a22', 'M8 40 40 14l12 12-32 27z'], ['#5d3617', 'M20 53 52 26l2 6-31 26z'], ['#e2b27a', 'M8 40c5-5 13 0 15 6s-1 13-6 11S3 45 8 40z'], ['#a9713a', 'M12 44c3-2 7 1 8 4s0 6-3 5-7-7-5-9z'], ['#4d8a35', 'M38 14c-2-8 6-12 13-10 1 7-5 13-13 10z']],
  1: [['#b4512a', 'M22 10h20l-2 8c9 5 13 14 11 23-2 10-9 16-19 16s-17-6-19-16c-2-9 2-18 11-23z'], ['#d9743f', 'M24 18c-8 5-11 14-9 22 2 7 5 11 9 13-3-11-4-24 0-35z'], ['#fff3df', 'M14 34h36l1 4H13zM16 44h32l-2 4H18z'], ['#7d3318', 'M20 7h24v5H20z']],
  2: [['#b57a12', 'M30 26h4l-1 34h-3z'], ['#f2b51d', 'M32 4c5 5 5 11 0 16-5-5-5-11 0-16zM22 14c7 1 10 6 9 13-7-1-10-6-9-13zM42 14c-7 1-10 6-9 13 7-1 10-6 9-13zM21 26c7 1 11 6 10 13-7-1-11-6-10-13zM43 26c-7 1-11 6-10 13 7-1 11-6 10-13z'], ['#d99410', 'M22 38c6 1 10 5 9 12-7-1-10-6-9-12zM42 38c-6 1-10 5-9 12 7-1 10-6 9-12z']],
  3: [['#f0930f', 'M14 26h36c4 8 4 22-3 32H17c-7-10-7-24-3-32z'], ['#ffc247', 'M18 30h10c-3 8-3 18 0 26h-9c-5-8-5-18-1-26z'], ['#c9cfd4', 'M13 18h38v8H13z'], ['#fffaf0', 'M22 36h20v13H22z'], ['#f0930f', 'M32 38l4 2.300v4.500L32 47l-4-2.200v-4.500z']],
  4: [['#5f8ba5', 'M32 4l16 14v26L32 60 16 44V18z'], ['#b4d0df', 'M32 27v30L18 43V20z'], ['#7ba5bd', 'M32 27l14-7v23L32 57z'], ['#e6f2f8', 'M32 7l13 11.500L32 25l-13-6.500z']],
};
const iconSVG = (i, cls = '') => `<svg class="ri ${cls}" viewBox="0 0 64 64" aria-hidden="true">${ICON[i].map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join('')}</svg>`;
function drawIcon(x, i, cx, cy, s) { x.save(); x.translate(cx - s / 2, cy - s / 2); x.scale(s / 64, s / 64); ICON[i].forEach(([c, d]) => { x.fillStyle = c; x.fill(new Path2D(d)); }); x.restore(); }
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/* plant texture: transparent pixels get the base colour, which avoids dark fringes */
function foliageTex(w, h, base, draw) {
  const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); draw(x, w, h);
  const im = x.getImageData(0, 0, w, h).data, d = new Uint8Array(w * h * 4), b = new THREE.Color(base).convertLinearToSRGB(); const B = [b.r * 255, b.g * 255, b.b * 255];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const s = (j * w + i) * 4, o = ((h - 1 - j) * w + i) * 4, a = im[s + 3]; for (let k = 0; k < 3; k++) d[o + k] = a > 20 ? im[s + k] : B[k]; d[o + 3] = a; }
  const t = new THREE.DataTexture(d, w, h); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function foliageMaterial(map, sway = 0.1, opt = {}) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.88, vertexColors: !!opt.vc });
  const wind = `#include <begin_vertex>
    {vec4 o=vec4(0.,0.,0.,1.);
    #ifdef USE_INSTANCING
      o=instanceMatrix*o;
    #endif
    float w=max(position.y,0.)*${sway.toFixed(3)};transformed.x+=w*(sin(uT*1.7+o.x*.6+o.z*.35)+.45*sin(uT*3.9+o.x*1.7+position.y));transformed.z+=w*.6*cos(uT*1.4+o.z*.7+o.x*.2);}`;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uN: U.n, uT: U.t });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;varying vec3 vW;').replace('#include <begin_vertex>', wind)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 ww=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          ww=instanceMatrix*ww;
        #endif
        vW=(modelMatrix*ww).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uN;uniform float uT;varying vec3 vW;${CLOUD}`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=cloudShade(vW.xz);');
  };
  return m;
}
/* crossed cards; normals point up so that grass is lit evenly */
function crossGeo(w, h, n = 2) {
  const p = [], uv = [], nr = [];
  for (let i = 0; i < n; i++) { const a = Math.PI * i / n, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2; [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]].forEach(([u, v]) => { p.push(c * u, v * h, s * u); uv.push((u + 1) / 2, v); nr.push(0, 1, 0); }); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3)); return g;
}
function cardCloud(cards) { // {c:[x,y,z], n:[..], w, h, r, o: crown centre}
  const p = [], uv = [], nr = [], col = [], X = new THREE.Vector3(), Y = new THREE.Vector3(), N = new THREE.Vector3(), V = new THREE.Vector3();
  cards.forEach(k => {
    N.set(...k.n).normalize(); X.set(0, 1, 0).cross(N); if (X.lengthSq() < 0.01) X.set(1, 0, 0); X.normalize(); Y.copy(N).cross(X); X.applyAxisAngle(N, k.r || 0); Y.applyAxisAngle(N, k.r || 0);
    [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([u, v]) => {
      V.set(...k.c).addScaledVector(X, u * k.w / 2).addScaledVector(Y, v * k.h / 2); p.push(V.x, V.y, V.z); uv.push((u + 1) / 2, (v + 1) / 2);
      V.sub(_v.set(...k.o)).normalize(); V.y += 0.25; V.normalize(); nr.push(V.x, V.y, V.z); const s = k.s ?? 1; col.push(s, s, s);
    });
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

/* ── sound: synthesised, no files ── */
const Sound = {
  on: true, ctx: null,
  wake() { try { this.ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); } catch { this.on = false; } },
  noise(d) { const c = this.ctx, b = c.createBuffer(1, c.sampleRate * d, c.sampleRate), a = b.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; const s = c.createBufferSource(); s.buffer = b; return s; },
  play(k) {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return; const c = this.ctx, t = c.currentTime, g = c.createGain(); g.connect(c.destination);
    const tone = (f, f2, d, v, type = 'sine', at = 0) => { const o = c.createOscillator(), q = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t + at); o.frequency.exponentialRampToValueAtTime(f2, t + at + d); q.gain.setValueAtTime(0, t + at); q.gain.linearRampToValueAtTime(v, t + at + 0.005); q.gain.exponentialRampToValueAtTime(0.0001, t + at + d); o.connect(q).connect(g); o.start(t + at); o.stop(t + at + d + 0.02); };
    const hiss = (d, f, Q, v, f2) => { const s = this.noise(d), b = c.createBiquadFilter(), q = c.createGain(); b.type = 'bandpass'; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.linearRampToValueAtTime(f2, t + d); b.Q.value = Q; q.gain.setValueAtTime(v, t); q.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(b).connect(q).connect(g); s.start(t); };
    const r = 0.9 + Math.random() * 0.25;
    if (k === 'knock') { tone(230 * r, 95, 0.09, 0.16, 'triangle'); hiss(0.04, 1500 * r, 1.2, 0.18); }
    if (k === 'stone') { tone(420 * r, 210, 0.05, 0.07, 'triangle'); hiss(0.05, 1900 * r, 1.4, 0.12); }
    if (k === 'hay') hiss(0.22, 2600 * r, 0.6, 0.07, 1500);
    if (k === 'thud') { tone(120 * r, 45, 0.2, 0.3); hiss(0.1, 320, 0.8, 0.22); }
    if (k === 'dice') { tone(820 * r, 420, 0.04, 0.09, 'triangle'); hiss(0.03, 2900 * r, 2, 0.22); }
    if (k === 'coin') { tone(880, 860, 0.16, 0.06); tone(1320, 1300, 0.22, 0.05, 'sine', 0.06); }
    if (k === 'horn') { tone(174, 196, 0.9, 0.07, 'sawtooth'); tone(261, 294, 0.8, 0.035, 'sawtooth', 0.05); }
    if (k === 'hoof') { tone(150 * r, 60, 0.07, 0.2, 'triangle'); hiss(0.05, 700 * r, 1, 0.12); }
    if (k === 'done') [392, 494, 587].forEach((f, i) => tone(f, f * 0.995, 0.5, 0.06, 'triangle', i * 0.07));
    if (k === 'win') [392, 494, 587, 784, 988].forEach((f, i) => tone(f, f * 0.995, 0.9, 0.08, 'triangle', i * 0.13));
    if (k === 'turn') tone(523, 520, 0.25, 0.05, 'triangle');
    if (k === 'offer') { tone(659, 655, 0.16, 0.05, 'triangle'); tone(784, 780, 0.22, 0.05, 'triangle', 0.12); }
    if (k === 'tick') tone(1150, 900, 0.05, 0.05, 'triangle');
  },
};

class World {
  constructor(cv) {
    const r = this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92; r.autoClear = false;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(32, 1, 0.5, 900);
    this.scene.fog = new THREE.Fog(0xc3d3da, 90, 420);
    U.n.value = noiseTexture();
    this.speed = RM ? 4 : 1; this.follow = !RM; this.anims = new Set(); this.sites = {}; this.time = 0; this.dirty = 3; this.marks = []; this.pad = [0, 0];
    this.light(); this.sky(); this.particles(); this.bm = buildingMaterial(); this.warm(); this.plants(); this.diceStage(); this.raider();
    const o = this.o = new OrbitControls(this.cam, cv); o.enableDamping = true; o.dampingFactor = 0.08; o.minDistance = 8; o.maxDistance = 130; o.minPolarAngle = 0.12; o.maxPolarAngle = 1.32; o.screenSpacePanning = false; o.rotateSpeed = 0.6; o.zoomSpeed = 0.8;
    o.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    let sx = 0, sy = 0, az = 0;
    const grab = () => { this.fly = null; if (this.homeSave) this.homeSave.a += o.getAzimuthalAngle() - az; az = o.getAzimuthalAngle(); };
    cv.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; az = o.getAzimuthalAngle(); });
    cv.addEventListener('pointermove', e => { if (e.buttons && Math.hypot(e.clientX - sx, e.clientY - sy) > 7) grab(); }); cv.addEventListener('wheel', () => { this.fly = null; }, { passive: true });
    this.land = new THREE.Group(); this.scene.add(this.land);
  }
  light() {
    const s = this.sun = new THREE.DirectionalLight(0xffe2b8, 3.3), d = this.sunDir = new THREE.Vector3(-0.62, 0.62, 0.42).normalize();
    s.position.copy(d).multiplyScalar(70); s.castShadow = true; s.shadow.mapSize.set(2048, 2048); const c = s.shadow.camera; c.left = c.bottom = -27; c.right = c.top = 27; c.near = 20; c.far = 120; s.shadow.bias = -0.0006; s.shadow.normalBias = 0.05; s.shadow.radius = 2.5;
    this.scene.add(s, s.target);
  }
  sky() {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uN: U.n, uT: U.t, d: { value: this.sunDir }, low: { value: 0 } },
      vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 p;uniform vec3 d;uniform sampler2D uN;uniform float uT,low;
      void main(){vec3 n=normalize(p);float h=max(n.y,0.),s=max(dot(n,d),0.);
        vec3 c=mix(vec3(.56,.68,.74),vec3(.1,.27,.56),pow(h,.55));c=mix(c,vec3(.98,.78,.55),pow(1.-h,7.)*(.25+.5*pow(s,2.)));
        vec2 u=n.xz/(h+.16);float q=texture2D(uN,u*.045+uT*.0012).r*.65+texture2D(uN,u*.13+uT*.002).r*.35;float k=smoothstep(.5,.74,q)*smoothstep(.02,.2,h);
        c=mix(c,mix(vec3(.74,.78,.84),vec3(1.25,1.14,1.),pow(s,1.5)*.7+.35),k*.85);
        c+=vec3(1.,.75,.45)*(pow(s,24.)*.35+pow(s,900.)*mix(9.,3.,low));
        if(n.y<0.)c=mix(c,vec3(.16,.27,.31),smoothstep(0.,-.08,n.y));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    const dome = this.dome = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), m); dome.frustumCulled = false; dome.renderOrder = -10; this.scene.add(dome);
    const p = new THREE.PMREMGenerator(this.r), tmp = new THREE.Scene(), d2 = dome.clone(); d2.material = m.clone(); d2.material.uniforms.uN = U.n; d2.material.uniforms.low = { value: 1 }; d2.material.toneMapped = false; tmp.add(d2);
    this.env = p.fromScene(tmp, 0.02, 1, 900).texture; this.scene.environment = this.env; this.scene.environmentIntensity = 0.62;
    // distant shores in the haze
    const N = 180, pos = [], ix = []; [[190, 9], [260, 17], [350, 30]].forEach(([R, H], L) => { const b = pos.length / 3; for (let i = 0; i <= N; i++) { const a = i / N * TAU, e = Math.pow(fbm(Math.cos(a) * 3 + L * 9 + 20, Math.sin(a) * 3 + 20, 4), 1.6) * H * 2.2 - H * 0.35; pos.push(Math.cos(a) * R, -1, Math.sin(a) * R, Math.cos(a) * R * 1.03, e, Math.sin(a) * R * 1.03); if (i < N) { const k = b + i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
    this.scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x5b7358, side: THREE.DoubleSide })));
  }
  /* ── particles: dust, smoke, splinters ── */
  particles() {
    const N = this.pn = 900, g = new THREE.BufferGeometry(); this.pp = []; this.pi = 0;
    this.pa = { pos: new THREE.BufferAttribute(new Float32Array(N * 3), 3), col: new THREE.BufferAttribute(new Float32Array(N * 4), 4), siz: new THREE.BufferAttribute(new Float32Array(N), 1) };
    g.setAttribute('position', this.pa.pos); g.setAttribute('col', this.pa.col); g.setAttribute('siz', this.pa.siz); for (let i = 0; i < N; i++) { this.pp.push({ l: 0 }); this.pa.pos.setY(i, -99); }
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 } },
      vertexShader: 'attribute vec4 col;attribute float siz;varying vec4 c;uniform float h;void main(){c=col;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(siz*h/-p.z,140.);gl_Position=projectionMatrix*p;}',
      fragmentShader: 'varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;float a=c.a*smoothstep(1.,.15,d);if(a<.004)discard;gl_FragColor=vec4(c.rgb,a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    this.pm = m; const p = this.pts = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; this.scene.add(p);
  }
  puff(x, y, z, o = {}) {
    const n = o.n || 1; for (let i = 0; i < n; i++) {
      const p = this.pp[this.pi = (this.pi + 1) % this.pn], a = Math.random() * TAU, s = (o.spread ?? 0.3) * Math.random();
      Object.assign(p, { x: x + Math.cos(a) * s, y: y + Math.random() * (o.up ?? 0.05), z: z + Math.sin(a) * s, vx: Math.cos(a) * (o.v ?? 0.6) * Math.random(), vy: (o.vy ?? 0.5) * (0.4 + Math.random()), vz: Math.sin(a) * (o.v ?? 0.6) * Math.random(), g: o.g ?? 0, l: 1, d: 1 / ((o.life ?? 1) * (0.7 + Math.random() * 0.6)), s: (o.s ?? 0.35) * (0.7 + Math.random() * 0.6), gr: o.gr ?? 1.6, a: o.a ?? 0.5, c: new THREE.Color(o.c ?? 0xb9a27c).multiplyScalar(o.hot ?? 1) });
    }
  }
  stepParticles(dt) {
    const { pos, col, siz } = this.pa; let live = false;
    this.pp.forEach((p, i) => { if (p.l <= 0) return; live = true; p.l -= dt * p.d; if (p.l <= 0) { pos.setY(i, -99); siz.setX(i, 0); return; } p.vy -= p.g * dt; const k = Math.exp(-dt * 1.6); p.vx *= k; p.vz *= k; p.x += (p.vx + 0.12) * dt; p.y += p.vy * dt; p.z += p.vz * dt; pos.setXYZ(i, p.x, p.y, p.z); siz.setX(i, p.s * (1 + (1 - p.l) * p.gr)); col.setXYZW(i, p.c.r, p.c.g, p.c.b, p.a * Math.min(1, p.l * 2) * Math.min(1, (1 - p.l) * 8)); });
    if (live) pos.needsUpdate = col.needsUpdate = siz.needsUpdate = true;
  }
  /* ── plant templates ── */
  plants() {
    const r = mulberry(77), hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;
    const leaf = foliageTex(256, 256, 0x4a6b24, (x, w) => { for (let i = 0; i < 330; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 104, z = i / 330; x.save(); x.translate(w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d); x.rotate(r() * TAU); x.fillStyle = hsl(78 + r() * 26, 36 + r() * 18, 17 + z * 19 + r() * 8); x.beginPath(); x.ellipse(0, 0, 12, 6, 0, 0, TAU); x.fill(); x.restore(); } });
    const needle = foliageTex(256, 256, 0x2c4a28, (x, w, h) => { x.lineCap = 'round'; for (let b = 0; b < 15; b++) { const y = h * (0.04 + b / 15 * 0.92), L = w * 0.46 * (1 - b / 17); for (const s of [-1, 1]) { x.strokeStyle = '#4b3a25'; x.lineWidth = 2; x.beginPath(); x.moveTo(w / 2, y); x.lineTo(w / 2 + s * L, y - 16); x.stroke(); for (let i = 0; i < 26; i++) { const t = i / 26; x.strokeStyle = hsl(98 + r() * 30, 24 + r() * 16, 14 + r() * 17); x.lineWidth = 3; const px = w / 2 + s * L * t, py = y - 16 * t; x.beginPath(); x.moveTo(px, py); x.lineTo(px + s * 9 + (r() - 0.5) * 10, py + (r() - 0.35) * 26); x.stroke(); } } } });
    const blades = (n, col, extra) => (x, w, h) => { x.lineCap = 'round'; for (let i = 0; i < n; i++) { const a = w * (0.12 + r() * 0.76), t = (r() - 0.5) * w * 0.34, H = h * (0.45 + r() * 0.5); x.strokeStyle = col(i / n); x.lineWidth = 3 + r() * 3; x.beginPath(); x.moveTo(a, h); x.quadraticCurveTo(a + t * 0.2, h - H * 0.6, a + t, h - H); x.stroke(); extra?.(x, a + t, h - H, t); } };
    const grass = foliageTex(128, 128, 0x65763a, blades(34, z => hsl(66 + r() * 26, 32 + r() * 16, 20 + z * 24)));
    const dry = foliageTex(128, 128, 0x9a8a50, blades(26, z => hsl(46 + r() * 12, 34 + r() * 14, 32 + z * 24)));
    const flower = foliageTex(128, 128, 0x65763a, blades(24, z => hsl(80 + r() * 22, 38, 22 + z * 18), (x, a, b) => { if (r() < 0.6) { x.fillStyle = ['#f6f2ea', '#e04a6a', '#7a62d8', '#ffd23a', '#fff'][Math.floor(r() * 5)]; for (let k = 0; k < 5; k++) { x.beginPath(); x.arc(a + Math.cos(k * 1.257) * 5, b + 7 + Math.sin(k * 1.257) * 5, 4, 0, TAU); x.fill(); } x.fillStyle = '#e8a713'; x.beginPath(); x.arc(a, b + 7, 3, 0, TAU); x.fill(); } }));
    const wheat = foliageTex(256, 256, 0xb98a35, (x, w, h) => { x.lineCap = 'round'; for (let i = 0; i < 30; i++) { const a = w * (0.1 + r() * 0.8), t = (r() - 0.5) * 34, H = h * (0.66 + r() * 0.26), l = 40 + r() * 16; x.strokeStyle = hsl(40 + r() * 8, 50, 36 + r() * 14); x.lineWidth = 3; x.beginPath(); x.moveTo(a, h); x.quadraticCurveTo(a, h - H * 0.6, a + t, h - H); x.stroke(); for (let k = 0; k < 8; k++) { x.fillStyle = hsl(38 + r() * 9, 62, 44 + k * 2.4 + r() * 8); for (const s of [-1, 1]) { x.save(); x.translate(a + t + s * 3.5, h - H + 26 - k * 5.4); x.rotate(s * 0.5); x.beginPath(); x.ellipse(0, 0, 3.6, 7, 0, 0, TAU); x.fill(); x.restore(); } } x.strokeStyle = hsl(44, 60, 62); x.lineWidth = 1; for (let k = 0; k < 7; k++) { x.beginPath(); x.moveTo(a + t, h - H + 4); x.lineTo(a + t + (k - 3) * 4, h - H - 16); x.stroke(); } } });
    const reed = foliageTex(128, 256, 0x6b7440, (x, w, h) => { x.lineCap = 'round'; for (let i = 0; i < 18; i++) { const a = w * (0.15 + r() * 0.7), t = (r() - 0.5) * 30, H = h * (0.6 + r() * 0.36); x.strokeStyle = hsl(60 + r() * 22, 34, 24 + r() * 18); x.lineWidth = 3; x.beginPath(); x.moveTo(a, h); x.quadraticCurveTo(a, h - H / 2, a + t, h - H); x.stroke(); if (r() < 0.5) { x.strokeStyle = '#5a3a1e'; x.lineWidth = 8; x.beginPath(); x.moveTo(a + t, h - H + 8); x.lineTo(a + t * 0.9, h - H + 36); x.stroke(); } } });
    const M = this.fm = { leaf: foliageMaterial(leaf, 0.035, { vc: 1 }), needle: foliageMaterial(needle, 0.018, { vc: 1 }), grass: foliageMaterial(grass, 0.16), dry: foliageMaterial(dry, 0.16), flower: foliageMaterial(flower, 0.14), wheat: foliageMaterial(wheat, 0.17), reed: foliageMaterial(reed, 0.08) };
    M.bark = new THREE.MeshStandardMaterial({ color: 0x5f4a36, roughness: 1 });
    const oak = seed => { const q = mulberry(seed), cards = [], bl = [[0, 1.15, 0, 0.62], [0.34, 0.95, 0.12, 0.44], [-0.3, 1.0, -0.2, 0.46], [0.02, 0.92, -0.36, 0.4], [-0.08, 0.9, 0.36, 0.42], [0.08, 1.5, 0.02, 0.4]]; bl.forEach(([a, b, c, R]) => { const n = Math.round(R * 34); for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, k = Math.sqrt(1 - y * y), f = i * 2.4 + q(); const d = [Math.cos(f) * k, y, Math.sin(f) * k], rr = R * (0.62 + q() * 0.3), P = [a + d[0] * rr, b + d[1] * rr * 0.86, c + d[2] * rr]; cards.push({ c: P, n: [d[0] + (q() - 0.5) * 0.9, d[1] + (q() - 0.5) * 0.9, d[2] + (q() - 0.5) * 0.9], w: 0.5, h: 0.5, r: q() * TAU, o: [0, 0.95, 0], s: clamp(0.5 + (P[1] - 0.55) * 0.62, 0.42, 1.08) }); } }); return cardCloud(cards); };
    const spruce = seed => { const q = mulberry(seed), cards = []; for (let L = 0; L < 9; L++) { const t = L / 9, R = 0.62 * (1 - t) + 0.07, n = Math.round(7 - t * 3); for (let i = 0; i < n; i++) { const a = i / n * TAU + L * 1.1 + q() * 0.4, c = Math.cos(a), s = Math.sin(a); cards.push({ c: [c * R * 0.52, 0.34 + t * 1.75 - R * 0.1, s * R * 0.52], n: [c * 0.52, 0.86, s * 0.52], w: R * 0.95, h: R * 1.3, r: Math.PI, o: [0, 0.1 + t * 1.3, 0], s: 0.55 + t * 0.55 }); } } return cardCloud(cards); };
    this.g = { oak: [oak(1), oak(2)], spruce: [spruce(3)], trunk: new THREE.CylinderGeometry(0.05, 0.1, 0.95, 6).translate(0, 0.45, 0), grass: crossGeo(0.5, 0.3), wheat: crossGeo(0.62, 0.62), flower: crossGeo(0.5, 0.36), reed: crossGeo(0.5, 0.95) };
  }

  /* ════════ building the land ════════ */
  tileAt(x, z) { const T = this.T; let r = z / (1.5 * S), q = x / (R3 * S) - r / 2, y = -q - r, a = Math.round(q), b = Math.round(y), c = Math.round(r); const da = Math.abs(a - q), db = Math.abs(b - y), dc = Math.abs(c - r); if (da > db && da > dc) a = -b - c; else if (db <= dc) c = -a - b; return this.tm.get(a + '|' + c) ?? -1; }
  hexD(x, z, t) { const a = Math.abs(x - t.x), b = z - t.z, c = x - t.x; return Math.max(a, Math.abs(c * 0.5 + b * R3 / 2), Math.abs(c * 0.5 - b * R3 / 2)) - INR; }
  height(x, z) {
    const T = this.T, id = this.tileAt(x + T.ox, z + T.oz), n = fbm(x * 0.35 + 40, z * 0.35 + 40, 3), base = 0.52 + (n - 0.5) * 0.12;
    if (id < 0) {
      let d = 99; for (const t of T.tiles) d = Math.min(d, this.hexD(x, z, t));
      const w = 1.25 + (fbm(x * 0.22 + 9, z * 0.22 + 70, 3) - 0.4) * 2.2, W = Math.max(0.8, w);
      return d < W ? lerp(base, -0.02, smooth(0.25, W, d)) : Math.max(-2.4, -0.02 - (d - W) * 0.42);
    }
    const t = T.tiles[id], d = -this.hexD(x, z, t), lx = x - t.x, lz = z - t.z, rc = Math.hypot(lx, lz), land = this.G.tiles[id].land, sd = id * 7.7;
    const near = Math.min(...t.v.map(v => Math.hypot(T.verts[v].x - x, T.verts[v].z - z))), m = smooth(0.35, 1.35, d) * smooth(1.35, 2.1, near), f = (px, pz) => {
      if (land === 0) return 0.75 * fbm(px * 0.5 + sd, pz * 0.5, 3) + 0.2;
      if (land === 1) { const g = Math.abs(vn(px * 0.42 + sd + 30, pz * 0.42 + 50) * 2 - 1), h = 1.05 * smooth(0.02, 0.42, g) + 0.15 * fbm(px + sd, pz, 2) - 0.42, q = h / 0.17, k = Math.floor(q); return (k + smooth(0.55, 0.95, q - k)) * 0.17; }
      if (land === 2) return 0.14 * fbm(px * 0.4 + sd, pz * 0.4, 2);
      if (land === 3) return 0.55 * fbm(px * 0.38 + sd, pz * 0.38, 2);
      if (land === 4) return -0.2;
      return 0;
    };
    let h = f(lx, lz); const flat = smooth(1.0, 1.75, rc);
    if (land !== 5) h = lerp(land === 4 ? 0.02 : land === 1 ? 0.12 : 0.28, h, flat);
    else h = 1.25 * Math.exp(-rc * rc / 1.5) + 0.12 * n;
    if (land === 4 && rc > 1.5) { const [a, b] = this.pan(lx, lz); h += 0.13 * (1 - smooth(0.06, 0.17, Math.min(a, b))); }
    return base + h * m;
  }
  pan(x, z) { const f = v => { const q = ((v % 1.3) + 1.3) % 1.3; return Math.min(q, 1.3 - q); }; return [f(x + 0.65), f(z + 0.4)]; }
  y(x, z) { const g = this.grid, i = clamp((x - g.x) / g.c, 0, g.n - 1.001), j = clamp((z - g.z) / g.c, 0, g.m - 1.001), a = Math.floor(i), b = Math.floor(j), k = b * g.n + a, u = i - a, v = j - b; return lerp(lerp(g.h[k], g.h[k + 1], u), lerp(g.h[k + g.n], g.h[k + g.n + 1], u), v); }

  setGame(G) {
    this.G = G; this.T = Rules.topo(G.map); const T = this.T;
    this.land.traverse(o => { if (o.geometry && !o.userData.keep) o.geometry.dispose(); }); this.land.clear(); this.sites = {}; this.anims.clear(); this.spin = []; this.bob = []; this.mills = []; this.smoke = []; this.clearMarks();
    this.tm = new Map(T.tiles.map(t => [t.q + '|' + t.r, t.id])); this.rnd = mulberry((G.look ?? G.seed) ^ 991);
    // height grid
    const ex = Math.max(...T.tiles.map(t => Math.abs(t.x))) + INR + 6, ez = Math.max(...T.tiles.map(t => Math.abs(t.z))) + S + 6, c = 0.17, n = Math.ceil(2 * ex / c) + 1, m = Math.ceil(2 * ez / c) + 1;
    const g = this.grid = { x: -ex, z: -ez, c, n, m, h: new Float32Array(n * m) }; this.ext = [ex, ez];
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) g.h[j * n + i] = this.height(-ex + i * c, -ez + j * c);
    const pos = new Float32Array(n * m * 3), nor = new Float32Array(n * m * 3), ix = new Uint32Array((n - 1) * (m - 1) * 6); let k = 0;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i, h = g.h; pos.set([-ex + i * c, h[q], -ez + j * c], q * 3); const dx = (h[i < n - 1 ? q + 1 : q] - h[i ? q - 1 : q]) / (2 * c), dz = (h[j < m - 1 ? q + n : q] - h[j ? q - n : q]) / (2 * c), l = Math.hypot(dx, 1, dz); nor.set([-dx / l, 1 / l, -dz / l], q * 3);
      if (i < n - 1 && j < m - 1) { ix.set([q, q + n, q + 1, q + 1, q + n, q + n + 1], k); k += 6; }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(new THREE.BufferAttribute(ix, 1));
    this.ao = canvas(1024); this.ax = this.ao.getContext('2d'); this.ax.fillStyle = '#fff'; this.ax.fillRect(0, 0, 1024, 1024); this.aot = new THREE.CanvasTexture(this.ao); this.aot.flipY = false;
    this.bd = new Uint8Array(32 * 32 * 4).fill(255); for (let i = 0; i < 1024; i++) this.bd[i * 4 + 1] = this.bd[i * 4 + 2] = 0;
    T.tiles.forEach(t => { this.bd[this.bk(t)] = G.tiles[t.id].land; }); this.bt = new THREE.DataTexture(this.bd, 32, 32); this.bt.needsUpdate = true;
    const mesh = new THREE.Mesh(geo, this.terrainMat()); mesh.receiveShadow = mesh.castShadow = true; this.land.add(mesh);
    this.water(); this.scatter(); this.tokens(); this.fairs();
    const color = p => G.players[p].color; Object.entries(G.owner).forEach(([v, o]) => this.build(o.town ? 'town' : 'hutir', color(o.p), +v, false)); Object.entries(G.roads).forEach(([e, p]) => this.build('road', color(p), +e, false));
    this.placeRaider(G.raider); this.aot.needsUpdate = true; this.dirty = 3; this.fresh = true; this.lastK = ''; this.fit(true);
  }
  bk(t) { return ((t.r + 12) * 32 + t.q + 12) * 4; }
  shade(x, z, r, a) { const [ex, ez] = this.ext, sx = 512 / ex, sz = 512 / ez, c = this.ax; c.save(); c.translate((x + ex) * sx, (z + ez) * sz); c.scale(sx * r, sz * r); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.55, `rgba(0,0,0,${a * 0.6})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill(); c.restore(); }
  terrainMat() {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95 }), T = this.T, [ex, ez] = this.ext;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uN: U.n, uT: U.t, tB: { value: this.bt }, tA: { value: this.aot }, uX: { value: new THREE.Vector4(ex, ez, T.ox, T.oz) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vO=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW;varying vec3 vO;uniform sampler2D uN,tB,tA;uniform float uT;uniform vec4 uX;float rgh;vec3 bump;vec3 glow;${CLOUD}
        vec3 C(float r,float g,float b){return pow(vec3(r,g,b),vec3(2.2));}
        const float SS=${S.toFixed(1)},IR=${INR.toFixed(5)};
        vec4 hex(vec2 p){vec2 w=p+uX.zw;float r=w.y/(1.5*SS),q=w.x/(1.7320508*SS)-r*.5,y=-q-r;float a=floor(q+.5),b=floor(y+.5),c=floor(r+.5);vec3 d=abs(vec3(a-q,b-y,c-r));if(d.x>d.y&&d.x>d.z)a=-b-c;else if(d.y<=d.z)c=-a-b;
          vec2 o=vec2(1.7320508*SS*(a+c*.5),1.5*SS*c)-uX.zw,l=p-o;float e=IR-max(abs(l.x),max(abs(l.x*.5+l.y*.8660254),abs(l.x*.5-l.y*.8660254)));return vec4(a,c,e,length(l));}`)
        .replace('#include <map_fragment>', `
        vec2 P=vW.xz;vec4 H=hex(P);vec4 B=texelFetch(tB,ivec2(int(H.x)+12,int(H.y)+12),0);float ty=floor(B.r*255.+.5);bool land=ty<100.;
        vec4 n1=texture2D(uN,P*.07),n2=texture2D(uN,P*.31),n3=texture2D(uN,P*1.27);float n=n1.r,f=n2.g,g=n3.r,gr=texture2D(uN,P*2.3).a;
        float e=H.z,slope=1.-vO.y;rgh=.95;glow=vec3(0.);float bs=.5;
        vec3 verge=mix(C(.36,.4,.19),C(.56,.53,.3),smoothstep(.3,.75,n*.5+f*.5))*(.78+.4*g);
        vec3 c=verge;
        if(land){vec3 k=verge;vec2 o=P;
          if(ty<.5){k=mix(C(.2,.24,.12),C(.33,.27,.16),smoothstep(.35,.7,f))*(.65+.6*g);}
          else if(ty<1.5){float y=vW.y+.05*(f-.5);float b=fract(y*3.1+n*.6);k=mix(C(.71,.39,.22),C(.86,.56,.34),smoothstep(.2,.5,b)*smoothstep(.95,.7,b));k=mix(k,C(.55,.27,.17),smoothstep(.12,.4,slope)*.75);k=mix(k,C(.8,.64,.44),smoothstep(.62,.8,f)*.45*(1.-slope));k*=.74+.42*g;bs=1.1;}
          else if(ty<2.5){float a=mod(H.x*1.7+H.y*2.3,3.1);float w=P.x*cos(a)+P.y*sin(a);k=mix(C(.62,.47,.24),C(.79,.63,.33),.5+.5*sin(w*14.+f*3.))*(.72+.45*g);}
          else if(ty<3.5){k=mix(C(.27,.4,.14),C(.46,.54,.22),smoothstep(.25,.75,f))*(.72+.45*g);}
          else if(ty<4.5){vec2 l=P-(vec2(1.7320508*SS*(H.x+H.y*.5),1.5*SS*H.y)-uX.zw);vec2 q=mod(l+vec2(.65,.4),1.3),id=floor((l+vec2(.65,.4))/1.3);float w=min(min(q.x,1.3-q.x),min(q.y,1.3-q.y));float h=fract(sin(dot(id+H.xy*3.,vec2(12.98,78.23)))*43758.5);
            vec3 crust=mix(C(.86,.85,.82),C(.7,.68,.64),smoothstep(.4,.8,f))*(.8+.24*g);vec3 br=h<.34?C(.83,.55,.55):h<.62?C(.55,.75,.75):h<.82?C(.88,.76,.68):C(.86,.86,.85);
            float wet=smoothstep(.14,.24,w)*step(1.62,H.w)*(h<.82?1.:0.)*(1.-.4*smoothstep(.56,.72,f));k=mix(crust,br*(.85+.2*n),wet*.9);rgh=mix(.75,.07,wet);bs=mix(.6,.03,wet);}
          else {float cr=texture2D(uN,P*.16).b;k=mix(C(.5,.43,.25),C(.66,.57,.37),f)*(.72+.4*g);k*=mix(.55,1.,smoothstep(.02,.14,cr));k=mix(k,verge,smoothstep(.45,.75,n)*.6);}
          float vg=1.-smoothstep(.32,.62,e+(f-.5)*.5);c=mix(k,verge,vg);rgh=mix(rgh,.95,vg);
          float tr=1.-smoothstep(.05,.17,e+(f-.5)*.12);c=mix(c,C(.68,.59,.43)*(.8+.35*g),tr*.8);
          glow=vec3(1.,.72,.25)*B.g*(.1+.75*smoothstep(1.1,.0,e));
        }
        float sand=smoothstep(.44,.2,vW.y+(f-.5)*.14)*(land?0.:1.);c=mix(c,mix(C(.78,.7,.52),C(.67,.57,.41),f)*(.85+.25*g),sand);
        float wetS=smoothstep(.13,.02,vW.y)*(land?0.:1.);c*=mix(1.,.5,wetS);rgh=mix(rgh,.35,wetS*.8);
        c=mix(c,C(.3,.42,.4)*.6,smoothstep(-.1,-1.4,vW.y));
        c*=.93+.14*gr;
        float ao=texture2D(tA,(P+uX.xy)/(2.*uX.xy)).r;
        bump=vec3(texture2D(uN,P*.9+vec2(.012,0.)).g-texture2D(uN,P*.9).g,texture2D(uN,P*.9+vec2(0.,.012)).g-texture2D(uN,P*.9).g,bs);
        diffuseColor.rgb=c*mix(.35,1.,ao)*cloudShade(P);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rgh;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal-(viewMatrix*vec4(bump.x,0.,bump.y,0.)).xyz*bump.z*2.6);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glow;');
    };
    return m;
  }
  water() {
    const g = this.grid, d = new Uint8Array(g.n * g.m); for (let i = 0; i < d.length; i++) d[i] = 255 * clamp((g.h[i] + 2.4) / 3.0);
    const t = new THREE.DataTexture(d, g.n, g.m, THREE.RedFormat); t.unpackAlignment = 1; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; const [ex, ez] = this.ext;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0, transparent: true, envMapIntensity: 1.5 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uN: U.n, uT: U.t, tH: { value: t }, uX: { value: new THREE.Vector2(ex, ez) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;uniform sampler2D uN,tH;uniform float uT;uniform vec2 uX;float foam;${CLOUD}
        float wv(vec2 p){return texture2D(uN,p*.05+vec2(uT*.007,uT*.004)).r*.9+texture2D(uN,p*.13-vec2(uT*.012,-uT*.009)).r*.5+texture2D(uN,p*.37+vec2(-uT*.02,uT*.026)).g*.16;}`)
        .replace('#include <map_fragment>', `vec2 P=vW.xz,q=(P+uX)/(2.*uX);float inb=step(max(abs(P.x)/uX.x,abs(P.y)/uX.y),1.);float dep=inb>.5?max(0.,2.4-texture2D(tH,q).r*3.):2.4;float edge=smoothstep(.82,1.,max(abs(P.x)/uX.x,abs(P.y)/uX.y));dep=mix(dep,2.4,edge*inb);
          float n=texture2D(uN,P*.21+uT*.01).g;
          vec3 c=mix(vec3(.16,.36,.33),vec3(.02,.115,.15),smoothstep(0.,1.6,dep));
          foam=smoothstep(.16,.02,dep)*smoothstep(.36,.56,n+.12*sin(uT*1.1+P.x*.4))+.75*smoothstep(.05,.0,abs(dep-.24-.1*sin(uT*.7+P.x*.23+P.y*.31)))*smoothstep(.46,.66,n);
          foam=clamp(foam,0.,1.);diffuseColor.rgb=mix(c,vec3(.86,.9,.88),foam*.85)*mix(1.,cloudShade(P),.45);diffuseColor.a=max(mix(clamp(smoothstep(0.,.95,dep)*.72+.22,0.,.94),1.,smoothstep(1.1,2.,dep)),foam*.9);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.09,.8,foam);')
        .replace('#include <normal_fragment_maps>', `vec2 E=vec2(.09,0.);float w0=wv(vW.xz);float far=1./(1.+length(vViewPosition)*.012);vec3 b=vec3(wv(vW.xz+E.xy)-w0,0.,wv(vW.xz+E.yx)-w0)*3.4*far;normal=normalize(normal-(viewMatrix*vec4(b,0.)).xyz);`);
    };
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100).rotateX(-Math.PI / 2), m); w.receiveShadow = true; w.renderOrder = 1; this.land.add(w);
  }
  inst(geo, mat, list, shadow = true, tint) { // list: [x,y,z,ry,s,sy?,tilt?]
    if (!list.length) return; const m = new THREE.InstancedMesh(geo, mat, list.length); m.userData.keep = true;
    list.forEach((a, i) => { _e.set(a[6] || 0, a[3], (a[6] || 0) * 0.7); _m.compose(_v.set(a[0], a[1], a[2]), _q.setFromEuler(_e), _s.set(a[4], a[4] * (a[5] || 1), a[4])); m.setMatrixAt(i, _m); if (tint) m.setColorAt(i, _c.setRGB(...tint(a, i))); });
    m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); this.land.add(m); return m;
  }
  prop(parts, x, z, ry = 0, y = this.y(x, z)) { const m = new THREE.Mesh(mergeMeshes(parts.map(p => this.mesh(p))), this.bm); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; this.land.add(m); return m; }
  scatter() {
    const { T, G, rnd: r } = this, L = { oak0: [], oak1: [], spruce: [], trunk: [], grass: [], dry: [], flower: [], wheat: [], reed: [] };
    const near = (t, x, z, d) => t.v.some(v => Math.hypot(T.verts[v].x - x, T.verts[v].z - z) < d), inHex = (t, min, d) => { for (let k = 0; k < 30; k++) { const x = t.x + (r() * 2 - 1) * INR, z = t.z + (r() * 2 - 1) * S; if (-this.hexD(x, z, t) > d && Math.hypot(x - t.x, z - t.z) > min) return [x, z]; } };
    let mill = 0;
    T.tiles.forEach(t => {
      const land = G.tiles[t.id].land;
      if (land === 0) { const put = []; for (let i = 0; i < 90 && put.length < 40; i++) { const p = inHex(t, 1.75, 0.78); if (!p || put.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5) || t.v.some(v => Math.hypot(T.verts[v].x - p[0], T.verts[v].z - p[1]) < 1.75)) continue; put.push(p); const y = this.y(...p) - 0.03, s = (0.6 + r() * 0.34) * (Math.hypot(p[0] - t.x, p[1] - t.z) < 2.3 ? 0.74 : 1), a = [p[0], y, p[1], r() * TAU, s, 0.95 + r() * 0.3]; if (vn(p[0] * 0.3 + 5, p[1] * 0.3) > 0.5) L.spruce.push([a[0], a[1], a[2], a[3], s * 1.05, 1 + r() * 0.35]); else L[r() < 0.5 ? 'oak0' : 'oak1'].push(a); L.trunk.push(a); this.shade(p[0] + 0.15, p[1] - 0.1, 0.85 * s, 0.5); } }
      if (land === 2) {
        const hasMill = mill++ % 2 === 0, ma = r() * TAU, mx = t.x + Math.cos(ma) * 2.15, mz = t.z + Math.sin(ma) * 2.15; if (hasMill) { this.windmill(mx, mz); this.mills.push([mx, mz]); }
        for (let i = 0; i < 1000; i++) { const p = inHex(t, 1.42, 0.8); if (!p || near(t, ...p, 1.55) || (hasMill && Math.hypot(p[0] - mx, p[1] - mz) < 0.75)) continue; L.wheat.push([p[0], this.y(...p) - 0.04, p[1], r() * TAU, 0.8 + r() * 0.35]); }
        this.shade(t.x, t.z, 3.3, 0.16);
      }
      if (land === 3) {
        for (let i = 0; i < 190; i++) { const p = inHex(t, 1.2, 0.4); if (p && !near(t, ...p, 1.4)) L.flower.push([p[0], this.y(...p) - 0.02, p[1], r() * TAU, 0.75 + r() * 0.5]); }
        for (let i = 0; i < 220; i++) { const p = inHex(t, 1.2, 0.3); if (p && !near(t, ...p, 1.4)) L.grass.push([p[0], this.y(...p) - 0.02, p[1], r() * TAU, 0.8 + r() * 0.5]); }
        const a0 = r() * TAU; for (let i = 0; i < 7; i++) { const a = a0 + i * 0.44, R = 2.15 + (i % 2) * 0.3, x = t.x + Math.cos(a) * R, z = t.z + Math.sin(a) * R; this.hive(x, z, -a + Math.PI / 2, i); this.shade(x, z, 0.5, 0.45); }
        for (let i = 0; i < 3; i++) { const a = a0 + 3.8 + i * 0.75, x = t.x + Math.cos(a) * 2.35, z = t.z + Math.sin(a) * 2.35, s = 0.75 + r() * 0.3; L[r() < 0.5 ? 'oak0' : 'oak1'].push([x, this.y(x, z), z, r() * 6, s]); L.trunk.push([x, this.y(x, z), z, 0, s]); this.shade(x, z, 0.9, 0.5); }
      }
      if (land === 1) { this.kiln(t, r() * TAU); for (let i = 0; i < 16; i++) { const p = inHex(t, 1.3, 0.6); if (p && !near(t, ...p, 1.55)) this.rock(p[0], p[1], 0.09 + r() * 0.17, 0xb06a44); } for (let i = 0; i < 36; i++) { const p = inHex(t, 1.4, 0.4); if (p) L.dry.push([p[0], this.y(...p) - 0.02, p[1], r() * TAU, 0.7 + r() * 0.4]); } }
      if (land === 4) { for (let i = 0; i < 8; i++) { const a = r() * TAU, R = 1.75 + r() * 1.0, x = t.x + Math.cos(a) * R, z = t.z + Math.sin(a) * R, s = 0.26 + r() * 0.24; this.prop([{ k: 'plaster', c: 0xe4e6e8, g: cone(s * 1.25, s * 1.15, 14), p: [0, s * 0.5, 0] }], x, z, r() * 6); this.shade(x, z, s * 2.2, 0.35); } this.saltHut(t, r() * TAU); }
      if (land === 5) { this.statue(t); for (let i = 0; i < 170; i++) { const p = inHex(t, 0.6, 0.3); if (p) L.dry.push([p[0], this.y(...p) - 0.02, p[1], r() * TAU, 0.8 + r() * 0.6]); } for (let i = 0; i < 9; i++) { const p = inHex(t, 1.2, 0.5); if (p && !near(t, ...p, 1.55)) this.rock(p[0], p[1], 0.1 + r() * 0.2, 0x8d8877); } }
      for (let i = 0; i < 170; i++) { const a = Math.floor(r() * 6), A = T.verts[t.v[a]], B = T.verts[t.v[(a + 1) % 6]], u = r(), k = 0.05 + r() * 0.13, x = lerp(lerp(A.x, B.x, u), t.x, k), z = lerp(lerp(A.z, B.z, u), t.z, k); if (near(t, x, z, 1.0)) continue; L[vn(x * 0.4, z * 0.4) > 0.52 ? 'dry' : 'grass'].push([x, this.y(x, z) - 0.03, z, r() * TAU, 0.45 + r() * 0.5]); }
    });
    // shores: grass, reeds, rocks
    T.coast.forEach(e => { const A = T.verts[e.a], B = T.verts[e.b]; for (let i = 0; i < 60; i++) { const u = r(), o = 0.05 + r() * 1.9, x = lerp(A.x, B.x, u) + e.nx * o, z = lerp(A.z, B.z, u) + e.nz * o, y = this.y(x, z); if (y > 0.3) L[r() < 0.5 ? 'grass' : 'dry'].push([x, y - 0.03, z, r() * TAU, 0.5 + r() * 0.55]); else if (y > -0.3 && y < 0.12 && vn(x * 0.28 + 9, z * 0.28) > 0.56) L.reed.push([x, y - 0.05, z, r() * TAU, 0.75 + r() * 0.5]); else if (y > -0.35 && y < 0.2 && r() < 0.16) this.rock(x, z, 0.1 + r() * 0.22, 0x8b8a80); } });
    const v = (h = 0.16) => () => { const k = 1 - h + r() * h * 2, w = (r() - 0.5) * 0.12; return [k + w, k, k - w]; };
    this.inst(this.g.oak[0], this.fm.leaf, L.oak0, true, v(0.2)); this.inst(this.g.oak[1], this.fm.leaf, L.oak1, true, v(0.2)); this.inst(this.g.spruce[0], this.fm.needle, L.spruce, true, v(0.2)); this.inst(this.g.trunk, this.fm.bark, L.trunk);
    this.inst(this.g.wheat, this.fm.wheat, L.wheat, true, v(0.14)); this.inst(this.g.grass, this.fm.grass, L.grass, false, v()); this.inst(this.g.grass, this.fm.dry, L.dry, false, v()); this.inst(this.g.flower, this.fm.flower, L.flower, false, v(0.1)); this.inst(this.g.reed, this.fm.reed, L.reed, true, v());
    this.flushRocks();
  }
  rock(x, z, s, c) { const g = new THREE.IcosahedronGeometry(s, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const k = 0.72 + 0.5 * vn(_v.x * 4 / s * 0.3 + x * 5 + 90, _v.y * 4 / s * 0.3 + _v.z * 3 / s + z * 5 + 90); p.setXYZ(i, _v.x * k * 1.15, _v.y * k * 0.72, _v.z * k); } g.computeVertexNormals(); const m = this.mesh({ k: 'stone', c, g: finish(g, (a, b, d) => [a + d, b]), p: [x, this.y(x, z) + s * 0.2, z], r: [0, x * 9, 0] }); (this.rocks ||= []).push(m); this.shade(x, z, s * 2.4, 0.4); }
  flushRocks() { if (!this.rocks?.length) return; const m = new THREE.Mesh(mergeMeshes(this.rocks), this.bm); m.castShadow = m.receiveShadow = true; this.land.add(m); this.rocks = []; }
  mesh({ k, c, g, p, r }) { p ||= [0, 0, 0]; r ||= [0, 0, 0]; const m = new THREE.Mesh(bareGeo(g, k, c), this.bm); m.position.set(...p); m.rotation.set(...r); m.castShadow = m.receiveShadow = true; return m; }
  windmill(x, z) {
    const W = 0x8a6a48, P = []; for (let i = 0; i < 9; i++) { const s = 0.92 - i * 0.045; P.push({ k: 'wood', c: mix(W, 0x5d452d, (i % 3) / 4), g: box(s, 0.19, s), p: [0, 0.35 + i * 0.185, 0] }); }
    P.push({ k: 'stone', c: 0x9c968a, g: box(1.0, 0.3, 1.0), p: [0, 0.12, 0] }, { k: 'hay', c: 0x9c8150, g: gable(0.78, 0.46, 0.98), p: [0, 1.93, 0] }, { k: 'wood', c: 0x3b2a1b, g: box(0.26, 0.46, 0.03), p: [0, 0.52, 0.47] }, { k: 'wood', c: 0x4a3524, g: cyl(0.05, 0.05, 0.5), p: [0, 1.85, 0.6], r: [Math.PI / 2, 0, 0] });
    const ry = 0.35 + this.rnd() * 0.5; this.prop(P, x, z, ry); this.shade(x, z, 1.1, 0.6);
    const B = []; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); B.push({ k: 'wood', c: 0x4a3524, g: box(0.05, 1.5, 0.04), p: [-s * 0.75, c * 0.75, 0], r: [0, 0, a] }, { k: 'cloth', c: 0xe9dfc8, g: finish(new THREE.BoxGeometry(0.3, 1.05, 0.015), () => [0, 0]), p: [-s * 0.95 + c * 0.17, c * 0.95 + s * 0.17, 0], r: [0, 0, a] }); for (let j = 0; j < 5; j++) { const d = 0.48 + j * 0.235; B.push({ k: 'wood', c: 0x5d452d, g: box(0.34, 0.025, 0.03), p: [-s * d + c * 0.16, c * d + s * 0.16, 0.015], r: [0, 0, a] }); } }
    const b = this.prop(B, x + Math.sin(ry) * 0.84, z + Math.cos(ry) * 0.84, ry, this.y(x, z) + 1.85); b.rotation.order = 'YXZ'; this.spin.push(b);
  }
  hive(x, z, ry, i) { const c = [0x2f7fc1, 0xe8b72c, 0xf1ede2, 0x5fa14b][i % 4], legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => ({ k: 'wood', c: 0x5d452d, g: box(0.04, 0.16, 0.04), p: [a * 0.12, 0.06, b * 0.11] })); this.prop([...legs, { k: 'wood', c, g: box(0.34, 0.24, 0.3), p: [0, 0.25, 0] }, { k: 'wood', c: mix(c, 0xffffff, 0.35), g: box(0.33, 0.14, 0.29), p: [0, 0.44, 0] }, { k: 'metal', c: 0x9aa4aa, g: box(0.4, 0.035, 0.36), p: [0, 0.53, 0] }, { k: 'wood', c: 0x241a10, g: box(0.16, 0.025, 0.02), p: [0, 0.18, 0.152] }], x, z, ry); }
  kiln(t, a) { const x = t.x + Math.cos(a) * 2.2, z = t.z + Math.sin(a) * 2.2; this.prop([{ k: 'stone', c: 0xa9583a, g: cyl(0.36, 0.5, 0.6, 14), p: [0, 0.28, 0] }, { k: 'stone', c: 0xb5653f, g: ball(0.37, 14), p: [0, 0.58, 0] }, { k: 'stone', c: 0x8e4a30, g: cyl(0.1, 0.13, 0.42, 10), p: [0, 1.05, 0] }, { k: 'plaster', c: 0x120a06, g: box(0.24, 0.26, 0.06), p: [0, 0.18, 0.47] }, ...[0, 1, 2, 3, 4].map(i => ({ k: 'plaster', c: [0xc06a3c, 0xa8512c, 0xd0834f][i % 3], g: cyl(0.07, 0.05, 0.16, 10), p: [0.62 + (i % 3) * 0.17, 0.1, -0.1 + (i > 2 ? 0.2 : 0)] }))], x, z, a); this.shade(x, z, 1, 0.5); this.smoke.push({ x, y: this.y(x, z) + 1.3, z, t: 0, c: 0x8b857d }); }
  saltHut(t, a) { const x = t.x + Math.cos(a) * 2.35, z = t.z + Math.sin(a) * 2.35; this.prop([...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([p, q]) => ({ k: 'wood', c: 0x7d6a52, g: box(0.06, 0.55, 0.06), p: [p * 0.32, 0.25, q * 0.24] })), { k: 'wood', c: 0x8a785f, g: box(0.8, 0.04, 0.62), p: [0, 0.3, 0] }, { k: 'hay', c: 0xb7a273, g: gable(0.72, 0.28, 0.98), p: [0, 0.52, 0], r: [0, Math.PI / 2, 0] }, { k: 'cloth', c: 0xd8cfb8, g: finish(ball(0.13, 8), () => [0, 0]), p: [0.15, 0.4, 0] }, { k: 'cloth', c: 0xcabf9f, g: finish(ball(0.12, 8), () => [0, 0]), p: [-0.13, 0.4, 0.05] }], x, z, a); this.shade(x, z, 0.9, 0.45); }
  statue(t) { // stone statue on the barrow
    const c = 0x9d988a; this.prop([{ k: 'stone', c, g: box(0.5, 0.14, 0.4), p: [0, 0.04, 0] }, { k: 'stone', c, g: cyl(0.2, 0.25, 0.8, 10), p: [0, 0.5, 0] }, { k: 'stone', c, g: ball(0.24, 12), p: [0, 0.86, 0] }, { k: 'stone', c: 0xa7a294, g: ball(0.17, 12), p: [0, 1.16, 0] }, { k: 'stone', c: 0x87826f, g: cyl(0.1, 0.19, 0.14, 10), p: [0, 1.31, 0] }, { k: 'stone', c, g: cyl(0.055, 0.06, 0.42, 7), p: [0.2, 0.68, 0.1], r: [-0.7, 0, 0.35] }, { k: 'stone', c, g: cyl(0.055, 0.06, 0.42, 7), p: [-0.2, 0.68, 0.1], r: [-0.7, 0, -0.35] }, { k: 'stone', c: 0x87826f, g: cyl(0.09, 0.07, 0.12, 9), p: [0, 0.56, 0.25] }], t.x, t.z, 0.2); this.shade(t.x, t.z, 0.8, 0.5);
  }
  /* number stones: always turned to the camera */
  tokens() {
    this.tok = []; const T = this.T;
    T.tiles.forEach(t => {
      const n = this.G.tiles[t.id].num; if (!n) return;
      const c = canvas(256), x = c.getContext('2d'), w = Rules.pips(n), hot = w === 5, cx = 128;
      x.fillStyle = '#e9e4d6'; x.fillRect(0, 0, 256, 256); const q = mulberry(n * 31 + t.id); for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${q() < 0.5 ? '90,84,70' : '255,255,250'},${q() * 0.16})`; x.beginPath(); x.arc(q() * 256, q() * 256, 1 + q() * 5, 0, TAU); x.fill(); }
      const col = hot ? '#b3121f' : '#26221b'; x.lineWidth = 13; x.lineCap = 'butt'; // the arc shows how often the number comes up
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2.5) * TAU / 5 + 0.09; x.strokeStyle = i < w ? col : 'rgba(60,52,38,.17)'; x.beginPath(); x.arc(cx, cx, 106, a, a + TAU / 5 - 0.18); x.stroke(); }
      x.fillStyle = col; x.font = '700 132px Podkova, Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; const M = x.measureText(n); x.fillText(n, cx, cx + (M.actualBoundingBoxAscent - M.actualBoundingBoxDescent) / 2);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; tx.center.set(0.5, 0.5); tx.rotation = Math.PI / 2;
      const top = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8 }), side = this.tokSide ||= new THREE.MeshStandardMaterial({ color: 0xa79f8c, roughness: 0.95 });
      const g = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.1, 0.24, 40), [side, top, side]); m.castShadow = m.receiveShadow = true;
      const tilt = new THREE.Group(); tilt.add(m); tilt.rotation.x = 0.3; tilt.position.y = 0.34; g.add(tilt);
      const up = this.G.tiles[t.id].land === 0 ? 0.8 : this.G.tiles[t.id].land === 2 ? 0.25 : 0; if (up) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.85, up + 0.4, 18), side); b.position.y = up / 2; b.castShadow = b.receiveShadow = true; g.add(b); tilt.position.y += up; }
      g.position.set(t.x, this.y(t.x, t.z), t.z); this.land.add(g); this.tok[t.id] = { g, tilt }; this.shade(t.x, t.z, 1.6, 0.45);
    });
  }
  /* fairs: a jetty, a boat and a trade sign */
  fairs() {
    const T = this.T; this.G.fairs.forEach((f, i) => {
      const e = T.edges[f.e], a = Math.atan2(e.nx, e.nz), P = [], L = 3.1;
      for (let k = 0; k < 12; k++) P.push({ k: 'wood', c: mix(0x9a7b57, 0x6e5338, this.rnd()), g: box(0.95, 0.06, 0.22), p: [(this.rnd() - 0.5) * 0.05, 0.42, 0.55 + k * 0.24] });
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) P.push({ k: 'wood', c: 0x54402c, g: cyl(0.055, 0.07, 1.7, 7), p: [s * 0.45, -0.18, 0.8 + k * 0.78] });
      P.push({ k: 'wood', c: 0x54402c, g: cyl(0.045, 0.06, 2.2, 7), p: [-0.45, 1.2, 1.4] });
      for (let k = 0; k < 3; k++) P.push({ k: 'wood', c: mix(0xa9844f, 0x7a5a36, this.rnd()), g: box(0.26, 0.24, 0.26), p: [0.28 - k * 0.02, 0.56 + (k === 2 ? 0.24 : 0), 2.4 + (k % 2) * 0.3], r: [0, k, 0] });
      const y0 = 0.06, m = this.prop(P, e.x, e.z, a, y0); // boat
      const H = []; const hull = new THREE.SphereGeometry(1, 20, 12, 0, TAU, Math.PI / 2, Math.PI / 2), hp = hull.attributes.position; for (let j = 0; j < hp.count; j++) { const z = hp.getZ(j), x = hp.getX(j), y = hp.getY(j); hp.setXYZ(j, x * 0.42 * (1 - 0.25 * z * z), Math.max(y, -0.75) * 0.4 + 0.2 * z * z * (y > -0.2 ? 1 : 0.4), z * 1.2); } hull.computeVertexNormals(); const inner = hull.clone(); { const ii = inner.index.array; for (let j = 0; j < ii.length; j += 3) [ii[j], ii[j + 1]] = [ii[j + 1], ii[j]]; } inner.scale(0.93, 0.9, 0.95); inner.computeVertexNormals();
      H.push({ k: 'wood', c: 0x6b4a2c, g: finish(hull, (x, y) => [x, y]) }, { k: 'wood', c: 0x8f6a43, g: finish(inner, (x, y) => [x, y]) }, { k: 'wood', c: 0x8f6a43, g: finish(new THREE.CylinderGeometry(1, 1, 0.04, 22).scale(0.36, 1, 1.1), (x, y, z) => [z, x]), p: [0, -0.1, 0] }, { k: 'wood', c: 0xb08d63, g: box(0.7, 0.05, 0.2), p: [0, 0.0, -0.45] }, { k: 'wood', c: 0xb08d63, g: box(0.62, 0.05, 0.16), p: [0, 0.02, 0.62] }, { k: 'wood', c: 0x54402c, g: cyl(0.03, 0.045, 1.9, 7), p: [0, 0.75, 0.2] }, { k: 'wood', c: 0x54402c, g: cyl(0.022, 0.022, 1.1, 6), p: [0, 1.5, 0.23], r: [0, 0, Math.PI / 2] }, { k: 'cloth', c: 0xeee6d3, g: finish(new THREE.BoxGeometry(1.0, 0.85, 0.02, 6, 6, 1), () => [0, 0]), p: [0, 1.06, 0.26] }, { k: 'cloth', c: 0xc9b48a, g: finish(new THREE.BoxGeometry(0.03, 0.85, 0.03), () => [0, 0]), p: [0.22, 1.06, 0.26] }, { k: 'cloth', c: 0xc9b48a, g: finish(new THREE.BoxGeometry(0.03, 0.85, 0.03), () => [0, 0]), p: [-0.22, 1.06, 0.26] });
      const s = i % 2 ? 1 : -1, bx = e.x + e.nx * 3 + e.nz * s * 1.15, bz = e.z + e.nz * 3 - e.nx * s * 1.15, b = this.prop(H, bx, bz, a + 0.15 * s, 0.2); b.rotation.order = 'YXZ'; this.bob.push({ m: b, p: i * 1.7 });
      const c = canvas(256, 160), x = c.getContext('2d'); x.fillStyle = '#5b4027'; x.beginPath(); x.roundRect(4, 4, 248, 152, 26); x.fill(); x.fillStyle = '#fbf8f0'; x.beginPath(); x.roundRect(14, 14, 228, 132, 18); x.fill(); x.fillStyle = '#26221b'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 84px Podkova, Georgia, serif';
      if (f.k < 0) x.fillText('3 : 1', 128, 86); else { x.fillText('2:1', 78, 86); drawIcon(x, f.k, 180, 80, 104); }
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, toneMapped: false, color: 0xf2f2f2, depthWrite: false })); sp.renderOrder = 3; sp.scale.set(2.0, 1.25, 1); sp.position.set(-0.45, 2.75, 1.4); m.add(sp);
    });
  }

  /* ════════ construction ════════
     Lists of parts for mergeParts() with their start times. Marks: tmp parts are seen only while building (blocks, scaffolding),
     fin parts only in the finished house (the solid walls that replace the blocks). s: sound when in place, f: a puff of dust */
  partsRoad(p, e) {
    const c = PLAYER[p].hex, P = [], r = mulberry(e.id * 97 + 3), A = this.T.verts[e.a], B = this.T.verts[e.b], L = S, base = this.y(e.x, e.z), hy = u => this.y(lerp(A.x, B.x, u), lerp(A.z, B.z, u)) - base;
    const cut = v => ({ hutir: 0.3, town: 0.35 })[this.sites['v' + v]?.kind] ?? 0.1, u0 = cut(e.a), u1 = 1 - cut(e.b), n = Math.round((u1 - u0) * 17.5) + 1, um = (u0 + u1) / 2; // next to a settlement the road ends at the gate
    for (const s of [-1, 1]) P.push({ k: 'wood', c: 0x5a4330, g: cyl(0.055, 0.055, L * (u1 - u0), 6), p: [(um - 0.5) * L, hy(um) + 0.06, s * 0.3], r: [0, 0, Math.PI / 2], t: s > 0 ? 0.1 : 0, d: 0.55, m: 'draw', a: [1, 0, 0], s: 'thud' });
    for (let i = 0; i < n; i++) { const u = lerp(u0, u1, i / (n - 1)), w = 0.92 + r() * 0.12; P.push({ k: 'wood', c: mix(mix(c, 0xffffff, 0.12 * r()), 0x7a5c3d, i % 5 === 2 ? 0.5 : 0.08), g: box(0.2, 0.06, w), p: [(u - 0.5) * L, hy(u) + 0.13 + r() * 0.012, (r() - 0.5) * 0.05], r: [0, (r() - 0.5) * 0.08, 0], t: 0.4 + i * 0.08, d: 0.26, l: [0, 0.3, 0], s: 'knock', f: 1 }); }
    [u0 + 0.03, u1 - 0.03].forEach((u, i) => { for (const s of [-1, 1]) { const x = (u - 0.5) * L; P.push({ k: 'wood', c: 0x5a4330, g: cyl(0.045, 0.055, 0.46, 7), p: [x, hy(u) + 0.26, s * 0.54], t: 1.5 + i * 0.12, d: 0.3, m: 'draw', s: i ? 'knock' : 0 }, { k: 'plaster', c, g: ball(0.085, 9), p: [x, hy(u) + 0.53, s * 0.54], t: 1.75 + i * 0.12, d: 0.25, m: 'pop' }); } });
    return P;
  }
  /* directions to the neighbouring crossings, where gates are left open */
  gates(v) { const V = this.T.verts[v]; return V.adj.map(a => Math.atan2(this.T.verts[a].z - V.z, this.T.verts[a].x - V.x)).sort((a, b) => a - b); }
  /* helper: places parts in the building's own coordinates, rotated by ry. Motions: set, pop, up, x and -x (drawn out along the house) */
  yard(P, bx, bz, ry, t0) {
    const c = Math.cos(ry), s = Math.sin(ry), Y = new THREE.Matrix4().makeRotationY(ry), way = { up: UP, x: [c, 0, -s], '-x': [-c, 0, s] };
    return (k, col, g, [x, y, z], t, d, m, rot, snd, more) => { if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot))); g.applyMatrix4(Y); P.push({ k, c: col, g, p: [bx + x * c + z * s, y, bz - x * s + z * c], t: t0 + t, d, m: way[m] ? 'draw' : m, a: way[m], s: snd, ...more }); };
  }
  /* A stone wall laid block by block, course after course; V: the site. x, y, z: middle of its foot, W and D: size of the house
     (a wall without D is one row of blocks). The joints follow the pattern of the ashlar shader, so the solid wall replaces the blocks
     unnoticed. A course takes per seconds; row0 and span line up the courses of separate walls */
  lay(P, V, { x, y, z, ry = 0, W, D, H, th = 0.09, c, t, per, row0, span = [0, 0.92] }) {
    const cs = Math.cos(ry), sn = Math.sin(ry), ROW = 8.5, COL = 4.2, lo = V.y + y, hi = lo + H, ys = [lo], a = W / 2 - th / 2, b = D / 2 - th / 2, walls = D ? [[0, b, W], [a, 0, D - 2 * th], [0, -b, W], [-a, 0, D - 2 * th]] : [[0, 0, W]];
    for (let q = Math.floor(lo * ROW) + 1; q / ROW < hi - 0.03; q++) if (q / ROW > lo + 0.03) ys.push(q / ROW); ys.push(hi); row0 ??= Math.floor((ys[0] + ys[1]) / 2 * ROW);
    for (let j = 0; j + 1 < ys.length; j++) {
      const h = ys[j + 1] - ys[j], row = Math.floor((ys[j] + ys[j + 1]) / 2 * ROW), list = [];
      walls.forEach(([wx, wz, L], w) => {
        const f = ry + w * Math.PI / 2, dx = Math.cos(f), dz = -Math.sin(f), X = x + wx * cs + wz * sn, Z = z - wx * sn + wz * cs, side = Math.abs(dz) > Math.abs(dx), du = side ? dz : dx, u0 = side ? V.z + Z : V.x + X, q = [-L / 2, L / 2].map(l => (u0 + du * l) * COL + row * 0.5), cut = [-L / 2];
        const joints = []; for (let i = Math.ceil(Math.min(...q)); i < Math.max(...q); i++) joints.push(((i - row * 0.5) / COL - u0) / du); joints.sort((m, n) => m - n).forEach(l => { if (l > cut[cut.length - 1] + 0.04 && l < L / 2 - 0.04) cut.push(l); }); cut.push(L / 2);
        for (let i = 0; i + 1 < cut.length; i++) { const l = (cut[i] + cut[i + 1]) / 2; list.push({ b: [cut[i + 1] - cut[i], h, th], p: [X + dx * l, (ys[j] + ys[j + 1]) / 2 - V.y, Z + dz * l], r: [0, f, 0] }); }
      });
      list.forEach((q, i) => P.push(Object.assign(q, { k: 'ashlar', c, t: t + per * (row - row0 + lerp(span[0], span[1], i / list.length)), d: 0.24, tmp: 1, s: i % 4 ? 0 : 'stone', f: i % 3 === 0 })));
    }
  }
  /* the same for a round tower standing at x, z: size(h) is its radius */
  layRound(P, V, { x, z, y, lo, hi, size, c, t, per, n = 16 }) {
    const ROW = 8.5, ys = [lo], base = V.y + y; for (let q = Math.floor((base + lo) * ROW) + 1; q / ROW < base + hi - 0.03; q++) if (q / ROW > base + lo + 0.03) ys.push(q / ROW - base); ys.push(hi);
    for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i < n; i += 2) {
      const at = (k, h) => { const a = (i + k + j % 2) / n * TAU, R = size(ys[j + h]); return [x + Math.sin(a) * R, y + ys[j + h], z + Math.cos(a) * R]; }, a0 = at(0, 0), a1 = at(1, 0), a2 = at(2, 0), b0 = at(0, 1), b1 = at(1, 1), b2 = at(2, 1), m0 = [x, y + ys[j], z], m1 = [x, y + ys[j + 1], z];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([a0, a1, b1, a0, b1, b0, a1, a2, b2, a1, b2, b1, m1, b0, b1, m1, b1, b2, m0, a0, b0, m0, b0, m1, a2, m0, m1, a2, m1, b2].flat(), 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(60), 2));
      const v = b1.map((q, k) => (q + (k === 1 ? a1[1] : m1[k])) / 2); P.push({ k: 'ashlar', c: c(ys[j]), g, v, t: t + per * (j + 0.9 * i / n), d: 0.24, tmp: 1, s: i % 8 ? 0 : 'stone', f: i % 6 === 0 });
    }
  }
  /* khata: clay bricks, then whitewash from the ground up, then rafters and a thatched roof laid tier by tier */
  khata(P, c, bx, bz, ry, t0) {
    const add = this.yard(P, bx, bz, ry, t0), W = 1.02, D = 0.66, H = 0.42, b = 0.13, F = D / 2, r = mulberry(41);
    add('plaster', 0xa9713f, box(W + 0.16, 0.16, D + 0.16), [0, 0.06, 0], 0, 0.35, 'up', 0, 'thud'); // earthen ledge around the walls
    const rows = 6, h = H / rows, th = 0.08, cs = Math.cos(ry), sn = Math.sin(ry), openings = [[0, 0.1, 0.33], [-0.31, 0.08, 0.33], [0.31, 0.08, 0.33]];
    for (let j = 0; j < rows; j++) { // each course runs round the house; the front has a door and two windows
      const list = []; [[0, F - th / 2, W], [W / 2 - th / 2, 0, D - 2 * th], [0, th / 2 - F, W], [th / 2 - W / 2, 0, D - 2 * th]].forEach(([wx, wz, L], w) => {
        const n = Math.round(L / 0.15), f = ry + w * Math.PI / 2, y = b + (j + 0.5) * h, step = L / n, X = bx + wx * cs + wz * sn, Z = bz - wx * sn + wz * cs;
        for (let i = 0; i <= n; i++) { const half = j % 2 && (i === 0 || i === n), l = -L / 2 + (j % 2 ? (i === 0 ? 0.25 : i === n ? n - 0.25 : i) : i + 0.5) * step, len = half ? step / 2 : step; if (!(j % 2) && i === n) continue; if (w === 0 && openings.some(([o, q, top], k) => Math.abs(l - o) < q && y - b < top && (!k || y - b > 0.12))) continue; list.push({ b: [len - 0.012, h - 0.01, th], p: [X + Math.cos(f) * l, y, Z - Math.sin(f) * l], r: [0, f, 0] }); }
      });
      list.forEach((q, i) => P.push(Object.assign(q, { b: [q.b[0], q.b[1], q.b[2] - 0.008], k: 'plaster', c: mix(0xc08a52, 0x8f5a30, r()), t: t0 + 0.28 + j * 0.25 + 0.23 * i / list.length, d: 0.22, tmp: 1, s: i % 4 ? 0 : 'stone', f: i % 4 === 0 })));
    }
    add('plaster', 0xf8f5ee, box(W, H, D), [0, b + H / 2, 0], 1.8, 0.6, 'up'); add('plaster', c, box(W + 0.014, 0.075, D + 0.014), [0, b + 0.04, 0], 2.25, 0.3, 'x');
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) add('wood', 0x7a5a3a, box(0.04, 0.04, 0.56), [(i - 1) * 0.36, b + H + 0.2, s * 0.2], 2.1 + i * 0.09, 0.26, 'set', [s * 0.83, 0, 0], s > 0 ? 'knock' : 0);
    const n = 5, k = 0.115; // each tier of thatch slightly overhangs the one below
    for (let i = 0; i < n; i++) { const f = i / n, g = (i + 1) / n; add('hay', mix(0xcfa24a, 0x7d5a22, 0.1 + 0.3 * (i % 2)), hip(lerp(W + 0.46, 0.7, f), lerp(D + 0.46, 0.18, f), lerp(W + 0.36, 0.56, g), lerp(D + 0.36, 0.08, g), k + 0.05), [0, b + H - 0.02 + k * (i + 0.5), 0], 2.45 + i * 0.2, 0.34, i % 2 ? '-x' : 'x', 0, 'hay', { f: 1 }); }
    const top = b + H + n * k; add('hay', 0x9c7634, box(0.72, 0.075, 0.13), [0, top + 0.02, 0], 3.45, 0.26, 'x', 0, 'hay');
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) add('wood', 0x54402c, cyl(0.014, 0.018, 0.26, 5), [(i - 1.5) * 0.18, top + 0.05, 0], 3.6 + i * 0.05, 0.22, 'pop', [s * 0.75, 0, 0]);
    add('plaster', 0xf3efe6, box(0.14, 0.3, 0.14), [0.27, top + 0.03, -0.06], 3.4, 0.3, 'up', 0, 'stone'); add('plaster', c, box(0.18, 0.045, 0.18), [0.27, top + 0.18, -0.06], 3.65, 0.25, 'set');
    // front: blue door, shutters, painted flowers
    add('wood', 0xf7f4ec, box(0.21, 0.35, 0.02), [0, b + 0.165, F + 0.006], 2.45, 0.28, 'pop'); add('wood', 0x2f6fa8, box(0.16, 0.31, 0.025), [0, b + 0.155, F + 0.012], 2.5, 0.28, 'pop', 0, 'knock');
    for (const x of [-0.31, 0.31]) {
      add('wood', 0xf7f4ec, box(0.17, 0.18, 0.02), [x, b + 0.23, F + 0.006], 2.5, 0.28, 'pop'); add('glass', 0x18242c, box(0.12, 0.13, 0.024), [x, b + 0.23, F + 0.01], 2.54, 0.28, 'pop');
      add('wood', 0xf7f4ec, box(0.014, 0.13, 0.028), [x, b + 0.23, F + 0.012], 2.56, 0.28, 'pop'); for (const s of [-1, 1]) add('wood', c, box(0.05, 0.18, 0.026), [x + s * 0.113, b + 0.23, F + 0.01], 2.7, 0.28, 'pop');
      for (let i = 0; i < 5; i++) add('plaster', [0xd0202c, 0xe9b21e, 0x2f7a3a][i % 3], ball(0.017, 6), [x + (i - 2) * 0.045, b + 0.355 - Math.abs(i - 2) * 0.012, F + 0.006], 3.0 + i * 0.05, 0.22, 'pop');
    }
    for (const s of [-1, 1]) { add('glass', 0x18242c, box(0.024, 0.13, 0.13), [s * (W / 2 + 0.004), b + 0.23, 0], 2.54, 0.28, 'pop'); for (const q of [-1, 1]) add('wood', c, box(0.026, 0.18, 0.05), [s * (W / 2 + 0.006), b + 0.23, q * 0.095], 2.7, 0.28, 'pop'); }
  }
  /* rows of boards on one slope of a gable roof: laid from the eaves up, board by board */
  boards(add, c, W, n, per, t, spot, len, tilt, s) {
    const w = W / n; for (let i = 0; i < 4; i++) for (let j = 0; j < n; j++) { const [y, z] = spot(i), q = s > 0 ? j : n - 1 - j; add('shingle', mix(mix(c, i % 2 ? 0x000000 : 0xffffff, 0.07), 0x000000, (q * 7 + i * 3) % 5 * 0.018), box(w + 0.004, 0.038, len), [(q + 0.5) * w - W / 2, y, z], t + (i + j / n) * per, 0.22, 'set', [s * tilt, 0, 0], j % 3 ? 0 : 'knock', { l: [0, 0.12, 0], f: j % 3 === 1 }); }
  }
  /* komora: a log storehouse with a porch, shingled in the player's colour */
  komora(P, c, bx, bz, ry, t0) {
    const add = this.yard(P, bx, bz, ry, t0), W = 0.54, D = 0.42; let k = 0;
    for (const i of [-1, 1]) for (const j of [-1, 1]) add('stone', 0x9b9486, box(0.12, 0.12, 0.12), [i * 0.22, 0.05, j * 0.16], 0.04 * k++, 0.28, 'set', 0, 'stone'); k = 0;
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) add('wood', mix(0x9a7147, 0x6b4a2b, (i * 3 % 5) / 5 + s * 0.05), i % 2 ? box(W + 0.1, 0.075, 0.075) : box(0.075, 0.075, D + 0.1), i % 2 ? [0, 0.14 + i * 0.072, s * (D / 2 - 0.037)] : [s * (W / 2 - 0.037), 0.14 + i * 0.072, 0], 0.25 + 0.1 * k++, 0.26, 'set', 0, 'knock', { f: 1 }); // logs crosswise
    add('wood', 0x7d5a38, box(W - 0.02, 0.43, D - 0.02), [0, 0.32, 0], 0.4, 1.1, 'up'); // the gaps between the logs are filled as the walls grow
    for (const s of [-1, 1]) add('wood', 0x7a5a3a, cyl(0.02, 0.026, 0.42, 6), [s * 0.24, 0.31, D / 2 + 0.15], 1.35, 0.28, 'up', 0, 'knock'); add('wood', 0x7a5a3a, box(0.62, 0.035, 0.2), [0, 0.115, D / 2 + 0.11], 1.2, 0.28, 'x');
    add('wood', 0x3b2a1b, box(0.15, 0.28, 0.02), [0, 0.28, D / 2 + 0.054], 1.5, 0.26, 'pop'); for (const s of [-1, 1]) add('wood', 0x8a6a48, gable(D + 0.06, 0.26, 0.04), [s * (W / 2), 0.55, 0], 1.45, 0.3, 'up', [0, Math.PI / 2, 0]);
    for (const s of [-1, 1]) { const run = s > 0 ? 0.46 : 0.32; this.boards(add, c, W + 0.2, 5, 0.27, s > 0 ? 1.7 : 1.62, i => { const q = (i + 0.5) / 4; return [0.86 - (1 - q) * (s > 0 ? 0.31 : 0.27), s * (1 - q) * run]; }, run / 4 + 0.075, s > 0 ? 0.56 : 0.68, s); }
    add('wood', mix(c, 0x000000, 0.35), box(W + 0.24, 0.05, 0.07), [0, 0.88, 0], 2.85, 0.3, 'x', 0, 'knock');
  }
  /* ring of a palisade or a wall; f(angle, index, next to a gate) */
  ring(v, n, gap, f) { const G = this.gates(v), D = (a, d) => Math.abs(Math.atan2(Math.sin(a - d), Math.cos(a - d))), step = TAU / n; for (let i = 0; i < n; i++) { const a = i * step, d = Math.min(...G.map(g => D(a, g))); if (d >= gap) f(a, i, d < gap + step); } }
  partsHutir(p, v) {
    const c = PLAYER[p].hex, P = [], V = this.T.verts[v], R = 1.22, y0 = this.y(V.x, V.z), hy = (x, z) => this.y(V.x + x, V.z + z) - y0, r = mulberry(v * 131 + 7);
    P.push({ k: 'plaster', c: 0xa38654, g: cyl(1.16, 1.2, 0.1, 26), p: [0, 0.0, 0], t: 0, d: 0.5, m: 'pop' }); // trodden yard
    this.khata(P, c, -0.2, -0.36, 0.1, 0.1); this.komora(P, c, 0.6, 0.38, -0.55, 0.9);
    // well with a sweep
    const w = this.yard(P, -0.5, 0.56, 0.4, 1.9); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { w('wood', 0x8a6a48, box(0.26, 0.05, 0.035), [0, 0.08 + i * 0.055, s * 0.1], i * 0.16, 0.22, 'set', 0, s > 0 ? 'knock' : 0); w('wood', 0x7a5a3a, box(0.035, 0.05, 0.26), [s * 0.1, 0.1 + i * 0.055, 0], 0.08 + i * 0.16, 0.22, 'set'); }
    w('wood', 0x5d452d, cyl(0.022, 0.032, 0.78, 7), [-0.36, 0.42, 0], 0.55, 0.3, 'up', 0, 'knock'); w('wood', 0x6b5033, cyl(0.013, 0.022, 1.02, 6), [-0.22, 0.86, 0], 0.85, 0.3, 'set', [0, 0, -1.12], 'knock'); w('wood', 0x3c3026, cyl(0.007, 0.007, 0.62, 4), [0.23, 0.77, 0], 1.1, 0.25, 'pop'); w('wood', 0x7a5a3a, cyl(0.045, 0.035, 0.08, 8), [0.23, 0.43, 0], 1.2, 0.25, 'pop');
    // sunflowers by the cottage
    [[-0.86, -0.1], [-0.78, 0.08], [-0.9, 0.12], [0.44, -0.5], [0.5, -0.32]].forEach(([x, z], i) => { const h = 0.34 + r() * 0.16; P.push({ k: 'plaster', c: 0x4f7a2c, g: cyl(0.011, 0.015, h, 5), p: [x, h / 2 + 0.03, z], t: 3.5 + i * 0.07, d: 0.4, m: 'draw' }, { k: 'plaster', c: 0xf5b817, g: cyl(0.075, 0.06, 0.022, 12), p: [x, h + 0.05, z + 0.02], r: [1.0, 0, 0], t: 3.85 + i * 0.07, d: 0.3, m: 'pop' }, { k: 'plaster', c: 0x4a2c14, g: cyl(0.036, 0.036, 0.034, 10), p: [x, h + 0.054, z + 0.024], r: [1.0, 0, 0], t: 3.87 + i * 0.07, d: 0.3, m: 'pop' }); });
    // palisade with painted tips and clay pots, stake by stake around the yard
    this.ring(v, 54, 0.37, (a, i, gate) => { const x = Math.cos(a) * R, z = Math.sin(a) * R, h = (gate ? 0.66 : 0.44) + r() * 0.05, y = hy(x, z), t = 2.6 + i * 0.03, q = gate ? 0.082 : 0.066, move = { t, d: 0.26, v: [x, y, z], l: [0, 0.3, 0] }; P.push({ k: 'wood', c: mix(0x8d6b48, 0x5a422b, r()), g: cyl(q * 0.92, q, h + 0.2, 6), p: [x, y + h / 2 - 0.1, z], ...move, s: i % 3 ? 0 : 'knock', f: i % 4 === 0 }, { k: 'wood', c: gate ? c : mix(c, 0x7a5a3a, 0.18), g: cone(q, gate ? 0.18 : 0.13, 6), p: [x, y + h + (gate ? 0.09 : 0.062), z], ...move }); if (i % 11 === 4 && !gate) P.push({ k: 'plaster', c: [0xb4512a, 0xcf7b45, 0x8d3d20][i % 3], g: cyl(0.045, 0.035, 0.1, 9), p: [x, y + h + 0.13, z], r: [Math.PI, 0, 0], t: t + 0.4, d: 0.28, m: 'pop' }); });
    return P.concat(this.flag(c, -0.98, -0.52, 1.7, 4.2, 0.6));
  }
  /* stone building with a gable roof */
  stoneHouse(P, V, c, bx, bz, ry, t0, W, D, H) {
    const add = this.yard(P, bx, bz, ry, t0), run = D / 2 + 0.09, rise = 0.24, ang = Math.atan2(rise, run), roof = 0.12 + H + rise;
    add('ashlar', 0xb3aa97, box(W + 0.08, 0.14, D + 0.08), [0, 0.07, 0], 0, 0.35, 'up', 0, 'thud'); add('ashlar', 0xd3cab6, box(W, H, D), [0, 0.12 + H / 2, 0], 0, 0, '', 0, 0, { fin: 1 }); this.lay(P, V, { x: bx, y: 0.12, z: bz, ry, W, D, H, c: 0xd3cab6, t: t0 + 0.25, per: 0.26 });
    for (const s of [-1, 1]) add('ashlar', 0xd3cab6, gable(D, rise, 0.05), [s * (W / 2 - 0.025), 0.12 + H, 0], 1.25, 0.3, 'up', [0, Math.PI / 2, 0], 'stone');
    for (const s of [-1, 1]) this.boards(add, c, W + 0.14, 4, 0.2, s > 0 ? 1.5 : 1.44, i => { const q = (i + 0.5) / 4; return [roof + 0.05 - (1 - q) * rise, s * (1 - q) * run]; }, run / 4 + 0.07, ang, s);
    add('shingle', mix(c, 0x000000, 0.35), box(W + 0.16, 0.05, 0.07), [0, roof + 0.07, 0], 2.35, 0.26, 'x'); add('ashlar', 0xb3aa97, box(0.12, 0.3, 0.12), [W * 0.28, roof + 0.04, -0.06], 2.3, 0.3, 'up', 0, 'stone');
    add('wood', 0x4b3018, box(0.13, 0.25, 0.02), [0, 0.25, D / 2 + 0.008], 1.5, 0.26, 'pop'); for (const s of [-1, 1]) { add('plaster', 0xefe9da, box(0.12, 0.14, 0.016), [s * W * 0.31, 0.33, D / 2 + 0.006], 1.5, 0.26, 'pop'); add('glass', 0x18242c, box(0.08, 0.1, 0.022), [s * W * 0.31, 0.33, D / 2 + 0.008], 1.54, 0.26, 'pop'); }
  }
  partsTown(p, v) {
    const c = PLAYER[p].hex, P = [], T0 = this.T.verts[v], R = 1.4, y0 = this.y(T0.x, T0.z), V = { x: T0.x, y: y0, z: T0.z }, hy = (x, z) => this.y(V.x + x, V.z + z) - y0, cx = -0.12, cz = -0.3;
    P.push({ k: 'ashlar', c: 0xa79f8d, g: cyl(1.36, 1.4, 0.12, 30), p: [0, 0.01, 0], t: 0.55, d: 0.5, m: 'pop', s: 'thud' }); // paving
    // scaffolding around the church, taken down at the end
    for (const a of [-1, 1]) for (const b of [-1, 0, 1]) P.push({ k: 'wood', c: 0xb0926a, g: cyl(0.02, 0.025, 1.7, 5), p: [cx + b * 0.55, 0.85, cz + a * 0.42], t: 0.8, d: 0.4, m: 'draw', s: b ? 0 : 'knock', off: 4.5, tmp: 1 });
    for (let j = 0; j < 3; j++) for (const a of [-1, 1]) P.push({ k: 'wood', c: 0xb0926a, g: box(1.2, 0.03, 0.07), p: [cx, 0.45 + j * 0.45, cz + a * 0.42], t: 1.0 + j * 0.12, d: 0.3, m: 'draw', a: [1, 0, 0], off: 4.45 - j * 0.12, tmp: 1 });
    // stone church with a golden pear-shaped dome
    const add = this.yard(P, cx, cz, 0.06, 0), st = 0xe8e1d0, fin = { fin: 1 }, at = (x, z) => [cx + x * Math.cos(0.06) + z * Math.sin(0.06), cz - x * Math.sin(0.06) + z * Math.cos(0.06)], apse = at(-0.44, 0);
    add('ashlar', 0xb3aa97, box(1.0, 0.16, 0.62), [0, 0.08, 0], 0.75, 0.4, 'up', 0, 'thud');
    add('ashlar', st, box(0.88, 0.594, 0.5), [0, 0.447, 0], 0, 0, '', 0, 0, fin); this.lay(P, V, { x: cx, y: 0.15, z: cz, ry: 0.06, W: 0.88, D: 0.5, H: 0.594, c: st, t: 1.05, per: 0.29 });
    add('ashlar', st, cyl(0.2, 0.2, 0.46, 16), [-0.44, 0.37, 0], 0, 0, '', 0, 0, fin); this.layRound(P, V, { x: apse[0], z: apse[1], y: 0, lo: 0.14, hi: 0.6, size: () => 0.2, c: () => st, t: 1.1, per: 0.29 }); add('shingle', c, cone(0.24, 0.2, 14), [-0.44, 0.69, 0], 2.6, 0.35, 'up', 0, 'knock');
    for (const s of [-1, 1]) { for (const x of [-0.18, 0.08, 0.34]) { add('plaster', 0xcfc6b2, box(0.1, 0.26, 0.016), [x, 0.5, s * 0.254], 2.75, 0.26, 'pop'); add('glass', 0x18242c, box(0.06, 0.21, 0.022), [x, 0.5, s * 0.256], 2.8, 0.26, 'pop'); } }
    for (const s of [-1, 1]) add('ashlar', st, gable(0.5, 0.2, 0.05), [s * 0.415, 0.745, 0], 2.7, 0.3, 'up', [0, Math.PI / 2, 0], 'stone');
    for (const s of [-1, 1]) this.boards(add, c, 0.98, 6, 0.24, s > 0 ? 2.95 : 2.9, i => { const q = (i + 0.5) / 4; return [0.985 - (1 - q) * 0.21, s * (1 - q) * 0.32]; }, 0.14, 0.58, s);
    add('wood', 0x4b3018, box(0.02, 0.3, 0.17), [0.444, 0.31, 0], 2.8, 0.26, 'pop');
    const dome = (k, x, y, t) => { const pr = [[0.95, 0], [1.02, 0.08], [1.12, 0.24], [1.06, 0.42], [0.8, 0.62], [0.42, 0.8], [0.22, 0.95], [0.2, 1.05], [0.3, 1.14], [0.2, 1.26], [0.05, 1.36], [0.0, 1.4]].map(([a, b]) => new THREE.Vector2(a * k, b * k)), g = finish(new THREE.LatheGeometry(pr, 18), (a, b) => [a, b]); add('metal', 0xf0b93a, g, [x, y, 0], t, 0.5, 'up', 0, 'coin'); add('metal', 0xf6cf62, box(0.018, k * 0.95, 0.018), [x, y + k * 1.75, 0], t + 0.4, 0.26, 'up'); add('metal', 0xf6cf62, box(0.018, 0.018, k * 0.6), [x, y + k * 1.9, 0], t + 0.55, 0.26, 'pop'); };
    add('plaster', 0xf4efe4, cyl(0.17, 0.18, 0.34, 12), [-0.04, 1.08, 0], 3.6, 0.36, 'up', 0, 'thud'); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.5; add('glass', 0x18242c, box(0.045, 0.17, 0.03), [-0.04 + Math.cos(a) * 0.165, 1.1, Math.sin(a) * 0.165], 3.9, 0.25, 'pop', [0, Math.PI / 2 - a, 0]); }
    dome(0.21, -0.04, 1.25, 3.9); add('plaster', 0xf4efe4, cyl(0.075, 0.08, 0.2, 10), [0.34, 1.05, 0], 3.75, 0.3, 'up'); dome(0.1, 0.34, 1.15, 4.0);
    // stone houses
    this.stoneHouse(P, V, c, 0.62, 0.52, -0.5, 1.4, 0.52, 0.38, 0.36); this.stoneHouse(P, V, c, -0.58, 0.58, 0.55, 1.9, 0.44, 0.34, 0.3);
    // crenellated wall, gate piers and round towers: every course runs round the whole town
    const G = this.gates(v), N = 32, row0 = Math.floor((y0 - 0.1) * 8.5);
    this.ring(v, N, 0.33, (a, i, gate) => {
      const x = Math.cos(a) * R, z = Math.sin(a) * R, y = hy(x, z), ry = -a - Math.PI / 2, h = gate ? 0.8 : 0.52, W = gate ? 0.2 : 0.3, th = gate ? 0.26 : 0.17, col = mix(0xbdb4a0, 0x9d9482, (i * 7 % 5) / 5);
      P.push({ k: 'ashlar', c: col, g: box(W, h + 0.3, th), p: [x, y + h / 2 - 0.15, z], r: [0, ry, 0], fin: 1 }); this.lay(P, V, { x, y: y - 0.08, z, ry, W, H: h + 0.08, th, c: col, t: 1.2, per: 0.32, row0, span: [i / N * 0.95, (i + 0.9) / N * 0.95] });
      if (gate) P.push({ k: 'shingle', c, g: cone(0.2, 0.2, 4), p: [x, y + h + 0.09, z], r: [0, ry, 0], t: 4.0 + i * 0.01, d: 0.3, m: 'draw', s: 'knock' }); else for (const s of [-1, 1]) P.push({ k: 'ashlar', c: 0xc6bda9, g: box(0.085, 0.12, 0.17), p: [x - Math.sin(a) * s * 0.075, y + h + 0.05, z + Math.cos(a) * s * 0.075], r: [0, ry, 0], t: 3.35 + (i + (s > 0 ? 0.5 : 0)) * 0.03, d: 0.24, s: s > 0 && i % 2 ? 'stone' : 0 });
    });
    const T = []; G.forEach((g, i) => { const L = i + 1 < G.length ? G[i + 1] - g : G[0] + TAU - g; if (L > 2.6) T.push(g + L / 3, g + 2 * L / 3); else T.push(g + L / 2); });
    T.forEach((a, i) => { const x = Math.cos(a) * R, z = Math.sin(a) * R, y = hy(x, z), t = 1.35 + i * 0.12, put = (k, col, g, h, dt, d, m, s, more) => P.push({ k, c: col, g, p: [x, y + h, z], t: t + dt, d, m, s, ...more });
      put('ashlar', 0xb3aa97, cyl(0.27, 0.31, 0.6, 16), 0.15, 0, 0, '', 0, fin); put('ashlar', 0xc2b9a5, cyl(0.25, 0.27, 0.55, 16), 0.7, 0, 0, '', 0, fin); this.layRound(P, V, { x, z, y, lo: -0.08, hi: 0.95, size: h => (h < 0.45 ? lerp(0.31, 0.27, (h + 0.15) / 0.6) : lerp(0.27, 0.25, (h - 0.425) / 0.55)), c: h => (h < 0.42 ? 0xb3aa97 : 0xc2b9a5), t, per: 0.25 });
      put('ashlar', 0xd0c7b3, cyl(0.31, 0.26, 0.16, 16), 1.03, 2.35, 0.26, 'draw', 'stone'); put('glass', 0x18242c, box(0.05, 0.16, 0.56), 0.7, 2.4, 0.26, 'pop');
      put('shingle', mix(c, 0xffffff, 0.04), cone(0.38, 0.56, 16), 1.38, 2.6, 0.42, 'draw', 'knock'); put('metal', 0xf0b93a, ball(0.045, 9), 1.68, 3.0, 0.26, 'pop'); });
    return P.concat(this.flag(c, 0.2, 0.98, 1.9, 4.6, 0.66));
  }
  flag(c, x, z, h, t, w = 0.5) { return [{ k: 'wood', c: 0x54402c, g: cyl(0.02, 0.03, h, 6), p: [x, h / 2, z], t, d: 0.35, m: 'draw', s: 'knock' }, { k: 'cloth', c, g: finish(new THREE.BoxGeometry(w, w * 0.56, 0.012, 8, 1, 1).translate(w / 2, 0, 0), a => [a, 0]), p: [x + 0.02, h - w * 0.32, z], t: t + 0.3, d: 0.4, m: 'pop' }]; }
  /* both programs of the construction material are compiled with the first frame, not in the middle of the first construction */
  warm() { const o = this.crew(mergeParts([{ k: 'wood', c: 0, b: [0.01, 0.01, 0.01], p: [0, -6, 0], t: 0, d: 1 }], true)); this.scene.add(o.m); }
  crew(geometry) { const u = { uB: { value: 0 }, uCut: { value: 99 } }, m = new THREE.Mesh(geometry, buildingMaterial(u)); m.customDepthMaterial = DEPTH(u); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return { m, u, free() { m.material.dispose(); m.customDepthMaterial.dispose(); } }; }
  /* lead: seconds before the work begins. The site is prepared at once, while the camera has hardly moved, so a slow phone does not stutter later */
  build(kind, p, at, animate = true, trim = false, lead = 0) {
    const road = kind === 'road', V = road ? this.T.edges[at] : this.T.verts[at], g = new THREE.Group(), key = road ? 'e' + at : 'v' + at, y = this.y(V.x, V.z);
    g.position.set(V.x, y, V.z);
    if (road) { const A = this.T.verts[V.a], B = this.T.verts[V.b]; g.rotation.y = -Math.atan2(B.z - A.z, B.x - A.x); if (!trim) for (let i = 1; i < 6; i++) this.shade(lerp(A.x, B.x, i / 6), lerp(A.z, B.z, i / 6), 0.62, 0.2); } else this.shade(V.x, V.z, kind === 'town' ? 1.8 : 1.5, 0.32);
    const parts = road ? this.partsRoad(p, V) : kind === 'hutir' ? this.partsHutir(p, at) : this.partsTown(p, at);
    const old = this.sites[key], drop = o => { o.traverse(m => m.geometry?.dispose()); this.land.remove(o); };
    if (old && !animate) drop(old.g); else if (old) { // the homestead is taken down from the top, tier by tier
      const m = old.g.children[0], w = this.crew(m.geometry), top = 1.75; old.g.clear(); old.g.add(w.m); this.anim(0.9 + lead, t => { const k = clamp((t - lead) / 0.9); w.u.uCut.value = k ? top * (1 - k) : 99; if (k && Math.random() < 0.7) this.puff(V.x, y + top * (1 - k) * 0.7, V.z, { n: 3, spread: 1.1, v: 1.2, s: 0.5, a: 0.35, life: 1.2 }); }).then(() => { drop(old.g); w.free(); });
    }
    this.land.add(g); const site = this.sites[key] = { g, kind, p }; this.aot.needsUpdate = true;
    if (!road && animate) V.e.forEach(e => { const q = this.sites['e' + e]; if (q) this.build('road', q.p, e, false, true); }); // roads pull back to the gates
    const seal = () => {
      const m = new THREE.Mesh(mergeParts(parts.filter(q => !q.tmp)), this.bm); m.castShadow = m.receiveShadow = true; g.clear(); g.add(m); parts.forEach(q => q.g?.dispose());
      this.smoke = this.smoke.filter(s => s.key !== key); if (!road) { const s = kind === 'town' ? [0.75, 1.0, 0.38] : [0.07, 1.4, -0.45]; this.smoke.push({ x: V.x + s[0], y: y + s[1], z: V.z + s[2], t: Math.random(), c: 0xd9d6d0, key }); }
      this.dirty = 2;
    };
    if (!animate) { seal(); return Promise.resolve(); }
    const work = parts.filter(q => !q.fin), crew = this.crew(mergeParts(work, true)), end = Math.max(...work.map(q => Math.max(q.t + q.d, q.off ? q.off + 0.3 : 0))); g.add(crew.m);
    const news = work.filter(q => q.s || q.f).map(q => ({ t: q.t + q.d * 0.7, s: q.s, f: q.f, k: q.k, p: q.v || q.p, big: q.m === 'draw' })).sort((a, b) => a.t - b.t); let n = 0, heard = -1, lit = -1;
    return this.anim(end + lead, now => {
      const tt = now - lead; if (tt < 0) return; if (heard < 0) { heard = 0; this.puff(V.x, y + 0.1, V.z, { n: road ? 8 : 18, spread: road ? 1 : 0.8, v: 1, s: 0.5, a: 0.35, life: 1.1 }); }
      crew.u.uB.value = tt; if (tt - lit > 0.07) { lit = tt; this.dirty = Math.max(this.dirty, 1); } // shadows follow about 15 times a second
      for (; n < news.length && news[n].t <= tt; n++) {
        const q = news[n]; if (q.s && tt - heard > 0.06) { heard = tt; Sound.play(q.s); }
        _v.set(...q.p).applyAxisAngle(_s.set(0, 1, 0), g.rotation.y); const X = V.x + _v.x, Y = y + q.p[1], Z = V.z + _v.z;
        if (q.f || q.big) this.puff(X, Y, Z, { n: q.big ? 3 : 1, s: 0.18, a: 0.3, v: 0.6, spread: q.big ? 0.4 : 0.08, life: 0.9 }); if (q.k === 'wood' && Math.random() < 0.35) this.puff(X, Y + 0.05, Z, { n: 2, s: 0.06, a: 1, c: 0xc79a62, v: 1.2, vy: 1.3, g: 5, gr: 0, life: 0.6 });
      }
    }).then(() => { crew.m.geometry.dispose(); crew.free(); if (this.sites[key] !== site) return; seal(); this.puff(V.x, y + 0.4, V.z, { n: 14, spread: 0.6, v: 2.2, vy: 2.2, g: 3.2, s: 0.13, gr: 0.2, a: 1, c: PLAYER[p].hex, life: 1 }); Sound.play('done'); });
  }
  anim(dur, fn) { return new Promise(res => this.anims.add({ t: 0, dur, fn, res })); }

  /* ── Pecheneg: the rider who holds a land under siege ── */
  raider() {
    const g = this.wg = new THREE.Group(), body = this.wb = new THREE.Group(), H = 0xb9ab97, D = 0x2a2019, K = 0xa8171c, F = 0x3b2c20, SK = 0xc99a74; g.add(body); g.scale.setScalar(1.5);
    const put = (to, list) => { const m = new THREE.Mesh(mergeMeshes(list.map(([k, c, geo, p, r]) => this.mesh({ k, c, g: geo, p, r }))), this.bm); m.castShadow = m.receiveShadow = true; to.add(m); return m; }, pivot = (to, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); to.add(o); return o; };
    // horse: body, neck, head, mane
    put(body, [
      ['hide', H, ell(0.42, 0.185, 0.165), [0, 0.8, 0]], ['hide', H, ell(0.2, 0.2, 0.16), [0.27, 0.8, 0]], ['hide', H, ell(0.23, 0.205, 0.175), [-0.27, 0.83, 0]], ['hide', H, limb([0.3, 0.86, 0], [0.56, 1.2, 0], 0.15, 0.085)],
      ['cloth', K, still(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 18, 1, true, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2)), [-0.03, 0.81, 0]], ['wood', 0x4a2c18, ell(0.17, 0.06, 0.13), [-0.02, 1.0, 0]], ['wood', 0x4a2c18, ell(0.04, 0.09, 0.09), [0.13, 1.04, 0]],
      ...[0, 1, 2, 3, 4, 5].map(i => ['hay', D, limb([0.27 + i * 0.05, 1.0 + i * 0.055, 0], [0.18 + i * 0.05, 0.92 + i * 0.055, i % 2 ? 0.05 : -0.05], 0.045, 0.012)]),
    ]);
    const head = this.wh = pivot(body, 0.55, 1.2, 0); put(head, [['hide', H, ell(0.1, 0.085, 0.07), [0.03, 0.02, 0]], ['hide', H, limb([0.03, 0.02, 0], [0.27, -0.12, 0], 0.078, 0.05)], ['hide', D, ell(0.05, 0.046, 0.045), [0.275, -0.125, 0]], ...[-1, 1].flatMap(s => [['hide', H, cone(0.028, 0.1, 5), [-0.01, 0.13, s * 0.04]], ['glass', 0x0a0806, ball(0.014, 6), [0.1, 0.0, s * 0.062]]]), ['wood', K, cyl(0.079, 0.079, 0.018, 14), [0.11, -0.022, 0], [0, 0, 1.05]], ['wood', K, cyl(0.064, 0.064, 0.016, 14), [0.2, -0.078, 0], [0, 0, 1.05]], ...[-1, 1].map(s => ['wood', 0x4a2c18, limb([0.19, -0.09, s * 0.06], [-0.24, -0.1, s * 0.11], 0.009, 0.009)]), ['hay', D, limb([-0.03, 0.1, 0], [0.1, 0.03, 0], 0.03, 0.012)]]);
    this.wt = pivot(body, -0.46, 0.93, 0); put(this.wt, [['hay', D, limb([0, 0, 0], [-0.13, -0.2, 0], 0.045, 0.07)], ['hay', D, limb([-0.13, -0.2, 0], [-0.17, -0.55, 0], 0.07, 0.012)]]);
    this.legs = [[0.3, 0.1, 0], [0.27, -0.1, 0.5], [-0.32, 0.11, 3.3], [-0.29, -0.11, 3.8]].map(([x, z, ph], i) => { const up = pivot(body, x, 0.74, z), rear = i > 1; put(up, [['hide', H, limb([0, 0.05, 0], [0, -0.36, 0], rear ? 0.105 : 0.085, 0.045)]]); const low = pivot(up, 0, -0.35, 0); put(low, [['hide', mix(H, D, 0.45), limb([0, 0.02, 0], [0, -0.33, 0], 0.045, 0.032)], ['plaster', D, cyl(0.04, 0.055, 0.075, 8), [0.008, -0.345, 0]]]); return { up, low, ph, rear }; });
    // rider: kaftan, fur-trimmed helmet, shield, sabre, spear with a horsetail
    const man = this.wr = pivot(body, -0.02, 1.0, 0); put(man, [
      ['cloth', K, still(new THREE.CylinderGeometry(0.12, 0.2, 0.24, 14)), [0, 0.06, 0]], ['cloth', K, still(new THREE.CylinderGeometry(0.15, 0.125, 0.32, 14).scale(0.85, 1, 1)), [0, 0.32, 0]], ['wood', 0xb98a2c, cyl(0.128, 0.128, 0.05, 14), [0, 0.18, 0]], ['metal', 0x8d8f92, still(new THREE.CylinderGeometry(0.155, 0.14, 0.17, 14).scale(0.86, 1, 1.02)), [0, 0.37, 0]],
      ['hay', F, still(new THREE.TorusGeometry(0.1, 0.045, 7, 14).rotateX(Math.PI / 2)), [0, 0.49, 0]], ['plaster', SK, ell(0.085, 0.1, 0.082), [0.01, 0.6, 0]], ['plaster', SK, ell(0.02, 0.026, 0.017), [0.095, 0.595, 0]], ['hay', D, ell(0.055, 0.075, 0.06), [0.05, 0.53, 0]], ['hay', D, box(0.02, 0.016, 0.11), [0.092, 0.565, 0]], ...[-1, 1].map(s => ['glass', 0x0a0806, ball(0.011, 5), [0.085, 0.622, s * 0.034]]),
      ['hay', F, still(new THREE.TorusGeometry(0.082, 0.034, 8, 16).rotateX(Math.PI / 2)), [0, 0.665, 0]], ['metal', 0xa7a9ab, cone(0.094, 0.21, 16), [0, 0.775, 0]], ['metal', 0xc9992f, ball(0.018, 7), [0, 0.89, 0]],
      ...[-1, 1].flatMap(s => [['plaster', 0x4c4032, limb([0, 0.02, s * 0.09], [0.16, -0.13, s * 0.21], 0.085, 0.06)], ['plaster', 0x4c4032, limb([0.16, -0.13, s * 0.21], [0.08, -0.4, s * 0.215], 0.058, 0.045)], ['wood', 0x33211a, ell(0.09, 0.04, 0.04), [0.12, -0.43, s * 0.215]]]),
      ['cloth', K, still(limb([0, 0.42, 0.13], [0.13, 0.24, 0.2], 0.062, 0.05))], ['cloth', K, still(limb([0.13, 0.24, 0.2], [0.27, 0.27, 0.13], 0.05, 0.04))], ['plaster', SK, ball(0.036, 8), [0.29, 0.275, 0.12]], ['cloth', K, still(limb([0, 0.42, -0.13], [0.08, 0.22, -0.21], 0.062, 0.05))], ['cloth', K, still(limb([0.08, 0.22, -0.21], [0.24, 0.2, -0.12], 0.05, 0.04))], ['plaster', SK, ball(0.036, 8), [0.26, 0.195, -0.1]],
      ['wood', 0x8b5a2b, still(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 20).rotateX(Math.PI / 2).rotateY(0.5)), [-0.13, 0.3, -0.17]], ['metal', 0xb9b2a0, ball(0.05, 9), [-0.14, 0.3, -0.19]], ['wood', 0x6b3f1f, still(limb([-0.18, 0.12, 0.13], [-0.12, 0.42, 0.1], 0.05, 0.055))], ...[0, 1, 2].map(i => ['plaster', 0xe8e0d0, cyl(0.008, 0.008, 0.12, 4), [-0.12 + i * 0.022 - 0.02, 0.47, 0.1 + i * 0.012]]),
      ['wood', 0x2f2018, still(limb([-0.05, 0.12, -0.16], [-0.38, -0.14, -0.2], 0.022, 0.014))],
      ['wood', 0x5d452d, cyl(0.014, 0.018, 1.75, 7), [0.29, 0.55, 0.13], [0.06, 0, -0.1]], ['metal', 0xc4c7ca, cone(0.035, 0.17, 6), [0.382, 1.5, 0.074], [0.06, 0, -0.1]], ['hay', D, limb([0.365, 1.36, 0.08], [0.32, 1.1, 0.1], 0.045, 0.015)],
      ['cloth', K, finish(new THREE.BoxGeometry(0.34, 0.17, 0.01, 7, 1, 1).translate(0.17, 0, 0), a => [a, 0]).rotateY(Math.PI), [0.35, 1.27, 0.088]],
    ]);
    this.scene.add(g); this.fires = []; this.riding = false; this.phase = 0;
  }
  /* where the rider stands: on the far rim of the number stone, keeping the number visible */
  raiderSpot(i, yaw = this.o.getAzimuthalAngle()) { const t = this.T.tiles[i], k = this.tok[i], d = k ? -0.62 : 1.45, x = t.x + Math.sin(yaw) * d, z = t.z + Math.cos(yaw) * d; return [x, k ? k.g.position.y + k.tilt.position.y + 0.3 : this.y(x, z), z]; }
  placeRaider(i) {
    this.at = i; this.riding = false; this.wb.rotation.set(0, 0, 0); this.wb.position.y = 0; this.legs.forEach(l => { l.up.rotation.z = l.rear ? 0.1 : 0; l.low.rotation.z = l.rear ? -0.2 : 0; });
    const t = this.T.tiles[i]; this.fires = [0.5, 2.7, 4.6].map(a => { const x = t.x + Math.cos(a) * 2.35, z = t.z + Math.sin(a) * 2.35; return { x, y: this.y(x, z), z, t: 0, s: 0 }; }); this.poseRaider(0);
  }
  poseRaider(dt) {
    const T = this.time;
    if (!this.riding) { const yaw = this.o.getAzimuthalAngle(); this.wg.position.set(...this.raiderSpot(this.at, yaw)); this.wg.rotation.y = yaw + 0.3; this.wh.rotation.z = 0.05 + 0.1 * Math.sin(T * 0.9) + 0.16 * Math.max(0, Math.sin(T * 0.37)) ** 8; this.wt.rotation.x = 0.25 * Math.sin(T * 1.7); this.wt.rotation.z = 0; this.wr.rotation.z = 0.02 * Math.sin(T * 1.3); }
    this.fires.forEach(f => { // fires on the occupied land
      f.t -= dt; f.s -= dt; if (f.t < 0) { f.t = 0.09; this.puff(f.x, f.y + 0.06, f.z, { n: 1, s: 0.42, spread: 0.24, vy: 1.3, v: 0.12, life: 0.6, gr: -0.55, a: 0.9, c: Math.random() < 0.6 ? 0xff5a0a : 0xff9a1a, hot: 1.9 }); }
      if (f.s < 0) { f.s = 0.24; this.puff(f.x, f.y + 0.6, f.z, { n: 1, s: 0.55, spread: 0.14, vy: 1.5, v: 0.15, life: 3, gr: 3.4, a: 0.5, c: 0x2b2623 }); }
    });
  }
  raid(i) {
    const a = this.wg.position.clone(), b = new THREE.Vector3(...this.raiderSpot(i)), d = Math.hypot(a.x - b.x, a.z - b.z), side = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize().multiplyScalar(d * 0.14), at = s => new THREE.Vector3().lerpVectors(a, b, s).addScaledVector(side, Math.sin(s * Math.PI)), dur = 0.9 + d * 0.1; let beat = 0;
    const rear = up => this.anim(0.7, (t, k) => { const s = Math.sin(k * Math.PI); this.wb.rotation.z = s * 0.5; this.wb.position.y = s * 0.16; this.legs.forEach(l => { l.up.rotation.z = l.rear ? -s * 0.45 : s * 1.2; l.low.rotation.z = l.rear ? 0 : -s * 1.5; }); this.dirty = 2; if (up) this.wg.rotation.y = this.wg.rotation.y; });
    this.riding = true; this.fires = []; Sound.play('horn');
    return rear().then(() => this.anim(dur, (t, k) => {
      const s = smooth(0, 1, k), q = at(s), n = at(Math.min(1, s + 0.02)), e = Math.min(smooth(0, 0.12, k), 1 - smooth(0.88, 1, k)), ground = this.y(q.x, q.z), f = t * 15, wet = ground < 0.1;
      this.wg.position.set(q.x, lerp(lerp(a.y, b.y, s), Math.max(wet ? -0.25 : 0, ground), e) + Math.sin(Math.PI * clamp(k / 0.14)) * 0.35 + Math.sin(Math.PI * clamp((k - 0.86) / 0.14)) * 0.55, q.z); if (n.distanceTo(q) > 1e-4) this.wg.rotation.y = Math.atan2(-(n.z - q.z), n.x - q.x);
      this.wb.position.y = Math.abs(Math.sin(f / 2)) * 0.13; this.wb.rotation.z = Math.sin(f) * 0.09; this.wh.rotation.z = -Math.sin(f) * 0.14 - 0.12; this.wt.rotation.z = -0.75 + Math.sin(f) * 0.15; this.wr.rotation.z = -0.16 - Math.sin(f) * 0.05;
      this.legs.forEach(l => { l.up.rotation.z = 0.1 + 0.85 * Math.sin(f + l.ph); l.low.rotation.z = -Math.max(0, 1.25 * Math.cos(f + l.ph)); });
      if ((beat -= 1) < 0) { beat = 5; Sound.play('hoof'); } this.puff(q.x, Math.max(0.05, ground) + 0.06, q.z, wet ? { n: 4, s: 0.16, v: 1.6, vy: 2, g: 5, a: 0.8, c: 0xe8f2f2, gr: 0.3, life: 0.7, spread: 0.3 } : { n: 2, s: 0.42, v: 1.0, a: 0.4, spread: 0.3 }); this.dirty = 2;
    })).then(() => { this.at = i; return rear(1); }).then(() => this.placeRaider(i));
  }

  /* ── dice ── */
  diceStage() {
    const s = this.ds = new THREE.Scene(); s.environment = this.env; s.environmentIntensity = 0.75; this.dc = new THREE.PerspectiveCamera(30, 1, 0.1, 60); this.dc.position.set(0, 9.5, 7.6); this.dc.lookAt(0, 0.2, 0);
    const l = new THREE.DirectionalLight(0xffe6c4, 3); l.position.set(-4, 9, 3); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); const c = l.shadow.camera; c.left = c.bottom = -7; c.right = c.top = 7; l.shadow.radius = 4; s.add(l);
    const f = this.dfloor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.42 })); f.receiveShadow = true; s.add(f);
    const face = n => { const q = canvas(256), x = q.getContext('2d'); x.fillStyle = '#e3c395'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 46; i++) { x.strokeStyle = `rgba(120,74,30,${0.05 + Math.random() * 0.13})`; x.lineWidth = 1 + Math.random() * 3; const y = i * 5.7 + Math.random() * 4; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(80, y + 9, 170, y - 9, 256, y + 4); x.stroke(); } // burnt diamond-shaped pips
      const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] }[n]; P.forEach(([a, b]) => { x.save(); x.translate(128 + a * 62, 128 + b * 62); x.rotate(Math.PI / 4); const r = n === 1 ? 32 : 21; x.fillStyle = '#7a1a12'; x.fillRect(-r - 3, -r - 3, 2 * r + 6, 2 * r + 6); x.fillStyle = '#2b0d08'; x.fillRect(-r, -r, 2 * r, 2 * r); x.restore(); }); const t = new THREE.CanvasTexture(q); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.42 }); };
    const mats = [3, 4, 1, 6, 2, 5].map(face), geo = new RoundedBoxGeometry(1, 1, 1, 4, 0.13); // +x −x +y −y +z −z
    this.dice = [0, 1].map(() => { const m = new THREE.Mesh(geo, mats); m.castShadow = m.receiveShadow = true; s.add(m); return m; }); this.dshow = 0;
    this.up = { 1: [0, 0, 0], 6: [Math.PI, 0, 0], 3: [0, 0, Math.PI / 2], 4: [0, 0, -Math.PI / 2], 2: [-Math.PI / 2, 0, 0], 5: [Math.PI / 2, 0, 0] };
  }
  roll(d) {
    this.dshow = 1; this.dfloor.material.opacity = 0.42; const hits = [0.3, 0.52, 0.68, 0.8];
    const S0 = d.map((n, i) => ({ f: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 1.1).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...this.up[n]))), ax: new THREE.Vector3(0.35 + Math.random() * 0.5, (Math.random() - 0.5) * 0.7, -1).normalize(), sp: 11 + Math.random() * 5, x: (i ? 0.95 : -0.85) + (Math.random() - 0.5) * 0.3, z: (i ? 0.25 : -0.2) + (Math.random() - 0.5) * 0.3, z0: 2 + i, h: 0, dl: i * 0.07 }));
    const q = new THREE.Quaternion(), c = new THREE.Vector3();
    return this.anim(1.55, (t, k) => S0.forEach((s, i) => {
      const u = clamp((k - s.dl) / (1 - s.dl)), left = (1 - u) ** 2.1; q.setFromAxisAngle(s.ax, left * s.sp); const o = this.dice[i]; o.quaternion.copy(q).multiply(s.f);
      let low = 0; for (let j = 0; j < 8; j++) { c.set(j & 1 ? 0.44 : -0.44, j & 2 ? 0.44 : -0.44, j & 4 ? 0.44 : -0.44).applyQuaternion(o.quaternion); low = Math.min(low, c.y); } // the lowest corner touches the table
      let b = 0; for (let j = 0; j <= hits.length; j++) { const a = j ? hits[j - 1] : 0, e = hits[j] ?? 1; if (u >= a && u < e) { const w = (u - a) / (e - a); b = j === 0 ? 3.4 * (1 - w * w) : [0, 1.25, 0.45, 0.14, 0][j] * 4 * w * (1 - w); if (j !== s.h) { s.h = j; Sound.play('dice'); } } }
      o.position.set(s.x - left * 6.5, -low + 0.06 + b, s.z + left * s.z0); o.scale.setScalar(1);
    }));
  }
  hideDice() { return this.anim(0.3, (t, k) => { this.dice.forEach(o => o.scale.setScalar(Math.max(0.001, 1 - k))); this.dfloor.material.opacity = 0.42 * (1 - k); }).then(() => { this.dshow = 0; }); }

  /* ── highlighting lands and available spots ── */
  glow(ids, dur = 1.6) { return this.anim(dur, (t, k) => { const v = Math.sin(Math.min(1, k * 1.02) * Math.PI) ** 0.6; ids.forEach(i => { this.bd[this.bk(this.T.tiles[i]) + 1] = 255 * v; const o = this.tok[i]; if (o) o.g.scale.setScalar(1 + 0.18 * v); }); this.bt.needsUpdate = true; this.dirty = 1; }).then(() => { ids.forEach(i => { this.bd[this.bk(this.T.tiles[i]) + 1] = 0; this.tok[i]?.g.scale.setScalar(1); }); this.bt.needsUpdate = true; }); }
  clearMarks() { this.marks.forEach(m => { this.scene.remove(m.o); }); this.marks = []; this.hot = -1; }
  setMarks(kind, list, p) {
    this.clearMarks(); const c = p >= 0 ? new THREE.Color(PLAYER[p].css) : new THREE.Color(0xffffff);
    this.mg ||= { v: new THREE.TorusGeometry(0.62, 0.1, 8, 36).rotateX(Math.PI / 2), e: (() => { const s = new THREE.Shape(); s.absarc(1.05, 0, 0.26, -Math.PI / 2, Math.PI / 2); s.absarc(-1.05, 0, 0.26, Math.PI / 2, 3 * Math.PI / 2); return new THREE.ShapeGeometry(s, 12).rotateX(-Math.PI / 2); })(), t: new THREE.RingGeometry(2.7, 3.05, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2) };
    const isE = kind === 'road', isT = kind === 'raid';
    list.forEach(id => {
      const V = isE ? this.T.edges[id] : isT ? this.T.tiles[id] : this.T.verts[id], o = new THREE.Group(), g = isE ? this.mg.e : isT ? this.mg.t : this.mg.v;
      const back = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false, fog: false, toneMapped: false, side: THREE.DoubleSide })), front = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: isT ? 0x2b2f38 : c, transparent: true, opacity: 0.95, depthTest: false, fog: false, toneMapped: false, side: THREE.DoubleSide }));
      back.renderOrder = 20; front.renderOrder = 21; if (isT) { front.scale.set(0.97, 1, 0.97); } else { back.scale.set(1.12, 1, isE ? 1.35 : 1.12); front.scale.set(isE ? 0.97 : 0.98, 1, isE ? 0.92 : 0.98); }
      o.add(back, front); o.position.set(V.x, this.y(V.x, V.z) + (isT ? 0.5 : 0.35), V.z); if (isE) { const A = this.T.verts[V.a], B = this.T.verts[V.b]; o.rotation.y = -Math.atan2(B.z - A.z, B.x - A.x); }
      this.scene.add(o); this.marks.push({ id, o, front, x: V.x, y: o.position.y, z: V.z });
    });
  }
  pickMark(px, py, max = 46) { let b = -1, bd = max; this.marks.forEach((m, i) => { const s = this.project(m.x, m.y, m.z), d = Math.hypot(s.x - px, s.y - py); if (d < bd) { bd = d; b = i; } }); return b; }
  project(x, y, z) { _v.set(x, y, z).project(this.cam); const c = this.r.domElement; return { x: (_v.x + 1) / 2 * c.clientWidth, y: (1 - _v.y) / 2 * c.clientHeight, ok: _v.z < 1 }; }

  /* ── camera ── */
  /* pad: pixels taken by the panels at the top and bottom, off: shift of the view into the free area */
  resize(w, h) {
    const c = this.r.domElement, a = w / h; this.dpr ||= Math.min(devicePixelRatio || 1, 2); this.r.setPixelRatio(this.dpr); this.r.setSize(w, h, false);
    this.cam.aspect = a; this.cam.fov = w < h ? 40 : 32; this.dc.aspect = a; this.dc.fov = w < h ? 52 : 34; this.dc.updateProjectionMatrix();
    this.offT = this.idle ? [w > 760 ? -w * 0.2 : 0, 0] : [0, (this.pad[1] - this.pad[0]) / 2]; if (!this.off || this.idle || this.off[0] !== this.offT[0]) this.off = this.offT.slice(); this.shift();
    this.pm.uniforms.h.value = c.height / (2 * Math.tan(this.cam.fov * Math.PI / 360));
    const k = a.toFixed(1) + '|' + this.pad + '|' + this.idle; if (this.T && k !== this.lastK) { const first = !this.lastK || this.idle || this.fresh; this.lastK = k; this.fresh = false; this.homeSave = null; this.fit(first); }
  }
  shift() { const c = this.r.domElement; this.cam.setViewOffset(c.clientWidth || innerWidth, c.clientHeight || innerHeight, this.off[0], this.off[1], c.clientWidth || innerWidth, c.clientHeight || innerHeight); this.cam.updateProjectionMatrix(); }
  homeView() { const [ex, ez] = this.ext, a = this.cam.aspect, t = Math.tan(this.cam.fov * Math.PI / 360), W = ex - 3.7, H = ez - 4, free = clamp(1 - (this.pad[0] + this.pad[1]) / innerHeight, 0.4, 1), d = Math.max(W / (t * a), H * 0.8 / (t * free)) + 3; return { t: new THREE.Vector3(0, 0, 0.6), d: Math.min(d, 128), p: a < 0.8 ? 0.62 : 0.8, a: 0 }; }
  fit(now) { if (!this.T) return; const v = this.homeView(); if (now) { this.fly = null; this.o.target.copy(v.t); this.cam.position.set(Math.sin(v.a) * Math.sin(v.p), Math.cos(v.p), Math.cos(v.a) * Math.sin(v.p)).multiplyScalar(v.d).add(v.t); this.o.update(); } else this.flyTo(v.t, v.d, v.p, 0, 1.1); }
  flyTo(t, d, p, a, dur = 0.9) { const o = this.o, s = new THREE.Spherical().setFromVector3(this.cam.position.clone().sub(o.target)); this.fly = { k: 0, dur, t0: o.target.clone(), t1: t.clone(), d0: s.radius, d1: d ?? s.radius, p0: s.phi, p1: p ?? s.phi, a0: s.theta, a1: a ?? s.theta }; }
  watch(x, z, kind) { // the camera moves in on a construction site, then returns
    if (!this.follow) return; if (!this.homeSave) { const s = new THREE.Spherical().setFromVector3(this.cam.position.clone().sub(this.o.target)); this.homeSave = { t: this.o.target.clone(), d: s.radius, p: s.phi, a: s.theta }; }
    let best = this.homeSave.a, bc = 1e9; // pick an angle not blocked by forest, towers or mills
    for (let k = -5; k <= 5; k++) { const a = this.homeSave.a + k * 0.3, sx = Math.sin(a), cz = Math.cos(a); let c = Math.abs(k) * 0.28; for (let d = 0.8; d < 4.6; d += 0.5) { const X = x + sx * d, Z = z + cz * d, t = this.tileAt(X + this.T.ox, Z + this.T.oz); if (t >= 0 && this.G.tiles[t].land === 0) c += d < 3.4 ? 1 : 0.45; for (const m of this.mills) if (Math.hypot(m[0] - X, m[1] - Z) < 1) c += 0.8; } for (const t in this.sites) { const q = this.sites[t].g.position, D = (q.x - x) * sx + (q.z - z) * cz; if (this.sites[t].kind !== 'road' && D > 0.5 && D < 5 && Math.abs((q.x - x) * cz - (q.z - z) * sx) < 1.3) c += 0.8; } if (c < bc) { bc = c; best = a; } }
    this.flyTo(new THREE.Vector3(x, 0.8, z), Math.min(this.homeSave.d, (this.cam.aspect < 0.8 ? 15 : 10.5) * (kind === 'road' ? 1.2 : 1)), 0.95, best, 1.0);
  }
  unwatch() { const h = this.homeSave; this.homeSave = null; if (h && this.follow) this.flyTo(h.t, h.d, h.p, h.a, 1.0); }

  /* ── frame ── */
  frame(dt) {
    dt = Math.min(dt, 0.1); this.time += dt; // slow devices show fewer frames, not a slower game
    U.t.value = this.time;
    for (const a of [...this.anims]) { a.t += dt * this.speed; const k = Math.min(1, a.t / a.dur); a.fn(Math.min(a.t, a.dur), k); if (k >= 1) { this.anims.delete(a); a.res(); } }
    if (this.off && Math.abs(this.offT[1] - this.off[1]) > 0.5) { this.off[1] += (this.offT[1] - this.off[1]) * Math.min(1, dt * 5); this.shift(); }
    if (this.fly) { const f = this.fly; f.k = Math.min(1, f.k + dt / f.dur); const s = smooth(0, 1, f.k); this.o.target.lerpVectors(f.t0, f.t1, s); _v.setFromSphericalCoords(lerp(f.d0, f.d1, s), lerp(f.p0, f.p1, s), lerp(f.a0, f.a1, s)); this.cam.position.copy(this.o.target).add(_v); if (f.k >= 1) this.fly = null; }
    if (this.idle && !RM) { _s.copy(this.cam.position).sub(this.o.target).applyAxisAngle(_v.set(0, 1, 0), dt * 0.035); this.cam.position.copy(this.o.target).add(_s); }
    const t = this.o.target; if (this.ext) { t.x = clamp(t.x, -this.ext[0], this.ext[0]); t.z = clamp(t.z, -this.ext[1], this.ext[1]); t.y = clamp(t.y, 0, 1); } this.o.update();
    if (this.at !== undefined) this.poseRaider(dt); this.stepParticles(dt * Math.min(2, this.speed)); const yaw = this.o.getAzimuthalAngle();
    this.tok?.forEach(o => { if (o) o.g.rotation.y = yaw; }); if (this.lastYaw === undefined || Math.abs(this.lastYaw - yaw) > 0.04) { this.lastYaw = yaw; this.dirty = Math.max(this.dirty, 1); }
    this.spin?.forEach(b => { b.rotation.z -= dt * 0.7; }); this.bob?.forEach(b => { b.m.position.y = 0.2 + Math.sin(this.time * 1.3 + b.p) * 0.045; b.m.rotation.z = Math.sin(this.time * 1.1 + b.p) * 0.05; b.m.rotation.x = Math.cos(this.time * 0.9 + b.p) * 0.03; });
    this.smoke?.forEach(s => { s.t -= dt; if (s.t < 0) { s.t = 0.5 + Math.random() * 0.5; this.puff(s.x, s.y, s.z, { n: 1, s: 0.22, gr: 3, a: 0.26, vy: 0.5, v: 0.12, spread: 0.04, life: 3, c: s.c }); } });
    this.marks.forEach((m, i) => { const h = i === this.hot; m.o.scale.setScalar(h ? 1.28 : 1 + 0.07 * Math.sin(this.time * 4 + i)); m.front.material.opacity = h ? 1 : 0.82; });
    if (Math.floor(this.time * 3) !== this.lastS) { this.lastS = Math.floor(this.time * 3); this.dirty = Math.max(this.dirty, 1); } // tree and windmill shadows update three times a second
    if (this.dirty > 0) { this.r.shadowMap.needsUpdate = true; this.dirty--; }
    this.r.clear(); this.r.render(this.scene, this.cam);
    if (this.dshow) { this.r.clearDepth(); this.r.shadowMap.needsUpdate = true; this.r.render(this.ds, this.dc); this.dirty = Math.max(this.dirty, 1); }
  }
}
