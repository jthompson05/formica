import * as THREE from 'three';
import { G, Q } from './globals.js';
import * as S from './shaders.js';
import { fxTex } from './materials.js';
import { rng, lerp } from '../world/geo.js';

export const CELL = { soft: 0, bokeh: 1, smoke: 2, flame: 5, spark: 9, drop: 10, ring: 11, dust: 12, star: 13, petal: 14, leaf: 15 };

class Pool { // fixed-size particle pool: two draw calls in total for every effect in the game
  constructor(n, add) {
    this.n = n; this.i = 0; this.live = 0; const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.P = new Float32Array(n * 4); this.Qd = new Float32Array(n * 4); this.K = new Float32Array(n * 4); for (const [k, a] of [['aP', this.P], ['aQ', this.Qd], ['aK', this.K]]) { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); }
    this.d = Array.from({ length: n }, () => ({ life: 0 })); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: S.PARTICLE_VERT, fragmentShader: S.PARTICLE_FRAG, uniforms: { tFx: { value: fxTex() } }, defines: add ? { ADD: 1 } : {}, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, premultipliedAlpha: false })); if (add) { this.mesh.material.blending = THREE.CustomBlending; this.mesh.material.blendSrc = THREE.OneFactor; this.mesh.material.blendDst = THREE.OneFactor; }
    this.mesh.frustumCulled = false; this.mesh.renderOrder = add ? 62 : 61; this.mesh.layers.set(4);
  }
  emit(o) { const p = this.d[this.i]; this.i = (this.i + 1) % this.n; p.x = o.x; p.y = o.y; p.z = o.z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.g = o.g || 0; p.dr = o.drag || 0; p.life = p.max = o.life || 1; p.s0 = o.s0 ?? .3; p.s1 = o.s1 ?? p.s0; p.r = o.rot ?? Math.random() * 6.28; p.vr = o.vr || 0; p.cell = o.cell || 0; p.st = o.st || 1; const c = o.c || [1, 1, 1]; p.cr = c[0]; p.cg = c[1]; p.cb = c[2]; p.a = o.a ?? 1; p.fi = o.fin ?? .1; p.floor = o.floor ?? -1e9; return p; }
  update(dt) {
    let k = 0; const { P, Qd, K } = this;
    for (const p of this.d) { if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) continue; p.vy -= p.g * dt; const f = 1 - Math.min(1, p.dr * dt); p.vx *= f; p.vy *= f; p.vz *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < p.floor) { p.y = p.floor; p.vy *= -.35; p.vx *= .6; p.vz *= .6; } p.r += p.vr * dt; const t = 1 - p.life / p.max, a = p.a * Math.min(1, t / p.fi) * Math.min(1, (1 - t) * 2.2), i = k * 4; P[i] = p.x; P[i + 1] = p.y; P[i + 2] = p.z; P[i + 3] = lerp(p.s0, p.s1, t); Qd[i] = p.r; Qd[i + 1] = p.cell; Qd[i + 2] = p.st; K[i] = p.cr; K[i + 1] = p.cg; K[i + 2] = p.cb; K[i + 3] = a; k++; }
    this.g.instanceCount = k; this.mesh.visible = k > 0; if (k) for (const n of ['aP', 'aQ', 'aK']) { const b = this.g.attributes[n]; b.clearUpdateRanges(); b.addUpdateRange(0, k * 4); b.needsUpdate = true; }
  }
}
const R = Math.random, s = a => (R() - .5) * 2 * a;
export class FX {
  constructor(scene) { const n = Q.key === 'low' ? 260 : Q.key === 'medium' ? 520 : 900; this.A = new Pool(n, false); this.L = new Pool(n, true); scene.add(this.A.mesh, this.L.mesh); this.k = Q.key === 'low' ? .5 : 1; this.lit = [.5, .47, .42]; }
  setLight() { const c = G.uSunCol.value, a = G.uSH.value[0]; this.lit = [c.r * .22 + a.x * .7, c.g * .22 + a.y * .7, c.b * .22 + a.z * .7]; }
  tint(c, k = 1) { return [c[0] * this.lit[0] * k, c[1] * this.lit[1] * k, c[2] * this.lit[2] * k]; }
  cnt(n) { return Math.max(1, Math.round(n * this.k)); }
  dust(p, n = 6, col = [.62, .5, .36], sc = 1) { const c = this.tint(col, 1.3); for (let i = this.cnt(n); i--;) this.A.emit({ x: p.x + s(.25) * sc, y: p.y + R() * .15, z: p.z + s(.25) * sc, vx: s(1.4) * sc, vy: R() * 1.2 * sc, vz: s(1.4) * sc, drag: 2.6, g: -.3, life: .5 + R() * .5, s0: .25 * sc, s1: 1.1 * sc, cell: 2 + (R() * 3 | 0), c, a: .38, vr: s(1) }); }
  chips(p, n = 8, col = [.4, .28, .17], v = 4, floor = -1e9) { const c = this.tint(col, 1.4); for (let i = this.cnt(n); i--;) this.A.emit({ x: p.x + s(.3), y: p.y + .1, z: p.z + s(.3), vx: s(v), vy: 2 + R() * v, vz: s(v), g: 18, life: .6 + R() * .6, s0: .06 + R() * .1, s1: .03, cell: R() < .5 ? 15 : 14, c, a: 1, vr: s(12), fin: .02, floor }); }
  splash(p, n = 16, k = 1, col = [.75, .85, .9]) { // a crown of fine stretched droplets, thrown out low and wide with a few going high, and a breath of mist
    const c = this.tint(col, 1.5); for (let i = this.cnt(n * 1.8); i--;) { const a = R() * 6.28, q = R(), v = (.8 + q * 3.2) * k, h = (1.6 + (1 - q) * (2 + R() * 4)) * k; this.A.emit({ x: p.x + Math.cos(a) * .45 * k, y: p.y + .08, z: p.z + Math.sin(a) * .45 * k, vx: Math.cos(a) * v, vy: h, vz: Math.sin(a) * v, g: 17, life: .3 + R() * .4, s0: (.03 + R() * R() * .075) * k, s1: .015, cell: 0, st: 2.4, rot: s(.35), c, a: .85, fin: .02 }); }
    for (let i = 0; i < 3; i++) this.A.emit({ x: p.x + s(.4) * k, y: p.y + .4 * k, z: p.z + s(.4) * k, vx: s(.8), vy: .9, vz: s(.8), drag: 2, life: .42, s0: .5 * k, s1: 1.3 * k, cell: 2 + i, c, a: .11 }); }
  patter(x, y, z) { const c = this.tint([.8, .9, .95], 1.5); for (let i = 0; i < 3; i++) this.A.emit({ x, y, z, vx: s(.7), vy: 1.2 + R() * 1.4, vz: s(.7), g: 15, life: .16 + R() * .12, s0: .035, s1: .015, cell: 0, st: 1.8, rot: s(.4), c, a: .8, fin: .02 }); }
  sparks(p, n = 14, col = [8, 4.5, 1.4], v = 7, up = 1) { for (let i = this.cnt(n); i--;) { const vx = s(v), vz = s(v); this.L.emit({ x: p.x, y: p.y, z: p.z, vx, vy: R() * v * up, vz, g: 14, drag: .6, life: .3 + R() * .5, s0: .1, s1: .02, cell: 0, c: col, fin: .01 }); } }
  sparkle(p, n = 10, col = [3, 2.5, 1.2], r = .6, v = 2) { for (let i = this.cnt(n); i--;) this.L.emit({ x: p.x + s(r), y: p.y + s(r), z: p.z + s(r), vx: s(v), vy: s(v) + 1, vz: s(v), drag: 1.5, life: .5 + R() * .7, s0: .35, s1: 0, cell: 13, c: col, vr: s(3) }); }
  ring(p, r = 3, col = [1.2, 1.1, .8], life = .6) { /* camera-facing shock ring */ this.L.emit({ x: p.x, y: p.y, z: p.z, life, s0: .4, s1: r * 2, cell: 11, c: col, a: .7, rot: 0 }); }
  flame(p, vy = 5, size = 1.4, col = [7, 2.6, .55], spread = .2, life = .45) { this.L.emit({ x: p.x + s(spread), y: p.y, z: p.z + s(spread), vx: s(.4), vy: vy * (.8 + R() * .4), vz: s(.4), life: life * (.8 + R() * .5), s0: size * .55, s1: size, cell: 5 + (R() * 4 | 0), c: col, a: .55, rot: s(.25), st: 1.5, fin: .15 }); }
  smoke(p, vy = 2, size = 1.5, col = [.3, .3, .32], a = .3, life = 1.6, vx = 0, vz = 0) { this.A.emit({ x: p.x + s(.2), y: p.y, z: p.z + s(.2), vx: vx + s(.4), vy, vz: vz + s(.4), drag: .5, life: life * (.8 + R() * .4), s0: size * .4, s1: size * 1.6, cell: 2 + (R() * 3 | 0), c: this.tint(col, 1.3), a, vr: s(.8), fin: .25 }); }
  steam(p, dir, size = 1.6, v = 9) { this.A.emit({ x: p.x + s(.12), y: p.y + s(.12), z: p.z + s(.12), vx: dir.x * v + s(.8), vy: dir.y * v + s(.8), vz: dir.z * v + s(.8), drag: .8, life: .55 + R() * .35, s0: size * .25, s1: size * 1.5, cell: 2 + (R() * 3 | 0), c: this.tint([.95, .95, 1], 1.5), a: .34, vr: s(2), fin: .1 }); }
  update(dt) { this.A.update(dt); this.L.update(dt); }
}
export function motes(o) { // {n, box, vel, size, wobble, stretch, cell, col, a, add}
  const n = Math.max(20, Math.round(o.n * Q.motes)), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const r = rng(o.seed || 4), a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: S.MOTE_VERT, fragmentShader: S.MOTE_FRAG, uniforms: { tFx: { value: fxTex() }, uTime: G.uTime, uSunDir: G.uSunDir, uBox: { value: new THREE.Vector3(...o.box) }, uVel: { value: new THREE.Vector3(...o.vel) }, uM: { value: new THREE.Vector4(o.size, o.wobble ?? .3, o.stretch ?? 1, o.cell ?? 0) }, uCol: { value: new THREE.Vector3(...o.col) }, uMA: { value: o.a ?? 1 } }, defines: o.add ? { ADD: 1 } : {}, transparent: true, depthWrite: false, blending: o.add ? THREE.CustomBlending : THREE.NormalBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  if (!o.add) { m.material.blending = THREE.NormalBlending; } m.frustumCulled = false; m.renderOrder = 60; m.layers.set(4); return m;
}
export function shaft(p, dir, len, w, I) { // volumetric-looking light shaft: crossed additive sheets
  const g = new THREE.BufferGeometry(), P = [], U = [], X = []; const d = new THREE.Vector3(...dir).normalize(), a = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize(), b = new THREE.Vector3().crossVectors(d, a).normalize(); [a, b].forEach((q, i) => { const k = P.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const c = p.clone().addScaledVector(d, -len * v).addScaledVector(q, (u - .5) * w * (1 + (1 - v) * .5)); P.push(c.x, c.y, c.z); U.push(u, v); } X.push(k, k + 1, k + 2, k, k + 2, k + 3); });
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(X); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: S.SHAFT_VERT, fragmentShader: S.SHAFT_FRAG, uniforms: { uTime: G.uTime, uSunCol: G.uSunCol, uI: { value: I }, uNoise: G.uNoise }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })); m.renderOrder = 58; m.layers.set(4); return m;
}
