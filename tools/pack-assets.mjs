// Turns the raw CC0 downloads into small, GPU-friendly packs.
// usage: node tools/pack-assets.mjs <rawDir> <outDir> [tex|model|env|leaf|proc ...]
//  * normal.xy + roughness are packed into ONE texture (1/3 fewer fetches + less VRAM)
//  * AO is baked into albedo, metalness (if any) goes into albedo alpha
//  * photogrammetry is decimated 20-100x and quantised to 16 bytes/vertex
//  * HDRIs are bokeh-blurred like a macro lens would see them, sun removed, SH precomputed
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import sharp from 'sharp';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import { TEXTURES, MODELS, HDRIS } from './asset-list.mjs';

const RAW = process.argv[2], OUT = process.argv[3];
const only = process.argv.slice(4);
const want = k => !only.length || only.includes(k);
fs.mkdirSync(OUT, { recursive: true });
const mf = p => `${OUT}/${p}`;
const save = (p, b) => fs.writeFileSync(mf(p), b);
const loadRaw = async (f, w, h, ch = 3) => {
  let s = sharp(f).resize(w, h, { fit: 'fill', kernel: 'lanczos3' });
  s = ch === 1 ? s.greyscale().removeAlpha() : s.removeAlpha();
  const { data, info } = await s.toColourspace(ch === 1 ? 'b-w' : 'srgb').raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== ch) { const o = Buffer.alloc(w * h * ch); for (let i = 0; i < w * h; i++) for (let c = 0; c < ch; c++) o[i * ch + c] = data[i * info.channels + Math.min(c, info.channels - 1)]; return o; }
  return data;
};
const nrOut = (buf, w, h, name, q = 58) => sharp(buf, { raw: { width: w, height: h, channels: 3 } }).avif({ quality: q, chromaSubsampling: '4:4:4', effort: 4 }).toFile(mf(name + '_n.avif'));
const ex = f => fs.existsSync(f) ? f : null;

/* ---------------------------------------------------------------- textures */
async function packTexture(name, { id, size }) {
  const d = `${RAW}/tex/${id}`, S = size, N = S * S;
  const [diff, nor] = await Promise.all([loadRaw(`${d}/diff.jpg`, S, S), loadRaw(`${d}/nor.jpg`, S, S)]);
  let rough, ao, metal = null;
  if (ex(`${d}/rough.jpg`)) rough = await loadRaw(`${d}/rough.jpg`, S, S, 1);
  else { const arm = await loadRaw(`${d}/arm.jpg`, S, S); rough = Buffer.alloc(N); for (let i = 0; i < N; i++) rough[i] = arm[i * 3 + 1]; }
  if (ex(`${d}/ao.jpg`)) ao = await loadRaw(`${d}/ao.jpg`, S, S, 1);
  if (ex(`${d}/metal.jpg`)) metal = await loadRaw(`${d}/metal.jpg`, S, S, 1);
  if (metal) { let m = 0; for (const v of metal) m += v; if (m / N / 255 < 0.02) metal = null; } // fully dielectric: drop the channel
  const nr = Buffer.alloc(N * 3), col = Buffer.alloc(N * (metal ? 4 : 3)), ch = metal ? 4 : 3;
  let mean = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    nr[i * 3] = nor[i * 3]; nr[i * 3 + 1] = nor[i * 3 + 1]; nr[i * 3 + 2] = rough[i];
    const a = ao ? 0.35 + 0.65 * ao[i] / 255 : 1;
    let r = diff[i * 3] * a, g = diff[i * 3 + 1] * a, b = diff[i * 3 + 2] * a;
    if (name === 'gingham') { const t = r; r = g * 1.02; g = t * 0.82; b = b * 0.8; } // green picnic cloth -> classic red
    col[i * ch] = Math.min(255, r); col[i * ch + 1] = Math.min(255, g); col[i * ch + 2] = Math.min(255, b);
    if (metal) col[i * ch + 3] = metal[i];
    mean[0] += r; mean[1] += g; mean[2] += b;
  }
  await Promise.all([
    sharp(col, { raw: { width: S, height: S, channels: ch } }).webp({ quality: 80, smartSubsample: true, exact: true, effort: 5, alphaQuality: 80 }).toFile(mf(name + '_c.webp')),
    nrOut(nr, S, S, name)]);
  return { metal: !!metal, mean: mean.map(v => +(v / N / 255).toFixed(3)) };
}

/* ---------------------------------------------------------------- models */
function mulMat(a, b) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }
function nodeMat(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}
function readAcc(g, bins, i) {
  const a = g.accessors[i], bv = g.bufferViews[a.bufferView], buf = bins[bv.buffer], nc = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const cs = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType], st = bv.byteStride || nc * cs, off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const out = a.componentType === 5126 ? new Float32Array(a.count * nc) : new Uint32Array(a.count * nc);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < nc; c++) { const p = off + k * st + c * cs; out[k * nc + c] = a.componentType === 5126 ? dv.getFloat32(p, true) : cs === 4 ? dv.getUint32(p, true) : cs === 2 ? dv.getUint16(p, true) : dv.getUint8(p); }
  return out;
}
const chunks = []; let chunkOff = 0;
const pushBin = ta => { const b = Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength); const pad = (4 - b.length % 4) % 4; chunks.push(b, Buffer.alloc(pad)); const o = chunkOff; chunkOff += b.length + pad; return o; };

