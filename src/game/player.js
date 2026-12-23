import * as THREE from 'three';
import { Creature } from '../actors/creature.js';
import { clamp, lerp } from '../world/geo.js';
import { G } from '../gfx/globals.js';
import { LandingMark } from '../world/obstacles.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const R = 0.45, GRAV = 35, JUMP = 13.0, WALK = 8.6, RUN = 12.6, STEP = 1 / 120;
const UP = V(0, 1, 0), t1 = V(), t2 = V(), t3 = V(), m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion();
export const PHYS = { R, GRAV, JUMP, WALK, RUN };

export class Player {
  constructor(game) { this.game = game; this.pos = V(); this.vel = V(); this.prev = V(); this.hp = 3; this.maxHp = 3; this.heading = 0; this.up = V(0, 1, 0); this.quat = new THREE.Quaternion(); this.input = { x: 0, z: 0, jump: false, jumpHeld: false, run: false }; this.reset(); }
  attach(level, hi) {
    this.level = level; const c = this.ant = new Creature('ant', { hi, scale: .92, ground: (p, up) => { const w = level.world, y = p.y + .5; const h = w.ground(p.x, y, p.z, 1.1); return y - h > 1.05 ? 0 : h - p.y; } }); level.dyn.add(c.mesh); this.food = null; this.carry = null; this.mark = new LandingMark(level); this.leanS = 0; this.sqV = 0;
  }
  reset() { this.vel.set(0, 0, 0); this.ext = V(); this.grounded = false; this.coyote = 0; this.buf = 0; this.ground = null; this.climb = false; this.inv = 0; this.stun = 0; this.slow = 1; this.dead = false; this.airT = 0; this.jumped = false; this.squash = 0; this.fallV = 0; this.ice = 0; this.acc = 0; this.climbCd = 0; this.lift = 0; this.water = 0; this.launched = 0; this.base = V(); this.slowT = 0; this.slowK = 1; this.mant = 0; this.mantled = false; this.sqV = 0; }
  spawn(p, yaw) { this.reset(); this.pos.copy(p); this.prev.copy(p); this.heading = yaw; this.up.set(0, 1, 0); this.updateQuat(1); this.ant.plant(); }
  launch(vy, x, z) { this.vel.y = vy; if (x != null) { this.vel.x = x; this.vel.z = z; } this.grounded = false; this.ground = null; this.coyote = 0; this.climb = false; this.jumped = false; this.launched = .25; this.base.set(0, 0, 0); this.airT = .2; this.squash = -.5; }
  push(ax, ay, az) { this.ext.x += ax; this.ext.y += ay; this.ext.z += az; }
  hurt(from, o = {}) {
    if (this.inv > 0 || this.dead || this.game.state !== 'play') return false; if (this.game.god) { this.game.godHits = (this.game.godHits || 0) + 1; this.inv = .5; return false; }
    this.hp -= o.dmg ?? 1; this.inv = 1.5; this.stun = .28; this.game.stats.hits++; this.climb = false; const k = o.knock ?? 9; t1.subVectors(this.pos, from); t1.y = 0; if (t1.lengthSq() < .01) t1.set(0, 0, 1); t1.normalize(); this.vel.x = t1.x * k; this.vel.z = t1.z * k; this.vel.y = o.up ?? 7; this.grounded = false; this.game.onHurt(this.hp <= 0, o.cause); return true;
  }
  updateQuat(k) { t1.set(Math.sin(this.heading), 0, Math.cos(this.heading)); t1.addScaledVector(this.up, -t1.dot(this.up)).normalize(); t2.crossVectors(this.up, t1); m1.makeBasis(t2, this.up, t1); q1.setFromRotationMatrix(m1); this.quat.slerp(q1, k); }

