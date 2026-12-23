import * as THREE from 'three';
import { Q } from './gfx/globals.js';

// Assets live inside the HTML as base64 <script type="text/plain" id="a:NAME"> blocks.
// They are turned into Blobs once (and the text dropped), then decoded lazily per level.
const blobs = new Map(); let manifest = null, modelBuf = null;
const texCache = new Map(), geoCache = new Map();

const b64 = s => { const bin = atob(s), n = bin.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i); return u; };
const MIME = { webp: 'image/webp', avif: 'image/avif', png: 'image/png' };

export async function initAssets(progress) {
  const nodes = [...document.querySelectorAll('script[type="text/plain"][id^="a:"]')];
  let i = 0; for (const n of nodes) {
    const name = n.id.slice(2), u = b64(n.textContent); n.remove();
    if (name === 'manifest.json') manifest = JSON.parse(new TextDecoder().decode(u));
    else blobs.set(name, new Blob([u], { type: MIME[name.split('.').pop()] || 'application/octet-stream' }));
    if (++i % 6 === 0) { progress?.(i / nodes.length); await new Promise(r => setTimeout(r)); }
  }
  const ds = blobs.get('models.bin').stream().pipeThrough(new DecompressionStream('gzip'));
  modelBuf = await new Response(ds).arrayBuffer(); blobs.delete('models.bin');
  return manifest;
}
export const M = () => manifest;
export const blobUrl = f => blobs.has(f) ? URL.createObjectURL(blobs.get(f)) : null;

async function decode(file, srgb, o = {}) {
  const blob = blobs.get(file); if (!blob) throw new Error('missing asset ' + file);
  const opt = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let bmp = await createImageBitmap(blob, opt);
  const k = o.keep ? 1 : Q.tex; if (k < 1 && bmp.width > 256) { const b2 = await createImageBitmap(bmp, { resizeWidth: bmp.width * k | 0, resizeHeight: bmp.height * k | 0, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); bmp.close(); bmp = b2; }
  const t = new THREE.Texture(bmp); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.anisotropy = o.aniso ?? Q.aniso; t.generateMipmaps = !o.nomip; t.minFilter = o.nomip ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
  t.onUpdate = () => { t.onUpdate = null; bmp.close(); }; // free the CPU copy straight after upload
  t.needsUpdate = true; return t;
}
export function tex(file, srgb, o) {
  if (!texCache.has(file)) texCache.set(file, { p: decode(file, srgb, o).then(t => { texCache.get(file).t = t; return t; }), t: null, used: 0 });
  const e = texCache.get(file); e.used = tick; return e.p;
}
let tick = 0;
export const nextGen = () => { tick++; };
// drop textures the current level does not use -> VRAM stays flat no matter how long you play
export function collectGarbage(keep) { for (const [k, e] of texCache) if (e.used < tick && !keep?.has(k) && e.t) { e.t.dispose(); texCache.delete(k); } }
export const getTex = file => { const e = texCache.get(file); if (!e?.t) throw new Error('texture not preloaded: ' + file); return e.t; };

export const matFiles = set => {
  if (set.startsWith('m:')) return [`m_${set.slice(2)}_c.webp`, `m_${set.slice(2)}_n.avif`];
  if (set === 'web') return ['web_c.webp', 'water_n.avif'];
  return [`${set}_c.webp`, `${set}_n.avif`];
};
export async function preload(sets, progress) {
  const files = [...new Set(sets.flatMap(matFiles))]; let n = 0;
  // small worker pool: limits peak RAM from simultaneous decodes on 4 GB machines
  const q = [...files]; const run = async () => { while (q.length) { const f = q.shift(); await tex(f, f.endsWith('_c.webp')); progress?.(++n / files.length); } };
  await Promise.all([run(), run(), run(), run()]);
}

/* models -> BufferGeometry (float32, shared), v flipped to match flipY textures */
export function model(name, piece = 0) {
  const key = name + ':' + piece; if (geoCache.has(key)) return geoCache.get(key);
  const m = manifest.models[name], p = m.pieces[piece % m.pieces.length], g = new THREE.BufferGeometry();
  const P = new Int16Array(modelBuf, p.p, p.nv * 4), N = new Int8Array(modelBuf, p.q, p.nv * 4), U = new Float32Array(modelBuf, p.u, p.nv * 2), I = p.nv < 65536 ? new Uint16Array(modelBuf, p.i, p.ni) : new Uint32Array(modelBuf, p.i, p.ni);
  const pos = new Float32Array(p.nv * 3), nor = new Int8Array(p.nv * 4), uv = new Float32Array(p.nv * 2), col = new Uint8Array(p.nv * 4);
  for (let i = 0; i < p.nv; i++) { pos[i * 3] = P[i * 4] / 32767; pos[i * 3 + 1] = P[i * 4 + 1] / 32767; pos[i * 3 + 2] = P[i * 4 + 2] / 32767; nor[i * 4] = N[i * 4]; nor[i * 4 + 1] = N[i * 4 + 1]; nor[i * 4 + 2] = N[i * 4 + 2]; uv[i * 2] = U[i * 2]; uv[i * 2 + 1] = 1 - U[i * 2 + 1]; col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = 128; col[i * 4 + 3] = 255; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true)); g.setIndex(new THREE.BufferAttribute(new (I.constructor)(I), 1));
  g.computeBoundingBox(); g.computeBoundingSphere(); g.userData.dim = p.dim; g.userData.shared = true; geoCache.set(key, g); return g;
}
export const pieces = name => manifest.models[name].pieces.length;