async function packModel(name, cfg) {
  const d = `${RAW}/model/${cfg.id}`, g = JSON.parse(fs.readFileSync(`${d}/model.gltf`));
  const bins = g.buffers.map(b => fs.readFileSync(`${d}/${decodeURIComponent(b.uri)}`));
  const pieces = [];
  const visit = (i, M) => {
    const n = g.nodes[i], W = mulMat(M, nodeMat(n));
    if (n.mesh != null) for (const p of g.meshes[n.mesh].primitives) {
      if (p.material > 0 && name === 'lighter') continue;
      const pos = readAcc(g, bins, p.attributes.POSITION), nor = readAcc(g, bins, p.attributes.NORMAL), uv = readAcc(g, bins, p.attributes.TEXCOORD_0), idx = readAcc(g, bins, p.indices);
      const P = new Float32Array(pos.length), Q = new Float32Array(nor.length);
      for (let k = 0; k < pos.length; k += 3) for (let r = 0; r < 3; r++) {
        P[k + r] = W[r] * pos[k] + W[4 + r] * pos[k + 1] + W[8 + r] * pos[k + 2] + W[12 + r];
        Q[k + r] = W[r] * nor[k] + W[4 + r] * nor[k + 1] + W[8 + r] * nor[k + 2];
      }
      pieces.push({ name: n.name, pos: P, nor: Q, uv, idx: new Uint32Array(idx) });
    }
    (n.children || []).forEach(c => visit(c, W));
  };
  g.scenes[g.scene || 0].nodes.forEach(i => visit(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  let list = pieces.sort((a, b) => a.name < b.name ? -1 : 1);
  if (!cfg.split) { // merge all parts into one piece
    let nv = 0, ni = 0; pieces.forEach(p => { nv += p.pos.length / 3; ni += p.idx.length; });
    const m = { name, pos: new Float32Array(nv * 3), nor: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), idx: new Uint32Array(ni) }; let v = 0, q = 0;
    for (const p of pieces) { m.pos.set(p.pos, v * 3); m.nor.set(p.nor, v * 3); m.uv.set(p.uv, v * 2); for (let k = 0; k < p.idx.length; k++) m.idx[q++] = p.idx[k] + v; v += p.pos.length / 3; }
    list = [m];
  }
  if (cfg.max) list = list.slice(0, cfg.max);
  const out = [];
  for (const p of list) {
    const nv = p.pos.length / 3, tris0 = p.idx.length / 3, target = Math.min(p.idx.length, cfg.tris * 3);
    const attr = new Float32Array(nv * 5);
    for (let i = 0; i < nv; i++) { attr[i * 5] = p.nor[i * 3]; attr[i * 5 + 1] = p.nor[i * 3 + 1]; attr[i * 5 + 2] = p.nor[i * 3 + 2]; attr[i * 5 + 3] = p.uv[i * 2]; attr[i * 5 + 4] = p.uv[i * 2 + 1]; }
    let idx = p.idx, err = 0;
    if (idx.length > target) {
      [idx, err] = MeshoptSimplifier.simplifyWithAttributes(p.idx, p.pos, 3, attr, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, target, 0.08, cfg.plant ? [] : []);
      if (idx.length > target * 1.6) { const [i2, e2] = MeshoptSimplifier.simplify(p.idx, p.pos, 3, target, 0.3, ['Prune']); if (i2.length < idx.length) { idx = i2; err = e2; } }
      if (idx.length > target * 2.2) { const [i3, e3] = MeshoptSimplifier.simplifySloppy(p.idx, p.pos, 3, null, target * 1.3 | 0, 0.1); if (i3.length > 60) { idx = i3; err = e3; } }
    }
    idx = new Uint32Array(idx);
    const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, false);
    // compact + normalise: base on y=0, xz centred, longest side = 1
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < nv; i++) if (remap[i] !== 0xffffffff) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], p.pos[i * 3 + c]); mx[c] = Math.max(mx[c], p.pos[i * 3 + c]); }
    const ext = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], L = Math.max(...ext);
    const cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2;
    const Q = new Int16Array(unique * 4), Nn = new Int8Array(unique * 4), U = new Float32Array(unique * 2);
    for (let i = 0; i < nv; i++) {
      const o = remap[i]; if (o === 0xffffffff) continue;
      Q[o * 4] = Math.round((p.pos[i * 3] - cx) / L * 32767); Q[o * 4 + 1] = Math.round((p.pos[i * 3 + 1] - mn[1]) / L * 32767); Q[o * 4 + 2] = Math.round((p.pos[i * 3 + 2] - cz) / L * 32767);
      const l = Math.hypot(p.nor[i * 3], p.nor[i * 3 + 1], p.nor[i * 3 + 2]) || 1;
      for (let c = 0; c < 3; c++) Nn[o * 4 + c] = Math.round(p.nor[i * 3 + c] / l * 127);
      U[o * 2] = p.uv[i * 2]; U[o * 2 + 1] = p.uv[i * 2 + 1];
    }
    const I = unique < 65536 ? new Uint16Array(idx) : idx;
    out.push({ n: p.name, nv: unique, ni: I.length, p: pushBin(Q), q: pushBin(Nn), u: pushBin(U), i: pushBin(I), dim: ext.map(e => +(e / L).toFixed(4)) });
    console.log(`  ${name}/${p.name}: ${tris0 | 0} -> ${idx.length / 3} tris, ${unique} verts, err ${(err * 100).toFixed(1)}%`);
  }
  // textures
  const T = cfg.tex, N = T * T, img = k => { const m = fs.readdirSync(`${d}/textures`).find(f => f.toLowerCase().includes(k)); return m && `${d}/textures/${m}`; };
  const diff = await loadRaw(img('_diff'), T, T), nor = img('_nor_gl') ? await loadRaw(img('_nor_gl'), T, T) : null;
  const arm = img('_arm') ? await loadRaw(img('_arm'), T, T) : null, rough = !arm && img('_rough') ? await loadRaw(img('_rough'), T, T, 1) : null;
  const alpha = cfg.plant ? await loadRaw(`${d}/alpha.img`, T, T, 1) : null;
  let mm = 0; if (arm && !cfg.plant) { for (let i = 0; i < N; i++) mm += arm[i * 3 + 2]; mm /= N * 255; }
  const metal = mm > 0.02, ch = metal || alpha ? 4 : 3, col = Buffer.alloc(N * ch), nr = Buffer.alloc(N * 3);
  for (let i = 0; i < N; i++) {
    const a = arm ? 0.4 + 0.6 * arm[i * 3] / 255 : 1;
    for (let c = 0; c < 3; c++) col[i * ch + c] = diff[i * 3 + c] * a;
    if (ch === 4) col[i * ch + 3] = alpha ? alpha[i] : arm[i * 3 + 2];
    nr[i * 3] = nor ? nor[i * 3] : 128; nr[i * 3 + 1] = nor ? nor[i * 3 + 1] : 128; nr[i * 3 + 2] = arm ? arm[i * 3 + 1] : rough ? rough[i] : 140;
  }
  await Promise.all([
    sharp(col, { raw: { width: T, height: T, channels: ch } }).webp({ quality: 80, smartSubsample: true, exact: true, effort: 5, alphaQuality: 70 }).toFile(mf(`m_${name}_c.webp`)),
    nrOut(nr, T, T, `m_${name}`, 55)]);
  return { pieces: out, metal, plant: !!cfg.plant };
}

