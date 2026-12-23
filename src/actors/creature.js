import * as THREE from 'three';
import { GB, blob, tube, rng, lerp, clamp, smooth } from '../world/geo.js';
const TAU = Math.PI * 2;
import { mat, cast } from '../gfx/materials.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/* =============================================================== modelling helpers */
// loft along Z: sections [z, y, rx, ry] smoothly interpolated. Either direction works, the skin always faces outward.
function loft(sec, o = {}) {
  const { seg = 16, sub = 4, gb = new GB(), col = [.5, .5, .5], shape = null, us = 3, vs = 2, ao = 1 } = o, base = gb.count, W = seg + 1, R = [];
  const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < sec.length - 1; i++) for (let k = 0; k < sub; k++) { const t = k / sub, q = [sec[Math.max(0, i - 1)], sec[i], sec[i + 1], sec[Math.min(sec.length - 1, i + 2)]]; R.push([0, 1, 2, 3].map(j => { const v = cr(q[0][j], q[1][j], q[2][j], q[3][j], t); return j > 1 ? Math.max(.001, v) : v; })); } R.push(sec[sec.length - 1].slice(0, 4));
  R.forEach(([z, y, rx, ry], j) => { for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2; let c = Math.sin(a), s = -Math.cos(a); if (shape) [c, s] = shape(c, s, j / (R.length - 1), z); gb.v(c * rx, y + s * ry, z, c, s, 0, k / seg * us, j / (R.length - 1) * vs, ...col, ao ? .55 + .45 * clamp(s * .5 + .8) : 1); } });
  const fwd = R[R.length - 1][0] > R[0][0];
  for (let j = 0; j < R.length - 1; j++) for (let k = 0; k < seg; k++) { const a = base + j * W + k; fwd ? gb.quad(a, a + 1, a + W + 1, a + W) : gb.quad(a, a + W, a + W + 1, a + 1); }
  gb.normals(base); const s0 = [], s1 = []; R.forEach((_, j) => { s0.push(base + j * W); s1.push(base + j * W + seg); }); gb.weld(s0, s1); return gb;
}
// limb segment along +Y from 0..len with radius profile [[t, r],...]
function limb(len, prof, seg, col, bend = 0, a1 = 1) {
  const gb = new GB(), W = seg + 1; prof.forEach(([t, r]) => { for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, x = Math.cos(a), z = -Math.sin(a); gb.v(x * r, t * len, z * r + Math.sin(t * Math.PI) * bend, x, 0, z, k / seg * 1.5, t * len * 2, ...col, a1); } });
  for (let j = 0; j < prof.length - 1; j++) for (let k = 0; k < seg; k++) { const a = j * W + k; gb.quad(a, a + 1, a + W + 1, a + W); } gb.normals(); const s0 = [], s1 = []; prof.forEach((_, j) => { s0.push(j * W); s1.push(j * W + seg); }); gb.weld(s0, s1); return gb;
}
function hairs(src, n, len, col, r, o = {}) { // fine tapered bristles that lie back along the body
  const gb = new GB(), nv = src.count, wd = o.w ?? .0042, bk = o.back ?? .9; for (let i = 0; i < n; i++) { const q = r.i(nv) * 3, x = src.p[q], y = src.p[q + 1], z = src.p[q + 2]; if (o.minY != null && src.n[q + 1] < o.minY) continue; const d = V(src.n[q] + r.s(.25), src.n[q + 1] + r.s(.25), src.n[q + 2] - bk + r.s(.25)).normalize(), l = len * r.r(.6, 1.25), s = V().crossVectors(d, V(r.s(1), r.s(1), r.s(1))).normalize().multiplyScalar(wd); const a = gb.v(x + s.x, y + s.y, z + s.z, src.n[q], src.n[q + 1], src.n[q + 2], 0, 0, ...col), b = gb.v(x - s.x, y - s.y, z - s.z, src.n[q], src.n[q + 1], src.n[q + 2], 0, 0, ...col), c = gb.v(x + d.x * l, y + d.y * l, z + d.z * l, src.n[q], src.n[q + 1], src.n[q + 2], 0, 0, ...col); gb.tri(a, b, c); gb.tri(b, a, c); } return gb;
}
// recolour: fn(x, y, z, nx, ny, nz) -> [r, g, b, a?] | null
function paint(g, fn) { for (let i = 0; i < g.count; i++) { const c = fn(g.p[i * 3], g.p[i * 3 + 1], g.p[i * 3 + 2], g.n[i * 3], g.n[i * 3 + 1], g.n[i * 3 + 2]); if (!c) continue; for (let k = 0; k < c.length; k++) g.c[i * 4 + k] = c[k]; } return g; }
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const TM = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), Array.isArray(s) ? V(...s) : V(s, s, s));
const ball = (r, c, u = 10, v = 7) => blob(r, r, r, { u, v }).tint(...c, 1);
const spike = (len, r, c, seg = 6, bend = 0) => limb(len, [[0, r], [.45, r * .62], [.85, r * .22], [1, r * .03]], seg, c, bend);
class Rig { // accumulates parts bound rigidly to bones
  constructor() { this.gb = new GB(); this.b = []; this.nb = 0; this.offs = []; }
  bone(off = [0, 0, 0]) { this.offs.push(off); return this.nb++; }
  part(g, bone, M) { this.gb.add(g, M); while (this.b.length < this.gb.count) this.b.push(bone); return this; }
  build() { const g = this.gb.geo(), n = this.b.length, I = new Uint8Array(n * 4), W = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { I[i * 4] = this.b[i]; W[i * 4] = 255; } g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4, true)); g.userData.shared = true; return g; }
}
// one jointed insect leg: swollen thigh, slender shin, beaded foot with claws, and round joints that close every gap
function leg(R, hip, L, q, c0, c1, o = {}) {
  const b = [R.bone(), R.bone(), R.bone()], fa = o.fa || 8, w = (g, len, a, z) => paint(g, (x, y) => { const t = clamp(y / len); return mix3(a, z, smooth(.45, 1, t) + smooth(.12, 0, t) * .6); });
  R.part(blob(q * 1.25, q * 1.55, q * 1.3, { u: fa + 2, v: 7 }).tint(...c0, .8), 0, TM(hip[0] * .92, hip[1] + q * .2, hip[2], 0, 0, Math.sign(hip[0]) * .5)); // coxa sits in the body
  R.part(w(limb(L[0], [[-.05, q * .5], [.0, q * .82], [.08, q], [.32, q * (o.thigh ?? 1.22)], [.62, q * .95], [.9, q * .66], [1, q * .62]], fa, c0), L[0], c0, c1), b[0]); R.part(blob(q * .72, q * .72, q * .72, { u: fa, v: 6 }).tint(...c1, 1), b[0], TM(0, L[0], 0));
  R.part(w(limb(L[1], [[0, q * .5], [.06, q * .64], [.3, q * .68], [.72, q * .52], [1, q * .38]], fa, c0), L[1], c0, c1), b[1]); R.part(blob(q * .44, q * .44, q * .44, { u: 6, v: 5 }).tint(...c1, 1), b[1], TM(0, L[1], 0));
  const ts = []; for (let k = 0; k < 4; k++) ts.push([k / 4, q * .26], [k / 4 + .17, q * (.36 - k * .03)]); ts.push([1, q * .15]); R.part(limb(L[2], ts, Math.max(5, fa - 3), c1), b[2]); for (const s of [-1, 1]) R.part(limb(q * 1.2, [[0, q * .15], [1, q * .02]], 3, [.12, .07, .05]), b[2], TM(0, L[2] * .985, 0, 0, 0, s * .9));
  if (o.spines) for (let k = 0; k < o.spines; k++) for (const s of [-1, 1]) R.part(spike(q * 2.3, q * .22, c1, 4), b[1], TM(s * q * .4, L[1] * (.18 + k / o.spines * .74), 0, 0, 0, -s * 1.0));
  if (o.hair) R.part(hairs(limb(L[1], [[0, q * .62], [.5, q * .6], [1, q * .4]], 6, c0), o.hair, q * 1.5, o.hairC || [.95, .8, .5], o.r, { back: 0, w: .0032 }), b[1]);
  return { hip, L, b };
}
const legSet = (R, D, L, q, c0, c1, o) => { const out = []; D.forEach(([hz, hx, hy, rx, rz, k = 1], i) => { for (const s of [-1, 1]) out.push({ ...leg(R, [s * hx, hy, hz], L.map(v => v * k), q, c0, c1, o), rest: [s * rx, 0, rz], g: (i + (s > 0 ? 1 : 0)) % 2, lag: (o.lag || 0) * i, s }); }); return out; };

