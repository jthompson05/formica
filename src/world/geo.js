import * as THREE from 'three';

export function rng(seed) { let s = seed | 0; const f = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.r = (a, b) => a + f() * (b - a); f.i = n => f() * n | 0; f.s = a => (f() - .5) * 2 * a; return f; }
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// cheap value noise used for terrain & shape variation
const P = new Uint8Array(512); { const r = rng(1337), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = r.i(i + 1);[p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
export function noise2(x, y) { const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), h = (i, j) => P[P[(X + i) & 255] + ((Y + j) & 255)] / 255; return (h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b; }
export function noise3(x, y, z) { const Z = Math.floor(z), w = z - Z, c = w * w * (3 - 2 * w); return noise2(x + Z * 17.13, y + Z * 9.7) * (1 - c) + noise2(x + (Z + 1) * 17.13, y + (Z + 1) * 9.7) * c; }
export const fbm2 = (x, y, o = 4) => { let s = 0, a = .5, t = 0; for (let i = 0; i < o; i++) { s += noise2(x, y) * a; t += a; a *= .5; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; } return s / t; };

// Growable mesh builder. Vertex colour: rgb = tint (0.5 neutral), a = occlusion.
export class GB {
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx, ny, nz, u, v, r = .5, g = .5, b = .5, a = 1) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.t.push(u, v); this.c.push(r, g, b, a); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  normals(from = 0) { // smooth normals recomputed from topology
    const { p, n, i } = this; for (let k = from * 3; k < n.length; k++) n[k] = 0;
    for (let k = 0; k < i.length; k += 3) { const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3; if (i[k] < from) continue; const x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2], x2 = p[c] - p[a], y2 = p[c + 1] - p[a + 1], z2 = p[c + 2] - p[a + 2], nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; for (const q of [a, b, c]) { n[q] += nx; n[q + 1] += ny; n[q + 2] += nz; } }
    for (let k = from * 3; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; } return this;
  }
  weld(ringA, ringB) { for (let k = 0; k < ringA.length; k++) { const a = ringA[k] * 3, b = ringB[k] * 3; let x = this.n[a] + this.n[b], y = this.n[a + 1] + this.n[b + 1], z = this.n[a + 2] + this.n[b + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; this.n[a] = this.n[b] = x; this.n[a + 1] = this.n[b + 1] = y; this.n[a + 2] = this.n[b + 2] = z; } }
  add(g, M) { // append GB or BufferGeometry with transform
    const o = this.count, m = M || new THREE.Matrix4(), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    if (g instanceof GB) { for (let k = 0; k < g.p.length; k += 3) { v.set(g.p[k], g.p[k + 1], g.p[k + 2]).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.set(g.n[k], g.n[k + 1], g.n[k + 2]).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); } for (const q of g.t) this.t.push(q); for (const q of g.c) this.c.push(q); for (const q of g.i) this.i.push(q + o); }
    else { const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.aCol; for (let k = 0; k < P.count; k++) { v.fromBufferAttribute(P, k).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); this.t.push(U.getX(k), U.getY(k)); if (C) this.c.push(C.getX(k), C.getY(k), C.getZ(k), C.getW(k)); else this.c.push(.5, .5, .5, 1); } for (let k = 0; k < g.index.count; k++) this.i.push(g.index.getX(k) + o); }
    return this;
  }
  tint(r, g, b, a) { for (let k = 0; k < this.c.length; k += 4) { this.c[k] = r; this.c[k + 1] = g; this.c[k + 2] = b; if (a != null) this.c[k + 3] = a; } return this; }
  geo() { return makeGeo(this.p, this.n, this.t, this.c, this.i); }
}
export function makeGeo(p, n, t, c, i, extra) {
  const g = new THREE.BufferGeometry(), nv = p.length / 3, N = new Int8Array(nv * 4), C = new Uint8Array(nv * 4);
  for (let k = 0; k < nv; k++) { N[k * 4] = Math.round(clamp(n[k * 3], -1, 1) * 127); N[k * 4 + 1] = Math.round(clamp(n[k * 3 + 1], -1, 1) * 127); N[k * 4 + 2] = Math.round(clamp(n[k * 3 + 2], -1, 1) * 127); for (let q = 0; q < 4; q++) C[k * 4 + q] = Math.round(clamp(c[k * 4 + q]) * 255); }
  g.setAttribute('position', new THREE.BufferAttribute(p instanceof Float32Array ? p : new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(t instanceof Float32Array ? t : new Float32Array(t), 2)); g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true));
  g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(i) : new Uint16Array(i), 1)); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}