/* ---------------------------------------------------------------- HDRI */
function readHDR(f) {
  const b = fs.readFileSync(f); let p = 0, line = () => { let s = ''; while (b[p] !== 10) s += String.fromCharCode(b[p++]); p++; return s; };
  while (line() !== ''); const [, H, , W] = line().split(' ').map((v, i) => i % 2 ? +v : v);
  const o = new Float32Array(W * H * 3), sl = new Uint8Array(W * 4);
  for (let y = 0; y < H; y++) {
    p += 4;
    for (let c = 0; c < 4; c++) for (let x = 0; x < W;) { let n = b[p++]; if (n > 128) { n -= 128; const v = b[p++]; while (n--) sl[c * W + x++] = v; } else while (n--) sl[c * W + x++] = b[p++]; }
    for (let x = 0; x < W; x++) { const e = sl[3 * W + x], s = e ? Math.pow(2, e - 136) : 0; for (let c = 0; c < 3; c++) o[(y * W + x) * 3 + c] = sl[c * W + x] * s; }
  }
  return { W, H, d: o };
}
const ENVCFG = { garden: { blur: 9 }, mossy: { blur: 9 }, overcast: { blur: 7 }, meadow: { blur: 8 }, desert: { blur: 6 }, dusk: { blur: 7 }, kitchen: { blur: 9 }, workshop: { blur: 8 }, autumn: { blur: 9 }, night: { blur: 3 } };
export const ENV_RANGE = 16;
async function packEnv(name, id) {
  const { W, H, d } = readHDR(`${RAW}/hdri/${id}.hdr`);
  const lum = i => 0.2126 * d[i * 3] + 0.7152 * d[i * 3 + 1] + 0.0722 * d[i * 3 + 2];
  // brightest region = sun/key light
  let best = 0, bi = 0; for (let i = 0; i < W * H; i++) { const l = lum(i); if (l > best) { best = l; bi = i; } }
  const bx = bi % W, by = bi / W | 0, sunEl = 90 - (by + .5) / H * 180, sunAz = (bx + .5) / W * 360;
  // irradiance level for normalisation (sun clamped: it is a real shadow-casting light in game)
  let avg = 0, ws = 0; for (let y = 0; y < H; y++) { const w = Math.sin((y + .5) / H * Math.PI); for (let x = 0; x < W; x++) { avg += Math.min(lum(y * W + x), 1e3) * w; ws += w; } } avg /= ws;
  let med = []; for (let i = 0; i < W * H; i += 37) med.push(lum(i)); med.sort((a, b) => a - b); const p95 = med[med.length * .95 | 0];
  const cl = Math.max(p95 * 4, 1e-4); let m2 = 0;
  for (let y = 0; y < H; y++) { const w = Math.sin((y + .5) / H * Math.PI); for (let x = 0; x < W; x++) { const i = y * W + x, l = lum(i); if (l > cl) for (let c = 0; c < 3; c++) d[i * 3 + c] *= cl / l; m2 += Math.min(l, cl) * w; } } m2 /= ws;
  const k = 0.5 / m2; for (let i = 0; i < d.length; i++) d[i] *= k;
  // SH L2, cosine-convolved, divided by PI so shader just multiplies by albedo
  const sh = Array.from({ length: 9 }, () => [0, 0, 0]), A = [1, 2 / 3, 2 / 3, 2 / 3, .25, .25, .25, .25, .25];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    const th = (y + .5) / H * Math.PI, ph = (x + .5) / W * 2 * Math.PI, dir = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
    const w = Math.sin(th) * (2 * Math.PI / (W / 2)) * (Math.PI / (H / 2)), [X, Y, Z] = dir;
    const b = [.282095, .488603 * Y, .488603 * Z, .488603 * X, 1.092548 * X * Y, 1.092548 * Y * Z, .315392 * (3 * Z * Z - 1), 1.092548 * X * Z, .546274 * (X * X - Y * Y)];
    for (let j = 0; j < 9; j++) for (let c = 0; c < 3; c++) sh[j][c] += d[(y * W + x) * 3 + c] * b[j] * w;
  }
  const basisK = [.282095, .488603, .488603, .488603, 1.092548, 1.092548, .315392, 1.092548, .546274];
  const SH = sh.map((v, j) => v.map(c => +(c * A[j] * basisK[j]).toFixed(5)));
  // bokeh disc blur (macro depth of field), latitude-aware
  const R = ENVCFG[name].blur, o = new Float32Array(d.length), taps = [];
  for (let r = 1; r <= 5; r++) for (let a = 0; a < r * 7; a++) { const t = a / (r * 7) * Math.PI * 2; taps.push([Math.cos(t) * r / 5 * R, Math.sin(t) * r / 5 * R]); } taps.push([0, 0]);
  for (let y = 0; y < H; y++) { const sx = 1 / Math.max(.12, Math.sin((y + .5) / H * Math.PI)); for (let x = 0; x < W; x++) { let r = 0, g = 0, b = 0; for (const [u, v] of taps) { const yy = Math.max(0, Math.min(H - 1, Math.round(y + v))), xx = ((Math.round(x + u * sx) % W) + W) % W, i = (yy * W + xx) * 3; r += d[i]; g += d[i + 1]; b += d[i + 2]; } const i = (y * W + x) * 3; o[i] = r / taps.length; o[i + 1] = g / taps.length; o[i + 2] = b / taps.length; } }
  const px = Buffer.alloc(W * H * 3); for (let i = 0; i < o.length; i++) px[i] = Math.round(255 * Math.pow(Math.min(1, o[i] / ENV_RANGE), 1 / 2.6) + (Math.random() - .5) * .8);
  await sharp(px, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 93, smartSubsample: true, effort: 6 }).toFile(mf(`env_${name}.webp`));
  return { sunAz: +sunAz.toFixed(1), sunEl: +sunEl.toFixed(1), sh: SH };
}