/* =============================================================== species */
const specs = {};
function antSpec(hi) {
  const R = new Rig(), r = rng(7), S = hi ? 30 : 14, sub = hi ? 5 : 3, rb = [.64, .27, .12], rd = [.42, .15, .07], dk = [.16, .09, .075], lg = [.66, .31, .15], ld = [.36, .15, .08], gold = [1, .84, .55];
  const body = R.bone(), head = R.bone([0, .075, .46]), gas = R.bone([0, .03, -.40]);
  // mesosoma: domed pronotum, mesonotum and propodeum with real sutures between them
  const back = (x, y, z, nx, ny) => { const g = Math.max(smooth(.035, 0, Math.abs(z - .075)), smooth(.04, 0, Math.abs(z + .13))), c = mix3(rb, rd, clamp(ny * .7 + .1)); return [...mix3(c, dk, g * .75), 1 - g * .5 - .35 * clamp(-ny)]; };
  const th = paint(loft([[.48, .05, .03, .035], [.45, .055, .075, .08], [.40, .07, .13, .125], [.31, .10, .178, .165], [.21, .11, .190, .180], [.12, .095, .165, .158], [.075, .078, .138, .134], [.03, .085, .150, .150], [-.06, .07, .138, .142], [-.125, .042, .104, .106], [-.18, .05, .122, .126], [-.25, .032, .116, .120], [-.31, -.01, .08, .08], [-.345, -.035, .035, .035]], { seg: S, sub, col: rb }), back); R.part(th, body);
  // waist: a single upright scale
  R.part(paint(loft([[-.29, -.03, .036, .036], [-.33, -.022, .048, .052], [-.365, .05, .058, .125], [-.395, .04, .055, .112], [-.43, -.02, .046, .052], [-.47, -.015, .038, .04]], { seg: 14, sub: 3, col: rb }), (x, y) => mix3(rd, rb, clamp(y * 5 + .3))), body);
  // head: broad and heart-shaped with a notched crown
  const hd = paint(loft([[-.075, .0, .035, .035], [-.05, .02, .150, .108], [.015, .034, .222, .165], [.11, .032, .240, .176], [.215, .016, .208, .154], [.31, -.010, .158, .116], [.385, -.032, .104, .070], [.42, -.040, .038, .024]], { seg: S + 4, sub, col: rb, shape: (c, s) => [c, s * (1 - .13 * c * c)] }), (x, y, z, nx, ny) => [...mix3(mix3([.60, .23, .10], rd, clamp(ny * .8)), dk, smooth(.05, .0, Math.abs(x)) * smooth(.1, .3, z) * .35), 1 - .3 * clamp(-ny)]); R.part(hd, head);
  R.part(loft([[.36, -.045, .092, .040], [.42, -.055, .086, .030], [.455, -.062, .04, .013]], { seg: 12, sub: 2, col: [.44, .17, .08] }), head);
  for (const s of [-1, 1]) { // big glossy compound eyes in a dark socket
    R.part(blob(.062, .092, .104, { u: hi ? 18 : 10, v: hi ? 12 : 7, us: 3, vs: 3 }).tint(.035, .03, .035, 1), head, TM(s * .206, .072, .125, 0, s * .22, 0)); R.part(blob(.052, .106, .118, { u: 12, v: 8 }).tint(...rd, 1), head, TM(s * .196, .07, .123, 0, s * .22, 0)); R.part(blob(.024, .018, .024, { u: 8, v: 5 }).tint(...rd, 1), head, TM(s * .070, .080, .325)); }
  for (const p of [[0, .196, .06], [-.036, .192, .015], [.036, .192, .015]]) R.part(blob(.012, .009, .012, { u: 6, v: 4 }).tint(.10, .06, .05, 1), head, TM(...p));
  // gaster: polished overlapping plates with amber hems
  const lips = [-.255, -.50, -.715], g0 = [[-.0, .035], [-.05, .105], [-.13, .195], [-.21, .250], [-.25, .268], [-.262, .256], [-.36, .286], [-.49, .290], [-.505, .276], [-.61, .258], [-.705, .216], [-.72, .200], [-.80, .142], [-.88, .062], [-.915, .008]], sec = g0.map(([z, q]) => [z, .0 - (q - .1) * .02, q, q * .95]);
  const ga = paint(loft(sec, { seg: S + 6, sub: hi ? 3 : 2, col: dk, us: 4, vs: 4 }), (x, y, z, nx, ny) => { const e = lips.reduce((a, q) => Math.max(a, smooth(.032, .004, Math.abs(z - q - .012))), 0), under = clamp(-ny * 1.2), base = mix3([.23, .10, .065], [.085, .06, .062], smooth(-.02, -.34, z)); return [...mix3(mix3(base, [.30, .14, .08], under * .6), [.78, .44, .18], e * .85), 1 - .35 * under]; }); R.part(ga, gas); R.part(spike(.07, .018, dk, 6), gas, TM(0, -.012, -.90, -Math.PI / 2));
  if (hi) { R.part(hairs(ga, 420, .055, gold, r, { back: 1.3 }), gas); R.part(hairs(th, 160, .045, gold, r, { minY: -.1 }), body); R.part(hairs(hd, 130, .038, gold, r, { minY: -.1, back: .4 }), head); }
  // elbowed antennae with a soft club
  const ant = []; for (const s of [-1, 1]) { const a = R.bone([s * .070, .088, .335]), b = R.bone(); R.part(paint(limb(.36, [[0, .021], [.08, .016], [.5, .0145], [.92, .020], [1, .017]], 7, lg), (x, y) => mix3(lg, ld, smooth(.2, .36, y))), a); R.part(ball(.021, ld, 7, 5), a, TM(0, .36, 0)); const f = []; for (let i = 0; i < 11; i++) { const t = i / 11, q = .0145 + .0085 * t * t; f.push([t, q * .74], [t + .035, q], [t + .072, q]); } f.push([1, .004]); R.part(paint(limb(.5, f, 7, lg), (x, y) => mix3(lg, ld, smooth(.1, .5, y))), b); ant.push([a, b, s]); }
  // mandibles: toothed, curved blades
  const man = []; for (const s of [-1, 1]) { const m = R.bone([s * .080, -.052, .405]); R.part(tube([V(0, 0, 0), V(s * .062, .004, .065), V(s * .072, 0, .13), V(s * .035, -.004, .19), V(-s * .012, -.006, .215)], t => .034 * (1 - t * .62), { seg: 9, rings: hi ? 14 : 8, cap: false, us: 1, vs: 1 }).tint(.40, .15, .07, 1), m); for (let t = 0; t < 4; t++) R.part(spike(.034, .009, [.16, .07, .04], 4), m, TM(s * (.052 - t * .016), 0, .135 + t * .022, 0, 0, s * 1.45)); man.push([m, s]); }
  const legs = legSet(R, [[.25, .11, .0, .60, .60], [.07, .115, -.015, .66, .04, 1.08], [-.10, .105, -.01, .56, -.68, 1.22]], [.31, .37, .33], .036, lg, ld, { fa: hi ? 10 : 6, hair: hi ? 22 : 0, r });
  return { R, body, head, gas, ant, antL: [.36, .5], man, legs, h: .36, stride: .95, lift: .16, radius: 1.3 };
}
function spiderSpec(hi) {
  const R = new Rig(), r = rng(9), S = hi ? 22 : 12, br = [.40, .27, .17], dk = [.16, .11, .08], tan = [.78, .62, .42];
  const body = R.bone(), abd = R.bone([0, .10, -.32]);
  const ce = paint(loft([[.50, .0, .06, .05], [.44, .03, .16, .13], [.28, .06, .22, .19], [.05, .04, .30, .19], [-.15, .02, .27, .15], [-.30, .02, .10, .08], [-.34, .03, .05, .04]], { seg: S, sub: 4, col: br }), x => { const a = Math.abs(x), k = smooth(.05, .02, a) + smooth(.17, .2, a) * .6; return mix3(br, tan, clamp(k)); }); R.part(ce, body);
  const ab = paint(loft([[.02, .0, .05, .05], [-.05, .06, .20, .18], [-.25, .14, .38, .34], [-.50, .16, .46, .42], [-.78, .10, .38, .35], [-1.0, .0, .20, .19], [-1.10, -.05, .06, .05]], { seg: S + 6, sub: 4, col: dk, us: 3, vs: 3 }), (x, y, z) => { if (y < .1) return null; const k = clamp(Math.sin(z * 24 + Math.abs(x) * 9) * 2 - .6) * smooth(.34, .2, Math.abs(x)) * .75 + smooth(.045, .02, Math.abs(x)) * .5; return mix3(dk, tan, clamp(k)); }); R.part(ab, abd);
  R.part(hairs(ab, hi ? 800 : 200, .10, [.62, .5, .36], r, { w: .0055 }), abd); R.part(hairs(ce, hi ? 300 : 80, .07, tan, r, { w: .005 }), body);
  for (const [x, y, z, q] of [[.05, .12, .47, .034], [.13, .125, .44, .024], [.06, .19, .42, .026], [.15, .185, .37, .022]]) for (const s of [-1, 1]) R.part(ball(q, [.03, .03, .035], 10, 7), body, TM(s * x, y, z));
  const man = []; for (const s of [-1, 1]) { const m = R.bone([s * .07, -.02, .46]); R.part(blob(.062, .12, .066, { u: 10, v: 8 }).tint(.25, .14, .09, 1), m, TM(0, -.08, .02)); R.part(limb(.15, [[0, .026], [.6, .014], [1, .002]], 6, [.07, .04, .035], .03), m, TM(0, -.17, .04, Math.PI)); man.push([m, s]); }
  const legs = legSet(R, [[.30, .17, 0, .95, 1.15], [.14, .19, 0, 1.35, .45, 1.04], [-.02, .19, 0, 1.30, -.45, 1.02], [-.15, .17, 0, 1.0, -1.35, 1.06]], [.78, .82, .62], .052, br, dk, { fa: hi ? 9 : 6, thigh: 1.12, hair: hi ? 40 : 0, hairC: tan, r, lag: .06 });
  return { R, body, head: null, gas: abd, ant: [], man, legs, h: .62, stride: 1.5, lift: .34, radius: 2.4 };
}
function beetleBody(R, body, head, hi, sh, sh2, bk) {
  const S = hi ? 26 : 14; const el = paint(loft([[.32, .06, .20, .12], [.24, .10, .42, .30], [.0, .12, .52, .42], [-.35, .10, .50, .41], [-.65, .04, .34, .29], [-.80, -.02, .14, .12], [-.84, -.03, .02, .02]], { seg: S + 10, sub: 4, col: sh, us: 5, vs: 4, shape: (c, s) => s < -.1 ? [c, s * .45] : [c, s - Math.max(0, 1 - Math.abs(c) * 14) * .06] }), (x, y, z, nx, ny) => { const a = Math.abs(x); if (a < .012 || ny < -.25) return [...bk, .7]; const st = .5 + .5 * Math.sin(a * 74), rim = smooth(.06, .0, y); return [...mix3(sh.map(v => v * (.74 + .26 * st)), bk, rim * .6), 1]; }); R.part(el, body);
  R.part(paint(loft([[.60, .03, .16, .10], [.54, .06, .30, .20], [.42, .08, .37, .27], [.30, .08, .36, .26], [.26, .07, .28, .18]], { seg: S, sub: 4, col: sh2 }), (x, y, z, nx, ny) => ny < -.2 ? [...bk, .7] : mix3(sh2, bk, smooth(.33, .25, z) * .8)), body);
  R.part(loft([[.0, .02, .10, .08], [.06, .02, .18, .13], [.18, .0, .16, .11], [.26, -.02, .08, .05], [.28, -.02, .02, .02]], { seg: 16, sub: 3, col: bk }), head); for (const s of [-1, 1]) R.part(blob(.05, .055, .058, { u: 12, v: 8 }).tint(.03, .03, .035, 1), head, TM(s * .16, .06, .12));
}
function beetleSpec(hi) {
  const R = new Rig(), bk = [.14, .13, .12], body = R.bone(), head = R.bone([0, -.02, .58]); beetleBody(R, body, head, hi, [.34, .62, .30], [.30, .52, .27], bk); R.part(limb(.34, [[0, .05], [.4, .034], [.85, .02], [1, .004]], 8, bk, .06), head, TM(0, .07, .17, .75));
  const ant = []; for (const s of [-1, 1]) { const a = R.bone([s * .09, .05, .19]), b = R.bone(); R.part(limb(.18, [[0, .015], [1, .012]], 6, bk), a); R.part(limb(.2, [[0, .012], [.6, .014], [.75, .034], [.95, .034], [1, .005]], 7, bk), b); ant.push([a, b, s]); }
  const legs = legSet(R, [[.30, .27, -.04, .70, .62], [.05, .30, -.05, .82, .0], [-.22, .27, -.05, .72, -.68]], [.40, .42, .30], .045, bk, [.09, .085, .08], { fa: hi ? 9 : 6, spines: hi ? 3 : 0 });
  return { R, body, head, gas: null, ant, antL: [.18, .2], man: [], legs, h: .36, stride: .8, lift: .14, radius: 1.3 };
}
function striderSpec(hi) {
  const R = new Rig(), c = [.36, .30, .24], d = [.22, .18, .15], body = R.bone(), head = R.bone([0, .02, .62]); R.part(paint(loft([[.62, .0, .05, .05], [.4, .02, .10, .09], [.1, .02, .13, .11], [-.4, .0, .10, .08], [-.75, .0, .03, .03]], { seg: 14, sub: 4, col: c }), (x, y, z, nx, ny) => ny < -.3 ? [.72, .70, .64] : null), body); R.part(blob(.075, .07, .1, { u: 12, v: 8 }).tint(...c, 1), head, TM(0, 0, .04)); for (const s of [-1, 1]) R.part(ball(.05, [.08, .05, .05]), head, TM(s * .075, .02, .07));
  const legs = [...legSet(R, [[.35, .08, 0, .35, .85]], [.32, .34, .26], .022, c, d, { fa: 6 }), ...legSet(R, [[.05, .09, 0, 1.7, .55], [-.1, .09, 0, 1.5, -1.15]], [.85, 1.0, .5], .024, c, d, { fa: 6 })]; legs.forEach((l, i) => l.g = (i >> 1) % 2);
  return { R, body, head, gas: null, ant: [], man: [], legs, h: .32, stride: 2.4, lift: .05, radius: 2.2 };
}
function waspSpec(hi) {
  const R = new Rig(), r = rng(3), y = [.98, .72, .12], k = [.09, .08, .08], body = R.bone(), head = R.bone([0, .0, .42]), gas = R.bone([0, .0, -.28]); const th = paint(loft([[.36, 0, .06, .06], [.25, .02, .19, .2], [0, .03, .22, .23], [-.22, .01, .10, .1], [-.32, 0, .03, .03]], { seg: hi ? 22 : 14, sub: 4, col: k }), (x, yy, z, nx, ny) => Math.abs(z - .2) < .03 && ny > 0 ? y : null); R.part(th, body); R.part(hairs(th, hi ? 220 : 60, .06, [.95, .8, .4], r, { back: .2 }), body);
  R.part(paint(loft([[.02, 0, .03, .03], [-.08, .0, .13, .13], [-.30, -.02, .23, .22], [-.60, -.06, .19, .18], [-.88, -.12, .06, .06], [-.98, -.14, .012, .012]], { seg: hi ? 22 : 14, sub: 6, col: y }), (x, yy, z) => Math.sin(z * 30 + Math.abs(x) * 3) > .05 ? k : null), gas); R.part(limb(.2, [[0, .018], [1, .001]], 6, k), gas, TM(0, -.14, -.94, -Math.PI / 2 - .3));
  R.part(blob(.17, .16, .11, { u: 16, v: 11 }).tint(...y, 1), head, TM(0, 0, .05)); for (const s of [-1, 1]) R.part(blob(.065, .115, .075, { u: 12, v: 9 }).tint(.10, .035, .03, 1), head, TM(s * .13, .03, .07));
  const ant = [], man = []; for (const s of [-1, 1]) { const a = R.bone([s * .05, .10, .13]), b = R.bone(); R.part(limb(.16, [[0, .015], [1, .013]], 6, k), a); R.part(limb(.24, [[0, .013], [.8, .015], [1, .004]], 6, k), b); ant.push([a, b, s]); const m = R.bone([s * .05, -.10, .13]); R.part(tube([V(), V(s * .05, -.02, .06), V(-s * .01, -.03, .12)], t => .022 * (1 - t * .8), { seg: 6, rings: 6, cap: false }).tint(...k, 1), m); man.push([m, s]); }
  const legs = legSet(R, [[.16, .1, -.12, .30, .28], [.02, .11, -.12, .34, -.05], [-.1, .1, -.12, .30, -.45]], [.24, .26, .22], .022, y, k, { fa: 6 }); legs.forEach(l => { l.g = 0; l.rest[1] = -.05; });
  return { R, body, head, gas, ant, antL: [.16, .24], man, legs, h: .5, stride: 1, lift: 0, radius: 1.4 };
}