/* ---- primitives ---- */
// rounded (bevelled) box, uv in world units * s so texel density is constant
export function box(w, h, d, r = .12, s = .12, sub = 1, gb = new GB()) {
  const H = [w / 2, h / 2, d / 2]; r = Math.min(r, H[0] * .95, H[1] * .95, H[2] * .95); const I = H.map(v => v - r);
  const grid = L => { const n = Math.max(1, sub), o = [-L]; for (let k = 0; k <= n; k++) o.push(-(L - r) + (L - r) * 2 * k / n); o.push(L); return o; };
  for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
    const a = (ax + 1) % 3, b = (ax + 2) % 3, ga = grid(H[a]), gb2 = grid(H[b]), base = gb.count, q = [0, 0, 0];
    for (const y of gb2) for (const x of ga) {
      q[ax] = H[ax] * sg; q[a] = x; q[b] = y; const c = q.map((v, k) => clamp(v, -I[k], I[k])); let n = q.map((v, k) => v - c[k]); const l = Math.hypot(...n) || 1; n = n.map(v => v / l);
      const u = ax === 1 ? [q[0], q[2]] : ax === 0 ? [q[2], q[1]] : [q[0], q[1]];
      gb.v(c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r, n[0], n[1], n[2], u[0] * s + ax * .37, u[1] * s + sg * .21);
    }
    const W = ga.length; for (let y = 0; y < gb2.length - 1; y++) for (let x = 0; x < W - 1; x++) { const i0 = base + y * W + x; if (sg > 0) gb.quad(i0, i0 + 1, i0 + W + 1, i0 + W); else gb.quad(i0, i0 + W, i0 + W + 1, i0 + 1); }
  }
  return gb;
}
// tube along points; rad(t, angle) -> radius; ends capped with rough cut faces
export function tube(pts, rad, o = {}) {
  const { seg = 10, rings = (pts.points || pts).length > 2 ? (pts.points || pts).length * 5 : 6, us = .12, vs = .12, cap = true, gb = new GB(), twist = 0, capTint = [.72, .62, .48], ao = null } = o;
  const curve = pts.getPointAt ? pts : new THREE.CatmullRomCurve3(pts, false, 'centripetal'), F = curve.computeFrenetFrames(rings, false), len = curve.getLength(), base = gb.count, R0 = rad(0, 0), per = Math.max(1, Math.round(2 * Math.PI * R0 * us * 2) / 2);
  for (let j = 0; j <= rings; j++) { const t = j / rings, p = curve.getPointAt(t), N = F.normals[j], B = F.binormals[j]; for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2 + twist * t, r = rad(t, a % (Math.PI * 2)), c = Math.cos(a), s = Math.sin(a), x = N.x * c + B.x * s, y = N.y * c + B.y * s, z = N.z * c + B.z * s, A = ao ? ao(t, a) : 1; gb.v(p.x + x * r, p.y + y * r, p.z + z * r, x, y, z, k / seg * per, t * len * vs, .5, .5, .5, A); } }
  const W = seg + 1; for (let j = 0; j < rings; j++) for (let k = 0; k < seg; k++) { const a = base + j * W + k; gb.quad(a, a + 1, a + W + 1, a + W); }
  gb.normals(base); const s0 = [], s1 = []; for (let j = 0; j <= rings; j++) { s0.push(base + j * W); s1.push(base + j * W + seg); } gb.weld(s0, s1);
  if (cap) for (const e of [0, 1]) { const j = e * rings, p = curve.getPointAt(e), T = curve.getTangentAt(e).multiplyScalar(e ? 1 : -1), c = gb.v(p.x + T.x * R0 * .06, p.y + T.y * R0 * .06, p.z + T.z * R0 * .06, T.x, T.y, T.z, .5, .5, ...capTint, 1), st = gb.count; for (let k = 0; k <= seg; k++) { const q = (base + j * W + k) * 3; gb.v(gb.p[q], gb.p[q + 1], gb.p[q + 2], T.x, T.y, T.z, .5 + Math.cos(k / seg * 6.283) * R0 * us, .5 + Math.sin(k / seg * 6.283) * R0 * us, ...capTint, 1); } for (let k = 0; k < seg; k++) e ? gb.tri(c, st + k, st + k + 1) : gb.tri(c, st + k + 1, st + k); }
  return gb;
}
// surface of revolution around Y; profile [[r,y],...] bottom->top for outside surface
export function lathe(prof, seg = 24, o = {}) {
  const { us = 1, vs = 1, planar = 0, gb = new GB(), wob = null, uvo = [0, 0], uvs = 1, ao = null } = o, base = gb.count, W = seg + 1; let L = 0; const D = prof.map((p, i) => i ? L += Math.hypot(p[0] - prof[i - 1][0], p[1] - prof[i - 1][1]) : 0), Rm = Math.max(...prof.map(p => p[0]));
  prof.forEach(([r, y], j) => { for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, w = wob ? wob(a, j / (prof.length - 1)) : 1, x = Math.cos(a) * r * w, z = -Math.sin(a) * r * w; planar ? gb.v(x, y, z, 0, 1, 0, uvo[0] + (.5 + x / Rm * .49) * uvs, uvo[1] + .5 + z / Rm * .49, .5, .5, .5, ao ? ao(j / (prof.length - 1)) : 1) : gb.v(x, y, z, 0, 1, 0, k / seg * us, D[j] / L * vs, .5, .5, .5, ao ? ao(j / (prof.length - 1)) : 1); } });
  for (let j = 0; j < prof.length - 1; j++) for (let k = 0; k < seg; k++) { const a = base + j * W + k; gb.quad(a, a + 1, a + W + 1, a + W); }
  gb.normals(base); const s0 = [], s1 = []; prof.forEach((_, j) => { s0.push(base + j * W); s1.push(base + j * W + seg); }); gb.weld(s0, s1);
  return gb;
}
// closed blob: spherical grid pushed by fn(dir) -> radius (vec scale)
export function blob(rx, ry, rz, o = {}) {
  const { u = 20, v = 14, fn = null, us = 2, vs = 1, gb = new GB(), axis = 'y' } = o, base = gb.count, W = u + 1;
  for (let j = 0; j <= v; j++) for (let k = 0; k <= u; k++) { const th = j / v * Math.PI, ph = k / u * Math.PI * 2; let x = Math.sin(th) * Math.cos(ph), y = -Math.cos(th), z = -Math.sin(th) * Math.sin(ph); if (axis === 'z') { const t = y; y = z; z = t; x = -x; } const f = fn ? fn(x, y, z) : 1, [fx, fy, fz] = Array.isArray(f) ? f : [f, f, f]; gb.v(x * rx * fx, y * ry * fy, z * rz * fz, x, y, z, k / u * us, j / v * vs); }
  for (let j = 0; j < v; j++) for (let k = 0; k < u; k++) { const a = base + j * W + k; gb.quad(a, a + 1, a + W + 1, a + W); }
  gb.normals(base); const s0 = [], s1 = []; for (let j = 0; j <= v; j++) { s0.push(base + j * W); s1.push(base + j * W + u); } gb.weld(s0, s1);
  for (const j of [0, v]) { let x = 0, y = 0, z = 0; for (let k = 0; k <= u; k++) { const q = (base + j * W + k) * 3; x += gb.n[q]; y += gb.n[q + 1]; z += gb.n[q + 2]; } const l = Math.hypot(x, y, z) || 1; for (let k = 0; k <= u; k++) { const q = (base + j * W + k) * 3; gb.n[q] = x / l; gb.n[q + 1] = y / l; gb.n[q + 2] = z / l; } }
  return gb;
}
// leaf sheet from the atlas: curved grid, atlas cell 0..7; lies in XZ, tip toward +Z, size = length
export function leaf(cell, info, size, o = {}) {
  const { nx = 6, nz = 8, cup = .12, curl = .15, wave = .04, seed = 1, gb = new GB(), thick = 0, tint = [.5, .5, .5] } = o, r = rng(seed * 77 + cell), base = gb.count, I = info[cell], L = size, Wd = size * I.asp, cx = (cell % 4 + .5) / 4, cy = 1 - ((cell >> 2) + .5) / 2, ph = r() * 6;
  const f = (u, v) => { const x = (u - .5) * Wd, z = (v - .5) * L, y = cup * L * Math.pow(Math.abs(u - .5) * 2, 1.7) + curl * L * Math.pow(Math.abs(v - .5) * 2, 2) * (v > .5 ? 1 : .5) + Math.sin(v * 9 + ph) * Math.abs(u - .5) * 2 * wave * L; return [x, y, z]; };
  const emit = (dy, flip) => { const b = gb.count; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / nz, [x, y, z] = f(u, v); gb.v(x, y + dy, z, 0, flip ? -1 : 1, 0, cx + (u - .5) * I.w / 4, cy + (v - .5) * I.h / 2, ...tint, 1); } const W = nx + 1; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = b + j * W + i; flip ? gb.quad(a, a + 1, a + W + 1, a + W) : gb.quad(a, a + W, a + W + 1, a + 1); } };
  emit(0, false); gb.normals(base); return gb;
}
// grass blade template in unit space: x -0.5..0.5, y 0..1, z = V-fold depth. GRASS shader bends it.
export function blade(seg) {
  const p = [], n = [], t = [], c = [], idx = []; for (let j = 0; j <= seg; j++) { const y = j / seg, w = Math.pow(1 - y, .55) * (1 - .35 * Math.pow(1 - y, 6)) + (j === seg ? 0 : .02); for (const [x, z, nx] of [[-.5, 0, -.45], [0, -.22, 0], [.5, 0, .45]]) { p.push(x * w, y, z * w); n.push(nx, 0, 1); t.push(.5 + x * w * .96, y); c.push(.5, .5, .5, 1); } }
  for (let j = 0; j < seg; j++) for (let k = 0; k < 2; k++) { const a = j * 3 + k; idx.push(a, a + 1, a + 4, a, a + 4, a + 3); } const g = makeGeo(p, n, t, c, idx); return g;
}
export const T = (x = 0, y = 0, z = 0, ry = 0, s = 1, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