/* ---------------------------------------------------------------- leaves */
async function packLeaves() {
  // [set, component index (row-major), rotate CCW]
  const pick = [['LeafSet010', 0, 0], ['LeafSet010', 2, 0], ['LeafSet016', 0, 0], ['LeafSet016', 2, 0], ['LeafSet023', 1, 1], ['LeafSet024', 0, 0], ['LeafSet024', 8, 0], ['LeafSet005', 3, 0]];
  const C = 512, W = C * 4, H = C * 2, col = Buffer.alloc(W * H * 4), nr = Buffer.alloc(W * H * 3, 128), info = [];
  for (let i = 0; i < W * H; i++) nr[i * 3 + 2] = 150;
  for (let k = 0; k < pick.length; k++) {
    const [id, ci, rot] = pick[k], base = [`${RAW}/leaf/${id}/${id}_2K-JPG`, `${RAW}/leaf/${id}/${id}_1K-JPG`].find(b => fs.existsSync(b + '_Color.jpg'));
    const m = await sharp(base + '_Color.jpg').metadata(), w = m.width, h = m.height;
    const op = await loadRaw(base + '_Opacity.jpg', w, h, 1);
    // connected components on a coarse grid
    const g = 8, gw = w / g | 0, gh = h / g | 0, occ = new Uint8Array(gw * gh), lab = new Int32Array(gw * gh).fill(-1), comps = [];
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s = 0; for (let b = 0; b < g; b += 2) for (let a = 0; a < g; a += 2) if (op[(y * g + b) * w + x * g + a] > 100) s++; occ[y * gw + x] = s > 1; }
    for (let i = 0; i < gw * gh; i++) if (occ[i] && lab[i] < 0) { const st = [i], c = { x0: 1e9, y0: 1e9, x1: 0, y1: 0, n: 0 }; lab[i] = comps.length; while (st.length) { const j = st.pop(), x = j % gw, y = j / gw | 0; c.n++; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, q = Y * gw + X; if (X >= 0 && Y >= 0 && X < gw && Y < gh && occ[q] && lab[q] < 0) { lab[q] = comps.length; st.push(q); } } } comps.push(c); }
    const big = comps.filter(c => c.n > gw * gh * .008).sort((a, b) => { const ra = (a.y0 + a.y1) / 2 / gh * 3 | 0, rb = (b.y0 + b.y1) / 2 / gh * 3 | 0; return ra - rb || a.x0 - b.x0; });
    const c = big[Math.min(ci, big.length - 1)], pad = 6, x0 = Math.max(0, c.x0 * g - pad), y0 = Math.max(0, c.y0 * g - pad), cw = Math.min(w - x0, (c.x1 - c.x0 + 1) * g + pad * 2), chh = Math.min(h - y0, (c.y1 - c.y0 + 1) * g + pad * 2);
    const rect = { left: x0, top: y0, width: cw, height: chh }, asp = rot ? chh / cw : cw / chh, fh = asp > 1 ? Math.round((C - 8) / asp) : C - 8, fw = asp > 1 ? C - 8 : Math.round((C - 8) * asp);
    const cut = async (s, n) => { let i = sharp(base + s).extract(rect); if (rot) i = sharp(await i.rotate(270).toBuffer()); i = i.resize(fw, fh, { fit: 'fill' }).removeAlpha(); if (n === 1) i = i.greyscale().toColourspace('b-w'); const { data, info } = await i.raw().toBuffer({ resolveWithObject: true }); return { data, n: info.channels }; };
    const cc = await cut('_Color.jpg', 3), oo = await cut('_Opacity.jpg', 1), nn = await cut('_NormalGL.jpg', 3), rr = await cut('_Roughness.jpg', 1);
    let avg = [0, 0, 0], an = 0; for (let i = 0; i < fw * fh; i++) if (oo.data[i * oo.n] > 200) { an++; for (let q = 0; q < 3; q++) avg[q] += cc.data[i * cc.n + q]; } avg = avg.map(v => v / an);
    const ox = (k % 4) * C + ((C - fw) >> 1), oy = (k / 4 | 0) * C + ((C - fh) >> 1);
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const j = ((k / 4 | 0) * C + y) * W + (k % 4) * C + x; for (let q = 0; q < 3; q++) col[j * 4 + q] = avg[q]; }
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const s = y * fw + x, j = (oy + y) * W + ox + x, a = oo.data[s * oo.n];
      for (let q = 0; q < 3; q++) col[j * 4 + q] = a > 60 ? cc.data[s * cc.n + q] : avg[q];
      col[j * 4 + 3] = a;
      let nx = nn.data[s * nn.n], ny = nn.data[s * nn.n + 1]; if (rot) { const t = nx; nx = 255 - ny; ny = t; }
      if (a > 60) { nr[j * 3] = nx; nr[j * 3 + 1] = ny; nr[j * 3 + 2] = rr.data[s * rr.n]; }
    }
    info.push({ asp: +(fw / fh).toFixed(3), w: +(fw / C).toFixed(3), h: +(fh / C).toFixed(3) });
  }
  await sharp(col, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 84, exact: true, alphaQuality: 85, effort: 5 }).toFile(mf('leaf_c.webp'));
  await nrOut(nr, W, H, 'leaf', 55);
  return info;
}

