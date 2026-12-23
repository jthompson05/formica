import * as THREE from 'three';
import { G, Q, DUMMY } from '../gfx/globals.js';
import { onObject, LV, mat, cast, waterMat, resetMaterials } from '../gfx/materials.js';
import * as A from '../assets.js';
import { World, Terrain, Collider } from './physics.js';
import { GB, T, box, tube, lathe, blob, leaf, blade, rng, clamp, lerp, smooth, noise2, fbm2, noise3 } from './geo.js';
import { L_SMALL } from '../gfx/engine.js';
import { FX, motes, shaft } from '../gfx/fx.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const CELL = 46; // static batches & instancing buckets: big enough for few draw calls, small enough to cull

export class Level {
  constructor(game, def, idx) { this.game = game; this.def = def; this.idx = idx; this.scene = new THREE.Scene(); this.statics = new THREE.Group(); this.dyn = new THREE.Group(); this.scene.add(this.statics, this.dyn); this.scene.matrixWorldAutoUpdate = false; this.world = new World(); this.ents = []; this.spans = []; this.nodes = []; this.crystals = []; this.checkpoints = []; this.waters = []; this.zones = []; this.gaps = []; this.pits = []; this.r = rng(1000 + idx * 97); this.t = 0; this.bk = new Map(); this.inst = new Map(); this.tris = 0; this.lights = []; this.markers = []; }

