import * as THREE from 'three';

/* Small, allocation-free collision library: sphere vs triangle meshes (own BVH) + heightfield. */

class BVH { // flattened AABB tree over triangles
  constructor(geo) {
    const P = geo.attributes.position, I = geo.index, n = I.count / 3; this.pos = P.array; this.idx = I.array; this.order = new Uint32Array(n); const c = new Float32Array(n * 3), b = new Float32Array(n * 6);
    for (let t = 0; t < n; t++) { this.order[t] = t; for (let k = 0; k < 3; k++) { let mn = 1e9, mx = -1e9; for (let v = 0; v < 3; v++) { const q = this.pos[this.idx[t * 3 + v] * 3 + k]; if (q < mn) mn = q; if (q > mx) mx = q; } b[t * 6 + k] = mn; b[t * 6 + 3 + k] = mx; c[t * 3 + k] = (mn + mx) / 2; } }
    const nodes = [], O = this.order; // node: 6 bounds, start, count (count=0 -> inner, start=right child)
    const build = (s, e) => {
      const id = nodes.length / 8; nodes.push(1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0, 0); const cm = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let i = s; i < e; i++) { const t = O[i]; for (let k = 0; k < 3; k++) { nodes[id * 8 + k] = Math.min(nodes[id * 8 + k], b[t * 6 + k]); nodes[id * 8 + 3 + k] = Math.max(nodes[id * 8 + 3 + k], b[t * 6 + 3 + k]); cm[k] = Math.min(cm[k], c[t * 3 + k]); cm[3 + k] = Math.max(cm[3 + k], c[t * 3 + k]); } }
      if (e - s <= 6) { nodes[id * 8 + 6] = s; nodes[id * 8 + 7] = e - s; return id; }
      let ax = 0; for (let k = 1; k < 3; k++) if (cm[3 + k] - cm[k] > cm[3 + ax] - cm[ax]) ax = k; const mid = (cm[ax] + cm[3 + ax]) / 2; let i = s, j = e - 1; while (i <= j) { if (c[O[i] * 3 + ax] < mid) i++; else { const q = O[i]; O[i] = O[j]; O[j] = q; j--; } } if (i === s || i === e) i = (s + e) >> 1;
      build(s, i); const r = build(i, e); nodes[id * 8 + 6] = r; return id;
    }; build(0, n); this.nodes = new Float32Array(nodes); this.n = n;
  }
}
const bvhCache = new WeakMap(); export const bvhOf = g => { let b = bvhCache.get(g); if (!b) bvhCache.set(g, b = new BVH(g)); return b; };

const stack = new Int32Array(64), cp = [0, 0, 0];
function closestTri(px, py, pz, a, b, c, o) { // Ericson, Real-Time Collision Detection
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2], acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2]; let x = px - a[0], y = py - a[1], z = pz - a[2]; const d1 = abx * x + aby * y + abz * z, d2 = acx * x + acy * y + acz * z; if (d1 <= 0 && d2 <= 0) { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; return; }
  x = px - b[0]; y = py - b[1]; z = pz - b[2]; const d3 = abx * x + aby * y + abz * z, d4 = acx * x + acy * y + acz * z; if (d3 >= 0 && d4 <= d3) { o[0] = b[0]; o[1] = b[1]; o[2] = b[2]; return; }
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); o[0] = a[0] + v * abx; o[1] = a[1] + v * aby; o[2] = a[2] + v * abz; return; }
  x = px - c[0]; y = py - c[1]; z = pz - c[2]; const d5 = abx * x + aby * y + abz * z, d6 = acx * x + acy * y + acz * z; if (d6 >= 0 && d5 <= d6) { o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; return; }
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); o[0] = a[0] + w * acx; o[1] = a[1] + w * acy; o[2] = a[2] + w * acz; return; }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); o[0] = b[0] + w * (c[0] - b[0]); o[1] = b[1] + w * (c[1] - b[1]); o[2] = b[2] + w * (c[2] - b[2]); return; }
  const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn; o[0] = a[0] + abx * v + acx * w; o[1] = a[1] + aby * v + acy * w; o[2] = a[2] + abz * v + acz * w;
}
const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], tmpV = new THREE.Vector3(), tmpM = new THREE.Matrix4();

