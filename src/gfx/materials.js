import * as THREE from 'three';
import { G, Q, FRAG_KEYS, VERT_KEYS, DUMMY } from './globals.js';
import * as S from './shaders.js';
import { getTex, matFiles, M } from '../assets.js';

// Per-level feature switches become #defines, so unused features cost nothing.
export const LV = { npl: 0, wet: false, planar: false, underwater: false };
const cache = new Map(), depthCache = new Map();
export function resetMaterials() { cache.clear(); depthCache.clear(); }

const share = keys => Object.fromEntries(keys.map(k => [k, G[k]]));
const col = c => c instanceof THREE.Color ? c : new THREE.Color().setRGB(...(c || [1, 1, 1]));

/* opts: uv [sx,sy], color [r,g,b], rough [mul,add], metal, nrm, macro, vao, top{set,scale,thr,sharp,amt}, terrain{b,c,s1,s2,s3},
         trans [r,g,b,str], sss [r,g,b,wrap], emis [r,g,b,mode], alpha, double, sway, hue, grass, skin, fade, noPlanar */
export function mat(set, o = {}) {
  const key = set + JSON.stringify(o); if (cache.has(key)) return cache.get(key);
  const [fc, fn] = matFiles(set), d = { NPL: LV.npl, SHADOWQ: Q.sq };
  const u = {
    ...share(FRAG_KEYS), ...share(VERT_KEYS), tC: { value: getTex(fc) }, tN: { value: getTex(fn) }, uColor: { value: col(o.color) },
    uPbr: { value: new THREE.Vector4(o.rough?.[0] ?? 1, o.rough?.[1] ?? 0, o.metal ?? 0, o.nrm ?? 1) }, uUvS: { value: new THREE.Vector4(o.uv?.[0] ?? 1, o.uv?.[1] ?? o.uv?.[0] ?? 1, o.macro ?? 0, o.vao ?? 1) },
  };
  const info = set.startsWith('m:') ? M().models[set.slice(2)] : M().tex[set];
  if (info?.metal && o.metal == null) d.METALA = 1;
  if (LV.npl) { u.uPlP = { value: G.uPlP.value.slice(0, LV.npl) }; u.uPlC = { value: G.uPlC.value.slice(0, LV.npl) }; }
  if (LV.wet && !o.dry) { d.WET = 1; u.uWet = G.uWet; }
  if (LV.underwater && !o.dry) { d.UNDERWATER = 1; u.uWater = G.uWater; }
  if (LV.planar && Q.planar && o.planar) { d.PLANAR = 1; u.uRefl = G.uRefl; u.uReflP = G.uReflP; u.uRes = G.uRes; }
  if (Q.ssr && (o.ssr || (d.WET && o.terrain) || (d.UNDERWATER && o.terrain) || (o.planar && !Q.planar) || (o.metal >= .9 && o.dry && !o.coat))) { d.SSR = Q.ssr; Object.assign(u, share(['uSC', 'uSZ', 'uPVP', 'uSP'])); }
  if (o.top) { const [c, n] = matFiles(o.top.set); d.TOP = 1; u.tC2 = { value: getTex(c) }; u.tN2 = { value: getTex(n) }; u.uTopB = { value: new THREE.Vector4(o.top.scale ?? 0.12, o.top.thr ?? 0.6, o.top.sharp ?? 0.18, o.top.amt ?? 1) }; }
  if (o.terrain) { const t = o.terrain, [c2, n2] = matFiles(t.b), [c3, n3] = matFiles(t.c); d.TERRAIN = 1; Object.assign(u, { tC2: { value: getTex(c2) }, tN2: { value: getTex(n2) }, tC3: { value: getTex(c3) }, tN3: { value: getTex(n3) }, uTer: { value: new THREE.Vector4(t.s1, t.s2, t.s3, 0) } }); }
  if (o.trans) { d.TRANS = 1; u.uTrans = { value: new THREE.Vector4(...o.trans) }; }
  if (o.sss) { d.SSS = 1; u.uSSS = { value: new THREE.Vector4(...o.sss) }; }
  if (o.emis) { d.EMIS = 1; u.uEmis = { value: new THREE.Vector4(...o.emis) }; }
  if (o.coat && Q.key !== 'low') { d.COAT = 1; u.uCoat = { value: new THREE.Vector4(...o.coat) }; }
  if (o.alpha) { d.ALPHA = 1; u.uCut = { value: o.alpha }; }
  if (o.double || o.grass) d.DOUBLE = 1; if (o.hue) d.HUE = 1; if (o.grass) d.GRASS = 1;
  if (o.sway) { d.SWAY = 1; u.uSway = { value: o.sway }; }
  if (o.loc) { d.LOCAL = 1; u.uLoc = { value: new THREE.Vector3(o.loc[0] * 13.7, o.loc[0] * 7.3, o.loc[1]) }; }
  if (o.fade != null) { d.FADE = 1; u.uAlpha = { value: o.fade }; }
  if (o.see || o.hue || (o.grass && Q.key !== 'low') || /^m:(fern|sorrel|branches|weed|deadbranch|barkbits)/.test(set)) d.SEE = 1;
  const m = new THREE.ShaderMaterial({ vertexShader: S.VERT, fragmentShader: S.FRAG, uniforms: u, defines: d, side: o.double || o.grass ? THREE.DoubleSide : THREE.FrontSide, transparent: o.fade != null, depthWrite: o.fade == null || !!o.fadeWrite });
  m.userData = { set, o }; cache.set(key, m); return m;
}
// Moss, tint, wet patches and embers are painted by world position, which is right for scenery but slides over anything that moves.
// Moving things get a copy of the material painted in their own space. n varies the pattern between neighbours, scale is the size they are drawn at.
export function onObject(m, n = 0, scale = 1) {
  const q = m.userData, o = q?.o; if (!o || o.loc || o.grass || o.terrain || cache.get(q.set + JSON.stringify(o)) !== m) return m;
  return o.top || o.macro || (o.emis && o.emis[3] > .5 && o.emis[3] < 2) || (LV.wet && !o.dry) ? mat(q.set, { ...o, loc: [n % 7 + 1, Math.round(scale * 100) / 100] }) : m;
}
export function depthMat(m, kind = '') {
  const o = m.userData.o || {}, k = (o.alpha ? m.userData.set + (o.uv || '') : '') + (o.grass ? 'G' : '') + (o.sway ? 'S' + o.sway : '') + kind;
  if (depthCache.has(k)) return depthCache.get(k);
  const d = { DEPTHPASS: 1 }, u = { ...share(['uTime']), ...share(VERT_KEYS) }; if (o.alpha) { d.ALPHA = 1; u.tC = m.uniforms.tC; u.uCut = { value: o.alpha * 0.8 }; u.uUvS = m.uniforms.uUvS; } if (o.grass) d.GRASS = 1; if (o.sway) { d.SWAY = 1; u.uSway = { value: o.sway }; }
  const r = new THREE.ShaderMaterial({ vertexShader: S.VERT, fragmentShader: S.FRAG_DEPTH, uniforms: u, defines: d, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 3 }); depthCache.set(k, r); return r;
}
export function cast(mesh, top = true) { mesh.userData.depth = depthMat(mesh.material, mesh.isSkinnedMesh ? 'K' : mesh.isInstancedMesh ? 'I' : ''); mesh.userData.top = top; return mesh; }