/* ---------------------------------------------------------------- procedural */
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function perlin(seed, P) { const r = rng(seed), gx = [], gy = []; for (let i = 0; i < P * P; i++) { const a = r() * Math.PI * 2; gx.push(Math.cos(a)); gy.push(Math.sin(a)); } const f = t => t * t * t * (t * (t * 6 - 15) + 10); return (x, y) => { x *= P; y *= P; const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, g = (i, j) => { const q = ((Y + j) % P + P) % P * P + ((X + i) % P + P) % P; return gx[q] * (u - i) + gy[q] * (v - j); }, a = f(u), b = f(v); return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b; }; }
function fbm(seed, P, o, gain = .5) { const n = []; for (let i = 0; i < o; i++) n.push(perlin(seed + i * 17, P << i)); return (x, y) => { let s = 0, a = 1; for (const q of n) { s += q(x, y) * a; a *= gain; } return s; }; }
function worley(seed, P) { const r = rng(seed), px = [], py = []; for (let i = 0; i < P * P; i++) { px.push(r()); py.push(r()); } return (x, y) => { x *= P; y *= P; const X = Math.floor(x), Y = Math.floor(y); let a = 9, b = 9, id = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = ((Y + j) % P + P) % P * P + ((X + i) % P + P) % P, dx = X + i + px[q] - x, dy = Y + j + py[q] - y, d = Math.hypot(dx, dy); if (d < a) { b = a; a = d; id = q; } else if (d < b) b = d; } return [a, b, id]; }; }
const cl8 = v => Math.max(0, Math.min(255, Math.round(v)));
function heightToN(hf, W, H, str, wrap = true) { const o = new Float32Array(W * H * 2); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = d => wrap ? (x + d + W) % W : Math.max(0, Math.min(W - 1, x + d)), Y = d => wrap ? (y + d + H) % H : Math.max(0, Math.min(H - 1, y + d)); let nx = (hf[y * W + X(-1)] - hf[y * W + X(1)]) * str, ny = (hf[Y(1) * W + x] - hf[Y(-1) * W + x]) * str; const l = Math.hypot(nx, ny, 1); o[(y * W + x) * 2] = nx / l; o[(y * W + x) * 2 + 1] = ny / l; } return o; }
async function packProc() {
  const j = [];
  { // general purpose tiling noise: R fbm, G worley cells, B fine fbm, A white
    const S = 256, b = Buffer.alloc(S * S * 4), f = fbm(1, 4, 5), w = worley(5, 12), g = fbm(9, 16, 3), r = rng(3);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, u = x / S, v = y / S; b[i] = cl8(127 + f(u, v) * 150); b[i + 1] = cl8(w(u, v)[0] * 230); b[i + 2] = cl8(127 + g(u, v) * 160); b[i + 3] = r() * 255; }
    j.push(sharp(b, { raw: { width: S, height: S, channels: 4 } }).png({ compressionLevel: 9 }).toFile(mf('noise.png')));
  }
  { // water ripples: normal xy + height
    const S = 512, h = new Float32Array(S * S), r = rng(8), waves = []; for (let i = 0; i < 46; i++) { const a = r() * 6.283, f = 3 + r() * r() * 26, kx = Math.round(Math.cos(a) * f), ky = Math.round(Math.sin(a) * f); waves.push([kx, ky, r() * 6.283, 1 / Math.pow(Math.hypot(kx, ky) + 1, 1.15)]); }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let s = 0; for (const [kx, ky, p, a] of waves) s += Math.pow(.5 + .5 * Math.sin((kx * x + ky * y) / S * 6.2832 + p), 1.6) * a; h[y * S + x] = s; }
    const n = heightToN(h, S, S, 5), b = Buffer.alloc(S * S * 3); let mn = 1e9, mx = -1e9; for (const v of h) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    for (let i = 0; i < S * S; i++) { b[i * 3] = cl8(127.5 + n[i * 2] * 127); b[i * 3 + 1] = cl8(127.5 + n[i * 2 + 1] * 127); b[i * 3 + 2] = cl8((h[i] - mn) / (mx - mn) * 255); }
    j.push(sharp(b, { raw: { width: S, height: S, channels: 3 } }).avif({ quality: 60, chromaSubsampling: '4:4:4' }).toFile(mf('water_n.avif')));
  }
  { // grass blade: parallel veins, midrib, dry tip, blemishes (v=0 root at bottom of image)
    const W = 256, H = 1024, c = Buffer.alloc(W * H * 3), nr = Buffer.alloc(W * H * 3), h = new Float32Array(W * H), f = fbm(21, 3, 5), f2 = fbm(33, 8, 4), r = rng(5), vein = Array.from({ length: 64 }, () => r());
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = 1 - y / H, wob = f(u * .2, v) * .012, U = u + wob, q = U * 40, fr = q - Math.floor(q), ve = Math.pow(Math.abs(Math.sin(q * Math.PI)), .6), big = Math.pow(Math.abs(Math.sin(U * 8 * Math.PI)), .35), mid = Math.exp(-Math.pow((U - .5) / .022, 2));
      const cross = .5 + .5 * Math.sin((v * 260 + vein[Math.floor(q) & 63] * 40) * 2), n = f(u, v), n2 = f2(u * .55, v * .9);
      h[y * W + x] = ve * .5 + big * .8 - mid * 1.4 + cross * .06;
      let g = .62 + .16 * ve + .12 * big + .12 * n + .05 * cross; let R = .30 * g, G = .52 * g, B = .10 * g;
      R += mid * .16; G += mid * .19; B += mid * .07;
      const dry = Math.max(0, Math.min(1, (v - .9) * 8 + n * 1.4)), root = Math.max(0, 1 - v * 5); R = R * (1 - dry) + .50 * g * dry; G = G * (1 - dry) + .40 * g * dry; B = B * (1 - dry) + .18 * g * dry; R += root * .13; G += root * .11; B += root * .07;
      const spot = Math.max(0, Math.min(1, (n2 - .52) * 6) * .75); R = R * (1 - spot) + .26 * spot; G = G * (1 - spot) + .17 * spot; B = B * (1 - spot) + .06 * spot;
      const i = (y * W + x) * 3, ss = z => 255 * Math.pow(Math.max(0, z), 1 / 1.6); c[i] = cl8(ss(R)); c[i + 1] = cl8(ss(G)); c[i + 2] = cl8(ss(B)); nr[i + 2] = cl8(120 + 60 * (1 - ve) + 50 * dry + n * 40);
    }
    const n = heightToN(h, W, H, .9); for (let i = 0; i < W * H; i++) { nr[i * 3] = cl8(127.5 + n[i * 2] * 127); nr[i * 3 + 1] = cl8(127.5 + n[i * 2 + 1] * 127); }
    j.push(sharp(c, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 82 }).toFile(mf('blade_c.webp')), nrOut(nr, W, H, 'blade', 50));
  }
  { // mushroom caps (planar top projection): red fly agaric + brown bolete side by side
    const S = 512, W = S * 2, c = Buffer.alloc(W * S * 3), nr = Buffer.alloc(W * S * 3), h = new Float32Array(W * S), f = fbm(41, 6, 5), f2 = fbm(47, 24, 3), w = worley(52, 9), r = rng(4), sz = Array.from({ length: 81 }, () => .1 + r() * .3);
    for (let y = 0; y < S; y++) for (let x = 0; x < W; x++) {
      const red = x < S, u = (x % S) / S, v = y / S, dx = u - .5, dy = v - .5, d = Math.hypot(dx, dy) * 2, ang = Math.atan2(dy, dx), n = f(u, v), n2 = f2(u, v), i = (y * W + x) * 3; let R, G, B, H = n * .3 + n2 * .1, ro;
      if (red) {
        const [a, , id] = w(u + n * .012, v + n2 * .008), wart = Math.max(0, Math.min(1, (sz[id] - a + n2 * .16) * 14)), rim = Math.max(0, d - .72) * 2.2;
        R = .72 + .1 * n - d * .1 + rim * .18; G = .07 + .05 * n + rim * .3; B = .025 + rim * .05; ro = 75 + 40 * n; const wc = .84 + n2 * .3; R = R * (1 - wart) + wc * wart; G = G * (1 - wart) + wc * .92 * wart; B = B * (1 - wart) + wc * .76 * wart; ro = ro * (1 - wart) + 215 * wart; H += wart * 2.2;
      } else { const st = .5 + .5 * Math.sin(ang * 60 + n * 12); R = .43 + .16 * n - d * .1 + st * .04; G = .24 + .11 * n - d * .05 + st * .03; B = .10 + .05 * n; const crack = Math.max(0, Math.min(1, (n2 + n * .5 - .22) * 5)) * Math.min(1, d * 1.4); R += crack * .25; G += crack * .2; B += crack * .12; H += st * .25 - crack * .8; ro = 110 + 70 * n + crack * 60; }
      h[y * W + x] = H; const ss = z => 255 * Math.pow(Math.max(0, Math.min(1, z)), 1 / 1.5); c[i] = cl8(ss(R)); c[i + 1] = cl8(ss(G)); c[i + 2] = cl8(ss(B)); nr[i + 2] = cl8(ro);
    }
    const n = heightToN(h, W, S, 1.4, false); for (let i = 0; i < W * S; i++) { nr[i * 3] = cl8(127.5 + n[i * 2] * 127); nr[i * 3 + 1] = cl8(127.5 + n[i * 2 + 1] * 127); }
    j.push(sharp(c, { raw: { width: W, height: S, channels: 3 } }).webp({ quality: 84 }).toFile(mf('cap_c.webp')), nrOut(nr, W, S, 'cap', 50));
  }
  { // insect chitin: reticulate micro-sculpture + punctures + scratches
    const S = 512, h = new Float32Array(S * S), nr = Buffer.alloc(S * S * 3), cc = Buffer.alloc(S * S * 3), w = worley(61, 40), w2 = worley(71, 16), f = fbm(81, 5, 5);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, [a, b] = w(u, v), [p] = w2(u, v), n = f(u, v), ridge = Math.min(1, (b - a) * 2.2), pit = Math.max(0, 1 - p * 5.5); h[y * S + x] = ridge * .55 - pit * 1.2 + n * .35; nr[(y * S + x) * 3 + 2] = cl8(92 + (1 - ridge) * 50 + n * 60 + pit * 40); const q = 205 + n * 70 - (1 - ridge) * 45 - pit * 70; cc[(y * S + x) * 3] = cl8(q); cc[(y * S + x) * 3 + 1] = cl8(q * .985); cc[(y * S + x) * 3 + 2] = cl8(q * .96); }
    const n = heightToN(h, S, S, 1.1); for (let i = 0; i < S * S; i++) { nr[i * 3] = cl8(127.5 + n[i * 2] * 127); nr[i * 3 + 1] = cl8(127.5 + n[i * 2 + 1] * 127); }
    j.push(nrOut(nr, S, S, 'chitin', 52), sharp(cc, { raw: { width: S, height: S, channels: 3 } }).resize(256, 256).webp({ quality: 70 }).toFile(mf('chitin_c.webp')));
  }
  { // spider web
    const S = 1024, r = rng(12); let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><g stroke="#fff" fill="none" stroke-linecap="round">`; const N = 22, an = Array.from({ length: N }, (_, i) => (i + (r() - .5) * .5) / N * Math.PI * 2), C = S / 2;
    an.forEach(a => s += `<path stroke-width="2.6" d="M${C} ${C}L${C + Math.cos(a) * 508} ${C + Math.sin(a) * 508}"/>`);
    for (let q = 0; q < 27; q++) { const R = 26 + q * 18; let d = ''; for (let i = 0; i <= N; i++) { const a = an[i % N], a0 = an[(i + N - 1) % N], j2 = R + (r() - .5) * 8, x = C + Math.cos(a) * j2, y = C + Math.sin(a) * j2, ma = i ? a0 + ((a - a0 + 6.2832) % 6.2832) / 2 : a, mr = R * .9; d += i ? `Q${C + Math.cos(ma) * mr} ${C + Math.sin(ma) * mr} ${x} ${y}` : `M${x} ${y}`; } s += `<path stroke-width="${1.5 + r() * .9}" opacity="${.65 + r() * .35}" d="${d}"/>`; }
    for (let i = 0; i < 620; i++) { const a = an[r() * N | 0], R = 30 + r() * 470; s += `<circle cx="${C + Math.cos(a) * R}" cy="${C + Math.sin(a) * R}" r="${1.2 + r() * 2.4}" fill="#fff" stroke="none"/>`; } s += '</g></svg>';
    const a = await sharp(Buffer.from(s)).ensureAlpha().extractChannel(3).raw().toBuffer(), b = Buffer.alloc(S * S * 4, 255); for (let i = 0; i < S * S; i++) b[i * 4 + 3] = a[i];
    j.push(sharp(b, { raw: { width: S, height: S, channels: 4 } }).webp({ quality: 60, exact: true, alphaQuality: 75 }).toFile(mf('web_c.webp')));
  }
  { // particle atlas 4x4: soft, bokeh, smoke x3, flame x4, spark, droplet, ring, dust, star, petal, leaf-bit
    const C = 128, W = C * 4, b = Buffer.alloc(W * W * 4, 255), f = fbm(91, 4, 5), F = fbm(95, 5, 5), sm = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    const fn = [(x, y, d) => Math.pow(Math.max(0, 1 - d), 2), (x, y, d) => (1 - sm(.82, .9, d)) * (.45 + .55 * sm(.5, .88, d)),
    ...[0, 1, 2].map(k => (x, y, d) => Math.max(0, 1 - d - .0) * sm(-.35, .5, F(x * .25 + .5 + k * .3, y * .25 + .5 + k * .17) * 1.3 + (1 - d) * .45) * 1.25),
    ...[0, 1, 2, 3].map(k => (x, y, d) => { const Y = (1 - y) / 2, n = f(x * .22 + .5 + k * .23, y * .3 + .4 + k * .31), wd = .62 * Math.pow(Math.max(0, 1 - Y), .75) * Math.pow(Math.min(1, Y * 6 + .15), .5); return sm(0, .34, wd - Math.abs(x + n * .55 * Y) + n * .22 * Y) * sm(0, .12, Y) * sm(1, .8, Y); }),
    (x, y, d) => Math.pow(Math.max(0, 1 - Math.hypot(x * 5, y)), 1.4), (x, y, d) => (1 - sm(.75, .82, d)) * (.25 + .75 * sm(.35, .8, d) + sm(.25, .1, Math.hypot(x + .3, y + .35))), (x, y, d) => sm(.7, .84, d) * sm(1, .88, d), (x, y, d) => (1 - sm(.2, .9, d + f(x * .3 + .5, y * .3 + .5) * .9)), (x, y, d) => Math.max(0, 1 - d) ** 3 + Math.max(0, .5 - Math.abs(x * y) * 40) * Math.max(0, 1 - d), (x, y, d) => 1 - sm(.6, .68, Math.hypot(x * 1.8, y)), (x, y, d) => 1 - sm(.5, .6, Math.abs(x) * 1.4 + y * y * .7)];
    for (let k = 0; k < 16; k++) for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const X = (x + .5) / C * 2 - 1, Y = (y + .5) / C * 2 - 1, d = Math.hypot(X, Y); b[(((k >> 2) * C + y) * W + (k % 4) * C + x) * 4 + 3] = cl8(255 * Math.max(0, Math.min(1, fn[k](X * 1.04, Y * 1.04, d * 1.04)))); }
    j.push(sharp(b, { raw: { width: W, height: W, channels: 4 } }).webp({ quality: 60, exact: true, alphaQuality: 90 }).toFile(mf('fx_c.webp')));
  }
  await Promise.all(j);
}

/* ---------------------------------------------------------------- run */
const mfile = mf('manifest.json'), M = fs.existsSync(mfile) ? JSON.parse(fs.readFileSync(mfile)) : {};
async function pool(entries, n, fn) { const o = {}; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < entries.length) { const [k, v] = entries[i++]; o[k] = await fn(k, v); } })); return Object.fromEntries(entries.map(([k]) => [k, o[k]])); }
await MeshoptSimplifier.ready; await MeshoptEncoder.ready; MeshoptSimplifier.useExperimentalFeatures = true;
const tasks = [];
if (want('proc')) tasks.push(packProc());
if (want('leaf')) tasks.push(packLeaves().then(r => M.leaves = r));
if (want('env')) tasks.push(pool(Object.entries(HDRIS), 5, packEnv).then(r => M.env = r));
if (want('tex')) tasks.push(pool(Object.entries(TEXTURES).filter(([k]) => !process.env.TEX || process.env.TEX.split(',').includes(k)), 6, packTexture).then(r => M.tex = r));
await Promise.all(tasks);
if (want('model')) { M.models = await pool(Object.entries(MODELS), 1, packModel); const raw = Buffer.concat(chunks); save('models.bin', zlib.gzipSync(raw, { level: 9 })); console.log('models.bin', raw.length, '->', fs.statSync(mf('models.bin')).size); }
save('manifest.json', JSON.stringify(M));
let tot = 0, by = {}; for (const f of fs.readdirSync(OUT)) { const s = fs.statSync(mf(f)).size; tot += s; const k = f.startsWith('m_') ? 'modeltex' : f.startsWith('env') ? 'env' : f.endsWith('_n.avif') ? 'nr' : f.endsWith('_c.webp') ? 'color' : f; by[k] = (by[k] || 0) + s; }
console.log('TOTAL MB', (tot / 1e6).toFixed(2), Object.entries(by).map(([k, v]) => `${k}:${(v / 1e6).toFixed(2)}`).join(' '));
