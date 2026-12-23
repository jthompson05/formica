import * as THREE from 'three';
import { mat } from '../gfx/materials.js';
import * as A from '../assets.js';
import { T, blob, leaf, clamp } from './geo.js';
import { Bug, setM } from './obstacles.js';

/* The one chance per level to mend a shield: a drop of honeydew on a leaf. It only turns up after a shield has broken, at a random
   place that is safe to stand on, and a bug walks circles around it. Everything is built with the level and kept hidden, so
   nothing has to be loaded in the middle of play. */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), v1 = V(), TAU = Math.PI * 2, GAP = 24, DEEP = [2.6, 1.05, .14];
const GUARD = { spider: { scale: .95 }, ant: { skin: 'fire', scale: 1.3, cause: 'stung by a fire ant' }, beetle: { scale: 1.2 } };
export class Aid {
  constructor(L) {
    this.L = L; this.g = L.game; this.spots = this.find(); this.p = V(0, -900, 0); this.ang = 0; this.taken = false; this.on = false; this.due = 0;
    this.dew = L.dynMesh(blob(.42, .47, .42, { u: 18, v: 13 }).geo(), mat('chitin', { color: [1.2, .62, .12], rough: [0, .04], nrm: .02, uv: [1, 1], emis: [1.5, .62, .08, 0], sss: [1, .7, .2, .6], dry: 1 }));
    this.cup = L.dynMesh(leaf(6, A.M().leaves, 2.5, { nx: 6, nz: 8, cup: .32, curl: .22, seed: 5, tint: [.5, .56, .4] }).geo(), mat('leaf', { alpha: .45, double: 1, hue: 1, trans: [1.1, 1, .5, .7], sway: 0 }));
    const kind = L.def.guard || 'beetle', i = L.idx, b = this.bug = new Bug(L, kind, V(0, -900, 0), V(0, -900, 1), { speed: 3, cspeed: 5.4 + i * .22, chase: 6.6 + i * .16, leash: 10.5, rest: 1.7, range: 0, ...GUARD[kind] }); L.ents.splice(L.ents.indexOf(b), 1); L.markers.splice(L.markers.indexOf(b), 1);
    this.reach = b.chase; this.light = L.light(V(0, -900, 0), 8, [2.2, 1.05, .22], .14); this.reset();
  }
  /* open, level ground on the lane, clear of drops, water, walls, traps, patrols and flags. Rank 0 is also out of reach of anything that falls or rolls,
     1 is not, and 2 is the small islands of the later levels, close to a flag or an edge. */
  find() {
    const L = this.L, out = [], pts = [], hot = [], never = []; const seg = (p, a, b, r) => pts.push([a, b, r]), is = p => p && p.isVector3 && Math.abs(p.y) < 500;
    for (const e of L.ents) { if (e.isBoss) continue; if (e.s1 != null && e.s0 != null) { if (e.s1 - e.s0 < 150) (e.lead ? never : hot).push([e.s0 - 4, e.s1 + 4]); continue; } const r = Math.min(4, e.r || 1.2);
      if (is(e.a) && is(e.b)) seg(e, e.a, e.b, e.cr ? 6.5 : r + 3); else if (is(e.dir) && e.len && is(e.p)) seg(e, e.p, e.p.clone().addScaledVector(e.dir, e.len), r + 2.4); else for (const k of ['at', 'p', 'home']) if (is(e[k])) { seg(e, e[k], e[k], e.cr ? 7 : r + 3.6); break; } }
    for (const q of L.slips) never.push([q.s0 - 3, q.s1 + 3]); never.push(...(L.def.noAid || [])); if (L.boss) never.push([L.boss.s - L.boss.r - 6, L.boss.s + L.boss.r + 6]); const inn = (l, s) => l.some(([x, y]) => s > x && s < y), dist = (p, [a, b, r]) => { const x = b.x - a.x, z = b.z - a.z, u = clamp(((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z || 1)); return Math.hypot(p.x - a.x - x * u, p.z - a.z - z * u) - r; };
    for (let s = L.startS + 26; s < L.endS - 14; s += 2) {
      const fl = Math.min(...L.checkpoints.map(q => Math.abs(q.s - s))); if (fl < 5 || inn(never, s) || (L.gateS && Math.abs(s - L.gateS) < 5)) continue; let gap = 9; for (let q = -5; q <= 5; q += 1.25) if (L.fallAt(s + q) > .4 || Math.abs(L.P(s + q).y - L.P(s).y) > 2) gap = Math.min(gap, Math.abs(q)); if (gap < 3.7) continue; const w = L.widthAt(s);
      for (const k of [-.72, -.4, .4, .72]) { const lat = clamp(w * k, -5.5, 5.5), c = L.Gd(s, lat); if (is(L.foodPos) && Math.hypot(c.x - L.foodPos.x, c.z - L.foodPos.z) < 7) continue; if (pts.some(q => dist(c, q) < 0) || !this.flat(c)) continue; out.push({ s, lat, rank: gap < 9 || fl < 7.5 ? 2 : fl < 9.5 || inn(hot, s) ? 1 : 0 }); }
    }
    return out;
  }
  flat(c) { const L = this.L, W = L.world; for (let j = 0; j < 3; j++) for (let i = 0; i < (j ? 8 : 1); i++) { const a = i / 8 * TAU, r = j * 1.5, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, h = W.terrain ? W.terrain.height(x, z) : c.y, y = W.ground(x, c.y + 7, z, 14), w = L.waterAt(x, z); if (Math.abs(h - c.y) > .3 + r * .34 || Math.abs(y - h) > .3 || (w && h < w.y + .25)) return false; } return true; }
  /* somewhere ahead but not too far, before a boss that still has to be beaten, and calm if possible */
  pick() { const L = this.L, s = this.g.playerS, lim = L.boss && !L.boss.done && s < L.boss.s ? L.boss.s : 1e9, A0 = this.spots.filter(q => q.s > s + GAP && q.s < lim), near = A0.filter(q => q.s < s + 150), back = this.spots.filter(q => q.s < s - 12 && q.s > s - 80), up = (l, n) => l.filter(q => q.rank <= n), l = [up(near, 0), up(near, 1), near, up(A0, 1), A0, up(back, 1), back].find(q => q.length) || []; return l[Math.random() * l.length | 0]; }
  ask() { if (!this.on && !this.taken && !this.due) this.due = 4.4; }
  show(q) {
    const L = this.L, b = this.bug; this.q = q; this.on = true; this.due = 0; this.p.copy(L.Gd(q.s, q.lat)); this.ang = Math.random() * TAU; this.p.y += .05; const f = V(Math.sin(this.ang) * 2.5, 0, Math.cos(this.ang) * 2.5).add(this.p); f.y = b.floor(f); b.home = this.p.clone(); b.pos.copy(f); b.dead = 0; b.vy = null; b.roll = 0; b.stun = 0; b.alert = 0; b.wait = 0; b.lt = 0; b.cr.alive = true; b.cr.curl = 0; b.cr.mesh.visible = true; b.yaw = this.ang + Math.PI / 2; b.cr.plant?.();
    if (!L.ents.includes(b)) L.ents.push(b); if (!L.markers.includes(b)) L.markers.push(b); this.dew.visible = this.cup.visible = true; this.light.p.copy(this.p).y += 1; this.light.k = 1; setM(this.cup, T(this.p.x - Math.sin(q.s) * .95, this.p.y + .1, this.p.z - Math.cos(q.s) * .95, q.s, 1, -.05, 0));
  }
  hideDrop() { this.on = false; this.dew.visible = this.cup.visible = false; this.light.k = 0; this.light.p.y = -900; }
  reset() { const L = this.L, b = this.bug; this.hideDrop(); this.taken = false; this.due = 0; this.q = null; b.cr.mesh.visible = false; for (const l of [L.ents, L.markers]) { const i = l.indexOf(b); if (i >= 0) l.splice(i, 1); } }
  update(dt, t) {
    const g = this.g, P = g.player, L = this.L; if (this.due > 0 && !P.dead && !g.boss) { this.due -= dt; if (this.due <= 0) { const q = P.hp < 3 && this.pick(); this.due = q || P.hp > 2 ? 0 : 2; if (q) { this.show(q); L.fx.sparkle(this.p, 20, DEEP, .8, 3); g.toast('Honeydew has appeared on the map. It mends one shield, but it is guarded.', 5); g.sfx('crystal', 2); } } }
    if (!this.on) return; const b = this.bug; this.calm = P.dead ? 3 : Math.max(0, (this.calm || 0) - dt); b.chase = this.calm ? 0 : this.reach; this.ang += dt * 1.05; /* no ambush right after a respawn */ if (!b.dead && !b.alert) { const k = this.ang + .55; b.a.set(this.p.x + Math.sin(k) * 2.5, this.p.y, this.p.z + Math.cos(k) * 2.5); b.b.copy(b.a); if (Math.hypot(b.pos.x - b.a.x, b.pos.z - b.a.z) > 3.4) this.ang -= dt * 1.05; }
    setM(this.dew, T(this.p.x, this.p.y + .62 + Math.sin(t * 2.4) * .05, this.p.z, t * .5, 1 + Math.sin(t * 4) * .03)); if (Math.random() < dt * 5) L.fx.sparkle(v1.copy(this.p).setY(this.p.y + .8), 1, DEEP, .5, .8);
    if (!P.dead && P.hp < P.maxHp && Math.hypot(P.pos.x - this.p.x, P.pos.z - this.p.z) < 1.05 && Math.abs(P.pos.y - this.p.y - .5) < 1.5) { this.taken = true; this.hideDrop(); P.hp++; g.mended(); v1.copy(this.p).y += .7; L.fx.sparkle(v1, 26, DEEP, .7, 4); g.pulse(v1.copy(this.p), 2.2, [1.5, .85, .2], 1); }
  }
  /* carried across a change of graphics quality, which rebuilds the level */
  save() { return { taken: this.taken, due: this.due, q: this.on || this.taken ? this.q : null, on: this.on, dead: !!this.bug.dead }; }
  load(s) { if (!s) return; if (s.q) { this.show(s.q); if (s.dead) { this.bug.kill(); this.bug.dead = 9; this.bug.cr.mesh.visible = false; } if (!s.on) this.hideDrop(); } this.taken = s.taken; this.due = s.due; }
}