/* =============================================================== bosses. Vertex alpha 0 marks parts that glow (emissive mode 2). */
const GLOW = c => [...c, 0];
function widowSpec() { // The Matriarch: lacquer-black orb weaver with burning sigils
  const R = new Rig(), r = rng(21), k = [.16, .14, .17], hot = [.9, .1, .06], body = R.bone(), abd = R.bone([0, .16, -.36]);
  R.part(paint(loft([[.56, .02, .07, .06], [.50, .05, .19, .15], [.34, .09, .26, .23], [.08, .06, .33, .22], [-.15, .03, .29, .17], [-.32, .04, .11, .09], [-.37, .05, .06, .05]], { seg: 28, sub: 5, col: k, ao: 0 }), (x, y, z, nx, ny) => { const g = smooth(.03, .008, Math.abs(Math.abs(x) - .10 - z * .12)) * smooth(.35, .7, ny) * smooth(-.25, -.1, z); return g > .45 ? GLOW(hot) : [...k, 1]; }), body);
  R.part(paint(loft([[.03, .0, .06, .06], [-.06, .08, .26, .24], [-.26, .20, .47, .44], [-.54, .26, .58, .55], [-.84, .20, .50, .47], [-1.10, .06, .28, .27], [-1.24, -.03, .08, .08]], { seg: 40, sub: 8, col: k, us: 3, vs: 3, ao: 0 }), (x, y, z, nx, ny) => { const u = Math.abs(x), t = (z + .56) / .34, w = .035 + .17 * Math.abs(t), hg = Math.abs(t) < 1 && u < w && ny > .2 || u < .028 && z < -.14 && z > -1.05 && ny > .2, rib = ny > -.2 && Math.abs(((Math.atan2(u, y - .2) * 3.2 + z * 4.5) % 1 + 1) % 1 - .5) < .05 && u > .26; return hg || rib ? GLOW(hot) : [...k, 1]; }), abd);
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const z = -.2 - i * .1, a = .5; R.part(spike(.16 - Math.abs(i - 4) * .012, .028, [.10, .08, .10], 6, .02), abd, TM(s * Math.sin(a) * .5 * Math.sin((i + 1.6) / 11 * Math.PI), .24 + Math.cos(a) * .52 * Math.sin((i + 1.6) / 11 * Math.PI), z, -.5, 0, -s * a)); }
  for (const [x, y, z, q] of [[.055, .16, .53, .044], [.15, .155, .49, .032], [.07, .245, .47, .034], [.17, .235, .41, .028]]) for (const s of [-1, 1]) R.part(blob(q, q, q, { u: 12, v: 8 }).tint(1, .22, .12, 0), body, TM(s * x, y, z));
  const man = []; for (const s of [-1, 1]) { const m = R.bone([s * .085, -.02, .52]); R.part(blob(.08, .15, .085, { u: 12, v: 9 }).tint(...k, 1), m, TM(0, -.10, .02)); R.part(tube([V(0, -.2, .04), V(s * .03, -.30, .10), V(-s * .02, -.42, .08)], t => .036 * (1 - t * .9), { seg: 7, rings: 8, cap: false }).tint(.7, .08, .05, 1), m); man.push([m, s]); }
  const legs = legSet(R, [[.34, .20, .02, 1.05, 1.30], [.16, .22, .02, 1.50, .50, 1.05], [-.02, .22, .02, 1.45, -.55, 1.03], [-.18, .20, .02, 1.10, -1.50, 1.1]], [.92, .98, .70], .062, k, [.10, .085, .10], { fa: 10, thigh: 1.15, spines: 4, lag: .06 });
  R.part(hairs(loft([[.4, .1, .25, .2], [-.3, .05, .1, .1]], { seg: 14, sub: 4 }), 160, .10, [.4, .3, .35], r), body);
  return { R, body, head: null, gas: abd, ant: [], man, legs, h: .80, stride: 1.7, lift: .4, radius: 2.7, weak: [0, .98, -.92] };
}
function roachSpec() { // Lord of the Pantry
  const R = new Rig(), r = rng(5), am = [.62, .30, .10], dk = [.24, .10, .05], pale = [.86, .60, .28], body = R.bone(), head = R.bone([0, -.02, .62]);
  R.part(paint(loft([[.52, .0, .14, .06], [.42, .03, .36, .13], [.1, .05, .47, .19], [-.35, .05, .46, .19], [-.75, .03, .33, .14], [-.98, .0, .14, .07], [-1.04, .0, .03, .02]], { seg: 34, sub: 5, col: dk, ao: 0, shape: (c, s) => [c, s < 0 ? s * .7 : s] }), (x, y, z, nx, ny) => ny < 0 ? [...mix3(dk, am, smooth(.05, 0, Math.abs(((z * 6) % 1 + 1) % 1 - .5)) * .5), 1] : [...dk, 1]), body); // abdomen
  for (const s of [-1, 1]) { const w = loft([[.44, .10, .08, .05], [.36, .13, .22, .08], [.05, .155, .27, .09], [-.45, .14, .25, .085], [-.88, .07, .15, .06], [-1.12, .02, .03, .02]], { seg: 24, sub: 6, col: am, ao: 0, us: 3, vs: 4 }); paint(w, (x, y, z, nx, ny) => { const v = Math.abs((((x * 7 + z * 1.6 * s) * 2) % 1 + 1) % 1 - .5) < .06; return [...(ny < 0 ? dk : v ? mix3(am, dk, .7) : mix3(am, pale, smooth(.1, .25, Math.abs(x)) * .5)), 1]; }); R.part(w, body, TM(s * .20, .025 + (s > 0 ? .012 : 0), 0, 0, s * .035, -s * .10)); }
  R.part(paint(loft([[.76, .05, .10, .03], [.70, .07, .30, .07], [.56, .10, .42, .10], [.42, .11, .44, .10], [.34, .10, .38, .07], [.32, .10, .30, .03]], { seg: 32, sub: 5, col: pale, ao: 0 }), (x, y, z, nx, ny) => { const a = Math.hypot((Math.abs(x) - .14) / .12, (z - .54) / .15), m = a < 1 || Math.abs(x) < .025; return ny < 0 ? [...dk, 1] : m ? [...dk, 1] : [...pale, 1]; }), body); // shield with its mask-like marking
  R.part(blob(.17, .19, .12, { u: 18, v: 12 }).tint(...dk, 1), head, TM(0, -.02, .05, .4)); for (const s of [-1, 1]) R.part(blob(.075, .10, .07, { u: 12, v: 9 }).tint(1, .62, .12, 0), head, TM(s * .125, .04, .08)); const man = []; for (const s of [-1, 1]) { const m = R.bone([s * .06, -.16, .12]); R.part(tube([V(), V(s * .05, -.05, .06), V(-s * .02, -.09, .12)], t => .03 * (1 - t * .8), { seg: 7, rings: 8, cap: false }).tint(...dk, 1), m); man.push([m, s]); }
  for (let i = 0; i < 5; i++) { const a = (i - 2) * .34; R.part(spike(.20 + (i === 2 ? .08 : 0), .034, [1, .78, .22], 7), body, TM(Math.sin(a) * .26, .17, .50 + Math.cos(a) * .06, -.18, 0, -a * .7)); } R.part(tube([V(-.24, .155, .52), V(-.12, .18, .56), V(0, .185, .575), V(.12, .18, .56), V(.24, .155, .52)], () => .034, { seg: 8, rings: 18 }).tint(1, .78, .22, 1), body); // a crown of toothpick gold
  const ant = []; for (const s of [-1, 1]) { const a = R.bone([s * .07, .09, .13]), b = R.bone(); R.part(limb(.5, [[0, .024], [.2, .016], [1, .012]], 6, dk), a); R.part(limb(1.3, [[0, .012], [.5, .009], [1, .002]], 5, dk), b); ant.push([a, b, s]); R.part(spike(.24, .03, am, 6), body, TM(s * .10, .0, -1.0, -Math.PI / 2, 0, s * .4)); }
  const legs = legSet(R, [[.32, .28, -.04, .85, .95], [.02, .32, -.04, 1.05, .0, 1.08], [-.28, .30, -.04, .95, -.95, 1.28]], [.46, .52, .42], .050, am, dk, { fa: 9, thigh: 1.35, spines: 6 });
  return { R, body, head, gas: null, ant, antL: [.5, 1.3], man, legs, h: .36, stride: 1.15, lift: .16, radius: 1.9, weak: [0, .22, -.25] };
}
function stagSpec() { // Ironclad: plated stag beetle
  const R = new Rig(), st = [.52, .56, .62], dk = [.20, .21, .24], br = [.88, .62, .24], body = R.bone(), head = R.bone([0, -.0, .60]); beetleBody(R, body, head, true, st, [.46, .50, .56], dk);
  for (const z of [.12, -.12, -.36, -.58]) { const q = 1 - Math.pow((z + .12) / .92, 2) * .9; for (const s of [-1, 1]) for (const a of [.35, .8, 1.2]) R.part(blob(.030, .022, .030, { u: 10, v: 6 }).tint(...br, 1), body, TM(s * Math.sin(a) * .52 * q, .115 + Math.cos(a) * .425 * q, z, 0, 0, -s * a)); } // rivets
  for (const s of [-1, 1]) { const pts = [V(s * .05, .10, .33), V(s * .06, .16, .1), V(s * .055, .50, -.05), V(s * .05, .50, -.4), V(s * .03, .26, -.76)]; R.part(tube(pts, () => .017, { seg: 6, rings: 26, cap: false }).tint(1, .40, .08, 0), body); }
  R.part(loft([[.02, .03, .22, .16], [.12, .03, .30, .17], [.24, .0, .27, .13], [.32, -.02, .14, .06]], { seg: 26, sub: 4, col: dk, ao: 0 }), head); for (const s of [-1, 1]) R.part(blob(.05, .05, .055, { u: 12, v: 8 }).tint(1, .45, .10, 0), head, TM(s * .25, .09, .17));
  const man = []; for (const s of [-1, 1]) { const m = R.bone([s * .15, .0, .26]), P = [V(0, 0, 0), V(s * .20, .02, .22), V(s * .30, .06, .52), V(s * .20, .10, .82), V(-s * .02, .12, .98)]; R.part(tube(P, t => .085 * (1 - t * .72), { seg: 12, rings: 26, cap: false, us: 1, vs: 1 }).tint(...st, 1), m); for (const [x, z, l, a] of [[.21, .50, .22, 1.35], [.20, .66, .15, 1.2], [.05, .92, .12, .7]]) R.part(spike(l, .042, br, 7), m, TM(s * x, .07, z, 1.35, 0, 0).multiply(TM(0, 0, 0, 0, 0, s * a))); man.push([m, s]); }
  const ant = []; for (const s of [-1, 1]) { const a = R.bone([s * .19, .05, .24]), b = R.bone(); R.part(limb(.26, [[0, .02], [1, .016]], 6, dk), a); R.part(limb(.24, [[0, .015], [.55, .017], [.7, .045], [.95, .045], [1, .006]], 7, br), b); ant.push([a, b, s]); }
  const legs = legSet(R, [[.30, .28, -.05, .82, .72], [.05, .31, -.06, .95, .0], [-.24, .28, -.06, .84, -.80]], [.46, .48, .34], .062, dk, st, { fa: 10, thigh: 1.3, spines: 4 });
  return { R, body, head, gas: null, ant, antL: [.26, .24], man, manAmp: .42, legs, h: .42, stride: .9, lift: .16, radius: 1.7, weak: [0, .5, -.3] };
}
function mantisSpec() { // The Reaper: autumn mantis with scythes
  const R = new Rig(), r = rng(15), or = [.95, .48, .14], gd = [1, .72, .26], dk = [.42, .16, .06], body = R.bone(), head = R.bone([0, .86, .74]), gas = R.bone([0, .02, -.18]);
  R.part(paint(loft([[-.06, 0, .10, .10], [.02, 0, .15, .14], [.16, .0, .12, .12], [.45, .0, .075, .08], [.80, .0, .095, .09], [1.02, .0, .12, .10], [1.10, .0, .05, .05]], { seg: 22, sub: 5, col: or, ao: 0 }), (x, y, z, nx, ny) => [...mix3(or, dk, smooth(.4, .9, ny) * .55), 1]), body, TM(0, .0, 0, -.86));
  R.part(paint(loft([[.10, .02, .06, .05], [.0, .02, .15, .14], [-.35, .0, .24, .22], [-.8, -.06, .25, .23], [-1.15, -.10, .16, .15], [-1.42, -.10, .03, .03]], { seg: 28, sub: 6, col: gd, ao: 0 }), (x, y, z) => { const b = Math.abs(((z * 5.2) % 1 + 1) % 1 - .5) < .07; return [...(b ? dk : mix3(gd, or, smooth(-.3, -1.2, z))), 1]; }), gas);
  for (const s of [-1, 1]) { const w = new GB(), nz = 16, nx = 7; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / nz, wd = .34 * Math.sin(Math.pow(v, .62) * Math.PI * .93 + .08) + .03, x = s * (.02 + u * wd), z = -.05 - v * 1.72, vein = i % 2 === 0 || (j + i) % 4 === 0; w.v(x, .23 - .02 * v - u * u * .13 - v * v * .12, z, 0, 1, 0, u, v * 3, ...(vein ? mix3(or, dk, .55) : mix3(gd, or, v)), 1); } for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; for (const f of [0, 1]) f ? w.quad(a, b, d, c) : w.quad(a, c, d, b); } const nb = w.count; w.normals(); for (let i = 0; i < nb; i++) { w.n[i * 3] = s * .25; w.n[i * 3 + 1] = .95; w.n[i * 3 + 2] = 0; } R.part(w, gas); }
  R.part(paint(loft([[-.06, .05, .05, .05], [-.02, .06, .17, .10], [.05, .04, .24, .13], [.13, -.03, .13, .12], [.20, -.12, .05, .07], [.22, -.15, .02, .02]], { seg: 24, sub: 5, col: or, ao: 0 }), (x, y) => [...mix3(or, gd, smooth(.0, -.15, y)), 1]), head); for (const s of [-1, 1]) { R.part(blob(.085, .13, .10, { u: 18, v: 12 }).tint(.9, 1, .35, 0), head, TM(s * .215, .085, .055, 0, 0, -s * .45)); R.part(blob(.030, .030, .030, { u: 8, v: 6 }).tint(.03, .03, .03, 1), head, TM(s * .285, .10, .10)); }
  const ant = []; for (const s of [-1, 1]) { const a = R.bone([s * .05, .14, .06]), b = R.bone(); R.part(limb(.3, [[0, .016], [1, .010]], 5, dk), a); R.part(limb(.8, [[0, .010], [1, .002]], 5, dk), b); ant.push([a, b, s]); }
  const man = []; for (const s of [-1, 1]) { const m = R.bone([s * .03, -.13, .19]); R.part(spike(.09, .022, dk, 6), m, TM(0, 0, 0, 2.6)); man.push([m, s]); }
  const arms = []; for (const s of [-1, 1]) { const b = [R.bone(), R.bone(), R.bone()], L = [.62, .78, .86]; R.part(paint(limb(L[0], [[0, .05], [.2, .075], [.8, .06], [1, .05]], 12, or), (x, y) => mix3(or, dk, smooth(.4, .62, y))), b[0]); R.part(ball(.062, dk, 10, 7), b[0], TM(0, L[0], 0)); const fm = limb(L[1], [[0, .045], [.15, .105], [.4, .125], [.8, .085], [1, .05]], 14, or); paint(fm, (x, y, z) => x * s < -.03 ? gd : or); R.part(fm, b[1]); for (let k = 0; k < 8; k++) for (const q of [-1, 1]) R.part(spike(.12 - k * .006, .016, dk, 5), b[1], TM(-s * .08, L[1] * (.2 + k * .095), q * .035, 0, 0, s * 1.45)); R.part(ball(.056, dk, 10, 7), b[1], TM(0, L[1], 0));
    const bl = new GB(), n = 14; for (let i = 0; i <= n; i++) { const t = i / n, w = .115 * Math.pow(1 - t, .7) * (1 + .5 * Math.sin(t * Math.PI)) + .004, cx = -s * (Math.sin(t * 1.7) * .26 - .0), y = t * L[2]; const hot = 1; for (const [x, z, a, c] of [[cx + s * w * .5, .0, 1, dk], [cx, .030 * (1 - t), 1, or], [cx - s * w * .85, 0, 0, [1, .85, .4]], [cx, -.030 * (1 - t), 1, or]]) bl.v(x, y, z, 0, 0, 1, 0, t, ...c, a); } for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b2 = i * 4 + (k + 1) % 4; s > 0 ? bl.quad(a, b2, b2 + 4, a + 4) : bl.quad(a, a + 4, b2 + 4, b2); } bl.normals(); R.part(bl, b[2]); for (let k = 0; k < 7; k++) R.part(spike(.08, .013, dk, 4), b[2], TM(-s * (.06 + k * .022), L[2] * (.1 + k * .1), 0, 0, 0, s * 1.4));
    arms.push({ sh: [s * .10, .70, .66], L, b, s, rest: [s * .24, .98, 1.18], fold: 1, pole: [s * .9, -.5, -.2] }); }
  const legs = legSet(R, [[.06, .10, -.02, 1.15, .62], [-.10, .10, -.02, 1.05, -1.05, 1.12]], [.86, .98, .46], .036, or, dk, { fa: 8, thigh: 1.1, spines: 2 });
  return { R, body, head, gas, ant, antL: [.3, .8], man, legs, arms, h: .86, stride: 1.5, lift: .3, radius: 2.4, weak: [0, .32, -.85] };
}
function scorpionSpec() { // Pyraxis: charred scorpion with fire between its plates
  const R = new Rig(), r = rng(33), k = [.17, .13, .12], k2 = [.11, .085, .085], hot = [1, .42, .08], body = R.bone(), S = 34;
  R.part(paint(loft([[.72, .03, .16, .08], [.66, .05, .30, .13], [.45, .08, .38, .19], [.22, .09, .40, .21], [.18, .08, .37, .185], [.02, .10, .43, .215], [-.02, .09, .40, .19], [-.18, .10, .44, .22], [-.22, .09, .41, .19], [-.38, .10, .43, .215], [-.42, .09, .39, .185], [-.58, .09, .38, .195], [-.62, .08, .34, .165], [-.80, .07, .27, .15], [-.92, .06, .16, .11]], { seg: S, sub: 4, col: k, ao: 0, us: 4, vs: 4, shape: (c, s) => [c, s < 0 ? s * .6 : s] }), (x, y, z, nx, ny) => { const g = [.20, 0, -.20, -.40, -.60].some(q => Math.abs(z - q) < .017) || (z > .24 && Math.abs(Math.abs(x) - .12 - (z - .24) * .18) < .013 && ny > .5); return g ? GLOW(hot) : [...mix3(k, k2, clamp(ny)), 1]; }), body);
  for (const [x, z, q] of [[.05, .52, .045], [.24, .66, .026], [.27, .60, .024], [.28, .54, .022]]) for (const s of [-1, 1]) R.part(blob(q, q, q, { u: 10, v: 7 }).tint(1, .75, .2, 0), body, TM(s * x, .245 - (x > .2 ? .10 : 0), z)); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) R.part(spike(.13, .03, k2, 6), body, TM(s * .33, .16, .1 - i * .15, -.4, 0, -s * 1.1));
  const man = []; for (const s of [-1, 1]) { const m = R.bone([s * .09, .03, .72]); R.part(blob(.07, .06, .12, { u: 12, v: 8 }).tint(...k, 1), m, TM(0, 0, .06)); R.part(spike(.12, .03, k2, 6), m, TM(-s * .02, -.01, .14, 1.6, 0, s * .2)); man.push([m, s]); }
  const arms = []; for (const s of [-1, 1]) { const b = [R.bone(), R.bone(), R.bone(), R.bone()], L = [.52, .56, .98]; R.part(limb(L[0], [[0, .07], [.2, .10], [.8, .09], [1, .07]], 12, k), b[0]); R.part(ball(.085, hot, 10, 8).tint(...hot, 0), b[0], TM(0, L[0], 0)); R.part(limb(L[1], [[0, .07], [.25, .12], [.75, .115], [1, .07]], 12, k), b[1]); R.part(ball(.085, hot, 10, 8).tint(...hot, 0), b[1], TM(0, L[1], 0));
    R.part(paint(limb(.62, [[0, .06], [.08, .13], [.35, .215], [.65, .22], [.92, .15], [1, .10]], 18, k), (x, y, z) => Math.abs(z) < .02 && x * s > 0 ? GLOW(hot) : null), b[2], TM(0, 0, 0, 0, 0, 0, [1, 1, .72])); const fin = q => tube([V(q * .10, .50, 0), V(q * .19, .72, 0), V(q * .16, .94, 0), V(q * .02, 1.14, 0)], t => .088 * (1 - t * .82), { seg: 10, rings: 16, cap: false }).tint(...k2, 1); R.part(fin(s), b[2]); for (let t = 0; t < 5; t++) R.part(spike(.06, .018, hot, 5).tint(...hot, 0), b[2], TM(s * (.12 - t * .012), .64 + t * .09, 0, 0, 0, s * 1.4)); const mv = tube([V(0, 0, 0), V(-s * .10, .20, 0), V(-s * .07, .42, 0), V(s * .06, .62, 0)], t => .080 * (1 - t * .82), { seg: 10, rings: 16, cap: false }).tint(...k2, 1); R.part(mv, b[3]);
    arms.push({ sh: [s * .30, .06, .56], L, b, s, rest: [s * .82, .20, 1.18], fold: 0, pole: [s * .7, .8, -.3], finger: [-s * .10, .50, 0] }); }
  const n = 6, tb = [], TL = .40; for (let i = 0; i < n; i++) { const b = R.bone(), q = .155 - i * .009; tb.push(b); if (i < n - 1) { R.part(paint(limb(TL, [[-.02, q * .55], [.08, q * .95], [.35, q * 1.08], [.75, q * 1.05], [.94, q * .8], [1.02, q * .55]], 16, k), (x, y) => null), b); R.part(limb(TL * .2, [[0, q * .62], [.5, q * .70], [1, q * .62]], 12, hot, 0, 0), b, TM(0, TL * .93, 0)); for (const z of [-1, 1]) R.part(spike(.10, .026, k2, 5), b, TM(q * .7, TL * .7, z * q * .5, 0, 0, -1.0)); } else { R.part(blob(.17, .23, .17, { u: 18, v: 13 }).tint(...hot, 0), b, TM(0, .20, 0)); R.part(tube([V(.0, .36, 0), V(-.05, .52, 0), V(-.17, .66, 0), V(-.34, .72, 0)], t => .070 * (1 - t * .93), { seg: 10, rings: 16, cap: false }).tint(...k2, 1), b); } }
  const legs = legSet(R, [[.42, .30, -.02, 1.05, 1.0], [.24, .32, -.02, 1.32, .42, 1.06], [.04, .32, -.02, 1.32, -.28, 1.08], [-.16, .30, -.02, 1.16, -1.0, 1.16]], [.52, .60, .44], .052, k, k2, { fa: 9, thigh: 1.25, spines: 3 });
  return { R, body, head: null, gas: null, ant: [], man, legs, arms, tail: { root: [0, .08, -.86], b: tb, L: TL }, h: .44, stride: 1.25, lift: .2, radius: 2.3, weak: [0, .30, -.1] };
}
const MAKERS = { ant: antSpec, spider: spiderSpec, beetle: beetleSpec, strider: striderSpec, wasp: waspSpec, widow: widowSpec, roach: roachSpec, stag: stagSpec, mantis: mantisSpec, scorpion: scorpionSpec };
export function getSpec(kind, hi) { const k = kind + (hi ? 1 : 0); if (!specs[k]) { const s = MAKERS[kind](hi); s.geo = s.R.build(); specs[k] = s; } return specs[k]; }
// coat: [strength, roughness, rim light, iridescence]
export const SKINS = {
  ant: { color: [.60, .50, .42], rough: [.60, .10], nrm: .40, uv: [2, 2], coat: [.85, .12, .22, 0], sss: [1, .42, .18, .35] }, fire: { color: [1.15, .40, .20], rough: [.55, .08], nrm: .40, uv: [2, 2], coat: [.9, .11, .24, 0], sss: [1, .35, .12, .35] }, spider: { color: [.46, .43, .40], rough: [.9, .22], nrm: .7, uv: [2, 2], coat: [.35, .3, .4, 0] },
  beetle: { color: [.34, .40, .25], rough: [.42, .06], metal: .6, nrm: .35, uv: [2, 2], coat: [1, .06, .3, .55] }, strider: { color: [.40, .40, .40], rough: [.7, .1], nrm: .5, uv: [2, 2], coat: [.6, .15, .3, 0] }, wasp: { color: [.70, .70, .70], rough: [.6, .06], nrm: .3, uv: [2, 2], coat: [1, .10, .35, 0] },
  roachling: { color: [.52, .26, .12], rough: [.5, .08], nrm: .3, uv: [2, 2], coat: [1, .08, .3, 0] },
  widow: { color: [.22, .20, .24], rough: [.45, .05], nrm: .25, uv: [2, 2], coat: [1, .05, .30, .15], emis: [7, .7, .35, 3] }, roach: { color: [.62, .55, .5], rough: [.45, .06], nrm: .3, uv: [2, 2], coat: [1, .05, .5, 0], emis: [5, 2.6, .4, 3] }, stag: { color: [.62, .64, .68], rough: [.5, .10], metal: .92, nrm: .35, uv: [3, 3], coat: [.8, .08, .4, .12], emis: [9, 3, .4, 3] },
  mantis: { color: [.66, .60, .52], rough: [.55, .10], nrm: .3, uv: [2, 2], coat: [.9, .12, .5, 0], sss: [1, .55, .2, .4], emis: [2.6, 3.0, .5, 3] }, scorpion: { color: [.34, .30, .30], rough: [.6, .12], nrm: .8, uv: [3, 3], coat: [.7, .14, .16, 0], emis: [11, 3.6, .5, 3] },
};

