import * as THREE from 'three';
import { G, Q } from '../gfx/globals.js';
import { mat, cast } from '../gfx/materials.js';
import * as A from '../assets.js';
import { GB, T, box, tube, lathe, blob, leaf, rng, clamp, lerp, smooth, noise2, noise3, fbm2 } from '../world/geo.js';
import * as O1 from '../world/obstacles.js';
import * as O2 from '../world/obstacles2.js';
import { BOSSES } from '../world/boss.js';
const O = { ...O1, ...O2 };
export { THREE, G, Q, mat, cast, A, GB, T, box, tube, lathe, blob, leaf, rng, clamp, lerp, smooth, noise2, noise3, fbm2, O, BOSSES };
// things standing round the edge of a boss arena, leaving the way in and out clear
export const ringOf = (L, s, r, n, fn, gap = 5.4) => { const c = L.P(s), y = L.yaw(s); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + .5 / n * 6.283; if (Math.abs(Math.sin(a)) * r < gap) continue; const p = V(c.x + Math.sin(y + a) * r, 0, c.z + Math.cos(y + a) * r); p.y = L.world.terrain.height(p.x, p.z); fn(p, y + a, i); } };
export const bossNav = (L, s, r) => L.nav(s - r - 4, s + r + 2, [{ p: L.Gd(s - r - 3, 0, .5), r: 1.4 }, { p: L.Gd(s - r + 4, 0, .5), r: 1.6 }, { p: L.Gd(s + r + 1.5, 0, .5), r: 2, lim: 200 }]);
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export const chrome = (o = {}) => mat('chitin', { metal: 1, color: [1.25, 1.3, 1.38], rough: [.42, .08], nrm: .07, dry: 1, ...o }), brass = (o = {}) => mat('chitin', { metal: 1, color: [1.75, 1.18, .46], rough: [.5, .1], nrm: .08, dry: 1, ...o });
// path helper: start, then [turn degrees, length, rise] segments -> control points
export function trail(segs, o = {}) { let x = 0, z = 0, a = (o.a ?? 0) * Math.PI / 180, y = 0; const pts = [[x, z, y]]; for (const [t, l, r = 0] of segs) { const n = Math.max(1, Math.round(l / 14)); for (let i = 0; i < n; i++) { a += t / n * Math.PI / 180; x += Math.sin(a) * l / n; z += Math.cos(a) * l / n; y += r / n; pts.push([x, z, y]); } } return pts; }

// giant food item towering beside the path with a carryable crumb in front of it
export function foodSite(L, s, o = {}) {
  const f = L.def.food, lat = o.lat ?? 7, big = o.big ?? 11, p = o.p || L.Gd(s, lat); if (f.model && o.show !== false) L.model(f.model, f.piece || 0, p, big, o.ry ?? 1, { sink: o.sink ?? .04, rx: o.rx || 0, rz: o.rz || 0, sss: [1, .5, .3, .35], mat: { dry: 1 } });
  const c = o.at || L.Gd(s, o.clat ?? 0), g = O.flatStone(1.5, 1.1, 1.4, s), top = c.y + .55; if (o.plinth !== false) L.add(g, o.pm || O.stoneMat('mossrock'), T(c.x, top - .8, c.z, 1), {}); L.setFood(V(c.x, top + .75, c.z), { gate: o.gate ?? s + 7 });
  L.nav(s - 1, s + 2, [{ p: L.Gd(s - 1.6, (o.clat ?? 0), .5), r: 1.2 }, { p: L.Gd(s + 3.4, 0, .5), r: 1.6 }]); // crumbs scattered around
  if (f.model && o.crumbs !== false) for (let i = 0; i < 16; i++) { const q = L.Gd(s + L.r.s(5), lat * .5 + L.r.s(4)); L.put(A.model('rocks', i % 6), mat('m:rocks', { color: f.crumb || [1.6, 1.2, .8], inst: 1 }), T(q.x, q.y, q.z, i, L.r.r(.12, .45)), [1, 1, 1], { small: true }); }
}
// climbable face for terraces defined in def.cliffs
export function cliff(L, s, o = {}) {
  const w = (o.w ?? L.widthAt(s) * 2 + 12), lo = L.Gd(s - 2.2, 0).y, hi = L.Gd(s + 2.6, 0).y, h = hi - lo, set = o.set || 'pinebark', mid = L.P(s + .5, 0), sd = s * .37, g = box(w, h + 3.2, 3, .55, o.uv ?? .13, 9);
  for (let i = 0; i < g.p.length; i += 3) { const n = noise3(g.p[i] * .42 + sd, g.p[i + 1] * .42, g.p[i + 2] * .42) - .5, edge = g.p[i + 1] > h / 2 + 1 ? .3 : 1; const dz = n * .8 * edge + (noise2(g.p[i] * .16 + sd, 3) - .5) * 2.2; g.p[i + 2] += g.p[i + 2] < 0 ? Math.min(dz, .2) : dz; g.p[i + 1] += edge * n * .5 - (g.p[i + 1] > 0 ? 0 : 0); } g.normals();
  L.add(g, o.mat || mat(set, { nrm: 1.4, macro: .5, top: o.moss }), T(mid.x, hi + .12 - (h + 3.2) / 2, mid.z, L.yaw(s)), { climb: o.climb !== false });
  if (o.climb === false) return hi; L.nav(s - 4.5, s + 4, [{ p: L.Gd(s - 3.4, o.lat || 0, .5), r: 1 }, { p: L.P(s + .4, o.lat || 0).setY(hi + .6), r: 1.4, climb: true, lim: 14, wait: o.wait }, { p: L.Gd(s + 4.5, 0, .5), r: 1.8 }]); return hi;
}
export const drop = (L, s) => L.nav(s - 3, s + 4, [{ p: L.Gd(s - 2.6, 0, .5), r: 1 }, { p: L.Gd(s + 4.4, 0, .5), r: 2 }]);
// loop helper: scatter fn along s
export const along = (a, b, step, fn) => { let i = 0; for (let s = a; s <= b; s += step) fn(s, i++); };