export function waterMat(o = {}) {
  const u = { ...share(FRAG_KEYS), uShSM: G.uShSM, tW: { value: getTex('water_n.avif') }, uRefl: G.uRefl, uRes: G.uRes, uPlanar: o.planar ? G.uPlanar : { value: 0 }, uDeep: { value: col(o.deep || [0.02, 0.06, 0.05]) }, uShallow: { value: col(o.shallow || [0.1, 0.16, 0.12]) }, uFlow: { value: new THREE.Vector4(...(o.flow || [0.3, 0.2, 0.6, 0.35])) }, uFoam: { value: o.foam ?? 0.6 }, uRip: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) } };
  if (LV.npl) { u.uPlP = { value: G.uPlP.value.slice(0, LV.npl) }; u.uPlC = { value: G.uPlC.value.slice(0, LV.npl) }; }
  if (Q.ssr) Object.assign(u, share(['uSC', 'uSZ', 'uPVP', 'uSP']));
  return new THREE.ShaderMaterial({ vertexShader: S.WATER_VERT, fragmentShader: S.WATER_FRAG, uniforms: u, defines: { NPL: LV.npl, SHADOWQ: Math.min(1, Q.sq), ...(Q.ssr ? { SSR: Q.ssr } : {}) }, transparent: true, depthWrite: false });
}
export const fxTex = () => getTex('fx_c.webp');
export { DUMMY };