export class Collider {
  constructor(geo, matrix, o = {}) { this.geo = geo; this.bvh = bvhOf(geo); this.m = matrix.clone(); this.im = matrix.clone().invert(); this.pm = matrix.clone(); this.on = true; this.dynamic = false; this.climb = false; this.slip = 0; this.ent = null; this.stick = 0; this.box = new THREE.Box3(); Object.assign(this, o); this.refresh(); }
  refresh() { this.box.copy(this.geo.boundingBox).applyMatrix4(this.m); }
  set(matrix) { this.pm.copy(this.m); this.m.copy(matrix); this.im.copy(matrix).invert(); this.refresh(); }
  // deepest contact of sphere; writes {nx,ny,nz,d(epth),px,py,pz}
  sphere(x, y, z, r, out) {
    const im = this.im.elements, m = this.m.elements, lx = im[0] * x + im[4] * y + im[8] * z + im[12], ly = im[1] * x + im[5] * y + im[9] * z + im[13], lz = im[2] * x + im[6] * y + im[10] * z + im[14];
    const ex = r * Math.hypot(im[0], im[4], im[8]), ey = r * Math.hypot(im[1], im[5], im[9]), ez = r * Math.hypot(im[2], im[6], im[10]), N = this.bvh.nodes, O = this.bvh.order, I = this.bvh.idx, P = this.bvh.pos; let sp = 0, best = r * r, hit = false; stack[sp++] = 0;
    while (sp) {
      const i = stack[--sp] * 8; if (N[i] > lx + ex || N[i + 3] < lx - ex || N[i + 1] > ly + ey || N[i + 4] < ly - ey || N[i + 2] > lz + ez || N[i + 5] < lz - ez) continue;
      const cnt = N[i + 7]; if (!cnt) { stack[sp++] = N[i + 6]; stack[sp++] = i / 8 + 1; continue; }
      for (let q = N[i + 6], e = q + cnt; q < e; q++) { const t = O[q] * 3; for (let k = 0; k < 3; k++) { const v = I[t + k] * 3, X = P[v], Y = P[v + 1], Z = P[v + 2], T = k === 0 ? A : k === 1 ? B : C; T[0] = m[0] * X + m[4] * Y + m[8] * Z + m[12]; T[1] = m[1] * X + m[5] * Y + m[9] * Z + m[13]; T[2] = m[2] * X + m[6] * Y + m[10] * Z + m[14]; }
        closestTri(x, y, z, A, B, C, cp); const dx = x - cp[0], dy = y - cp[1], dz = z - cp[2], d2 = dx * dx + dy * dy + dz * dz; if (d2 < best) { best = d2; hit = true; const d = Math.sqrt(d2); out.px = cp[0]; out.py = cp[1]; out.pz = cp[2]; if (d > 1e-5) { out.nx = dx / d; out.ny = dy / d; out.nz = dz / d; } else { out.nx = 0; out.ny = 1; out.nz = 0; } out.d = r - d; } }
    }
    return hit;
  }
  ray(ox, oy, oz, dx, dy, dz, max) { // world-space ray, returns distance or -1; normal in rn
    const im = this.im.elements, lx = im[0] * ox + im[4] * oy + im[8] * oz + im[12], ly = im[1] * ox + im[5] * oy + im[9] * oz + im[13], lz = im[2] * ox + im[6] * oy + im[10] * oz + im[14], ux = im[0] * dx + im[4] * dy + im[8] * dz, uy = im[1] * dx + im[5] * dy + im[9] * dz, uz = im[2] * dx + im[6] * dy + im[10] * dz;
    const N = this.bvh.nodes, O = this.bvh.order, I = this.bvh.idx, P = this.bvh.pos, ix = 1 / (ux || 1e-12), iy = 1 / (uy || 1e-12), iz = 1 / (uz || 1e-12); let sp = 0, best = max, hit = false; stack[sp++] = 0;
    while (sp) {
      const i = stack[--sp] * 8, t1 = (N[i] - lx) * ix, t2 = (N[i + 3] - lx) * ix, t3 = (N[i + 1] - ly) * iy, t4 = (N[i + 4] - ly) * iy, t5 = (N[i + 2] - lz) * iz, t6 = (N[i + 5] - lz) * iz, tn = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6)), tf = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6)); if (tf < 0 || tn > tf || tn > best) continue;
      const cnt = N[i + 7]; if (!cnt) { stack[sp++] = N[i + 6]; stack[sp++] = i / 8 + 1; continue; }
      for (let q = N[i + 6], e = q + cnt; q < e; q++) { const t = O[q] * 3, a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2], hx = uy * e2z - uz * e2y, hy = uz * e2x - ux * e2z, hz = ux * e2y - uy * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-12) continue; const f = 1 / det, sx = lx - P[a], sy = ly - P[a + 1], sz = lz - P[a + 2], u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (ux * qx + uy * qy + uz * qz); if (v < 0 || u + v > 1) continue; const d = f * (e2x * qx + e2y * qy + e2z * qz); if (d > 1e-4 && d < best) { best = d; hit = true; } }
    }
    return hit ? best : -1;
  }
}

