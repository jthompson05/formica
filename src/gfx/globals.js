import * as THREE from 'three';

// Uniform objects shared (by reference) between every material: update once, applies everywhere.
const dummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); dummy.needsUpdate = true;
export const DUMMY = dummy;
export const MAXPL = 6;
export const G = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
  uSunCol: { value: new THREE.Color(3, 2.8, 2.4) },
  uSH: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) },
  uEnv: { value: null },
  uEnvR: { value: new THREE.Vector4(1, 0, 1, 1) },
  uFog: { value: new THREE.Vector4(0.008, 0.05, 0, 1) },
  uFogTint: { value: new THREE.Color(1, 1, 1) },
  uFogSun: { value: 0.05 },
  uFogCap: { value: 0 }, // 0 = no limit
  uNoise: { value: dummy },
  uShS: { value: null }, uShD: { value: null },
  uShSM: { value: new THREE.Matrix4() }, uShDM: { value: new THREE.Matrix4() },
  uShT: { value: new THREE.Vector4(1 / 2048, 1 / 1024, 1.8, 0) },
  uTop: { value: dummy }, uTopX: { value: new THREE.Vector4(0, 0, 1, 1) },
  uPlayer: { value: new THREE.Vector3(0, -999, 0) },
  uPlayer4: { value: new THREE.Vector4(0, -999, 0, 0.6) },
  uWind: { value: new THREE.Vector4(0.8, 0.6, 0.35, 1.1) },
  uPlP: { value: Array.from({ length: MAXPL }, () => new THREE.Vector4(0, -999, 0, 1)) },
  uPlC: { value: Array.from({ length: MAXPL }, () => new THREE.Vector4(0, 0, 0, 0.1)) },
  uWet: { value: new THREE.Vector2(0, 0) },
  uWater: { value: new THREE.Vector4(-999, 0.35, 0.18, 0.12) },
  uRefl: { value: dummy }, uReflP: { value: new THREE.Vector3(0, 0, 4) }, uPlanar: { value: 0 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uSC: { value: dummy }, uSZ: { value: dummy }, uPVP: { value: new THREE.Matrix4() }, uSP: { value: new THREE.Vector4(0, 0, 0, 0) }, // last frame's colour, linear depth and view-projection for screen-space reflections
};
export const FRAG_KEYS = ['uTime', 'uSunDir', 'uSunCol', 'uSH', 'uEnv', 'uEnvR', 'uFog', 'uFogTint', 'uFogSun', 'uFogCap', 'uNoise', 'uShS', 'uShD', 'uShT', 'uTop', 'uTopX', 'uPlayer4'];
export const VERT_KEYS = ['uShSM', 'uShDM', 'uPlayer', 'uWind'];

export const QUALITY = {
  low: { name: 'Low', maxPix: 1280 * 720, minScale: 0.5, msaa: 0, shadowS: 2048, shadowD: 512, sq: 0, grass: 0.42, scatter: 0.45, tex: 0.5, aniso: 1, planar: 0, dof: 0, ao: 6, ssr: 0, rays: 0, bloom: 3, motes: 0.35, far: 170, bladeSeg: 4, sharp: 1 },
  medium: { name: 'Medium', maxPix: 1600 * 900, minScale: 0.55, msaa: 0, shadowS: 4096, shadowD: 1024, sq: 1, grass: 0.75, scatter: 0.8, tex: 1, aniso: 2, planar: 0, dof: 0, ao: 8, ssr: 11, rays: 10, bloom: 4, motes: 0.7, far: 240, bladeSeg: 5, sharp: 1 },
  high: { name: 'High', maxPix: 2560 * 1440, minScale: 0.6, msaa: 4, shadowS: 4096, shadowD: 1024, sq: 2, grass: 1, scatter: 1, tex: 1, aniso: 8, planar: 0.34, dof: 1, ao: 12, ssr: 16, rays: 16, bloom: 5, motes: 1, far: 320, bladeSeg: 7, sharp: 0 },
  ultra: { name: 'Ultra', maxPix: 3840 * 2160, minScale: 0.7, msaa: 4, shadowS: 4096, shadowD: 2048, sq: 2, grass: 1.35, scatter: 1.2, tex: 1, aniso: 16, planar: 0.5, dof: 1, ao: 18, ssr: 22, rays: 20, bloom: 5, motes: 1.3, far: 380, bladeSeg: 7, sharp: 0 },
};
export const Q = { ...QUALITY.medium, key: 'medium' };
export function setQuality(k) { Object.assign(Q, QUALITY[k] || QUALITY.medium); Q.key = QUALITY[k] ? k : 'medium'; }