  async load(progress) {
    const d = this.def; A.nextGen(); LV.npl = d.npl || 0; LV.wet = !!d.wet; LV.planar = d.reflect != null; LV.underwater = d.waterY != null; resetMaterials();
    if (Q.key === 'low') LV.npl = Math.min(LV.npl, 3);
    const sun = d.sun, el = sun.el * Math.PI / 180, az = sun.az * Math.PI / 180; G.uSunDir.value.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)); G.uSunCol.value.setRGB(...sun.col);
    G.uFog.value.set(...d.fog); G.uFogTint.value.setRGB(...(d.fogTint || [1, 1, 1])); G.uFogSun.value = d.fogSun ?? .05; G.uFogCap.value = d.fogCap ?? 0; G.uWet.value.set(...(d.wet || [0, 0])); G.uWind.value.set(...(d.wind || [.8, .6, .35, 1.1])); G.uWater.value.set(d.waterY ?? -999, ...(d.absorb || [.35, .18, .14]));
    for (let i = 0; i < G.uPlP.value.length; i++) { G.uPlP.value[i].set(0, -999, 0, 1); G.uPlC.value[i].set(0, 0, 0, 1); }
    const env = `env_${d.env}.webp`; const p1 = A.tex(env, false, { nomip: true, keep: true }), p2 = A.tex('noise.png', false, { keep: true, aniso: 1 }), p3 = A.tex('fx_c.webp', false, { keep: true, aniso: 1 }), p4 = A.tex('water_n.avif', false, { keep: true });
    await A.preload([...new Set(['chitin', 'soil', 'leaf', 'm:' + d.food.model, ...d.sets].filter(s => s !== 'm:null'))], f => progress(f * .7)); await Promise.all([p1, p2, p3, p4]);
    G.uNoise.value = await p2; this.game.engine.setEnv(await p1, A.M().env[d.env], d); await tick();
    this.fx = new FX(this.scene); this.fx.setLight();
    this.path(d.path); this.gaps = (d.gaps || []).map(g => ({ edge: 1.3, depth: 8, ...g })); this.pits = (d.pits || []).map(p => p.s == null ? p : { ...p, x: this.P(p.s, p.lat || 0).x, z: this.P(p.s, p.lat || 0).z }); this.slips = d.slips || [];
    if (d.terrain) this.makeTerrain(d.terrain); progress(.78); await tick();
    d.build(this); progress(.86); await tick();
    this.finishStatics(); this.finishNav(); progress(.92); await tick();
    const { lift: _l, gain: _g, dof: _d, ...lk } = d.look || {}; this.scene.add(this.game.engine.sky); Object.assign(this.game.engine.look, { exposure: 1, bloom: .09, vignette: .9, grain: .03, sat: 1.06, contrast: .25, heat: 0, ao: .92, aoR: 1.5, rays: 1 }, lk); this.game.engine.look.lift.set(...(d.look?.lift || [0, 0, 0])); this.game.engine.look.gain.set(...(d.look?.gain || [1, 1, 1])); if (d.look?.dof) this.game.engine.look.dof.set(...d.look.dof); else this.game.engine.look.dof.set(0, 1.6, 55, 90);
    const sp = this.game.engine.skyU.uSkyP.value; sp.set(16, d.sky?.glow ?? 1, d.sky?.haze ?? .5, d.sky?.k ?? 1); this.game.engine.skyU.uSkyTint.value.setRGB(...(d.sky?.tint || [1, 1, 1]));
    this.game.engine.reflPlane = d.reflect ?? null; G.uReflP.value.set(d.reflect ?? 0, d.reflK ?? .9, d.reflBlur ?? 4); G.uPlanar.value = 0; G.uRefl.value = DUMMY;
    A.collectGarbage(); progress(.96); await tick();
  }

  /* ---------------- path ---------------- */
  path(pts) {
    const c = new THREE.CatmullRomCurve3(pts.map(p => V(p[0], p[2] || 0, p[1])), false, 'centripetal'); c.arcLengthDivisions = 1200; // y interpolated along the curve too
    const raw = []; let L = 0, pr = null; for (let i = 0; i <= 3000; i++) { const p = c.getPoint(i / 3000); if (pr) L += Math.hypot(p.x - pr.x, p.z - pr.z); raw.push([L, p.x, p.y, p.z]); pr = p; }
    const n = Math.floor(L) + 1; this.len = L; this.px = new Float32Array(n + 1); this.py = new Float32Array(n + 1); this.pz = new Float32Array(n + 1); let k = 0; for (let i = 0; i <= n; i++) { const s = Math.min(i, L); while (k < raw.length - 2 && raw[k + 1][0] < s) k++; const a = raw[k], b = raw[k + 1], t = clamp((s - a[0]) / Math.max(1e-6, b[0] - a[0])); this.px[i] = lerp(a[1], b[1], t); this.py[i] = lerp(a[2], b[2], t); this.pz[i] = lerp(a[3], b[3], t); } this.pn = n;
    for (const q of this.def.cliffs || []) for (let i = 0; i <= n; i++) this.py[i] += q.h * smooth(q.s - .2, q.s + 1.3, i); // terraces
    this.bounds = new THREE.Box3(); for (let i = 0; i <= n; i++) this.bounds.expandByPoint(V(this.px[i], this.py[i], this.pz[i])); const m = this.def.margin ?? 36; this.bounds.min.x -= m; this.bounds.min.z -= m; this.bounds.max.x += m; this.bounds.max.z += m; this.bounds.min.y -= this.def.boundsDown ?? 12; this.bounds.max.y += this.def.boundsUp ?? 34;
  }
  _s(s) { s = clamp(s, 0, this.pn - .001); const i = Math.floor(s); return [i, s - i]; }
  dir(s) { const i = clamp(Math.floor(s), 1, this.pn - 2), x = this.px[i + 1] - this.px[i - 1], z = this.pz[i + 1] - this.pz[i - 1], l = Math.hypot(x, z) || 1; return V(x / l, 0, z / l); }
  yaw(s) { const d = this.dir(s); return Math.atan2(d.x, d.z); }
  P(s, lat = 0, dy = 0) { const [i, f] = this._s(s), d = this.dir(s); return V(lerp(this.px[i], this.px[i + 1], f) - d.z * lat, lerp(this.py[i], this.py[i + 1], f) + dy, lerp(this.pz[i], this.pz[i + 1], f) + d.x * lat); }
  // same but dropped onto terrain
  Gd(s, lat = 0, dy = 0) { const p = this.P(s, lat); if (this.world.terrain) p.y = this.world.terrain.height(p.x, p.z); p.y += dy; return p; }
  nearest(x, z, hint = -1, win = 40) { let a = 0, b = this.pn; if (hint >= 0) { a = Math.max(0, hint - win | 0); b = Math.min(this.pn, hint + win | 0); } let best = 1e18, bi = a; for (let i = a; i <= b; i++) { const dx = this.px[i] - x, dz = this.pz[i] - z, d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } } // refine to segment
    let s = bi, d = Math.sqrt(best); for (const j of [bi - 1, bi]) { if (j < 0 || j >= this.pn) continue; const ax = this.px[j], az = this.pz[j], ex = this.px[j + 1] - ax, ez = this.pz[j + 1] - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez + 1e-9)), q = Math.hypot(ax + ex * t - x, az + ez * t - z); if (q < d) { d = q; s = j + t; } } this._d = d; return s; }

  /* ---------------- terrain ---------------- */
  gapAt(s) { let g = 0; for (const q of this.gaps) { if (s < q.s0 || s > q.s1) continue; g = Math.max(g, q.depth * smooth(q.s0, q.s0 + q.edge, s) * smooth(q.s1, q.s1 - q.edge, s)); } return g; }
  edgeS(x, z, s, d) { const k = smooth(3.2, 6.5, d) * (this.def.terrain?.wob ?? 1); return k > 0 ? s + (noise2(x * .33 + 7, z * .33) - .5) * 4.2 * k : s; } // broken, natural ledge lines away from the trail
  fallAt(s) { let g = this.gapAt(s); for (const q of this.def.ridges || []) if (s > q.s0 && s < q.s1) g = Math.max(g, q.depth); return g; }
  widthAt(s) { let w = this.def.terrain?.width ?? 7; for (const q of this.def.widths || []) w = lerp(w, q.w, smooth(q.s0 - 6, q.s0 + 2, s) * smooth(q.s1 + 6, q.s1 - 2, s)); return w; }
  makeTerrain(o) {
    const c = (o.cell || .9) * (Q.key === 'low' ? 1.25 : 1), b = this.bounds, nx = Math.ceil((b.max.x - b.min.x) / c) + 1, nz = Math.ceil((b.max.z - b.min.z) / c) + 1, tr = new Terrain(b.min.x, b.min.z, c, nx, nz); this.world.terrain = tr;
    const sArr = this.tS = new Float32Array(nx * nz), dArr = this.tD = new Float32Array(nx * nz), ramp = o.ramp ?? 7, rim = o.rim ?? 5, hills = o.hills ?? 4, rough = o.rough ?? .35, st = 5, ad = this.def.arena, ar = ad ? { ...this.P(ad.s), y: this.P(ad.s).y, r: ad.r } : null; // boss arenas are levelled so telegraphs and shockwaves lie flat
    for (let j0 = 0; j0 < nz; j0 += st) for (let i0 = 0; i0 < nx; i0 += st) { const hs = this.nearest(b.min.x + (i0 + 2) * c, b.min.z + (j0 + 2) * c); for (let j = j0; j < Math.min(nz, j0 + st); j++) for (let i = i0; i < Math.min(nx, i0 + st); i++) { const s = this.nearest(b.min.x + i * c, b.min.z + j * c, hs, 16); sArr[j * nx + i] = s; dArr[j * nx + i] = this._d; } }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = b.min.x + i * c, z = b.min.z + j * c, s = sArr[k], d = dArr[k], w = this.widthAt(s), [q, f] = this._s(s), base = lerp(this.py[q], this.py[q + 1], f), e = smooth(w, w + ramp, d + (noise2(x * .12, z * .12) - .5) * 3);
      let h = base + (fbm2(x * .16, z * .16, 3) - .5) * rough * 2 + (noise2(x * .8, z * .8) - .5) * rough * .35; h -= this.gapAt(this.edgeS(x, z, s, d)) * (1 - smooth(w + ramp * .2, w + ramp * .95, d));
      h += e * (rim * (.55 + .9 * noise2(x * .05 + 9, z * .05)) + hills * (fbm2(x * .045 + 3, z * .045, 4) - .35));
      for (const p of this.pits) { const r = Math.hypot(x - p.x, z - p.z); if (r < p.r) { const u = 1 - r / p.r; h -= p.depth * (p.flat ? smooth(0, .5, u) : u * (1.15 - .15 * u)) - smooth(.18, 0, u) * (p.lip ?? .25) * smooth(0, .08, u); } }
      if (o.height) h = o.height(x, z, d, s, h, e, this); if (ar) { const q = Math.hypot(x - ar.x, z - ar.z); if (q < ar.r + 5) h = lerp(h, ar.y + (o.hard ? 0 : (noise2(x * .55, z * .55) - .5) * .10), smooth(ar.r + 5, ar.r + 1.2, q)); } tr.h[k] = h;
    }
    this.terrainMat = mat(o.a, { terrain: { b: o.b, c: o.c, s1: o.s1 ?? .085, s2: o.s2 ?? .085, s3: o.s3 ?? .08 }, color: o.color, rough: o.rough2 || [1, 0], nrm: o.nrm ?? 1.1, macro: o.macro ?? .75, planar: !!o.planar, ...(o.emis ? { emis: o.emis } : {}) });
    this._terrainOpts = o;
  }
  meshTerrain() {
    const tr = this.world.terrain, o = this._terrainOpts, { nx, nz, cell: c, h } = tr, K = 44, N = V(); this.dens ||= null; // snap vertices onto ledge lines so gap rims are clean edges, not stair-steps
    const edges = []; for (const q of this.gaps) edges.push([q.s0 + .1, 1, this.widthAt(q.s0) + (o.ramp ?? 7) * .9], [q.s1 - .1, -1, this.widthAt(q.s1) + (o.ramp ?? 7) * .9]); for (const q of this.def.cliffs || []) if (q.h < 0) edges.push([q.s - .1, 1, 40, 1]);
    for (let cj = 0; cj < nz - 1; cj += K) for (let ci = 0; ci < nx - 1; ci += K) {
      const w = Math.min(K, nx - 1 - ci) + 1, d = Math.min(K, nz - 1 - cj) + 1, P = new Float32Array(w * d * 3), Nn = new Int8Array(w * d * 4), C = new Uint8Array(w * d * 4), I = new Uint16Array((w - 1) * (d - 1) * 6); let k = 0;
      for (let j = 0; j < d; j++) for (let i = 0; i < w; i++, k++) {
        const gi = ci + i, gj = cj + j; let x = tr.x0 + gi * c, z = tr.z0 + gj * c, y = tr.at(gi, gj); const S1 = this.tS[gj * nx + gi], S2 = this.edgeS(x, z, S1, this.tD[gj * nx + gi]); for (const [e, sg, D, raw] of edges) { const S0 = raw ? S1 : S2; if (Math.abs(S0 - e) < .56 * c && this.tD[gj * nx + gi] < D) { const q = this.dir(e); x += q.x * (e - S0); z += q.z * (e - S0); y = tr.height(x - q.x * sg * 1.0, z - q.z * sg * 1.0); break; } }
        if (o.hard && x === tr.x0 + gi * c && z === tr.z0 + gj * c) { const d0 = this.tD[gj * nx + gi], rw = o.ramp ?? 7, wd = this.widthAt(S1), eT = wd + rw * .95, eB = wd + rw * .2, top = d0 > (eT + eB) / 2, eL = top ? eT : eB; if (d0 > eB - .5 * c && d0 < eT + .5 * c && this.gapAt(S1) > .4) { const [q, f] = this._s(S1), ux = (x - lerp(this.px[q], this.px[q + 1], f)) / d0, uz = (z - lerp(this.pz[q], this.pz[q + 1], f)) / d0; x += ux * (eL - d0); z += uz * (eL - d0); y = top ? tr.height(x + ux * c, z + uz * c) : tr.height(x - ux * .4, z - uz * .4); } } const gx = tr.at(gi - 1, gj) - tr.at(gi + 1, gj), gz = tr.at(gi, gj - 1) - tr.at(gi, gj + 1); N.set(gx, 2 * c, gz).normalize(); P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z; Nn[k * 4] = N.x * 127; Nn[k * 4 + 1] = N.y * 127; Nn[k * 4 + 2] = N.z * 127;
        const s = this.tS[gj * nx + gi], dd = this.tD[gj * nx + gi], wd = this.widthAt(s), pa = o.path ? o.path(x, z, dd, s, y, this) : smooth(wd * .95, wd * .25, dd + (noise2(x * .2, z * .2) - .5) * 4), sl = smooth(o.cl0 ?? .88, o.cl1 ?? .68, N.y); let wet = 0; for (const q of this.waters) if (q.has(x, z)) wet = Math.max(wet, smooth(q.y + 1.1, q.y + .1, y)); // conv: concave = darker
        const lap = (tr.at(gi - 2, gj) + tr.at(gi + 2, gj) + tr.at(gi, gj - 2) + tr.at(gi, gj + 2)) / 4 - y; C[k * 4] = pa * 255; C[k * 4 + 1] = sl * 255; C[k * 4 + 2] = wet * 255; C[k * 4 + 3] = clamp(1 - lap * .55, .35, 1) * 255;
      } let q = 0;
      for (let j = 0; j < d - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, e = a + w, f = e + 1, Y = n => P[n * 3 + 1]; if (Math.abs(Y(a) - Y(f)) <= Math.abs(Y(b) - Y(e))) { I[q++] = a; I[q++] = f; I[q++] = b; I[q++] = a; I[q++] = e; I[q++] = f; } else { I[q++] = a; I[q++] = e; I[q++] = b; I[q++] = b; I[q++] = e; I[q++] = f; } } // split along the ledge, never across it
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 4, true)); g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, this.terrainMat); m.matrixAutoUpdate = false; m.receiveShadow = true; cast(m); this.statics.add(m); this.tris += I.length / 3;
    }
  }
  // water sheet covering every place where terrain dips under y
  water(y, o = {}) {
    const b = this.bounds, c = o.cell || 3, tr = this.world.terrain, P = [], C = [], I = [], id = new Map(), s0 = o.s0 ?? -1e9, s1 = o.s1 ?? 1e9, live = new Set(); const vtx = (i, j) => { const k = i * 4096 + j; if (id.has(k)) return id.get(k); const x = b.min.x + i * c, z = b.min.z + j * c; P.push(x, o.slope ? o.slope(x, z) : y, z); let fx = 0, fz = 0, tb = 0; if (o.flowPath) { const s = this.nearest(x, z), d = this.dir(s); fx = d.x * o.flowPath; fz = d.z * o.flowPath; tb = o.turb ? o.turb(s, this._d) : 0; } C.push((fx * .25 + .5) * 255, (fz * .25 + .5) * 255, tb * 255, 255); id.set(k, P.length / 3 - 1); return P.length / 3 - 1; };
    const nx = Math.floor((b.max.x - b.min.x) / c), nz = Math.floor((b.max.z - b.min.z) / c); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let mn = 1e9; if (tr) for (let q = 0; q <= 3; q++) for (let p = 0; p <= 3; p++) mn = Math.min(mn, tr.height(b.min.x + (i + p / 3) * c, b.min.z + (j + q / 3) * c)); else mn = -1e9; if (mn > y + .05) continue; if (s0 > -1e8 || s1 < 1e8) { const s = this.nearest(b.min.x + (i + .5) * c, b.min.z + (j + .5) * c); if (s < s0 || s > s1) continue; } live.add(i * 4096 + j); const a = vtx(i, j), e = vtx(i + 1, j), f = vtx(i + 1, j + 1), g = vtx(i, j + 1); I.push(a, f, e, a, g, f); }
    if (!I.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(C), 4, true)); g.setIndex(I); g.computeBoundingSphere(); const m = new THREE.Mesh(g, waterMat({ planar: this.def.reflect === y, ...o })); m.renderOrder = 10; m.matrixAutoUpdate = false; m.layers.set(L_SMALL); this.scene.add(m);
    const w = { y, mesh: m, live, c, ripI: 0, has: (x, z) => live.has(Math.floor((x - b.min.x) / c) * 4096 + Math.floor((z - b.min.z) / c)), ripple: (x, z, k = 1) => { const u = m.material.uniforms.uRip.value[w.ripI = (w.ripI + 1) % 6]; u.set(x, z, 0, k); }, deadly: o.deadly !== false, flow: o.current || null }; this.waters.push(w); return w;
  }
  waterAt(x, z) { for (const w of this.waters) if (w.has(x, z)) return w; return null; }

  /* ---------------- placing things ---------------- */
  // static mesh -> batched by material+cell; optional collider
  add(geo, material, m, o = {}) {
    if (geo instanceof GB) geo = geo.geo(); let c = null; if (o.col !== false) c = this.world.add(new Collider(o.colGeo || geo, m, { climb: !!o.climb, slip: o.slip || 0, ...(o.c || {}) }));
    const e = m.elements, k = material.id + '|' + Math.floor(e[12] / CELL) + '|' + Math.floor(e[14] / CELL) + '|' + (o.small ? 1 : 0) + (o.cast === false ? 1 : 0) + (o.top === false ? 1 : 0); let b = this.bk.get(k); if (!b) this.bk.set(k, b = { material, o, items: [] }); b.items.push([geo, m, o.tint]); return c;
  }
  settle(g, m) { /* lowers a leaning thing until some part of it touches the slope below */ const q = g.p || g.attributes?.position?.array, W = this.world.terrain; if (!q || !W) return; const e = m.elements, st = Math.max(1, Math.floor(q.length / 3 / 160)) * 3; let gap = 1e9; for (let i = 0; i < q.length; i += st) gap = Math.min(gap, e[1] * q[i] + e[5] * q[i + 1] + e[9] * q[i + 2] + e[13] - W.height(e[0] * q[i] + e[4] * q[i + 1] + e[8] * q[i + 2] + e[12], e[2] * q[i] + e[6] * q[i + 1] + e[10] * q[i + 2] + e[14])); if (gap > 0 && gap < 6) e[13] -= gap + .06; }
  model(name, pc, p, s, ry = 0, o = {}) { const g = A.model(name, pc), m = T(p.x, p.y + (o.sink ? -o.sink * s : 0), p.z, ry, s, o.rx || 0, o.rz || 0); if (o.rest) this.settle(g, m); return this.add(g, mat('m:' + name, { rough: o.rough, color: o.color, top: o.moss, planar: false, sss: o.sss, ...(o.mat || {}) }), m, o); }
  // instanced scatter (no collision)
  put(geo, material, m, color, o = {}) { const e = m.elements, k = geo.uuid + '|' + material.id + '|' + Math.floor(e[12] / CELL) + '|' + Math.floor(e[14] / CELL); let b = this.inst.get(k); if (!b) this.inst.set(k, b = { geo, material, o, M: [], C: [] }); b.M.push(m); b.C.push(color || null); }
  dynMesh(geo, material, o = {}) { if (geo instanceof GB) geo = geo.geo(); const m = new THREE.Mesh(geo, onObject(material, this.dynN = (this.dynN || 0) + 1, o.ts)); m.matrixAutoUpdate = false; if (o.cast !== false) cast(m, false); if (o.small) m.layers.set(L_SMALL); this.dyn.add(m); return m; }
  finishStatics() {
    if (this.world.terrain) this.meshTerrain();
    const v = V(), nm = new THREE.Matrix3();
    for (const { material, o, items } of this.bk.values()) {
      let nv = 0, ni = 0; for (const [g] of items) { nv += g.attributes.position.count; ni += g.index.count; } const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), U = new Float32Array(nv * 2), C = new Uint8Array(nv * 4), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let a = 0, q = 0;
      for (const [g, m, tint] of items) { const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = g.attributes.aCol, ix = g.index.array; nm.getNormalMatrix(m); const flip = m.determinant() < 0; for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m); const k = a + i; P[k * 3] = v.x; P[k * 3 + 1] = v.y; P[k * 3 + 2] = v.z; v.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(nm).normalize(); N[k * 4] = v.x * 127; N[k * 4 + 1] = v.y * 127; N[k * 4 + 2] = v.z * 127; U[k * 2] = u.getX(i); U[k * 2 + 1] = u.getY(i); for (let j = 0; j < 4; j++) C[k * 4 + j] = c.array[i * 4 + j] * (tint ? tint[j] ?? 1 : 1); } for (let i = 0; i < ix.length; i += 3) { I[q++] = ix[i] + a; I[q++] = ix[i + (flip ? 2 : 1)] + a; I[q++] = ix[i + (flip ? 1 : 2)] + a; } a += p.count; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, material); m.matrixAutoUpdate = false; if (o.cast !== false) cast(m, o.top !== false); if (o.small) m.layers.set(L_SMALL); this.statics.add(m); this.tris += ni / 3;
    }
    const col = new THREE.Color(); for (const { geo, material, o, M, C } of this.inst.values()) { const m = new THREE.InstancedMesh(geo, material, M.length); M.forEach((q, i) => m.setMatrixAt(i, q)); if (C[0]) C.forEach((c, i) => m.setColorAt(i, col.setRGB(...c))); m.matrixAutoUpdate = false; m.computeBoundingSphere(); m.computeBoundingBox(); if (o.cast !== false) cast(m, !!o.top); if (o.small !== false) m.layers.set(L_SMALL); this.statics.add(m); this.tris += geo.index.count / 3 * M.length; }
    this.bk.clear(); this.inst.clear(); this.statics.updateMatrixWorld(true); this.scene.updateMatrixWorld(true);
  }

  /* ---------------- vegetation & dressing ---------------- */
  // rejection-sampled points by distance to path
  sample(n, d0, d1, fn, o = {}) { const b = this.bounds, r = this.r; let k = 0, tries = n * 14; while (k < n && tries-- > 0) { const s = r.r(o.s0 ?? 0, o.s1 ?? this.len), side = r() < .5 ? -1 : 1, d = this.widthAt(s) + r.r(d0, d1), p = this.P(s, side * d); if (p.x < b.min.x + 2 || p.z < b.min.z + 2 || p.x > b.max.x - 2 || p.z > b.max.z - 2) continue; this.nearest(p.x, p.z); if (this._d < d - 1.2) continue; if (this.world.terrain) { p.y = this.world.terrain.height(p.x, p.z); } if (!o.wet) { const w = this.waterAt(p.x, p.z); if (w && p.y < w.y + .1) continue; } if (o.ok && !o.ok(p, s, side * d)) continue; fn(p, s, side * d, k++); } }
  grass(n, o = {}) {
    n = Math.round(n * Q.grass); const { h = [9, 20], d = [1.5, 26], w = [1, 1.9], tint = [0, .5], lean = [.25, 1.1], set = 'blade', color = [1, 1, 1], trans = [1.0, 1.1, .45, .85] } = o, r = this.r, cells = new Map();
    this.sample(n, d[0], d[1], (p, s, lat) => { const k = Math.floor(p.x / CELL) * 512 + Math.floor(p.z / CELL); let c = cells.get(k); if (!c) cells.set(k, c = []); const H = r.r(h[0], h[1]) * (o.edge ? lerp(.45, 1, smooth(0, 7, Math.abs(lat) - this.widthAt(s))) : 1); c.push([p.x, p.y, p.z, H, r() * 6.283, r.r(lean[0], lean[1]), r.r(w[0], w[1]) * 14 / Math.max(8, H) * 1.15, r.r(tint[0], tint[1])]); }, o);
    const B = this.bladeG ||= blade(Q.bladeSeg), m = mat(set, { grass: 1, uv: [1, 1], color, rough: [.9, 0], nrm: .8, trans, dry: 1 });
    for (const l of cells.values()) { const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'uv', 'aCol']) g.setAttribute(k, B.attributes[k]); g.setIndex(B.index); const a = new Float32Array(l.length * 4), b = new Float32Array(l.length * 4), bs = new THREE.Box3(), v = V(); l.forEach((q, i) => { a.set(q.slice(0, 4), i * 4); b.set(q.slice(4), i * 4); bs.expandByPoint(v.set(q[0], q[1], q[2])); bs.expandByPoint(v.set(q[0], q[1] + q[3], q[2])); }); g.setAttribute('aI0', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aI1', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = l.length; bs.expandByScalar(8); g.boundingBox = bs; g.boundingSphere = bs.getBoundingSphere(new THREE.Sphere()); const M = new THREE.Mesh(g, m); M.matrixAutoUpdate = false; cast(M, false); this.statics.add(M); this.tris += l.length * B.index.count / 3; }
  }
  pebbles(n, o = {}) { n = Math.round(n * Q.scatter); const { set = 'rocks', s = [.12, .45], d = [-6.5, 3], color } = o, r = this.r, m = mat('m:' + set, { color, inst: 1, rough: [1, 0], ...(o.mat || {}) }), np = A.pieces(set); for (let i = 0; i < n; i++) { const q = r.r(0, this.len), w = this.widthAt(q), lat = r.s(w + d[1]); const p = this.Gd(q, lat); const wa = this.waterAt(p.x, p.z); if (!o.wet && wa && p.y < wa.y) continue; if (this.gapAt(q) > 1 && !o.wet) continue; const sc = r.r(s[0], s[1]) * (r() < .1 ? 1.8 : 1), t = r.r(.75, 1.2); this.put(A.model(set, r.i(np)), m, T(p.x, p.y - sc * .25, p.z, r() * 6.3, sc, r.s(.6), r.s(.6)), [t, t, t], { small: true, cast: sc > .25 }); } }
  leaves(n, o = {}) { // fallen leaves: 3 shapes instanced, individually tinted & weathered
    n = Math.round(n * Q.scatter); const { size = [3, 7], d = [-6, 14], cells = [0, 2, 4, 5, 6], autumn = 0, lift = .06, green = [.8, 1.1] } = o, r = this.r, I = A.M().leaves, geos = cells.map((c, i) => leaf(c, I, 1, { nx: 4, nz: 6, seed: i + 3, cup: r.r(.02, .1), curl: r.r(.03, .14), wave: .03 }).geo()), m = mat('leaf', { alpha: .45, double: 1, hue: 1, inst: 1, uv: [1, 1], rough: [.95, .05], trans: [1.1, 1, .5, .5] }), pal = [[.95, .30], [1.05, .52], [1.1, .72], [.62, .40], [.75, .28], [.5, .34]];
    for (let i = 0; i < n; i++) { const q = r.r(0, this.len), w = this.widthAt(q), lat = r.s(w + d[1]); const p = this.Gd(q, lat), wa = this.waterAt(p.x, p.z); if (wa && p.y < wa.y) { if (!o.float || r() > o.float) continue; p.y = wa.y + .03; } const N = V(0, 1, 0); if (this.world.terrain) this.world.terrain.normal(p.x, p.z, N); const sc = r.r(size[0], size[1]) * (Math.abs(lat) < w ? .6 : 1), qn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), N).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(r.s(.14), r() * 6.3, r.s(.14)))), M = new THREE.Matrix4().compose(p.addScaledVector(N, lift), qn, V(sc, sc, sc)); let c; if (r() < autumn) { const a = pal[r.i(pal.length)], k = r.r(.8, 1.15); c = [1.6 + r() * .4, a[0] * k, a[1] * k]; } else { const k = r.r(green[0], green[1]); c = [k * .95, k, k * .9]; } this.put(geos[i % geos.length], m, M, c, { small: true, cast: true }); }
  }
  plants(name, n, o = {}) { n = Math.round(n * Math.min(1, Q.scatter)); const { s = [10, 20], d = [5, 24], tint = [.85, 1.15] } = o, m = mat('m:' + name, { alpha: .4, double: 1, inst: 1, sway: o.sway ?? .035, uv: [1, 1], rough: [.95, .05], trans: [1, 1.05, .5, .7], dry: 1 }), np = A.pieces(name), r = this.r; this.sample(n, d[0], d[1], p => { const k = r.r(tint[0], tint[1]), sc = r.r(s[0], s[1]); this.put(A.model(name, r.i(np)), m, T(p.x, p.y - sc * .02, p.z, r() * 6.3, sc, r.s(.12), r.s(.12)), [k, k, k], { small: false, cast: true }); }, o); }
  rocks(n, o = {}) { const { set = 'rocks', s = [2.5, 7], d = [.8, 6], sink = .22, moss, color, col = true, climb = false } = o, r = this.r, np = A.pieces(set); this.sample(n, d[0], d[1], p => { const sc = r.r(s[0], s[1]); this.model(set, r.i(np), p, sc, r() * 6.3, { sink, moss, color, col, climb, rx: r.s(.25), rz: r.s(.25) }); }, o); }
  sticks(n, o = {}) { const { set = 'branches', s = [8, 18], d = [1, 12] } = o, r = this.r; this.sample(n, d[0], d[1], p => { const sc = r.r(s[0], s[1]); this.model(set, r.i(A.pieces(set)), p, sc, r() * 6.3, { sink: .02, rest: 1, col: o.col ?? false, rx: r.s(.15), rz: r.s(.1), color: o.color }); }, o); }
  dew(n, o = {}) { n = Math.round(n * Q.scatter); const g = this.dewG ||= blob(1, .86, 1, { u: 10, v: 7 }).geo(), m = mat('chitin', { inst: 1, fade: .22, color: o.color || [.12, .15, .15], rough: [0, .04], nrm: .02, uv: [1, 1], fadeWrite: 0, dry: 1, trans: [1, 1.05, 1, 5] }), r = this.r; for (let i = 0; i < n; i++) { const q = r.r(0, this.len), p = this.Gd(q, (r() < .5 ? -1 : 1) * (this.widthAt(q) * .45 + r.r(0, 6))); const wa = this.waterAt(p.x, p.z); if (wa && p.y < wa.y) continue; const s = r.r(.05, .2) * (r() < .08 ? 1.7 : 1); this.put(g, m, T(p.x, p.y + s * .55, p.z, 0, s), null, { small: true, cast: false }); } }
  motes(o) { const m = motes({ n: 220, box: [44, 26, 44], vel: [.3, .08, .2], size: .09, col: [1.5, 1.35, 1], add: 1, a: .8, cell: 1, ...o }); this.scene.add(m); return m; }
  shafts(n, I = .05, o = {}) { I *= .55; const r = this.r, d = G.uSunDir.value; if (Q.key === 'low') n = Math.ceil(n * .4); for (let i = 0; i < n; i++) { const p = this.Gd(r.r(10, this.len), r.s(12)); this.scene.add(shaft(p, [-d.x, -d.y, -d.z], o.len || 60, r.r(3, 9), I * r.r(.6, 1.3))); } }
  light(p, r, c, fall = .06) { const l = { p: p.clone ? p.clone() : p, r, c: [...c], fall, k: 1 }; this.lights.push(l); return l; }

  /* ---------------- game markers ---------------- */
  nav(s0, s1, nodes) { this.spans.push({ s0, s1, nodes: nodes.map(n => n.isVector3 || typeof n === 'function' ? { p: n } : n) }); }
  finishNav() { this.spans.sort((a, b) => a.s0 - b.s0); const out = []; let s = this.startS + 3; const fill = to => { while (s < to - 1) { out.push({ p: this.Gd(s, 0, .5), s }); s += 5; } }; for (const sp of this.spans) { fill(sp.s0); sp.nodes.forEach((n, i) => out.push({ s: lerp(sp.s0, sp.s1, (i + .5) / sp.nodes.length), ...n })); s = Math.max(s, sp.s1 + 1); } fill(this.endS); this.nodes = out; this.landings = out.filter(n => n.jump); }
  crystal(p) { this.crystals.push({ p, got: false }); }
  crystalRow(s0, s1, n, o = {}) { for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : .5, s = lerp(s0, s1, t), lat = o.lat ? (typeof o.lat === 'function' ? o.lat(t) : o.lat) : 0, p = o.air ? this.P(s, lat, (o.y || 0) + 1 + Math.sin(t * Math.PI) * o.air) : this.Gd(s, lat, 1 + (o.y || 0)); if (o.fy != null) p.y = o.fy + 1 + Math.sin(t * Math.PI) * (o.air || 0); this.crystal(p); } }
  checkpoint(s, lat = 0, p) { this.checkpoints.push({ s, p: p || this.Gd(s, lat), i: this.checkpoints.length, got: false }); }
  setSpawn(s) { this.startS = s; this.spawn = this.Gd(s, 0, 1); this.checkpoints.unshift({ s, p: this.Gd(s, 0), got: true, hidden: true }); }
  setFood(p, o = {}) { this.foodPos = p; this.gateS = o.gate; }
  setMound(s, o = {}) { // ant hill: eroded soil cone with crater entrance, spoil pellets and workers
    const p = o.p || this.Gd(s, 0, -.3), R = o.R || 9, H = o.H || 4.6, r = this.r; this.endS = s - R - 1; const pr = [[R * 1.12, -.8], [R, .02], [R * .8, H * .2], [R * .6, H * .46], [R * .42, H * .74], [R * .30, H * .93], [R * .235, H], [R * .17, H * .97], [R * .125, H * .84], [R * .11, H * .55], [.05, H * .5]];
    const g = lathe(pr, 40, { us: 7, vs: 3, wob: (a, t) => t > .72 ? 1 : 1 + (noise2(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + t * 2) - .5) * .34 + (noise2(Math.cos(a) * 7, Math.sin(a) * 7 + t * 9) - .5) * .1, ao: t => t > .78 ? .12 : 1 }).geo(); this.add(g, mat('soil', { macro: .4, rough: [1, .05], nrm: 1.5, color: o.color }), T(p.x, p.y, p.z), { col: true, top: true });
    const m = mat('m:rocks', { color: o.pellet || [.52, .36, .24], inst: 1 }); for (let i = 0; i < 420 * Q.scatter; i++) { const a = r() * 6.283, t = Math.pow(r(), .7), q = lerp(R * .2, R * 1.25, t), y = this.ringY(pr, q), sc = r.r(.14, .42) * (q < R * .34 ? .8 : 1), k = r.r(.6, 1.15), x = p.x + Math.cos(a) * q, z = p.z + Math.sin(a) * q; const gy = q > R * .97 && this.world.terrain ? this.world.terrain.height(x, z) : p.y + y; this.put(A.model('rocks', r.i(6)), m, T(x, gy - sc * .15, z, a * 3, sc, r.s(1), r.s(1)), [k, k * .95, k * .9], { small: true, cast: true }); }
    this.mound = { p: p.clone(), top: V(p.x, p.y + H * .8, p.z), R, H }; const back = p.clone().addScaledVector(this.dir(s), -R * .55); this.nav(s - R - .5, s, [{ p: V(back.x, p.y + H * .5, back.z), r: 2.4 }, { p: this.mound.top.clone(), r: 1.6, goal: true }]);
  }
  ringY(pr, q) { for (let i = 0; i < 6; i++) if (q <= pr[i][0] && q >= pr[i + 1][0]) return lerp(pr[i + 1][1], pr[i][1], (q - pr[i + 1][0]) / (pr[i][0] - pr[i + 1][0])); return q > pr[0][0] ? -.3 : pr[6][1]; }

  update(dt) {
    this.t += dt; const pp = this.game.player.pos, ps = this.game.playerS ?? 0; this.slipK = 0; for (const q of this.slips) if (ps > q.s0 && ps < q.s1) this.slipK = q.k; for (const e of this.ents) if (!e.range || !e.at || e.at.distanceToSquared(pp) < e.range * e.range) e.update(dt, this.t); for (const w of this.waters) for (const u of w.mesh.material.uniforms.uRip.value) if (u.w > 0) { u.z += dt; u.w -= dt * .55; }
    // nearest point lights win the shader slots
    if (this.def.lamp) { const l = this.lamp ||= this.light(V(), this.def.lamp[3], this.def.lamp, .12), c = this.game.engine.camera.position, dx = c.x - pp.x, dz = c.z - pp.z, k = 1.6 / (Math.hypot(dx, dz) || 1); l.p.set(pp.x + dx * k, pp.y + 2.3, pp.z + dz * k); }
    if (LV.npl) { const c = this.game.engine.camera.position; for (const l of this.lights) l._d = l.p.distanceToSquared(pp) - l.r * 20; this.lights.sort((a, b) => a._d - b._d); for (let i = 0; i < LV.npl; i++) { const l = this.lights[i], p = G.uPlP.value[i], q = G.uPlC.value[i]; if (l) { p.set(l.p.x, l.p.y, l.p.z, l.r); q.set(l.c[0] * l.k, l.c[1] * l.k, l.c[2] * l.k, l.fall); } else p.set(0, -999, 0, 1); } }
  }
  dispose() { this.game.engine.dynList = null; this.scene.remove(this.game.engine.sky); this.scene.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.skeleton) o.skeleton.dispose(); }); this.scene.clear(); }
}
const tick = () => new Promise(r => setTimeout(r));