export class World {
  constructor() { this.statics = []; this.dyn = []; this.grid = new Map(); this.cell = 8; this.terrain = null; this.stamp = 0; this.killY = -40; this.out = { nx: 0, ny: 0, nz: 0, d: 0, px: 0, py: 0, pz: 0 }; }
  add(c) {
    if (c.dynamic) { this.dyn.push(c); return c; } this.statics.push(c); const s = this.cell, b = c.box; c.stamp = 0;
    for (let x = Math.floor(b.min.x / s); x <= Math.floor(b.max.x / s); x++) for (let z = Math.floor(b.min.z / s); z <= Math.floor(b.max.z / s); z++) { const k = x * 4096 + z; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(c); } return c;
  }
  remove(c) { c.on = false; const i = this.dyn.indexOf(c); if (i >= 0) this.dyn.splice(i, 1); }
  // calls fn(collider, contact) for each touching collider
  query(x, y, z, r, fn) {
    const s = this.cell, st = ++this.stamp, o = this.out;
    for (let X = Math.floor((x - r) / s); X <= Math.floor((x + r) / s); X++) for (let Z = Math.floor((z - r) / s); Z <= Math.floor((z + r) / s); Z++) { const l = this.grid.get(X * 4096 + Z); if (l) for (const c of l) { if (c.stamp === st || !c.on) continue; c.stamp = st; const b = c.box; if (b.min.x > x + r || b.max.x < x - r || b.min.y > y + r || b.max.y < y - r || b.min.z > z + r || b.max.z < z - r) continue; if (c.sphere(x, y, z, r, o)) fn(c, o); } }
    for (const c of this.dyn) { if (!c.on) continue; const b = c.box; if (b.min.x > x + r || b.max.x < x - r || b.min.y > y + r || b.max.y < y - r || b.min.z > z + r || b.max.z < z - r) continue; if (c.sphere(x, y, z, r, o)) fn(c, o); }
  }
  height(x, z) { return this.terrain ? this.terrain.height(x, z) : -1e3; }
  ray(o, d, max, skip) { // nearest hit distance against everything (or max)
    let best = max; const s = this.cell, st = ++this.stamp, x0 = Math.min(o.x, o.x + d.x * max), x1 = Math.max(o.x, o.x + d.x * max), z0 = Math.min(o.z, o.z + d.z * max), z1 = Math.max(o.z, o.z + d.z * max), y0 = Math.min(o.y, o.y + d.y * max), y1 = Math.max(o.y, o.y + d.y * max); this.hit = null;
    const test = c => { const b = c.box; if (!c.on || c === skip || c.noCam && skip === 'cam' || b.min.x > x1 || b.max.x < x0 || b.min.y > y1 || b.max.y < y0 || b.min.z > z1 || b.max.z < z0) return; const t = c.ray(o.x, o.y, o.z, d.x, d.y, d.z, best); if (t >= 0) { best = t; this.hit = c; } };
    for (let X = Math.floor(x0 / s); X <= Math.floor(x1 / s); X++) for (let Z = Math.floor(z0 / s); Z <= Math.floor(z1 / s); Z++) { const l = this.grid.get(X * 4096 + Z); if (l) for (const c of l) if (c.stamp !== st) { c.stamp = st; test(c); } }
    for (const c of this.dyn) test(c);
    if (this.terrain) { if (d.y < -.98) { const h = o.y - this.height(o.x, o.z); if (h >= 0 && h < best) { best = h; this.hit = this.terrain; } } else { const n = Math.ceil(best / .7); let pt = 0; for (let i = 1; i <= n; i++) { const t = best * i / n; if (o.y + d.y * t < this.height(o.x + d.x * t, o.z + d.z * t)) { best = (pt + t) / 2; this.hit = this.terrain; break; } pt = t; } } }
    return best;
  }
  ground(x, y, z, max = 6) { return y - this.ray(tmpV.set(x, y, z), DOWN, max); }
}
const DOWN = new THREE.Vector3(0, -1, 0);

export class Terrain { // regular heightfield; same triangulation as the render mesh
  constructor(x0, z0, cell, nx, nz) { Object.assign(this, { x0, z0, cell, nx, nz }); this.h = new Float32Array(nx * nz); this.on = true; this.isTerrain = true; }
  at(i, j) { return this.h[(j < 0 ? 0 : j >= this.nz ? this.nz - 1 : j) * this.nx + (i < 0 ? 0 : i >= this.nx ? this.nx - 1 : i)]; }
  height(x, z) { const u = (x - this.x0) / this.cell, v = (z - this.z0) / this.cell, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, h00 = this.at(i, j), h11 = this.at(i + 1, j + 1); return a > b ? h00 + (this.at(i + 1, j) - h00) * a + (h11 - this.at(i + 1, j)) * b : h00 + (h11 - this.at(i, j + 1)) * a + (this.at(i, j + 1) - h00) * b; }
  normal(x, z, out) { const e = this.cell * .6, a = this.height(x - e, z) - this.height(x + e, z), b = this.height(x, z - e) - this.height(x, z + e); return out.set(a, 2 * e, b).normalize(); }
}
