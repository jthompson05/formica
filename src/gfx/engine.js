import * as THREE from 'three';
import { G, Q, DUMMY, FRAG_KEYS } from './globals.js';
import * as S from './shaders.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const pick = keys => Object.fromEntries(keys.map(k => [k, G[k]]));

// Layers: 0 = everything, 1 = casts shadow, 2 = occluder for the top-down map, 4 = skipped by reflections / minimap
export const L_CAST = 1, L_TOP = 2, L_SMALL = 4;

export class Engine {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.info.autoReset = false;
    r.shadowMap.enabled = false; r.setPixelRatio(1);
    this.gl = r.getContext();
    this.gl.getExtension('EXT_color_buffer_float'); this.gl.getExtension('EXT_color_buffer_half_float'); this.gl.getExtension('OES_texture_float_linear');
    const dbg = this.gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuName = dbg ? this.gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
    this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.queries = []; this.gpuMs = 0;
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.12, 300); this.camera.layers.enable(L_SMALL);
    this.scale = 1; this.dyn = true; this.shadowCamS = new THREE.OrthographicCamera(); this.shadowCamD = new THREE.OrthographicCamera(); this.shadowCamS.layers.set(L_CAST); this.shadowCamD.layers.set(L_CAST);
    this.reflCam = new THREE.PerspectiveCamera(); this.reflPlane = null;
    this.look = { bloom: 0.09, exposure: 1, vignette: 0.9, grain: 0.03, sat: 1.06, contrast: 0.25, lift: v3(0, 0, 0), gain: v3(1, 1, 1), sharp: 0.18, dof: new THREE.Vector4(0, 1.6, 55, 90) };
    this.hurt = 0; this.fade = 0; this.fx = { chroma: 0, zoom: 0, heat: 0, flash: 0, col: v3(1, 1, 1) }; this.sunV = v3(); this.v2 = new THREE.Vector2();
    // fullscreen helpers
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.quad = new THREE.Mesh(tri); this.quad.frustumCulled = false; this.qScene = new THREE.Scene(); this.qScene.add(this.quad); this.qCam = new THREE.Camera(); this.qScene.matrixWorldAutoUpdate = false;
    const mk = (fs, uniforms, defines = {}, extra = {}) => new THREE.ShaderMaterial({ vertexShader: S.QUAD_VERT, fragmentShader: fs, uniforms, defines, depthTest: false, depthWrite: false, ...extra });
    this.mDown = mk(S.DOWN_FRAG, { tS: { value: null }, uTx: { value: new THREE.Vector2() }, uUvM: { value: new THREE.Vector2(1, 1) }, uFirst: { value: 0 } });
    this.mUp = mk(S.UP_FRAG, { tS: { value: null }, uTx: { value: new THREE.Vector2() }, uI: { value: 1 } }, {}, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
    this.finalU = { tS: { value: null }, tB: { value: DUMMY }, tD: { value: DUMMY }, tH: { value: DUMMY }, uUvM: { value: new THREE.Vector2(1, 1) }, uTx: { value: new THREE.Vector2() }, uP: { value: new THREE.Vector4() }, uG: { value: new THREE.Vector4() }, uLift: { value: v3() }, uGain: { value: v3(1, 1, 1) }, uTime: G.uTime, uSharp: { value: 0.2 }, uNF: { value: new THREE.Vector2() }, uDof: { value: this.look.dof }, tA: { value: DUMMY }, tR: { value: DUMMY }, uFx: { value: new THREE.Vector4() }, uFlash: { value: this.fx.col }, uAO: { value: .9 }, uAsp: { value: 1.7 }, tBl: { value: DUMMY }, uNz: G.uNoise, uBl: { value: new THREE.Vector4(0, 0, 1, 1) }, uPl: { value: Array.from({ length: 6 }, () => new THREE.Vector4(-9999, -9999, 0, 0)) }, uPa: { value: new Array(6).fill(0) }, uPn: { value: 0 } };
    this.ui = this.finalU.uBl.value; this.mGauss = mk(S.GAUSS_FRAG, { tS: { value: null }, uD: { value: new THREE.Vector2() } });
    this.mZ = mk(S.LINZ_FRAG, { tD: { value: null }, uNF: this.finalU.uNF, uUvM: this.finalU.uUvM }); this.mAO = mk(S.AO_FRAG, { tZ: { value: null }, uTx: { value: new THREE.Vector2() }, uPr: { value: new THREE.Vector4() }, uFade: { value: .01 } }, { AO: 8 }); this.mAOb = mk(S.AOBLUR_FRAG, { tA: { value: null }, tZ: { value: null }, uD: { value: new THREE.Vector2() } }); this.mRay = mk(S.RAYS_FRAG, { tS: { value: null }, tZ: { value: null }, uSun: { value: v3() }, uCol: { value: v3() } }, { RAYS: 12 });
    this.mFinal = null;
    this.mBlurTop = mk(`uniform sampler2D tS; uniform vec2 uD; varying vec2 vUv; void main(){ vec4 c = texture2D(tS, vUv); float s = 0., w = 0.; for (int i = -9; i <= 9; i++) { float k = exp(-float(i * i) / 32.); float h = texture2D(tS, vUv + uD * float(i)).g; s += clamp(h, c.r - 3., c.r + 4.5) * k; w += k; } gl_FragColor = vec4(c.r, s / w, -999., 1.); }`, { tS: { value: null }, uD: { value: new THREE.Vector2() } });
    this.mCopyRG = mk(`uniform sampler2D tS; varying vec2 vUv; void main(){ float h = texture2D(tS, vUv).r; gl_FragColor = vec4(h, h, 0., 1.); }`, { tS: { value: null } });
    // sky
    this.skyU = { tSky: { value: null }, uEnvR: G.uEnvR, uSkyTint: { value: new THREE.Color(1, 1, 1) }, uSunDir: G.uSunDir, uSunCol: G.uSunCol, uSkyP: { value: new THREE.Vector4(16, 1, 0.5, 1) }, uFogTint: G.uFogTint, uFogCap: G.uFogCap, uEnv: G.uEnv };
    this.sky = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.ShaderMaterial({ vertexShader: S.SKY_VERT, fragmentShader: S.SKY_FRAG, uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth }));
    this.sky.frustumCulled = false; this.sky.renderOrder = 50;
    this.setupTargets();
  }

  hdrTarget(w, h, opt = {}) { return new THREE.WebGLRenderTarget(w, h, { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...opt }); }
  depthTarget(size) {
    const rt = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: true, generateMipmaps: false });
    const d = rt.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedShortType); d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return rt;
  }

  setupTargets() {
    for (const k of ['rtS', 'rtD', 'rtMain', 'rtRefl']) if (this[k]) { this[k].depthTexture?.dispose(); this[k].dispose(); this[k] = null; }
    this.rtS = this.depthTarget(Math.min(Q.shadowS, this.r.capabilities.maxTextureSize)); this.rtD = this.depthTarget(Q.shadowD);
    G.uShS.value = this.rtS.depthTexture; G.uShD.value = this.rtD.depthTexture; G.uShT.value.set(1 / this.rtS.width, 1 / this.rtD.width, 1.9, 0);
    this.r.setRenderTarget(this.rtS); this.r.clear(); this.r.setRenderTarget(this.rtD); this.r.clear(); this.r.setRenderTarget(null);
    const d = {}; if (!Q.msaa) d.FXAA = 1; if (Q.dof) d.DOF = 1; if (Q.bloom) d.BLOOM = 1; if (Q.sharp) d.SHARP = 1; if (Q.ao) d.AO = 1; if (Q.rays) d.RAYS = 1; if (Q.ao) { this.mAO.defines.AO = Q.ao; this.mAO.needsUpdate = true; } if (Q.rays) { this.mRay.defines.RAYS = Q.rays; this.mRay.needsUpdate = true; }
    this.mFinal?.dispose(); this.mFinal = new THREE.ShaderMaterial({ vertexShader: S.QUAD_VERT, fragmentShader: S.FINAL_FRAG, uniforms: this.finalU, defines: d, depthTest: false, depthWrite: false });
    this.W = 0; this.resize(true);
  }

  resize(force) {
    const cw = Math.max(320, window.innerWidth), ch = Math.max(180, window.innerHeight), dpr = Math.min(window.devicePixelRatio || 1, Q.key === 'low' ? 1 : 2);
    let w = Math.round(cw * dpr), h = Math.round(ch * dpr);
    if (!force && w === this.cw && h === this.ch) return;
    this.cw = w; this.ch = h; this.r.setSize(w, h, false); this.r.domElement.style.width = cw + 'px'; this.r.domElement.style.height = ch + 'px';
    const k = Math.min(1, Math.sqrt(Q.maxPix / (w * h))); w = Math.round(w * k); h = Math.round(h * k); this.W = w; this.H = h;
    if (this.rtMain) { this.rtMain.depthTexture?.dispose(); this.rtMain.dispose(); }
    this.rtMain = this.hdrTarget(w, h, { depthBuffer: true, samples: Q.msaa });
    this.rtMain.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.finalU.tD.value = this.mZ.uniforms.tD.value = this.rtMain.depthTexture;
    for (const k of ['rtZ', 'rtA', 'rtA2', 'rtRay']) { this[k]?.dispose(); this[k] = null; } G.uSP.value.x = 0; const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1), rt1 = (tp, f) => new THREE.WebGLRenderTarget(hw, hh, { format: THREE.RedFormat, type: tp, minFilter: f, magFilter: f, depthBuffer: false, generateMipmaps: false });
    this.rtZ = rt1(THREE.FloatType, THREE.NearestFilter); if (Q.ao) { this.rtA = rt1(THREE.UnsignedByteType, THREE.LinearFilter); this.rtA2 = rt1(THREE.UnsignedByteType, THREE.LinearFilter); this.finalU.tA.value = this.rtA.texture; } if (Q.rays) { this.rtRay = this.hdrTarget(Math.max(2, w >> 2), Math.max(2, h >> 2)); this.finalU.tR.value = this.rtRay.texture; }
    this.rtMain.scissorTest = true;
    this.bloom?.forEach(t => t.dispose()); this.bloom = [];
    let bw = w >> 1, bh = h >> 1; for (let i = 0; i < Q.bloom; i++) { this.bloom.push(this.hdrTarget(Math.max(2, bw), Math.max(2, bh))); bw >>= 1; bh >>= 1; }
    this.rtBl?.forEach(t => t.dispose()); this.rtBl = [0, 1].map(() => this.hdrTarget(Math.max(2, w >> 3), Math.max(2, h >> 3))); this.finalU.tBl.value = this.rtBl[1].texture;
    if (this.rtRefl) { this.rtRefl.dispose(); this.rtRefl = null; }
    if (Q.planar) this.rtRefl = this.hdrTarget(Math.round(w * Q.planar), Math.round(h * Q.planar), { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.camera.aspect = cw / ch; this.camera.far = Q.far; this.camera.updateProjectionMatrix();
  }

  pass(mat, target, vp) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qScene, this.qCam); }

  /* environment: equirect -> small mipmapped cubemap + SH */
  setEnv(tex, info, o) {
    const r = this.r; this.cube?.dispose();
    const size = Q.key === 'low' ? 64 : 128;
    this.cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    const sc = new THREE.Scene(), m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position,1.); }', fragmentShader: S.EQ2CUBE_FRAG, uniforms: { tSky: { value: tex }, uRange: { value: 16 } }, depthTest: false })); sc.add(m);
    new THREE.CubeCamera(0.1, 10, this.cube).update(r, sc); m.geometry.dispose(); m.material.dispose(); r.setRenderTarget(null);
    G.uEnv.value = this.cube.texture; this.skyU.tSky.value = tex;
    info.sh.forEach((c, i) => G.uSH.value[i].set(c[0], c[1], c[2]));
    // rotate the panorama so its bright side matches the art-directed sun azimuth
    const sun = G.uSunDir.value, want = Math.atan2(sun.z, sun.x), have = info.sunAz * Math.PI / 180, a = have - want;
    G.uEnvR.value.set(Math.cos(a), Math.sin(a), o.spec ?? 1, o.amb ?? 1);
  }

  /* one-off bakes for a level */
  collect(root) { const list = []; root.traverse(o => { if (o.isMesh && o.userData.depth) { o.layers.enable(L_CAST); list.push(o); } }); return list; }
  withDepth(list, fn) { for (const o of list) { o.userData.mat = o.material; o.material = o.userData.depth; } fn(); for (const o of list) o.material = o.userData.mat; }

  bakeStatic(statics, bounds, waters = []) {
    const r = this.r, sun = G.uSunDir.value, cam = this.shadowCamS; statics.updateMatrixWorld(true);
    // light-space fit around the playable bounds
    const c = bounds.getCenter(v3()), up = Math.abs(sun.y) > 0.98 ? v3(1, 0, 0) : v3(0, 1, 0); cam.up.copy(up); cam.position.copy(c).addScaledVector(sun, 200); cam.lookAt(c); cam.updateMatrixWorld(true);
    const inv = cam.matrixWorld.clone().invert(), b = new THREE.Box3(); for (let i = 0; i < 8; i++) b.expandByPoint(v3(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z).applyMatrix4(inv));
    cam.left = b.min.x; cam.right = b.max.x; cam.bottom = b.min.y; cam.top = b.max.y; cam.near = -b.max.z - 60; cam.far = -b.min.z + 5; cam.updateProjectionMatrix(); cam.matrixWorldInverse.copy(inv);
    this.lightMatrix(cam, G.uShSM.value);
    const list = this.collect(statics);
    this.withDepth(list, () => { r.setRenderTarget(this.rtS); r.clear(); r.render(statics, cam); });
    // top-down heights -> soft sky occlusion
    const s = bounds.getSize(v3()), N = Q.key === 'low' ? 512 : 1024, T = new THREE.OrthographicCamera(-s.x / 2, s.x / 2, s.z / 2, -s.z / 2, 1, 400); T.up.set(0, 0, -1); T.position.set(c.x, 250, c.z); T.lookAt(c.x, 0, c.z); T.layers.set(L_TOP); T.updateMatrixWorld(true);
    const o = { format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    const a = new THREE.WebGLRenderTarget(N, N, { ...o, depthBuffer: true }), a2 = new THREE.WebGLRenderTarget(N, N, { ...o, depthBuffer: false }); this.rtTop?.dispose(); this.rtTop = new THREE.WebGLRenderTarget(N, N, { ...o, depthBuffer: false });
    const occ = list.filter(m => m.userData.top !== false); occ.forEach(m => m.layers.enable(L_TOP));
    const cc = r.getClearColor(new THREE.Color()); r.setRenderTarget(a); r.setClearColor(0x000000, 1); r.clear();
    this.withDepth(occ, () => r.render(statics, T)); r.setClearColor(cc, 1);
    this.mCopyRG.uniforms.tS.value = a.texture; this.pass(this.mCopyRG, a2);
    this.mBlurTop.uniforms.tS.value = a2.texture; this.mBlurTop.uniforms.uD.value.set(0.32 / s.x, 0); this.pass(this.mBlurTop, a);
    this.mBlurTop.uniforms.tS.value = a.texture; this.mBlurTop.uniforms.uD.value.set(0, 0.32 / s.z); this.pass(this.mBlurTop, this.rtTop);
    if (waters.length) { // blue channel = local water level, so every pond can sit at its own height
      const m = new THREE.ShaderMaterial({ vertexShader: 'varying float h; void main(){ h = position.y; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float h; void main(){ gl_FragColor = vec4(-2000., -2000., h, 0.); }', depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }), sc = new THREE.Scene(); for (const w of waters) { const k = new THREE.Mesh(w.mesh.geometry, m); k.layers.enable(L_TOP); k.frustumCulled = false; sc.add(k); } r.setRenderTarget(this.rtTop); r.render(sc, T); m.dispose();
    }
    r.setRenderTarget(null); a.dispose(); a2.dispose();
    G.uTop.value = this.rtTop.texture; G.uTopX.value.set(c.x - s.x / 2, c.z + s.z / 2, 1 / s.x, -1 / s.z);
  }
  lightMatrix(cam, out) { out.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); }

  /* photographic minimap: one real top-down render of the level */
  bakeMap(scene, bounds, N = 512) {
    const r = this.r, c = bounds.getCenter(v3()), s = bounds.getSize(v3()), k = Math.max(s.x, s.z);
    const cam = new THREE.OrthographicCamera(-k / 2, k / 2, k / 2, -k / 2, 1, 500); cam.up.set(0, 0, -1); cam.position.set(c.x, 260, c.z); cam.lookAt(c.x, 0, c.z); cam.updateMatrixWorld(true);
    const rt = this.hdrTarget(N, N, { depthBuffer: true }), out = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false });
    const fog = G.uFog.value.x; G.uFog.value.x = 0; const rp = G.uReflP.value.y, pl = G.uPlanar.value; G.uReflP.value.y = 0; G.uPlanar.value = 0; G.uSP.value.x = 0; const sv = this.sky.visible; this.sky.visible = false;
    r.setRenderTarget(rt); r.setClearColor(0x05070a, 1); r.clear(); r.render(scene, cam);
    G.uFog.value.x = fog; G.uReflP.value.y = rp; G.uPlanar.value = pl; this.sky.visible = sv;
    const m = new THREE.ShaderMaterial({ vertexShader: S.QUAD_VERT, fragmentShader: 'uniform sampler2D tS; uniform float uE; varying vec2 vUv; void main(){ vec3 c = texture2D(tS, vUv).rgb * uE; c = c / (c + .7) * 1.35; gl_FragColor = vec4(pow(c, vec3(.48)), 1.); }', uniforms: { tS: { value: rt.texture }, uE: { value: this.look.exposure * 1.5 } }, depthTest: false }); this.pass(m, out);
    const px = new Uint8Array(N * N * 4); r.readRenderTargetPixels(out, 0, 0, N, N, px); r.setRenderTarget(null); rt.dispose(); out.dispose(); m.dispose();
    const cv = document.createElement('canvas'); cv.width = cv.height = N; const cx = cv.getContext('2d'), im = cx.createImageData(N, N); for (let y = 0; y < N; y++) im.data.set(px.subarray((N - 1 - y) * N * 4, (N - y) * N * 4), y * N * 4); cx.putImageData(im, 0, 0);
    return { canvas: cv, cx: c.x, cz: c.z, k, N };
  }

  renderDynamicShadow(dyn, focus) {
    const cam = this.shadowCamD, sun = G.uSunDir.value, R = 15, r = this.r;
    cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.near = 1; cam.far = 120; cam.updateProjectionMatrix();
    cam.up.set(0, 1, 0); cam.position.copy(focus).addScaledVector(sun, 60); cam.lookAt(focus); cam.updateMatrixWorld(true);
    // snap to texels: no shimmering while the ant walks
    const t = 2 * R / Q.shadowD, m = cam.matrixWorld.elements, dx = m[0] * m[12] + m[1] * m[13] + m[2] * m[14], dy = m[4] * m[12] + m[5] * m[13] + m[6] * m[14], ox = Math.round(dx / t) * t - dx, oy = Math.round(dy / t) * t - dy;
    cam.position.x += m[0] * ox + m[4] * oy; cam.position.y += m[1] * ox + m[5] * oy; cam.position.z += m[2] * ox + m[6] * oy; cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    this.lightMatrix(cam, G.uShDM.value);
    if (!this.dynList || this.dynListRoot !== dyn || this.dynDirty) { this.dynList = this.collect(dyn); this.dynListRoot = dyn; this.dynDirty = false; }
    r.setRenderTarget(this.rtD); r.clear(); this.withDepth(this.dynList, () => r.render(dyn, cam));
  }

  renderReflection(scene) {
    const y = this.reflPlane, c = this.camera, m = this.reflCam; if (y == null || !this.rtRefl || c.position.y < y) { G.uPlanar.value = 0; return; }
    const e = c.matrixWorld.elements; m.fov = c.fov; m.aspect = c.aspect; m.near = c.near; m.far = Math.min(c.far, 160); m.projectionMatrix.copy(c.projectionMatrix);
    const pos = v3(e[12], 2 * y - e[13], e[14]), fwd = v3(-e[8], e[9], -e[10]), up = v3(e[4], -e[5], e[6]); // mirrored basis
    m.position.copy(pos); m.up.copy(up); m.lookAt(pos.clone().add(fwd)); m.updateMatrixWorld(true); // image comes out x-flipped, shaders undo that m.matrixWorldInverse.copy(m.matrixWorld).invert();
    // oblique near plane clips everything under the mirror
    const pl = new THREE.Plane(v3(0, 1, 0), -(y - 0.04)).applyMatrix4(m.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), P = m.projectionMatrix, q = new THREE.Vector4((Math.sign(cp.x) + P.elements[8]) / P.elements[0], (Math.sign(cp.y) + P.elements[9]) / P.elements[5], -1, (1 + P.elements[10]) / P.elements[14]);
    cp.multiplyScalar(2 / cp.dot(q)); P.elements[2] = cp.x; P.elements[6] = cp.y; P.elements[10] = cp.z + 1; P.elements[14] = cp.w; m.projectionMatrixInverse.copy(P).invert();
    const rp = G.uReflP.value.y, sp = G.uSP.value.x; G.uReflP.value.y = 0; G.uPlanar.value = 0; G.uRefl.value = DUMMY; G.uSP.value.x = 0;
    const r = this.r; r.setRenderTarget(this.rtRefl); r.clear(); r.render(scene, m);
    G.uReflP.value.y = rp; G.uPlanar.value = 0.92; G.uRefl.value = this.rtRefl.texture; G.uSP.value.x = sp;
  }

  render(scene, dyn, focus) {
    const r = this.r, gl = this.gl; r.info.reset(); this.pollTimer(); let q = null;
    if (this.timer && this.queries.length < 4) { q = gl.createQuery(); gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q); }
    if (dyn) this.renderDynamicShadow(dyn, focus);
    this.camera.updateMatrixWorld(true);
    this.reflFlip = !this.reflFlip;
    if (this.reflPlane != null) this.renderReflection(scene);
    const sw = Math.max(16, Math.round(this.W * this.scale)), sh = Math.max(16, Math.round(this.H * this.scale)), rt = this.rtMain;
    rt.viewport.set(0, 0, sw, sh); rt.scissor.set(0, 0, sw, sh); G.uRes.value.set(sw, sh);
    r.setRenderTarget(rt); r.clear(true, true, false); r.render(scene, this.camera);
    const uM = this.v2.set(sw / this.W, sh / this.H), U = this.finalU, L = this.look, cam = this.camera; U.uUvM.value.copy(uM); U.uNF.value.set(cam.near, cam.far); U.uAsp.value = cam.aspect;
    this.pass(this.mZ, this.rtZ); // half-res linear depth
    if (Q.ao) { const u = this.mAO.uniforms, z = this.rtZ, th2 = Math.tan(cam.fov * Math.PI / 360); u.tZ.value = this.mAOb.uniforms.tZ.value = z.texture; u.uTx.value.set(1 / z.width, 1 / z.height); u.uPr.value.set(th2 * cam.aspect, th2, L.aoR ?? 1.5, cam.aspect); u.uFade.value = G.uFog.value.x * 1.3; this.pass(this.mAO, this.rtA); const b = this.mAOb.uniforms; b.tA.value = this.rtA.texture; b.uD.value.set(1 / z.width, 0); this.pass(this.mAOb, this.rtA2); b.tA.value = this.rtA2.texture; b.uD.value.set(0, 1 / z.height); this.pass(this.mAOb, this.rtA); U.uAO.value = L.ao ?? .92; }
    // bloom pyramid (13 cheap taps per level, starts at half res)
    let src = rt.texture, tw = this.W, th = this.H;
    if (Q.bloom) {
      for (let i = 0; i < this.bloom.length; i++) { const u = this.mDown.uniforms; u.tS.value = src; u.uTx.value.set(1 / tw, 1 / th); i ? u.uUvM.value.set(1, 1) : u.uUvM.value.copy(uM); u.uFirst.value = i ? 0 : 1; this.pass(this.mDown, this.bloom[i]); src = this.bloom[i].texture; tw = this.bloom[i].width; th = this.bloom[i].height; }
      if (this.ui.x > .002 || U.uPn.value) { const g = this.mGauss.uniforms, [A, B] = this.rtBl, n = this.ui.x > .002 ? 2 : 1; let s = this.bloom[2]; for (let i = 0; i < n; i++) { g.tS.value = s.texture; g.uD.value.set((1 + i * .9) / A.width, 0); this.pass(this.mGauss, A); g.tS.value = A.texture; g.uD.value.set(0, (1 + i * .9) / A.height); this.pass(this.mGauss, B); s = B; } } // the interface blur: a 1/8-size picture we already have, softened
      const last = Q.dof || Q.ssr ? 1 : 0; // keep level 0 clean: it doubles as the DOF blur source and as the picture that reflections read
      for (let i = this.bloom.length - 1; i > last; i--) { const u = this.mUp.uniforms; u.tS.value = this.bloom[i].texture; u.uTx.value.set(1 / this.bloom[i].width, 1 / this.bloom[i].height); u.uI.value = i === this.bloom.length - 1 ? 0.8 : 1; this.pass(this.mUp, this.bloom[i - 1]); }
      U.tB.value = this.bloom[last].texture; U.tH.value = this.bloom[Math.min(1, this.bloom.length - 1)].texture; if (Q.dof) U.tH.value = this.bloom[0].texture;
    }
    if (Q.rays) { const s = this.sunV.copy(G.uSunDir.value), e = cam.matrixWorld.elements, f = -(s.x * e[8] + s.y * e[9] + s.z * e[10]), u = this.mRay.uniforms; let k = 0; if (f > .05) { s.multiplyScalar(100).add(cam.position).project(cam); const ox = Math.max(0, Math.abs(s.x) - 1), oy = Math.max(0, Math.abs(s.y) - 1); k = Math.min(1, f * 1.6) * Math.max(0, 1 - Math.hypot(ox, oy) * .55) * (L.rays ?? 1); u.uSun.value.set(s.x * .5 + .5, s.y * .5 + .5, k); } if (k > .01) { const c = G.uSunCol.value, m = Math.max(c.r, c.g, c.b, .01); u.uCol.value.set(c.r / m, c.g / m, c.b / m).multiplyScalar(.30); u.tS.value = this.bloom[0].texture; u.tZ.value = this.rtZ.texture; this.pass(this.mRay, this.rtRay); this.rayOn = true; } else if (this.rayOn !== false) { r.setRenderTarget(this.rtRay); r.setClearColor(0, 1); r.clear(); this.rayOn = false; } }
    if (Q.ssr) { G.uSC.value = this.bloom[0].texture; G.uSZ.value = this.rtZ.texture; G.uPVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); G.uSP.value.x = 1; }
    { const F = this.fx; U.uFx.value.set(F.chroma, F.zoom, F.heat + (L.heat || 0), F.flash); }
    U.tS.value = rt.texture; U.uTx.value.set(1 / this.W, 1 / this.H); U.uP.value.set(L.bloom / Math.max(1, Q.bloom - 1) * 2.2, L.exposure * (1 - this.fade), L.vignette, L.grain); U.uG.value.set(L.sat, L.contrast, 0, this.hurt); U.uLift.value.copy(L.lift); U.uGain.value.copy(L.gain); U.uSharp.value = L.sharp + (1 - this.scale) * 0.25;
    this.pass(this.mFinal, null);
    if (q) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.queries.push(q); }
  }
  pollTimer() {
    const gl = this.gl; while (this.queries.length) { const q = this.queries[0]; if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break; if (!gl.getParameter(this.timer.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpuMs = this.gpuMs ? this.gpuMs * 0.9 + ms * 0.1 : ms; this.gpuN = (this.gpuN || 0) + 1; } gl.deleteQuery(q); this.queries.shift(); }
  }
  /* dynamic resolution: keeps GPU time under budget without reallocating anything */
  adapt(dtMs, cpuMs = 0) {
    this.cpu = (this.cpu || 0) * 0.95 + cpuMs * 0.05;
    this.ft = this.ft ? this.ft * 0.95 + dtMs * 0.05 : dtMs; this.adT = (this.adT || 0) + dtMs; if (!this.dyn || this.adT < 350) return null; this.adT = 0;
    const budget = 13.2, useGpu = this.timer && this.gpuN > 20, load = useGpu ? this.gpuMs : (this.ft > 18.5 ? this.ft : 11.5);
    let want = this.scale; if (load > budget * 1.04 || (useGpu && load < budget * 0.82) || (!useGpu && this.ft < 17.2)) want = this.scale * Math.min(1.06, Math.max(0.85, Math.sqrt(budget / load)));
    if (!useGpu && want > this.scale) { this.up = (this.up || 0) + 1; if (this.up < 8) want = this.scale; else this.up = 0; }
    this.scale = Math.max(Q.minScale, Math.min(1, Math.round(want * 50) / 50));
    this.slow = this.ft > 24 && (this.scale <= Q.minScale + 0.01 || this.cpu > 17) ? (this.slow || 0) + 1 : 0;
    return this.slow > 12 ? 'slow' : null;
  }
}