  update(dt) {
    const L = this.level, W = L.world, inp = this.input; this.prev.copy(this.pos); if (this.inv > 0) this.inv -= dt; if (this.stun > 0) this.stun -= dt; if (this.launched > 0) this.launched -= dt; if (this.climbCd > 0) this.climbCd -= dt;
    // ride moving platforms: apply the collider's frame-to-frame transform
    const g = this.ground; if (g && g.dynamic && g.on) { t1.copy(this.pos).applyMatrix4(m1.copy(g.pm).invert()).applyMatrix4(g.m); const dx = t1.x - this.pos.x, dy = t1.y - this.pos.y, dz = t1.z - this.pos.z; if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 3) { this.pos.copy(t1); this.pv = this.pv || V(); this.pv.set(dx / dt, dy / dt, dz / dt); const e0 = g.pm.elements, e1 = g.m.elements; this.heading += Math.atan2(e1[8], e1[10]) - Math.atan2(e0[8], e0[10]); } } else if (this.grounded && this.pv) this.pv.set(0, 0, 0);
    if (g && g.belt) { this.pos.x += g.belt.x * dt; this.pos.z += g.belt.z * dt; }
    if (!this.grounded && !this.climb && this.vel.y < 7 && this.launched <= 0 && this.stun <= 0 && !this.game.bot && !this.game.noAssist) this.assist(dt, L, inp);
    if (inp.jump) { this.buf = .13; inp.jump = false; } else if (this.buf > 0) this.buf -= dt;
    this.fdt = dt; this.acc += dt; let n = 0; while (this.acc >= STEP && n++ < 8) { this.acc -= STEP; this.step(STEP, W, inp); } if (n >= 8) this.acc = 0; this.ext.set(0, 0, 0);
    // orientation: heading follows motion, body aligns to the surface
    const hs = Math.hypot(this.vel.x, this.vel.z), tgt = this.climb ? this.wallN : this.grounded ? this.gn : UP; this.up.lerp(tgt, 1 - Math.exp(-dt * (this.grounded || this.climb ? 13 : 5))).normalize();
    if (this.climb) this.climbQuat(dt); else { if ((inp.x || inp.z) && this.stun <= 0) { const want = Math.atan2(inp.x, inp.z); let d = want - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); this.heading += d * (1 - Math.exp(-dt * 13)); } this.updateQuat(1 - Math.exp(-dt * 18)); }
    { const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (let i = 0; i < n; i++) { this.sqV += (-this.squash * 210 - this.sqV * 21) * h; this.squash += this.sqV * h; } } // legs act like springs
    const a = this.ant, inAir = !this.grounded && !this.climb; a.vy = inAir ? this.vel.y : 0; this.leanS += ((inAir ? clamp(-this.vel.y * .024, -.26, .30) : 0) - this.leanS) * Math.min(1, dt * (inAir ? 9 : 16)); a.lean = this.leanS; this.mark.update(this, dt); a.crouch = clamp(this.squash + (this.level.windy ? .3 : 0), -.4, 1); a.mand = this.carry ? .7 : 0; a.gasPitch = lerp(a.gasPitch || 0, inAir ? clamp(this.vel.y * .010, -.12, .14) : 0, Math.min(1, dt * 9)); a.headPitch = this.carry ? -.18 : 0;
    t1.copy(this.pos).addScaledVector(this.up, -R + .01); t2.copy(this.vel); if (this.climb) t2.copy(this.cv); else t2.y = 0; const blink = this.inv > 0 && this.inv < 1.3 && Math.sin(this.inv * 38) > .2; a.mesh.visible = !blink && !this.hide; a.update(dt, t1, this.quat, t2, this.grounded || this.climb);
    if (this.carry) { m1.copy(a.headM); const s = this.carry; s.matrix.compose(t3.set(0, .30 + s.userData.lift, .60).applyMatrix4(m1), q1.copy(this.quat), t2.setScalar(s.userData.s)); s.matrixWorld.copy(s.matrix); s.visible = a.mesh.visible; }
    G.uPlayer.value.copy(this.pos); G.uPlayer4.value.set(this.pos.x, this.pos.y + .1, this.pos.z, .62);
  }
  climbQuat(dt) { const n = this.wallN; t1.copy(this.cv); if (t1.lengthSq() < .04) t1.copy(this.climbF || UP); t1.addScaledVector(n, -t1.dot(n)).normalize(); this.climbF = (this.climbF || V()).copy(t1); t2.crossVectors(n, t1); m1.makeBasis(t2, n, t1); q1.setFromRotationMatrix(m1); this.quat.slerp(q1, 1 - Math.exp(-dt * 12)); this.heading = Math.atan2(-n.x, -n.z); }

  // quiet help for near misses: bend the arc a little towards the platform you were clearly aiming for
  assist(dt, L, inp) {
    const p = this.pos, v = this.vel, S = this.game.playerS ?? 0; let be = 1e9, bx = 0, bz = 0, bt = 1; for (const n of L.landings) { if (Math.abs(n.s - S) > 15) continue; const q = typeof n.p === 'function' ? n.p() : n.p; if (!q) continue; const dy = q.y - p.y; if (dy > 1.2 || dy < -10) continue; const disc = v.y * v.y - 2 * 38 * dy; if (disc < 0) continue; const t = (v.y + Math.sqrt(disc)) / 38; if (t < .04 || t > 1.1) continue; const ex = q.x - p.x - v.x * t, ez = q.z - p.z - v.z * t, e = Math.hypot(ex, ez); if (e < be) { be = e; bx = ex; bz = ez; bt = t; } }
    if (be > 3.4 || be < .5) return; const l = be, dx = bx / l, dz = bz / l; if (inp.x * dx + inp.z * dz < -.45) return; const a = Math.min(15, (l - .4) / bt * 2.4) * dt; v.x += dx * a; v.z += dz * a;
  }
  // little ledges: an ant walks straight over anything lower than its own back
  stepUp(W, o, v) { const l = Math.hypot(v.x, v.z), p = this.pos; if (l < 1 || v.x * o.nx + v.z * o.nz > 0) return false; const sx = p.x + v.x / l * .42, sz = p.z + v.z / l * .42; const px = o.px, py = o.py, pz = o.pz, d = o.d, nx = o.nx, ny = o.ny, nz = o.nz; const g = W.ground(sx, p.y + .5, sz, 1.2), rise = g - (p.y - R); o.px = px; o.py = py; o.pz = pz; o.d = d; o.nx = nx; o.ny = ny; o.nz = nz; if (rise > .5 || rise < .02) return false; const hd = Math.hypot(p.x - px, p.z - pz), need = py + Math.sqrt(Math.max(0, R * R - hd * hd)) - p.y; p.y += Math.min(need, .07); if (v.y < 0) v.y = 0; return true; }
  step(dt, W, inp) {
    const p = this.pos, v = this.vel, carry = this.carry ? .96 : 1, sp = (inp.run ? RUN : WALK) * this.slow * (this.contactSlow ?? 1) * carry * (this.stun > 0 ? 0 : 1); let ix = inp.x, iz = inp.z; const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    if (this.climb) { // walk on climbable walls: input is projected onto the wall plane
      const n = this.wallN, into = -(ix * n.x + iz * n.z), sx = ix + into * n.x, sz = iz + into * n.z; const cs = 6.6 * this.slow * (inp.run ? 1.25 : 1); this.cv.set(sx * cs, into * cs, sz * cs); this.cv.addScaledVector(n, -this.cv.dot(n));
      if (this.buf > 0) { this.buf = 0; this.climb = false; this.climbCd = .28; v.set(n.x * 7.5 + ix * 2, JUMP * .86, n.z * 7.5 + iz * 2); this.jumped = true; this.airT = 0; this.game.onJump(); return; }
      p.addScaledVector(this.cv, dt); p.addScaledVector(n, -1.2 * dt); v.copy(this.cv); let touch = false, gr = false; W.query(p.x, p.y, p.z, R + .12, (c, o) => { const d = o.d - .12; if (d > 0) { p.x += o.nx * d; p.y += o.ny * d; p.z += o.nz * d; } if (c.onTouch) c.onTouch(this, o, c); if (c.climb && o.ny < .72 && o.ny > -.85) { touch = true; n.lerp(t1.set(o.nx, o.ny, o.nz), .18).normalize(); } if (o.ny > .72) gr = true; });
      if (gr && into < .3) { this.climb = false; this.climbCd = .1; return; }
      if (!touch && into > .1) { W.query(p.x - n.x * .3, p.y + .1, p.z - n.z * .3, R + .3, (c, o) => { if (c.climb && o.ny < .72 && o.ny > -.85) { touch = true; p.x -= o.nx * 1.6 * dt; p.y -= o.ny * 1.6 * dt; p.z -= o.nz * 1.6 * dt; n.lerp(t1.set(o.nx, o.ny, o.nz), .12).normalize(); } }); } // follow the wall round dips and bulges
      if (!touch) { this.climb = false; this.climbCd = .22; if (into > .1) { v.set(-n.x * 5.5, 8.2, -n.z * 5.5); } } this.airT = 0; this.grounded = false; return; }
    const ice = this.ice, acc = this.grounded ? lerp(75, 9, ice) : 34, k = this.launched > 0 ? .15 : 1; const B = this.base, gd = this.ground; if (this.grounded) { if (gd && gd.belt) B.copy(gd.belt).setY(0); else if (gd && gd.dynamic && this.pv) B.set(this.pv.x, 0, this.pv.z).clampLength(0, 11); else B.set(0, 0, 0); } // airborne: keep the momentum of whatever we left
    let tx = ix * sp + (this.grounded ? 0 : B.x), tz = iz * sp + (this.grounded ? 0 : B.z); const ax = tx - v.x, az = tz - v.z, al = Math.hypot(ax, az), mx = acc * dt * k; if (this.stun <= 0 && al > 1e-4) { const f = Math.min(1, mx / al) * (this.grounded || il > .05 ? 1 : .35); v.x += ax * f; v.z += az * f; }
    v.x += this.ext.x * dt; v.z += this.ext.z * dt; const lifting = this.ext.y > 1;
    // gravity: snappier on the way down and when jump is released early
    let gr = GRAV; if (this.jumped && v.y > 0 && !inp.jumpHeld) gr *= 1.9; else if (v.y < 0) gr *= 1.12; v.y -= gr * dt; v.y += this.ext.y * dt; if (v.y < -34) v.y = -34; if (this.water > 0) v.y = Math.max(v.y, -3);
    if (this.grounded) { this.coyote = .13; this.mantled = false; } else { this.coyote -= dt; this.airT += dt; }
    if (this.buf > 0 && this.coyote > 0 && this.stun <= 0) { this.buf = 0; this.coyote = 0; v.y = JUMP; if (this.grounded) { v.x += B.x; v.z += B.z; if (this.pv && gd && gd.dynamic) v.y += clamp(this.pv.y, 0, 6) * .5; } this.grounded = false; this.ground = null; this.jumped = true; this.airT = 0; this.sqV = -3.2; this.game.onJump(); }
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    const was = this.grounded, vy0 = v.y; let gn = null, gy = -2, gc = null, wall = null, lip = null; this.ice = 0; this.contactSlow = 1;
    for (let it = 0; it < 3; it++) { let any = false;
      W.query(p.x, p.y, p.z, R, (c, o) => { if (o.d <= 1e-4) return; any = true; if (was && o.ny > 0 && o.ny < .62 && o.py - p.y + R < .42 && !c.climb && this.stepUp(W, o, v)) return; p.x += o.nx * o.d; p.y += o.ny * o.d; p.z += o.nz * o.d; const vn = v.x * o.nx + v.y * o.ny + v.z * o.nz; if (vn < 0) { v.x -= o.nx * vn; v.y -= o.ny * vn; v.z -= o.nz * vn; } if (o.ny > .62 && o.ny > gy) { gy = o.ny; gn = t2.set(o.nx, o.ny, o.nz); gc = c; } else if (o.ny < .62 && o.ny > -.3 && c.climb) { wall = (this._w ||= V()).set(o.nx, o.ny, o.nz); } else if (!was && o.ny < .62 && o.ny > -.5) lip = (this._l ||= V()).set(o.nx, 0, o.nz); if (c.onTouch && it === 0) c.onTouch(this, o, c, vy0); }); if (!any) break; }
    const T = W.terrain; if (T) { const h = T.height(p.x, p.z), n = T.normal(p.x, p.z, t3); if (n.y < .62) { const l = Math.hypot(n.x, n.z) || 1; if (T.height(p.x - n.x / l * R, p.z - n.z / l * R) < p.y - R + .42) n.set(0, 1, 0); } const d = R - (p.y - h) * n.y; if (d > 0 && p.y > h - 3) { p.addScaledVector(n, d); const vn = v.dot(n); if (n.y > .62) { if (vn < 0) v.addScaledVector(n, -vn); if (n.y > gy) { gy = n.y; gn = t2.copy(n); gc = T; } } else { if (!was) lip = (this._l ||= V()).set(n.x, 0, n.z); if (vn < 0) v.addScaledVector(n, -vn); v.y -= 10 * dt; } } }
    // caught the lip of a ledge with the front legs: haul the body up instead of sliding off
    if (lip && !gn && !this.mantled && !this.climb && v.y < 5 && this.stun <= 0 && lip.lengthSq() > .04) { lip.normalize(); if (-(ix * lip.x + iz * lip.z) > .25) { const g1 = W.ground(p.x - lip.x * .8, p.y + 1.35, p.z - lip.z * .8, 2.4), rise = g1 - (p.y - R); if (rise > .05 && rise < 1.3) { this.mantled = true; v.y = Math.sqrt(2 * GRAV * (rise + .32)); v.x = -lip.x * 3.4; v.z = -lip.z * 3.4; this.jumped = false; this.game.sfx?.('step'); } } }
    if (gn && v.y - (gc.dynamic && this.pv ? 0 : 0) < 4.5 && !(this.launched > 0)) { if (!was) { // touching down on something that moves: carry on relative to it
        let gx = 0, gz = 0; if (gc.belt) { gx = gc.belt.x; gz = gc.belt.z; } else if (gc.dynamic && gc.on && gc.pm) { t1.copy(p).applyMatrix4(m1.copy(gc.pm).invert()).applyMatrix4(gc.m); const f = 1 / Math.max(.002, this.fdt); gx = clamp((t1.x - p.x) * f, -11, 11); gz = clamp((t1.z - p.z) * f, -11, 11); } v.x -= gx; v.z -= gz; }
      if (!was && vy0 < -9) { this.game.onLand(-vy0); this.sqV = clamp(-vy0 * .62, 4, 14); } this.grounded = true; this.gn = (this.gn || V()).copy(gn); this.ground = gc; this.jumped = false; this.airT = 0; if (v.y < 0) v.y = 0; this.ice = gc.slip || (gc === T && this.level.slipK) || 0; if (gc.stick) this.contactSlow = 1 - gc.stick; }
    else if (was && v.y <= .5 && !(this.launched > 0) && !lifting) { // stick to ground over small bumps & down slopes
      const s = W.ground(p.x, p.y, p.z, R + .42), gap = p.y - s - R; if (gap < .4 && gap > -.1) { p.y -= gap; this.grounded = true; if (W.hit && W.hit !== this.ground) this.ground = W.hit; } else { this.grounded = false; this.ground = null; } }
    else { this.grounded = false; if (!(this.coyote > 0)) this.ground = null; }
    if (was && !this.grounded && !this.jumped && !(this.launched > 0)) { v.x += B.x; v.z += B.z; }
    // grab climbable walls when pushing into them
    if (wall && !this.climb && this.climbCd <= 0 && this.stun <= 0) { const into = -(ix * wall.x + iz * wall.z); if (into > .35 && (!this.grounded || into > .55)) { this.climb = true; this.wallN = V().copy(wall); this.cv = this.cv || V(); this.cv.set(0, 2, 0); this.grounded = false; this.ground = null; this.jumped = false; } }
  }
}