/* =============================================================== animated instance */
const X = V(), Y = V(), Z = V(), H = V(), F = V(), K = V(), An = V(), D = V(), P1 = V(), P2 = V(), FW = V(), RT = V(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), E1 = new THREE.Euler(), ONE = V(1, 1, 1), OV = V(), GS = V(), AO = V(), HP = V(), fr = x => x - Math.floor(x);
const MOUTH = { spider: [-.14, .60], ant: [.02, .92], beetle: [-.06, .92], strider: [-.05, .80] }, // height and reach of the mouth, where front feet go to be cleaned
  IDLES = { spider: ['probe', 'groom', 'bob', 'look', 'probe'], beetle: ['look', 'groom', 'rub', 'bob'], ant: ['groom', 'look', 'probe', 'groom'], strider: ['groom', 'look'] };
export class Creature {
  constructor(kind, o = {}) {
    const s = this.spec = getSpec(kind, !!o.hi); this.kind = kind; this.scale = o.scale || 1; this.up = V(0, 1, 0); this.pos = V(); this.quat = new THREE.Quaternion(); this.phase = Math.random(); this.t = Math.random() * 10; this.air = 0; this.crouch = 0; this.slump = 0; this.mand = 0; this.headYaw = 0; this.headPitch = 0; this.lean = 0; this.roll = 0; this.alive = true; this.curl = 0; this.vy = null;
    this.live = o.live || 0; this.acts = o.acts ?? this.live >= 1; this.fw0 = V(); this.tw = 0; this.ac = 0; this.psp = 0; this.act = null; this.actT = .3 + Math.random(); this.still = 0; this.threat = 0; this.strike = 0; this.dizzy = 0; this.hang = null; this.row = null; this.drag = null; this.spin = V();
    const bones = Array.from({ length: s.R.nb }, () => new THREE.Bone()); this.sk = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())); this.sk.computeBoneTexture(); this.sk.update = () => { }; this.B = this.sk.boneMatrices;
    const m = this.mesh = new THREE.SkinnedMesh(s.geo, mat('chitin', { ...SKINS[o.skin || kind], ...(kind === 'spider' || kind === 'beetle' ? { see: 1 } : {}), ...(o.mat || {}) })); m.bindMode = 'detached'; m.skeleton = this.sk; m.frustumCulled = false; m.matrixAutoUpdate = false; cast(m, false);
    this.legs = s.legs.map(l => ({ l, foot: V(), from: V(), sw: false, init: false })); this.body = new THREE.Matrix4(); this.vel = V(); this.ground = o.ground || null;
    this.arms = (s.arms || []).map(a => ({ a, tgt: V(), k: 0, open: .25, hand: V() })); this.tailTgt = V(); this.tailK = 0; this.tailTip = V();
  }
  setBone(i, m) { m.toArray(this.B, i * 16); }
  local(i, off, rx = 0, ry = 0, rz = 0, sc = ONE) { M1.compose(P1.set(off[0], off[1], off[2]), Q1.setFromEuler(E1.set(rx, ry, rz, 'YXZ')), sc); M2.multiplyMatrices(this.body, M1); this.setBone(i, M2); return M2; }
  seg(i, a, b, pole, st = 1) { const s = this.scale; Y.subVectors(b, a).normalize(); X.crossVectors(Y, pole); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Z.crossVectors(X, Y); M1.makeBasis(X.multiplyScalar(s), P1.copy(Y).multiplyScalar(s * st), Z.multiplyScalar(s)); M1.setPosition(a); this.setBone(i, M1); return M1; }
  // world position of a point given in body space
  at(x, y, z, out) { return out.set(x, y, z).applyMatrix4(this.body); }
  // what a resting insect does with itself: looks about, cleans its feet, feels ahead, does push-ups, rubs its back legs
  idle(dt, calm) {
    if (calm) this.still += dt; else { this.still = 0; this.act = null; }
    if (!this.act && calm && this.still > .12 && (this.actT -= dt) < 0) { const q = IDLES[this.kind] || IDLES.ant, k = q[Math.random() * q.length | 0]; this.act = { k, t: 0, T: { look: 1.1, groom: 1.5, probe: 1.2, bob: .8, rub: 1.2 }[k] * (.8 + Math.random() * .5), s: Math.random() < .5 ? -1 : 1, e: 0 }; }
    const a = this.act; if (!a) return; a.t += dt; a.e = smooth(0, .16, a.t) * smooth(a.T, a.T - .18, a.t); if (a.t > a.T) { this.act = null; this.actT = .1 + Math.random() * .5; }
  }
  // feet that have left the ground on purpose: returns how much, and puts the place (in body space) in OV
  limb(l, pi, np) {
    const t = this.t, s = l.s, a = this.act, sp = np > 3, M = MOUTH[this.kind] || MOUTH.ant, front = pi === 0;
    if (this.row != null) { const u = this.row, k = u < .3 ? u / .3 : 1 - (u - .3) / .7, e = k * k * (3 - 2 * k); if (pi === 1) OV.set(s * (1.72 - .22 * e), -this.spec.h + (u < .3 ? 0 : .12 * Math.sin((u - .3) / .7 * Math.PI)), lerp(.95, -.25, e)); else OV.set(l.rest[0], -this.spec.h, l.rest[2] + Math.sin(t * 2 + pi) * .03); return 1; }
    if (this.strike > .04 && front) { const u = 1 - this.strike, d = smooth(0, .3, u); sp ? OV.set(s * .40, lerp(1.0, -.50, d), lerp(1.1, 1.45, d)) : OV.set(s * .24, lerp(.45, -.26, d), lerp(.8, 1.12, d)); return smooth(0, .3, this.strike); }
    if (this.threat > .03 && (front || (sp && pi === 1))) { const q = Math.sin(t * 17 + pi * 2 + s) * .04; sp ? OV.set(s * (front ? .52 : 1.22), (front ? 1.22 : .80) + q, front ? 1.12 : .92) : OV.set(s * .40, .44 + q, .90); return this.threat; }
    if (a) { const q = t * 13;
      if (a.k === 'groom' && front) { OV.set(s * (.05 + .035 * Math.sin(q)), M[0] + .10 * Math.sin(q + (s > 0 ? Math.PI : 0)), M[1] + .06 + .05 * Math.cos(q)); return a.e; }
      if (a.k === 'probe' && front && s === a.s) { OV.set(s * (.46 + .20 * Math.sin(t * 3.1)), .10 + .34 * Math.sin(t * 6.5), sp ? 1.55 : 1.08); return a.e; }
      if (a.k === 'rub' && pi === np - 1) { OV.set(s * (.05 + .03 * Math.sin(t * 15)), .02 + .08 * Math.sin(t * 15 + (s > 0 ? Math.PI : 0)), -1.05); return a.e; } }
    return 0;
  }
  // eight legs on a thread. H: up 0 hanging head down .. 1 climbing head up, tuck curled small, flare thrown open by the fall, reach grabbing, ph hand over hand
  hangLimb(l, pi) {
    const H = this.hang, t = this.t, s = l.s, tk = H.tuck, f = H.flare, r = H.reach, up = H.up; let x = [.60, 1.20, 1.24, .32][pi] + Math.sin(t * 1.1 + pi * 1.7 + s) * .10, y = [.40, .48, .46, .36][pi] + Math.sin(t * 1.7 + pi + s * 2) * .10, z = [1.22, .70, -.34, -1.25][pi] + Math.cos(t * 1.3 + pi * 2.1 + s) * .10;
    x = lerp(x, [.30, .44, .42, .16][pi], tk); y = lerp(y, [.34, .50, .50, .30][pi], tk); z = lerp(z, [.60, .30, -.24, -.80][pi], tk); x *= 1 + .24 * f; y += .12 * f; z -= [.62, .60, .30, .35][pi] * f;
    if (pi === 3) { const c = fr(H.ph + (s > 0 ? .5 : 0)), g = (1 - f) * (1 - tk * .4) * smooth(0, .15, c) * smooth(1, .8, c); x = lerp(x, .03, g); y = lerp(y, .04, g); z = lerp(z, lerp(-1.62, -1.98, c), g); } // the back feet hold the line and pay it out
    else if (pi < 2) { x = lerp(x, pi ? .66 : .26 + .16 * Math.sin(t * 21), r); y = lerp(y, pi ? .16 : .02, r); z = lerp(z, pi ? 1.34 : 1.74, r); }
    if (up > 0) { const c = fr(H.ph + pi * .27 + (s > 0 ? .5 : 0)), hi = [1.62, 1.04, .30, -.40][pi], lo = [.72, .14, -.60, -1.24][pi]; let X1 = .04, Y1 = -.52, Z1; if (c < .55) Z1 = lerp(hi, lo, c / .55); else { const u = (c - .55) / .45, b = Math.sin(u * Math.PI); Z1 = lerp(lo, hi, u * u * (3 - 2 * u)); X1 += .44 * b; Y1 += .34 * b; } x = lerp(x, X1, up); y = lerp(y, Y1, up); z = lerp(z, Z1, up); }
    OV.set(s * x, y, z); return 1;
  }
  // pos = ground contact point, quat = orientation (z forward, y up), speed in units/s
  update(dt, pos, quat, vel, grounded = true) {
    const s = this.scale, S = this.spec, dp = V().subVectors(pos, this.pos); if (dp.lengthSq() > 25) dp.set(0, 0, 0); this.t += dt; this.pos.copy(pos); this.quat.copy(quat); const spd = vel.length() / s; this.air += ((grounded ? 0 : 1) - this.air) * Math.min(1, dt * 14);
    this.phase = (this.phase + spd / S.stride * .5 * dt) % 1; const ph = this.phase * Math.PI * 4, mv = clamp(spd / 5);
    // body: breathing, stride bob and roll
    const lv = this.live, HG = this.hang; let bp = 0, by = 0, br = 0, bh = 0, bf = 0, chew = 0; FW.set(0, 0, 1).applyQuaternion(quat);
    if (lv && !HG && dt > 0) { // turning, speeding up and braking all throw the body about; everything else it does is layered on top
      const c = this.fw0, T = this.t, a = this.act, sp8 = S.legs.length > 6, dz = this.dizzy; this.tw += (clamp((c.z * FW.x - c.x * FW.z) / dt, -7, 7) - this.tw) * Math.min(1, dt * 8); this.ac += (clamp((spd - this.psp) / dt, -30, 30) - this.ac) * Math.min(1, dt * 7); this.psp = spd; c.copy(FW); if (this.strike > 0) this.strike = Math.max(0, this.strike - dt * 3.2);
      if (this.acts && this.alive) this.idle(dt, spd < .3 && this.air < .3 && this.threat < .1 && dz < .1 && this.strike <= 0 && this.row == null);
      br -= this.tw * .035; bp -= clamp(this.ac * .008, -.14, .14); const th = this.threat, sk = this.strike * Math.min(1, (1 - this.strike) * 6); bp += -th * (sp8 ? .44 : .24) + sk * .24; bf += sk * .34 - th * .14; bh += th * (sp8 ? .16 : .06) - sk * .06 - dz * .16; br += Math.sin(T * 7.1) * .20 * dz + Math.sin(T * 31) * .02 * th; bp += Math.cos(T * 5.3) * .12 * dz;
      if (a) { const u = a.t / a.T, e = a.e; if (a.k === 'look') { by += a.s * .42 * Math.sin(u * TAU) * e; bp -= .07 * e; } else if (a.k === 'groom') { bp -= .10 * e; chew = e; } else if (a.k === 'probe') { bp -= .10 * e; by += a.s * .10 * e; } else if (a.k === 'bob') bh -= S.h * .42 * e * Math.abs(Math.sin(u * Math.PI * 3)); else if (a.k === 'rub') { bp += .16 * e; bh += .06 * e; } }
      bh += Math.sin(ph) * .020 * mv * lv; br += Math.sin(ph * .5 + .5) * .030 * mv * lv; by += Math.sin(ph * .5) * .030 * mv * lv; }
    const h = HG ? 0 : (S.h * (1 - this.slump * .62) - this.crouch * .16 + bh) * s + Math.sin(ph) * .014 * mv * s + Math.sin(this.t * 1.7) * .006 * s * (1 + lv); this.up.set(0, 1, 0).applyQuaternion(quat); FW.set(0, 0, 1).applyQuaternion(quat); RT.set(1, 0, 0).applyQuaternion(quat);
    if (HG) Q1.setFromEuler(E1.set(Math.sin(this.t * 2.1) * .05, Math.sin(this.t * 1.4) * .06, Math.sin(this.t * 1.7) * .08, 'YXZ')); else Q1.setFromEuler(E1.set(this.lean + bp + Math.sin(ph + 1) * .02 * mv - (this.vy == null ? this.air * .12 : 0), by + Math.sin(ph * .5) * .035 * mv, this.roll + br + Math.sin(ph * .5 + .5) * .03 * mv, 'YXZ')); Q1.premultiply(quat); this.body.compose(P1.copy(pos).addScaledVector(this.up, h).addScaledVector(FW, bf * s), Q1, D.set(s, s, s)); this.setBone(S.body, this.body);
    const bodyQ = Q1.clone();
    if (S.head != null) { const hp = this.headPitch - this.lean * .55 + Math.sin(this.t * 1.3) * .04, hy = this.headYaw + Math.sin(this.t * .7) * .06 * (1 - mv) + (lv ? this.tw * .06 + Math.sin(this.t * 2.3) * .10 * mv * lv - by * .5 : 0); const hm = this.local(S.head, S.R.offs[S.head], hp, hy, 0).clone(); this.headM = hm;
      const bm = this.body; this.body = hm; // children of the head
      for (const [m, sd] of S.man) { const o = .12 + Math.max(this.mand * (1 - this.strike), chew * (.35 + .35 * Math.sin(this.t * 11))) * (S.manAmp ?? .55) + Math.max(0, Math.sin(this.t * 2.1)) * .06; this.local(m, S.R.offs[m], 0, sd * o, 0); }
      const [l1, l2] = S.antL || [.36, .5]; for (const [a, b, sd] of S.ant) { const w = Math.sin(this.t * (2.2 + mv * 5) + sd * 1.3), w2 = Math.sin(this.t * (3.1 + mv * 6) + sd * 2.1 + 1); D.set(sd * (.62 + w * .12), .62 + w2 * .10 - this.air * .22, .62 - w * .08).normalize(); const o = S.R.offs[a]; H.set(o[0], o[1], o[2]).applyMatrix4(hm); D.transformDirection(hm); K.copy(H).addScaledVector(D, l1 * s); this.seg(a, H, K, this.up); D.set(sd * (.30 + w2 * .16), -.12 + w * .22 + this.air * .25, 1).normalize().transformDirection(hm); An.copy(K).addScaledVector(D, l2 * s); H.copy(K); this.seg(b, H, An, this.up); }
      this.body = bm;
    } else for (const [m, sd] of S.man) { const o = Math.max(this.mand * (1 - this.strike * .8), chew * (.3 + .3 * Math.sin(this.t * 12 + sd * 1.5))); this.local(m, S.R.offs[m], -o * .9 + Math.sin(this.t * 3 + sd) * .06, sd * o * .3, 0); }
    if (S.gas != null) this.local(S.gas, S.R.offs[S.gas], Math.sin(ph * .5) * .035 * mv + Math.sin(this.t * 1.7) * .025 + (this.vy == null && !HG ? this.air * .22 : 0) + (this.gasPitch || 0) + (HG ? Math.sin(this.t * 1.9) * .07 - HG.flare * .16 + HG.up * .16 : (clamp(this.ac * .012, -.2, .2) + Math.sin(ph + .9) * .035 * mv) * lv), -Math.sin(ph * .5) * .05 * mv * (1 + lv) - this.tw * .07, 0, lv ? GS.setScalar(1 + .022 * Math.sin(this.t * 2.7) * lv) : ONE);
    if (HG) this.spin.set(0, -.05, -1.10).applyMatrix4(M2);
    // legs
    const lift = S.lift * s, fw = D.set(0, 0, 0); if (spd > .05) fw.copy(vel).normalize(); const ahead = P1.copy(fw).multiplyScalar(S.stride * .24 * s * clamp(spd / 2)).clone();
    const np = this.legs.length >> 1; let li = 0; for (const L of this.legs) {
      const pi = li++ >> 1, l = L.l, st = 1 + this.crouch * .12 + this.slump * .16; F.set(l.rest[0] * st, l.rest[1], l.rest[2] * st).multiplyScalar(s).applyQuaternion(quat).add(pos); const rest = F.clone(); // on contact plane
      H.set(l.hip[0], l.hip[1], l.hip[2]).applyMatrix4(this.body); D.set(l.s * .9, 0, l.rest[2] * .7).normalize().applyQuaternion(bodyQ); let w = 0;
      if (HG) { this.hangLimb(l, pi); if (!L.bf) L.bf = OV.clone(); L.bf.lerp(OV, Math.min(1, dt * 15)); L.foot.copy(L.bf).applyMatrix4(this.body); w = 1; L.init = true; L.sw = false; }
      else if (lv && this.alive && this.air < .3 && (w = this.limb(l, pi, np)) > .02) { OV.applyMatrix4(this.body); F.copy(rest).lerp(OV, w); L.foot.add(dp).lerp(F, L.init ? Math.min(1, dt * 20) : 1); L.init = true; L.sw = false; L.ov = true; }
      else if (!this.alive) { const k = Math.sin(this.t * 14 + l.g * 3 + l.rest[2] * 4) * .06 * s * Math.max(0, 1 - this.curl); F.copy(rest).addScaledVector(this.up, (.22 + this.curl * .5) * s + k).addScaledVector(D, -(.10 + this.curl * .3) * s); L.foot.lerp(F, L.init ? Math.min(1, dt * 22) : 1); L.init = true; L.sw = false; }
      else if (this.air > .3) { // leap: hind legs drive back and trail, front legs tuck; on the way down every foot reaches for the ground
        const u = clamp((this.vy ?? 0) / 11, -1, 1), zf = clamp(l.rest[2] / .55, -1, 1), up = u > 0 ? lerp(.13, zf > .3 ? .26 : zf < -.3 ? -.02 : .12, u) : lerp(.13, .0, -u), bk = u > 0 ? -u * (zf < -.3 ? .34 : .06) : -u * .10, inn = u > 0 ? .16 * u : .02;
        F.copy(rest).addScaledVector(this.up, up * s).addScaledVector(FW, bk * s).addScaledVector(RT, -l.s * inn * s); if (this.vy == null) F.addScaledVector(this.up, .08 * s + Math.sin(this.t * 5 + l.rest[2] * 4) * .02 * s * (1 + lv * 2)); if (this.drag) F.add(this.drag); L.foot.add(dp).lerp(F, L.init ? Math.min(1, dt * 15) : 1); L.init = true; L.sw = false; }
      else {
        const p = (this.phase + l.g * .5 + l.lag) % 1; rest.add(ahead); if (L.ov) { L.ov = false; L.sw = true; L.from.copy(L.foot); L.idle = .14; L.gy = 0; } /* put the foot back down with a step */ if (!L.init) { L.foot.copy(rest); L.init = true; }
        const far = L.foot.distanceTo(rest);
        if (spd > .25 && p < .5 || (L.idle > 0)) { if (!L.sw) { L.sw = true; L.from.copy(L.foot); if (this.ground) L.gy = this.ground(rest, this.up); } const t = L.idle > 0 ? 1 - (L.idle -= dt) / .14 : p / .5, e = t * t * (3 - 2 * t); L.foot.lerpVectors(L.from, rest, clamp(e)); if (L.gy) L.foot.addScaledVector(this.up, L.gy * clamp(e)); L.foot.addScaledVector(this.up, Math.sin(clamp(t) * Math.PI) * lift); }
        else { if (L.sw) { L.sw = false; L.idle = 0; } if (far > S.stride * .85 * s) { L.foot.copy(rest); if (this.ground) L.foot.addScaledVector(this.up, this.ground(rest, this.up)); } else if (spd <= .25 && far > .16 * s && !this.idleBusy) { L.idle = .14; this.idleBusy = .1; } }
      }
      // three-segment IK: solve hip->ankle with two bones, tarsus rests outward on the ground
      const [a, b, c] = l.L; An.copy(L.foot).addScaledVector(this.up, c * .72 * s).addScaledVector(D, -c * .55 * s); if (w > .02) { AO.subVectors(H, L.foot).normalize(); HP.copy(L.foot).addScaledVector(AO, c * .74 * s).addScaledVector(this.up, c * .38 * s); An.lerp(HP, w); } /* a lifted foot trails off the end of the shin instead of lying flat */ const pole = D.clone(), kn = this.ik(H, An, a * s, b * s, P1.copy(this.up).addScaledVector(D, .25)); this.seg(l.b[0], H, kn, pole); this.seg(l.b[1], kn, An, pole); const cS = c * s, ft = L.foot; Y.subVectors(ft, An); if (Y.length() > cS * 1.02) { P1.copy(An).addScaledVector(Y.normalize(), cS); this.seg(l.b[2], An, P1.clone(), pole); } else this.seg(l.b[2], An, ft, pole);
    }
    // grasping arms: scythes and pincers, blended between a resting pose and a strike target
    for (const A of this.arms) { const a = A.a, [la, lb, lc] = a.L; this.at(a.sh[0], a.sh[1], a.sh[2], H); this.at(a.rest[0], a.rest[1] + Math.sin(this.t * 1.9 + a.s) * .025, a.rest[2], P2).lerp(A.tgt, A.k); An.copy(P2); const pl = V(a.pole[0], a.pole[1], a.pole[2]).applyQuaternion(bodyQ), el = this.ik(H, An, la * s, lb * s, pl), w = An.clone(); this.seg(a.b[0], H, el, pl); this.seg(a.b[1], el, w, pl);
      if (a.fold) { F.subVectors(el, w).normalize().addScaledVector(this.up, -.35).normalize(); K.copy(FW).addScaledVector(this.up, -.55 + A.k * .1).normalize(); F.lerp(K, clamp(A.k * 1.25 + A.open * .2)).normalize(); } else F.copy(FW).addScaledVector(RT, -a.s * .30).addScaledVector(this.up, -.08 + A.k * -.1).normalize(); K.copy(w).addScaledVector(F, lc * s); A.hand.copy(K); const m = this.seg(a.b[2], w, K, a.fold ? RT : this.up).clone(); if (a.finger) { M1.compose(P1.set(a.finger[0], a.finger[1], a.finger[2]), Q1.setFromEuler(E1.set(0, 0, a.s * (.05 + A.open * .75), 'YXZ')), ONE); M2.multiplyMatrices(m, M1); this.setBone(a.b[3], M2); } }
    if (S.tail) { // tail: a stretchable curve from the rump to wherever the sting should be
      const T = S.tail, n = T.b.length, k = this.tailK, sw = Math.sin(this.t * 1.5) * .14; const p0 = this.at(T.root[0], T.root[1], T.root[2], V()), tip = this.at(sw, 1.72 + Math.sin(this.t * 2.1) * .05, -.05, V()).lerp(this.tailTgt, k), c1 = this.at(sw * .3, .75 + k * .5, -2.05 + k * .5, V()), c2 = this.at(sw * .8, 2.35 + k * .35, -1.35 + k * 1.1, V()), pt = t => { const u = 1 - t; return V().addScaledVector(p0, u * u * u).addScaledVector(c1, 3 * u * u * t).addScaledVector(c2, 3 * u * t * t).addScaledVector(tip, t * t * t); };
      let a = p0; for (let i = 0; i < n; i++) { const b = pt((i + 1) / n), d = a.distanceTo(b); this.seg(T.b[i], a, b, RT, clamp(d / ((i < n - 1 ? T.L : .62) * s), .5, 2.4)); a = b; } this.tailTip.copy(tip); }
    if (this.idleBusy > 0) this.idleBusy -= dt; this.sk.boneTexture.needsUpdate = true;
  }
  // two-bone solver: returns the joint, and pulls the target `t` in if it is out of reach
  ik(h, t, A2, B2, pole) { K.subVectors(t, h); let d = K.length(); const mx = (A2 + B2) * .995; if (d > mx) { t.copy(h).addScaledVector(K, mx / d); d = mx; } K.normalize(); const q = clamp((A2 * A2 - B2 * B2 + d * d) / (2 * d), -A2, A2), hh = Math.sqrt(Math.max(0, A2 * A2 - q * q)); pole.addScaledVector(K, -pole.dot(K)).normalize(); return h.clone().addScaledVector(K, q).addScaledVector(pole, hh); }
  plant() { for (const L of this.legs) L.init = false; }
}
