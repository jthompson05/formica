import * as THREE from 'three';
import { clamp, lerp, noise2 } from '../world/geo.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), d = V(), o = V(), side = V(), q = V();

export class CameraRig {
  constructor(cam, game) { this.cam = cam; this.game = game; this.yaw = 0; this.pitch = .30; this.dist = 7.4; this.cd = 7.4; this.tgt = V(); this.shake = 0; this.idle = 9; this.sens = 1; this.inv = 1; this.fov = 58; this.t = 0; this.lift = 0; }
  snap(yaw) { this.yaw = yaw; this.pitch = .30; this.tgt.copy(this.game.player.pos); this.tgt.y += .8; this.cd = this.dist; this.idle = 9; this.lift = 0; }
  rumble(dt, c) { if (this.shake > .001) { const s = Math.min(1.5, this.shake); c.position.x += (noise2(this.t * 22, 1) - .5) * s; c.position.y += (noise2(this.t * 22, 9) - .5) * s; c.position.z += (noise2(this.t * 22, 17) - .5) * s; this.shake *= Math.exp(-dt * 5.5); } }
  look(dx, dy) { this.yaw -= dx * .0024 * this.sens; this.pitch = clamp(this.pitch + dy * .0021 * this.sens * this.inv, -.42, 1.25); this.idle = 0; }
  update(dt, w) {
    const p = this.game.player, c = this.cam; this.t += dt; this.idle += dt; const sp = Math.hypot(p.vel.x, p.vel.z), B = this.game.boss && this.game.boss.state ? this.game.boss : null;
    if (B && (B.state === 1 || B.state === 3)) { // introductions and endings get their own shot: low and close, drifting round the boss
      const k = B.state === 1 ? 1 - Math.exp(-dt * 3.4) : 1 - Math.exp(-dt * 2.6), a = Math.atan2(p.pos.x - B.pos.x, p.pos.z - B.pos.z) + (B.state === 1 ? .55 - B.tm * .16 : .3 + B.tm * .25), D = B.scale * (B.state === 1 ? 3.7 : 4.2); o.set(B.pos.x + Math.sin(a) * D, B.fy + B.scale * (B.state === 1 ? .95 : 1.5), B.pos.z + Math.cos(a) * D); c.position.lerp(o, k); const gy = w.height(c.position.x, c.position.z) + .5; if (c.position.y < gy) c.position.y = gy; this.bl ||= V().copy(this.tgt); this.bl.lerp(q.set(B.pos.x, B.fy + B.scale * .72, B.pos.z), 1 - Math.exp(-dt * 6)); this.rumble(dt, c); c.up.set(0, 1, 0); c.lookAt(this.bl); if (c.fov !== 50) { c.fov = this.fov = 50; c.updateProjectionMatrix(); } this.yaw = Math.atan2(B.pos.x - p.pos.x, B.pos.z - p.pos.z); this.tgt.copy(p.pos).y += .95; this.pitch = .42; return;
    } this.bl = null; this.duel = (this.duel || 0) + ((B ? 1 : 0) - (this.duel || 0)) * Math.min(1, dt * 2.5);
    if (B && this.idle > .55) { let e = Math.atan2(B.pos.x - p.pos.x, B.pos.z - p.pos.z) - this.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); const dz = Math.max(0, Math.abs(e) - .22) * Math.sign(e); this.yaw += dz * Math.min(1, dt * 2.6) * Math.min(1, (this.idle - .55) * 2); this.pitch += (.46 - this.pitch) * dt * 1.2; }
    // gentle auto-follow once the player leaves the mouse alone
    if (!B && this.idle > 1.1 && sp > 2 && !p.climb) { let e = p.heading - this.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); if (Math.abs(e) < 2.5) this.yaw += e * dt * 1.5 * Math.min(1, (this.idle - 1.1)); this.pitch += (.30 - this.pitch) * dt * .7; }
    const k = 1 - Math.exp(-dt * 11), ky = 1 - Math.exp(-dt * (p.grounded || p.climb ? 8 : 4.5)); this.tgt.x += (p.pos.x + p.vel.x * .07 - this.tgt.x) * k; this.tgt.z += (p.pos.z + p.vel.z * .07 - this.tgt.z) * k; const ty = p.pos.y + .95; this.tgt.y += (ty - this.tgt.y) * ky; if (this.tgt.y - ty > 2.4) this.tgt.y = ty + 2.4; if (ty - this.tgt.y > 2.6) this.tgt.y = ty - 2.6;
    const pe = Math.min(1.3, this.pitch + this.lift), cp = Math.cos(pe); d.set(-Math.sin(this.yaw) * cp, Math.sin(pe), -Math.cos(this.yaw) * cp); let L = this.dist + clamp(sp - 8, 0, 5) * .12 + this.duel * 3.4, hit = B ? 1e3 : w.ray(this.tgt, d, L + .5, 'cam');
    // whisker rays soften occlusion pops around thin props
    side.set(d.z, 0, -d.x).normalize(); if (!B) for (const s of [-.35, .35]) { o.copy(this.tgt); q.copy(d).multiplyScalar(L).addScaledVector(side, s * 2).normalize(); hit = Math.min(hit, w.ray(o, q, L + .5, 'cam') + .5); }
    const want = Math.max(1.6, Math.min(L, hit - .45)); this.cd = want < this.cd ? lerp(this.cd, want, 1 - Math.exp(-dt * 22)) : lerp(this.cd, want, 1 - Math.exp(-dt * 3.2));
    c.position.copy(this.tgt).addScaledVector(d, this.cd); const gy = w.height(c.position.x, c.position.z) + .45; if (c.position.y < gy) c.position.y = gy; const wa = this.game.level.waterAt(c.position.x, c.position.z); if (wa && c.position.y < wa.y + .3) c.position.y = wa.y + .3;
    if (B) { const x = c.position.x - B.c.x, z = c.position.z - B.c.z, r = Math.hypot(x, z), m = B.r + 1.5; if (r > m) { c.position.x = B.c.x + x / r * m; c.position.z = B.c.z + z / r * m; c.position.y += Math.min(3.4, (r - m) * .42); } } // duels stay inside the ring: back to the wall, the view climbs instead of leaving
    { // never lose the ant behind a ledge: rise until it is in plain sight again
      o.copy(p.pos); o.y += .35; q.subVectors(c.position, o); const D = q.length(); q.multiplyScalar(1 / D); const lost = !p.dead && w.ray(o, q, D, 'cam') < D - .5; this.lift = clamp(this.lift + (lost ? dt * 3.2 : -dt * .45), 0, .85); }
    this.rumble(dt, c);
    c.up.set(0, 1, 0); q.copy(this.tgt); if (this.duel > .01 && (B || this.lb)) { const T = B ? (this.lb ||= V()).set(B.pos.x, B.fy + 1.4, B.pos.z) : this.lb, dd = Math.hypot(T.x - q.x, T.z - q.z) || 1, k = Math.min(.40, 4.8 / dd) * this.duel; q.lerp(T, k); } if (this.cd < 3) q.y += (3 - this.cd) * .2; c.lookAt(q); const f = 58 + clamp(sp - 9, 0, 6) * 1.1; this.fov += (f - this.fov) * Math.min(1, dt * 4); if (Math.abs(c.fov - this.fov) > .02) { c.fov = this.fov; c.updateProjectionMatrix(); }
  }
}
