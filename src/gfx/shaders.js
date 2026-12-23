// Compact PBR "uber" shader. Everything lit in the game goes through this file.
// Cost model (integrated GPUs): 1 sun + SH ambient + 1 cubemap fetch + 1-8 shadow taps.

export const VERT_COMMON = /* glsl */`
uniform float uTime;
uniform mat4 uShSM, uShDM;
uniform vec3 uPlayer;
uniform vec4 uWind; // dir.xz, strength, speed
`;

export const VERT = /* glsl */`
${VERT_COMMON}
#ifdef USE_SKINNING
#include <skinning_pars_vertex>
#endif
attribute vec4 aCol;
#ifdef GRASS
attribute vec4 aI0; // xyz, height
attribute vec4 aI1; // yaw, lean, width, tint
#endif
#ifdef USE_INSTANCING_COLOR
#endif
varying vec3 vW, vN;
varying vec2 vUv;
varying vec4 vC;
varying vec3 vSS, vSD;
#ifdef LOCAL
uniform vec3 uLoc; varying vec3 vT, vTX, vTZ;
#endif
#ifdef LEAFRECT
uniform vec4 uRect;
#endif
#ifdef DEPTHPASS
varying float vHgt;
#endif
#ifdef SWAY
uniform float uSway;
#endif

void main() {
  vec3 p = position, n = normal;
  vUv = uv;
  vC = aCol; vC.rgb *= 2.0;
#ifdef GRASS
  float H = aI0.w, y = p.y, c = cos(aI1.x), s = sin(aI1.x);
  float w = p.x * aI1.z * H * .06;
  float lean = aI1.y;
  // quadratic bend, arc-length roughly preserved
  float bend = lean * y * y, fall = lean * lean * y * y * y * .42;
  vec2 fwd = vec2(s, c), side = vec2(c, -s);
  vec3 base = aI0.xyz;
  float ph = dot(base.xz, vec2(.11, .13));
  float gust = sin(uTime * uWind.w + ph) * .6 + sin(uTime * uWind.w * 2.3 + ph * 2.7 + y * 2.) * .3;
  vec2 wnd = uWind.xy * (gust + .5) * uWind.z * y * y * H * .1;
#ifndef DEPTHPASS
  vec2 dp = base.xz + fwd * bend * H * .5 - uPlayer.xz; float dl = length(dp) + 1e-3;
  wnd += dp / dl * smoothstep(2.6, .2, dl) * smoothstep(-1., 1., uPlayer.y + 2. - base.y) * y * 1.1;
#endif
  p = base + vec3(side.x, 0., side.y) * w + vec3(fwd.x, 0., fwd.y) * (bend * H + p.z * aI1.z * H * .06) + vec3(wnd.x, 0., wnd.y);
  p.y += (y - fall) * H - .15;
  vec3 up = normalize(vec3(-fwd.x * 2. * lean * y, 1., -fwd.y * 2. * lean * y));
  vec3 fn = normalize(vec3(fwd.x, lean * 1.6 * y, fwd.y));
  n = normalize(fn + vec3(side.x, 0., side.y) * n.x);
  vC = vec4(mix(vec3(.82, .95, .75), vec3(1.25, 1.12, .8), aI1.w), mix(.25, 1., smoothstep(0., .45, y)));
  vec4 wp = vec4(p, 1.);
#else
  #ifdef USE_SKINNING
    mat4 sm = getBoneMatrix(skinIndex.x);
    vec4 wp = sm * vec4(p, 1.);
    n = mat3(sm) * n;
  #else
    mat4 M = modelMatrix;
    #ifdef USE_INSTANCING
      M = M * instanceMatrix;
      #ifdef USE_INSTANCING_COLOR
        vC.rgb *= instanceColor;
      #endif
    #endif
    #ifdef SWAY
      { vec4 b = M * vec4(0., 0., 0., 1.); float ph = dot(b.xz, vec2(.13, .17)); float a = (sin(uTime * uWind.w + ph) + .5 * sin(uTime * uWind.w * 2.6 + ph * 3. + p.x * 4.)) * uSway * uWind.z; p.xz += uWind.xy * a * p.y * p.y; }
    #endif
    vec4 wp = M * vec4(p, 1.);
    mat3 m3 = mat3(M);
    #ifdef LOCAL
      vT = position * uLoc.z + vec3(uLoc.x, 0., uLoc.y); vTX = normalize(m3[0]); vTZ = normalize(m3[2]);
      #ifdef USE_INSTANCING
        vT.xz += vec2(3.71, 5.13) * float(gl_InstanceID);
      #endif
    #endif
    n = m3 * (n / vec3(dot(m3[0], m3[0]), dot(m3[1], m3[1]), dot(m3[2], m3[2])));
  #endif
#endif
  vW = wp.xyz;
  vN = normalize(n);
#ifdef DEPTHPASS
  vHgt = wp.y;
#else
  vec3 so = wp.xyz + vN * .07;
  vSS = (uShSM * vec4(so, 1.)).xyz;
  vSD = (uShDM * vec4(so, 1.)).xyz;
#endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const FRAG_COMMON = /* glsl */`
uniform float uTime;
uniform vec3 uSunDir, uSunCol;
uniform vec3 uSH[9];
uniform samplerCube uEnv;
uniform vec4 uEnvR;   // cos, sin, specular intensity, ambient intensity
uniform vec4 uFog;    // density, height falloff, base y, max
uniform vec3 uFogTint; uniform float uFogSun, uFogCap;
uniform sampler2D uNoise;
uniform highp sampler2DShadow uShS, uShD;
uniform vec4 uShT;    // static texel, dynamic texel, softness, unused
uniform sampler2D uTop; // R: sharp top height, G: blurred top height
uniform vec4 uTopX;
uniform vec4 uPlayer4; // xyz + radius
#if NPL > 0
uniform vec4 uPlP[NPL]; uniform vec4 uPlC[NPL];
#endif

vec3 envRot(vec3 d) { return vec3(d.x * uEnvR.x - d.z * uEnvR.y, d.y, d.x * uEnvR.y + d.z * uEnvR.x); }
vec3 shIrr(vec3 n) {
  n = envRot(n);
  return max(vec3(0.), uSH[0] + uSH[1] * n.y + uSH[2] * n.z + uSH[3] * n.x + uSH[4] * (n.x * n.y) + uSH[5] * (n.y * n.z)
    + uSH[6] * (3. * n.z * n.z - 1.) + uSH[7] * (n.x * n.z) + uSH[8] * (n.x * n.x - n.y * n.y));
}
vec3 envSpec(vec3 r, float lod) { return textureLod(uEnv, envRot(r), lod).rgb; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

#ifdef SSR
// Screen-space reflections: walk the mirrored ray through last frame's depth, growing the step as it travels, then bisect the hit.
uniform sampler2D uSC, uSZ; uniform mat4 uPVP; uniform vec4 uSP;
vec4 ssr(vec3 P, vec3 R, float j) {
  if (uSP.x < .5) return vec4(0.);
  float st = .34, t = st * (.55 + j * .55), pt = 0.;
  for (int i = 0; i < SSR; i++) {
    vec4 c = uPVP * vec4(P + R * t, 1.); if (c.w < .15) break; vec2 uv = c.xy / c.w * .5 + .5; if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) break;
    float d = c.w - textureLod(uSZ, uv, 0.).r;
    if (d > 0. && d < (t - pt) * 1.5 + .35) {
      float a = pt, b = t; for (int k = 0; k < 4; k++) { float m = (a + b) * .5; c = uPVP * vec4(P + R * m, 1.); uv = c.xy / c.w * .5 + .5; if (c.w > textureLod(uSZ, uv, 0.).r) b = m; else a = m; }
      vec2 e = smoothstep(vec2(0.), vec2(.10, .08), uv) * smoothstep(vec2(0.), vec2(.10, .08), 1. - uv);
      return vec4(min(textureLod(uSC, uv, 0.).rgb, vec3(12.)), e.x * e.y * smoothstep(80., 40., t));
    }
    pt = t; st *= 1.36; t += st;
  }
  return vec4(0.);
}
#endif

float shadowS(vec3 c) {
  if (c.x < .001 || c.y < .001 || c.x > .999 || c.y > .999 || c.z > 1.) return 1.;
  c.z -= .0006;
#if SHADOWQ >= 2
  float a = ign(gl_FragCoord.xy) * 6.2832, s = 0.; vec2 r = vec2(cos(a), sin(a)) * uShT.x * uShT.z;
  mat2 R = mat2(r.x, r.y, -r.y, r.x);
  s += texture(uShS, vec3(c.xy + R * vec2(-.33, -.12), c.z)); s += texture(uShS, vec3(c.xy + R * vec2(.21, .47), c.z));
  s += texture(uShS, vec3(c.xy + R * vec2(.72, -.31), c.z)); s += texture(uShS, vec3(c.xy + R * vec2(-.49, .74), c.z));
  s += texture(uShS, vec3(c.xy + R * vec2(-.86, -.44), c.z)); s += texture(uShS, vec3(c.xy + R * vec2(.13, -.93), c.z));
  return s / 6.;
#elif SHADOWQ == 1
  vec2 o = vec2(uShT.x * .75, uShT.x * -.75);
  return .25 * (texture(uShS, vec3(c.xy + o.xx, c.z)) + texture(uShS, vec3(c.xy + o.xy, c.z)) + texture(uShS, vec3(c.xy + o.yx, c.z)) + texture(uShS, vec3(c.xy + o.yy, c.z)));
#else
  return texture(uShS, c);
#endif
}
float shadowD(vec3 c) {
  vec2 q = abs(c.xy - .5); if (max(q.x, q.y) > .495 || c.z > 1.) return 1.;
  c.z -= .0012;
#if SHADOWQ >= 1
  vec2 o = vec2(uShT.y * .8, uShT.y * -.8);
  return .25 * (texture(uShD, vec3(c.xy + o.xx, c.z)) + texture(uShD, vec3(c.xy + o.xy, c.z)) + texture(uShD, vec3(c.xy + o.yx, c.z)) + texture(uShD, vec3(c.xy + o.yy, c.z)));
#else
  return texture(uShD, c);
#endif
}
vec3 applyFog(vec3 col, vec3 W, vec3 vd, float dist) {
  float hf = exp(-max(0., (W.y + cameraPosition.y) * .5 - uFog.z) * uFog.y);
  float f = min(uFog.w, 1. - exp(-max(0., dist - 6.) * uFog.x * hf));
  vec3 fc = envSpec(vec3(vd.x, abs(vd.y) * .6 + .08, vd.z), 3.5) * uFogTint;
  fc += uSunCol * uFogSun * pow(max(0., dot(vd, uSunDir)), 5.);
  float fl = max(fc.r, max(fc.g, fc.b)); if (uFogCap > 0. && fl > uFogCap) fc *= (uFogCap + (fl - uFogCap) / (1. + 2. * (fl - uFogCap) / uFogCap)) / fl; /* haze in front of the sun stays a colour instead of going white */
  return mix(col, fc, f);
}
`;

export const FRAG = /* glsl */`
${FRAG_COMMON}
varying vec3 vW, vN;
varying vec2 vUv;
varying vec4 vC;
varying vec3 vSS, vSD;
#ifdef LOCAL
/* things that move carry their own patterns with them: everything below that is painted by position uses the object's space instead of the world's */
varying vec3 vT, vTX, vTZ;
#define TP vT
#define TUP(n) dot(n, cross(vTZ, vTX))
#define TDIR(o) (vTX * (o).x + vTZ * (o).y)
#else
#define TP vW
#define TUP(n) (n).y
#define TDIR(o) vec3((o).x, 0., (o).y)
#endif
uniform sampler2D tC, tN;
uniform vec3 uColor;      // albedo multiplier
uniform vec4 uPbr;        // roughness mul, roughness add, metalness, normal strength
uniform vec4 uUvS;        // uv scale xy, macro tint strength, vertex-AO strength
#ifdef TOP
uniform sampler2D tC2, tN2; uniform vec4 uTopB; // uv scale, threshold, sharpness, amount
#endif
#ifdef TERRAIN
uniform sampler2D tC2, tN2, tC3, tN3; uniform vec4 uTer; // scale1, scale2, scale3, detail
#endif
#ifdef TRANS
uniform vec4 uTrans;      // rgb tint, strength
#endif
#ifdef SSS
uniform vec4 uSSS;        // rgb, wrap
#endif
#ifdef EMIS
uniform vec4 uEmis;       // rgb, mode (0 flat, 1 ember cracks, 2 vertex masked)
#endif
#ifdef COAT
uniform vec4 uCoat;       // clear lacquer: strength, roughness, rim light, iridescence
#endif
#ifdef WET
uniform vec2 uWet;        // global wetness, puddle level
#endif
#ifdef PLANAR
uniform sampler2D uRefl; uniform vec3 uReflP; // plane y, strength, blur lod
uniform vec2 uRes;
#endif
#ifdef UNDERWATER
uniform vec4 uWater;      // y, rgb absorption
#endif
#ifdef ALPHA
uniform float uCut;
#endif
#ifdef FADE
uniform float uAlpha;
#endif

vec3 perturb(vec3 N, vec3 P, vec2 uv, vec2 nx) {
  vec3 q0 = dFdx(P), q1 = dFdy(P); vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 a = cross(q1, N), b = cross(N, q0), T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float d = max(dot(T, T), dot(B, B)); float sc = d == 0. ? 0. : inversesqrt(d);
  return normalize(T * (nx.x * sc) + B * (nx.y * sc) + N * sqrt(max(.05, 1. - dot(nx, nx))));
}

void main() {
  vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 V = toC / dist;
#ifdef SEE
  { vec3 q = uPlayer4.xyz + vec3(0., .35, 0.) - cameraPosition; float t = dot(-toC, q) / dot(q, q); // anything loose between the camera and the ant dissolves around the line of sight
    if (t < .9) { float k = max(smoothstep(.25, 1.25, length(-toC - q * max(t, 0.))), smoothstep(.72, .9, t)); if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= k) discard; } }
#endif
  vec3 Ng = normalize(vN);
#ifdef DOUBLE
  if (!gl_FrontFacing) Ng = -Ng;
#endif
  vec3 N = Ng; vec3 alb; float rough, metal = uPbr.z, ao = mix(1., vC.a, uUvS.w);
  float wetV = 0.;

#ifdef TERRAIN
  vec2 xz = vW.xz;
  vec4 nz = texture2D(uNoise, xz * .013); float nz2 = texture2D(uNoise, xz * .11).r;
  vec2 u1 = xz * uTer.x, u2 = xz * uTer.y;
  vec4 c1 = texture2D(tC, u1), c2 = texture2D(tC2, u2);
  vec3 n1 = texture2D(tN, u1).xyz, n2 = texture2D(tN2, u2).xyz;
  // height-aware blend: bright (raised) texels of either layer win first
  float l1 = dot(c1.rgb, vec3(.4)), l2 = dot(c2.rgb, vec3(.4));
  float k = clamp(vC.r * .5 * 1.6 - .3 + (l2 - l1) * .9 + (nz2 - .5) * .7, 0., 1.); k = smoothstep(.25, .75, k);
  alb = mix(c1.rgb, c2.rgb, k); vec3 nr = mix(n1, n2, k);
  vec2 nx = nr.xy * 2. - 1.; rough = nr.z;
  vec3 gN = abs(normalize(cross(dFdx(vW), dFdy(vW)))); float cl = smoothstep(.25, .75, max(vC.g * .5, smoothstep(.84, .62, Ng.y)) + (nz2 - .5) * .35) * smoothstep(.975, .87, gN.y); cl = max(cl, smoothstep(.6, .48, gN.y));
  vec3 Nt = normalize(vec3(Ng.x + nx.x * uPbr.w * Ng.y, Ng.y, Ng.z + nx.y * uPbr.w * Ng.y));
  if (cl > .01) {
    vec2 ua = vec2(vW.z, vW.y) * uTer.z, ub = vec2(vW.x, vW.y) * uTer.z; vec2 aN = mix(abs(Ng.xz), gN.xz, smoothstep(.8, .55, gN.y)); float wa = smoothstep(.35, .65, aN.x / (aN.x + aN.y + 1e-3));
    vec3 ca = mix(texture2D(tC3, ub).rgb, texture2D(tC3, ua).rgb, wa), na = mix(texture2D(tN3, ub).xyz, texture2D(tN3, ua).xyz, wa);
    vec2 q = na.xy * 2. - 1.; vec3 tx = mix(vec3(1., 0., 0.), vec3(0., 0., 1.), wa);
    vec3 Nc = normalize(Ng + tx * q.x * uPbr.w + vec3(0., q.y * uPbr.w, 0.));
    alb = mix(alb, ca, cl); rough = mix(rough, na.z, cl); Nt = normalize(mix(Nt, Nc, cl));
  }
  N = Nt;
  alb *= uColor * mix(vec3(1.), .62 + .76 * vec3(nz.r, nz.r * .97 + .015, nz.r * .92 + .03), uUvS.z);
  wetV = vC.b * .5;
#else
  vec2 uv = vUv * uUvS.xy;
  vec4 tx = texture2D(tC, uv);
  #ifdef ALPHA
    if (tx.a * 1.0 < uCut) discard;
  #endif
  #ifdef METALA
    metal = tx.a;
  #endif
  vec3 nr = texture2D(tN, uv).xyz;
  alb = tx.rgb * uColor;
  #ifdef HUE
    { float l = dot(alb, vec3(.3, .6, .1)); float h = clamp(vC.r - 1., 0., 1.); alb = mix(alb * min(vC.rgb, vec3(1.6)), l * vec3(vC.g, vC.b, vC.b * .24) * 2.3, h); }
  #else
    alb *= vC.rgb;
  #endif
  rough = nr.z;
  N = perturb(Ng, vW, uv, (nr.xy * 2. - 1.) * uPbr.w);
  if (uUvS.z > 0.) { float m = texture2D(uNoise, TP.xz * .021 + TP.y * .017).r; alb *= mix(1., .55 + .9 * m, uUvS.z); }
  #ifdef TOP
    { float m = texture2D(uNoise, TP.xz * .09).r; float t = smoothstep(uTopB.y - uTopB.z, uTopB.y + uTopB.z, TUP(N) * .45 + TUP(Ng) * .55 + (m - .5) * .9) * uTopB.w;
      if (t > .01) { vec2 q = TP.xz * uTopB.x; vec3 c2 = texture2D(tC2, q).rgb; vec3 n2 = texture2D(tN2, q).xyz; vec2 o = n2.xy * 2. - 1.;
        alb = mix(alb, c2, t); rough = mix(rough, n2.z, t); N = normalize(mix(N, normalize(Ng + TDIR(o) * .8), t)); metal *= 1. - t; } }
  #endif
#endif

  rough = clamp(rough * uPbr.x + uPbr.y, .04, 1.);

#ifdef WET
  { // rain-soaked surfaces: darker, glossier, standing water in noise-driven hollows
    float up = clamp(Ng.y * 1.5 - .5, 0., 1.), m = texture2D(uNoise, TP.xz * .037).r;
    float w = clamp(uWet.x * (.55 + .45 * up) + wetV, 0., 1.);
    float pud = smoothstep(.02, .09, uWet.y + wetV * .6 - m + (1. - rough) * .02) * smoothstep(.93, .985, Ng.y);
    alb *= mix(1., .52, w); rough = mix(rough, rough * .42 + .05, w);
    vec2 rp = texture2D(uNoise, TP.xz * .16 + uTime * .02).rb - .5;
    N = normalize(mix(N, normalize(vec3(rp.x * .05, 1., rp.y * .05)), pud)); rough = mix(rough, .045, pud); alb *= mix(1., .55, pud);
  }
#endif
  vec2 tp = (vW.xz - uTopX.xy) * uTopX.zw; vec3 topT = texture2D(uTop, tp).rgb;
#ifdef UNDERWATER
  float uw = topT.b - vW.y;
  if (uw > -.55) { float w = smoothstep(-.55, .02, uw); alb *= mix(1., .5, w); rough = mix(rough, .16, w * .85); }
#endif

  // --- occlusion: baked top-down sky visibility + analytic contact occlusion from the player
  float gap = topT.g - vW.y - .25;
  float occ = clamp(gap * .55, 0., 1.) * exp(-max(0., gap) * .035);
  float sky = 1. - occ * .72;
  vec3 pd = uPlayer4.xyz - vW; float pl = dot(pd, pd); float rr = uPlayer4.w * uPlayer4.w;
  float con = clamp(dot(N, pd) * inversesqrt(pl + 1e-4) * rr / (pl + rr * .35), 0., .85);
  ao *= sky * (1. - con);

  vec3 L = uSunDir; float NLs = dot(N, L), NL = max(NLs, 0.), NV = max(dot(N, V), 1e-3);
  float sh = shadowS(vSS) * shadowD(vSD);
#ifdef COAT
  if (uCoat.w > 0.) { float th = max(dot(Ng, V), 0.); alb *= mix(vec3(1.), .55 + .85 * cos(6.2832 * (th * .85 + vec3(.0, .30, .62))), uCoat.w); alb = max(alb, vec3(.004)); }
#endif
  vec3 dif = alb * (1. - metal), f0 = mix(vec3(.04), alb, metal);
  vec3 H = normalize(L + V); float NH = max(dot(N, H), 0.), VH = max(dot(V, H), 0.);
  float a = rough * rough, a2 = max(a * a, .0004), dd = (NH * a2 - NH) * NH + 1.;
  float sp = min(a2 / (dd * dd) * .5 / max(mix(2. * NL * NV, NL + NV, a), 1e-3), 60.);
  vec3 F = f0 + (1. - f0) * pow(1. - VH, 5.);
  vec3 col = uSunCol * sh * NL * (dif + sp * F);
#ifdef TRANS
  { float back = max(0., dot(-N, L) * .75 + .25), vl = pow(max(0., dot(-V, L)), 6.); col += alb * uTrans.rgb * uSunCol * sh * (back + vl * 1.4) * uTrans.w * mix(.35, 1., vC.a); }
#endif
#ifdef SSS
  { float wr = max(0., (NLs + uSSS.w) / (1. + uSSS.w)) - NL; col += alb * uSSS.rgb * uSunCol * max(0., wr) * mix(.35, 1., sh); }
#endif

  vec3 R = reflect(-V, N);
  vec4 rq = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a004 = min(rq.x * rq.x, exp2(-9.28 * NV)) * rq.x + rq.y; vec2 AB = vec2(-1.04, 1.04) * a004 + rq.zw;
  vec3 es = envSpec(R, rough * 5.) * uEnvR.z;
#ifdef PLANAR
  { float w = smoothstep(.35, .05, abs(vW.y - uReflP.x)) * smoothstep(.75, .95, Ng.y) * uReflP.y;
    if (w > .01) { vec2 suv = gl_FragCoord.xy / uRes; suv.x = 1. - suv.x; suv += (N.xz - Ng.xz) * vec2(.10, .16) / (1. + dist * .05); vec3 pr = textureLod(uRefl, suv, clamp(rough * uReflP.z, 0., 5.)).rgb; es = mix(es, pr, w); } }
#endif
#ifdef SSR
  if (rough < .46 && dist < 75.) { vec4 sr = ssr(vW + Ng * .05, R, ign(gl_FragCoord.xy)); es = mix(es, sr.rgb, sr.a * smoothstep(.46, .22, rough)); }
#endif
  float so = clamp(pow(NV + ao, exp2(-16. * rough - 1.)) - 1. + ao, 0., 1.);
  col += dif * shIrr(N) * uEnvR.w * ao + es * (f0 * AB.x + AB.y) * so * mix(.45, 1., sh);
#ifdef COAT
  { vec3 Nc = normalize(mix(Ng, N, .25)); float nv = max(dot(Nc, V), 1e-3), fc = (.045 + .955 * pow(1. - nv, 5.)) * uCoat.x, nh = max(dot(Nc, H), 0.), ca = uCoat.y * uCoat.y, c2 = max(ca * ca, .0002), cd = (nh * c2 - nh) * nh + 1.;
    col = col * (1. - fc) + envSpec(reflect(-V, Nc), uCoat.y * 5.) * uEnvR.z * fc * mix(.5, 1., sh) * mix(1., vC.a, .7) + uSunCol * sh * max(dot(Nc, L), 0.) * min(c2 / (cd * cd) * .08, 24.) * uCoat.x;
    float rim = pow(1. - nv, 3.); col += rim * uCoat.z * (shIrr(vec3(Nc.x, abs(Nc.y) * .5 + .5, Nc.z)) * uEnvR.w * 1.1 + uSunCol * .05) * (alb * 1.6 + .10); }
#endif

#if NPL > 0
  for (int i = 0; i < NPL; i++) {
    vec3 l = uPlP[i].xyz - vW; float d2 = dot(l, l), r2 = uPlP[i].w * uPlP[i].w; if (d2 > r2) continue;
    float at = (1. - d2 / r2); at = at * at / (1. + d2 * uPlC[i].w); l *= inversesqrt(d2);
    float nl = max(0., dot(N, l) * .85 + .15); vec3 h = normalize(l + V); float nh = max(0., dot(N, h));
    float q = (nh * a2 - nh) * nh + 1.; col += uPlC[i].rgb * at * nl * (dif + min(a2 / (q * q) * .12, 12.) * f0) * mix(1., ao, .6);
  }
#endif
#ifdef EMIS
  if (uEmis.w < .5) col += uEmis.rgb * alb;
  else if (uEmis.w < 1.5) {
  #ifdef LOCAL
    vec3 an = abs(vec3(dot(vN, vTX), TUP(vN), dot(vN, vTZ)));
  #else
    vec3 an = abs(vN);
  #endif
    vec2 e = (an.y > .55 ? TP.xz : an.x > an.z ? TP.zy : TP.xy) * .13; float sp = uEmis.w - 1., n1e = texture2D(uNoise, e * .37 + uTime * .0025).r, n2e = texture2D(uNoise, e * 1.3 + n1e * .22).r; float rg = 1. - smoothstep(0., .075, abs(n2e - .5)); rg *= rg; float ms = smoothstep(.5, .7, n1e), heat = clamp(rg * mix(ms, 1., sp) + sp * (.25 + .75 * n2e), 0., 1.) * pow(clamp(1.3 - alb.g * 3., 0., 1.), 2.); col += uEmis.rgb * mix(vec3(1., .5, .25), vec3(1., 1.15, 1.3), heat) * heat * (.82 + .18 * sin(uTime * 2. + n1e * 24.)) * vC.a
  #ifdef TERRAIN
    * (1. - .9 * smoothstep(.05, .6, vC.r)) // the lane itself stays dark, so that on it a glow always means danger
  #endif
    ; }
  else if (uEmis.w < 2.5) col += uEmis.rgb * (1. - vC.a);
  else col += uEmis.rgb * smoothstep(.45, .1, vC.a) * (.85 + .15 * sin(uTime * 5. + vW.x * 1.3 + vW.z));
#endif
#ifdef UNDERWATER
  if (uw > 0.) { vec2 q = vW.xz * .11; float c1w = texture2D(uNoise, q + uTime * .021).g, c2w = texture2D(uNoise, q * 1.17 - uTime * .018).g; float ca = pow(clamp(1.15 - abs(c1w - c2w) * 3.6 - .3 * (c1w + c2w), 0., 1.), 5.);
    col += dif * uSunCol * sh * ca * 1.6 * exp(-uw * .5); col *= exp(-uWater.yzw * uw * 1.3); }
#endif
  col = applyFog(col, vW, -V, dist);
#ifdef FADE
  { float fr = pow(1. - NV, 3.), sl = dot(uSunCol * sh * NL, vec3(.2)) * sp * F.g; gl_FragColor = vec4(col, clamp(mix(uAlpha, 1., fr) + sl, 0., 1.)); } // glassy: opaque where it reflects
#else
  gl_FragColor = vec4(col, 1.);
#endif
}
`;

// depth / height pass shared by shadow maps and the top-down occlusion map
export const FRAG_DEPTH = /* glsl */`
varying vec2 vUv; varying float vHgt;
#ifdef ALPHA
uniform sampler2D tC; uniform float uCut; uniform vec4 uUvS;
#endif
void main() {
#ifdef ALPHA
  if (texture2D(tC, vUv * uUvS.xy).a < uCut) discard;
#endif
  gl_FragColor = vec4(vHgt, 0., 0., 1.);
}
`;

export const WATER_VERT = /* glsl */`
uniform mat4 uShSM; varying vec3 vW; varying vec3 vSS; varying vec4 vC; attribute vec4 aCol;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vC = aCol; vSS = (uShSM * vec4(w.xyz + vec3(0., .05, 0.), 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
export const WATER_FRAG = /* glsl */`
${FRAG_COMMON}
varying vec3 vW; varying vec3 vSS; varying vec4 vC;
uniform sampler2D tW, uRefl; uniform vec3 uDeep, uShallow; uniform vec4 uFlow; // dir xz, speed, ripple strength
uniform vec4 uRip[6]; // xz, age, strength
uniform vec2 uRes; uniform float uPlanar, uFoam;
void main() {
  vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 V = toC / dist;
  vec2 dir = uFlow.xy + (vC.rg * 2. - 1.) * 2.; vec2 q = vW.xz * .085, fl = dir * uTime * uFlow.z * .085;
  vec3 a = texture2D(tW, q - fl).xyz, b = texture2D(tW, q * 1.83 + vec2(.37, .11) - fl * 1.35 + uTime * vec2(.006, -.009)).xyz, c = texture2D(tW, q * .31 - fl * .5 + uTime * .004).xyz;
  vec2 nx = (a.xy + b.xy + c.xy * 1.2 - 1.6) * uFlow.w;
  for (int i = 0; i < 6; i++) { if (uRip[i].w <= 0.) continue; vec2 d = vW.xz - uRip[i].xy; float l = length(d) + 1e-3, r = uRip[i].z * 4.2, w = exp(-pow((l - r) * 1.6, 2.)) * uRip[i].w; nx += d / l * sin((l - r) * 7.) * w * .7; }
  nx *= 1. / (1. + dist * .012);
  vec3 N = normalize(vec3(-nx.x, 1., -nx.y));
  vec2 tp = (vW.xz - uTopX.xy) * uTopX.zw; float top = texture2D(uTop, tp).r, tsl = fwidth(top) / max(fwidth(vW.x) + fwidth(vW.z), 1e-4), dep = max(max(0., vW.y - top), 2.2 * max(smoothstep(.3, .6, top - vW.y), smoothstep(1.1, 2., tsl))); // things hanging over the water are not a shoreline
  float NV = max(dot(N, V), .02), fr = .02 + .98 * pow(1. - NV, 5.);
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  vec3 rc = envSpec(R, .6) * uEnvR.z;
  if (uPlanar > 0.) { vec2 suv = gl_FragCoord.xy / uRes; suv.x = 1. - suv.x; suv += nx * vec2(.09, .14) / (1. + dist * .03); rc = mix(rc, textureLod(uRefl, suv, .5).rgb, uPlanar); }
#ifdef SSR
  else { vec3 Rs = reflect(-V, normalize(vec3(-nx.x * .55, 1., -nx.y * .55))); Rs.y = abs(Rs.y) + .01; vec4 sr = ssr(vW + vec3(0., .04, 0.), Rs, ign(gl_FragCoord.xy)); rc = mix(rc, sr.rgb, sr.a * .94); fr = max(fr, sr.a * (.05 + .30 * (1. - NV))); }
#endif
  float sh = shadowS(vSS);
  vec3 H = normalize(uSunDir + V); float sp = pow(max(dot(N, H), 0.), 2200.) * 22. + pow(max(dot(N, H), 0.), 160.) * .16;
  float body = 1. - exp(-dep * 1.05);
  vec3 bc = mix(uShallow, uDeep, body) * (shIrr(vec3(0., 1., 0.)) * uEnvR.w + uSunCol * sh * .55 * max(uSunDir.y, .1));
  float fn = a.z * .5 + b.z * .5; float foam = smoothstep(.34, .0, dep - fn * .22) * smoothstep(.3, .62, fn + .12) * uFoam;
  foam = max(foam, smoothstep(.62, .8, fn) * vC.b * uFoam);
  float al = clamp(body * .94 + fr + foam, 0., 1.);
  vec3 col = mix(bc, rc, fr) + uSunCol * sp * sh;
  col = mix(col, (shIrr(vec3(0., 1., 0.)) * uEnvR.w + uSunCol * sh * .8) * .75, foam * .8);
  col = applyFog(col, vW, -V, dist);
  gl_FragColor = vec4(col, al * smoothstep(-.02, .06, dep + .02));
}
`;

export const SKY_VERT = /* glsl */`varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }`;
export const SKY_FRAG = /* glsl */`
uniform sampler2D tSky; uniform vec4 uEnvR; uniform vec3 uSkyTint, uSunDir, uSunCol; uniform vec4 uSkyP; // range, sun glow, horizon fog, exposure
uniform vec3 uFogTint; uniform samplerCube uEnv; uniform float uFogCap;
varying vec3 vD;
vec3 soft(vec3 c, float k) { float l = max(c.r, max(c.g, c.b)); return k > 0. && l > k ? c * (k + (l - k) / (1. + 2. * (l - k) / k)) / l : c; }
void main() {
  vec3 d = normalize(vD), r = vec3(d.x * uEnvR.x - d.z * uEnvR.y, d.y, d.x * uEnvR.y + d.z * uEnvR.x);
  vec2 uv = vec2(atan(r.z, r.x) * .15915494 + (r.z < 0. ? 1. : 0.), acos(clamp(r.y, -1., 1.)) * .31830989);
  vec3 c = pow(textureLod(tSky, vec2(uv.x, 1. - uv.y), 0.).rgb, vec3(2.6)) * uSkyP.x * uSkyTint * uSkyP.w; c = soft(c, uFogCap * 1.5);
  float s = max(0., dot(d, uSunDir)); c += uSunCol * (pow(s, 900.) * 9. + pow(s, 60.) * .55 + pow(s, 8.) * .12) * uSkyP.y;
  vec3 fc = soft(textureLod(uEnv, vec3(r.x, abs(d.y) * .6 + .08, r.z), 3.5).rgb * uFogTint, uFogCap);
  c = mix(c, fc, uSkyP.z * exp(-max(0., d.y + .02) * 9.));
  gl_FragColor = vec4(c, 1.);
}
`;
export const EQ2CUBE_FRAG = /* glsl */`
uniform sampler2D tSky; uniform float uRange; varying vec3 vD;
void main() { vec3 r = normalize(vD); vec2 uv = vec2(atan(r.z, r.x) * .15915494 + (r.z < 0. ? 1. : 0.), acos(clamp(r.y, -1., 1.)) * .31830989); gl_FragColor = vec4(pow(textureLod(tSky, vec2(uv.x, 1. - uv.y), 0.).rgb, vec3(2.6)) * uRange, 1.); }
`;

export const QUAD_VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
export const DOWN_FRAG = /* glsl */`
uniform sampler2D tS; uniform vec2 uTx, uUvM; uniform float uFirst; varying vec2 vUv;
vec3 s(vec2 o) { vec3 c = texture2D(tS, min(vUv * uUvM + o * uTx, uUvM - uTx * .5)).rgb; return c; }
void main() {
  vec3 a = s(vec2(-1., -1.)), b = s(vec2(1., -1.)), c = s(vec2(-1., 1.)), d = s(vec2(1., 1.)), e = s(vec2(0.));
  if (uFirst > .5) { // Karis average kills fireflies, soft knee threshold
    vec4 w = 1. / (1. + vec4(dot(a, vec3(.3)), dot(b, vec3(.3)), dot(c, vec3(.3)), dot(d, vec3(.3))));
    vec3 m = (a * w.x + b * w.y + c * w.z + d * w.w) / dot(w, vec4(1.)); gl_FragColor = vec4(min(m, vec3(40.)), 1.);
  } else gl_FragColor = vec4((a + b + c + d) * .2 + e * .2, 1.);
}
`;
export const UP_FRAG = /* glsl */`
uniform sampler2D tS; uniform vec2 uTx; uniform float uI; varying vec2 vUv;
void main() { vec4 o = vec4(-1., 1., 0., 0.) * uTx.xyxy; vec3 c = texture2D(tS, vUv).rgb * 4.;
  c += (texture2D(tS, vUv + vec2(o.x, 0.)).rgb + texture2D(tS, vUv + vec2(o.y, 0.)).rgb + texture2D(tS, vUv + vec2(0., uTx.y)).rgb + texture2D(tS, vUv - vec2(0., uTx.y)).rgb) * 2.;
  c += texture2D(tS, vUv + uTx * vec2(-1., -1.)).rgb + texture2D(tS, vUv + uTx * vec2(1., -1.)).rgb + texture2D(tS, vUv + uTx * vec2(-1., 1.)).rgb + texture2D(tS, vUv + uTx).rgb;
  gl_FragColor = vec4(c / 16. * uI, 1.); }
`;
// half-resolution linear depth: feeds ambient occlusion, sun rays and next frame's reflections
export const LINZ_FRAG = /* glsl */`uniform sampler2D tD; uniform vec2 uNF, uUvM; varying vec2 vUv; void main() { float z = texture2D(tD, vUv * uUvM).r; gl_FragColor = vec4(uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)), 0., 0., 1.); }`;
// ambient occlusion: a spiral of depth samples around each point, denser close in so contacts read crisp
export const AO_FRAG = /* glsl */`
uniform sampler2D tZ; uniform vec2 uTx; uniform vec4 uPr; uniform float uFade; varying vec2 vUv; // tan half fov xy, radius, aspect
vec3 P(vec2 u) { float z = textureLod(tZ, u, 0.).r; return vec3((u * 2. - 1.) * uPr.xy * z, z); }
void main() {
  vec3 p = P(vUv); if (p.z > 110.) { gl_FragColor = vec4(1.); return; }
  vec3 r = P(vUv + vec2(uTx.x, 0.)) - p, l = p - P(vUv - vec2(uTx.x, 0.)), t = P(vUv + vec2(0., uTx.y)) - p, b = p - P(vUv - vec2(0., uTx.y));
  vec3 N = normalize(cross(abs(t.z) < abs(b.z) ? t : b, abs(r.z) < abs(l.z) ? r : l));
  float R = uPr.z * (1. + p.z * .018), rp = min(R / (p.z * uPr.y) * .5, .16), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), a0 = j * 6.2832, o = 0.;
  for (int i = 0; i < AO; i++) {
    float k = (float(i) + .35 + j * .6) / float(AO); float a = float(i) * 2.39996 + a0; vec2 q = vUv + vec2(cos(a) / uPr.w, sin(a)) * rp * (k * k * .86 + .14 * k);
    vec3 v = P(q) - p; float vv = dot(v, v); o += max(0., dot(v, N) * inversesqrt(vv + 1e-4) - .10 - .0012 * p.z) * max(0., 1. - vv / (R * R));
  }
  float ao = 1. - o * 2.5 / float(AO); ao = clamp(ao, .0, 1.); gl_FragColor = vec4(mix(1., ao * ao * .35 + ao * .65, exp(-p.z * uFade) * smoothstep(110., 60., p.z)));
}`;
export const AOBLUR_FRAG = /* glsl */`
uniform sampler2D tA, tZ; uniform vec2 uD; varying vec2 vUv;
void main() { float z = textureLod(tZ, vUv, 0.).r, s = textureLod(tA, vUv, 0.).r * 1.2, w = 1.2; for (int i = -2; i <= 2; i++) { if (i == 0) continue; vec2 q = vUv + uD * float(i) * 1.02; float k = max(0., 1. - abs(textureLod(tZ, q, 0.).r - z) * 14. / (z * .25 + 1.)); s += textureLod(tA, q, 0.).r * k; w += k; } gl_FragColor = vec4(s / w); }`;
// sun rays: smear the bright sky away from the sun, blocked by anything in front of it
export const RAYS_FRAG = /* glsl */`
uniform sampler2D tS, tZ; uniform vec3 uSun; uniform vec3 uCol; varying vec2 vUv;
void main() { float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), w = 1., s = 0.; vec3 c = vec3(0.); vec2 d = uSun.xy - vUv; d *= min(1., .9 / max(length(d), 1e-3)); for (int i = 0; i < RAYS; i++) { vec2 q = vUv + d * (float(i) + j) / float(RAYS); if (q.x > 0. && q.y > 0. && q.x < 1. && q.y < 1.) c += min(textureLod(tS, q, 0.).rgb, vec3(5.)) * step(130., textureLod(tZ, q, 0.).r) * w; s += w; w *= .94; } gl_FragColor = vec4(c / s * uCol * uSun.z, 1.); }`;
export const GAUSS_FRAG = /* glsl */`uniform sampler2D tS; uniform vec2 uD; varying vec2 vUv; void main() { vec3 c = texture2D(tS, vUv).rgb * .1964; c += (texture2D(tS, vUv + uD * 1.4118).rgb + texture2D(tS, vUv - uD * 1.4118).rgb) * .2969; c += (texture2D(tS, vUv + uD * 3.2941).rgb + texture2D(tS, vUv - uD * 3.2941).rgb) * .0945; c += (texture2D(tS, vUv + uD * 5.1765).rgb + texture2D(tS, vUv - uD * 5.1765).rgb) * .0104; gl_FragColor = vec4(c, 1.); }`;
export const FINAL_FRAG = /* glsl */`
uniform sampler2D tS, tB, tD, tH, tA, tR; uniform vec2 uUvM, uTx; uniform vec4 uP; // bloom, exposure, vignette, grain
uniform sampler2D tBl, uNz; uniform vec4 uBl, uPl[6]; uniform float uPa[6], uPn; // interface blur: amount, left-to-right falloff, brown wash, pixel scale | scorched plates behind HUD text
uniform vec4 uFx; uniform vec3 uFlash; uniform float uAO, uAsp; // chromatic split, zoom blur, heat haze, flash amount
uniform vec4 uG; // saturation, contrast, warmth, hurt
uniform vec3 uLift, uGain; uniform float uTime, uSharp; uniform vec2 uNF; uniform vec4 uDof; // focus, near range, far start, far range
varying vec2 vUv;
vec3 aces(vec3 x) { // Hill ACES fit
  const mat3 A = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777), B = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  x = A * x; x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081); return clamp(B * x, 0., 1.);
}
vec3 S(vec2 u) { return texture2D(tS, clamp(u, vec2(0.), uUvM - uTx * .5)).rgb; }
float lum(vec3 c) { float l = dot(c, vec3(.3, .59, .11)); return l / (1. + l); }
void main() {
  vec2 v0 = vUv; if (uFx.z > .001) v0 = clamp(v0 + vec2(sin(vUv.y * 70. + uTime * 7.) + sin(vUv.y * 31. - uTime * 4.3), cos(vUv.x * 55. + uTime * 6.)) * .0011 * uFx.z, 0., 1.);
  vec2 u = v0 * uUvM; vec3 c = S(u);
#ifdef FXAA
  { float m = lum(c), a = lum(S(u + uTx * vec2(-.75, -.75))), b = lum(S(u + uTx * vec2(.75, -.75))), d = lum(S(u + uTx * vec2(-.75, .75))), e = lum(S(u + uTx * vec2(.75, .75)));
    float mn = min(m, min(min(a, b), min(d, e))), mx = max(m, max(max(a, b), max(d, e)));
    if (mx - mn > .03) { vec2 dr = vec2(-((a + b) - (d + e)), (a + d) - (b + e)); float rd = max((a + b + d + e) * .03, .008), q = 1. / (min(abs(dr.x), abs(dr.y)) + rd); dr = clamp(dr * q, -6., 6.) * uTx;
      vec3 A = .5 * (S(u + dr * -.1667) + S(u + dr * .1667)), B = A * .5 + .25 * (S(u - dr * .5) + S(u + dr * .5)); float lb = lum(B); c = (lb < mn || lb > mx) ? A : B; } }
#endif
#ifdef DOF
  { float z = texture2D(tD, u).r; float d = uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)); float f = smoothstep(uDof.z, uDof.z + uDof.w, d) * .92 + smoothstep(uDof.y, uDof.y * .3, d) * .9; if (f > .01) c = mix(c, texture2D(tH, vUv).rgb, f); }
#endif
#ifdef SHARP
  { vec3 n = S(u + vec2(0., uTx.y)), s = S(u - vec2(0., uTx.y)), e = S(u + vec2(uTx.x, 0.)), w = S(u - vec2(uTx.x, 0.)); vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w))); c = clamp(c + (c * 4. - n - s - e - w) * uSharp, mn, mx); }
#endif
  if (uFx.x > .0005) { vec2 d = (vUv - .5) * uFx.x * uUvM; c.r = mix(c.r, S(u + d).r, .9); c.b = mix(c.b, S(u - d).b, .9); }
  if (uFx.y > .0005) { vec3 z = c; float w = 1.; vec2 d = (.5 - vUv) * uFx.y * uUvM; for (int i = 1; i < 7; i++) { z += S(u + d * float(i) / 6.); w += 1.; } c = z / w; }
#ifdef AO
  { float ao = texture2D(tA, v0).r, l = dot(c, vec3(.3, .59, .11)) * uP.y; c *= mix(1., ao, uAO * (1. - .6 * smoothstep(.4, 3., l))); }
#endif
#ifdef RAYS
  c += texture2D(tR, vUv).rgb;
#endif
#ifdef BLOOM
  c += texture2D(tB, vUv).rgb * uP.x;
#endif
  float bm = uBl.x * mix(1., smoothstep(.96, .46, vUv.x), uBl.y), pm = 0., burn = 0.;
  if (uPn > .5) { vec2 px = gl_FragCoord.xy; float n = -1.; for (int i = 0; i < 6; i++) { vec2 d = abs(px - uPl[i].xy) - uPl[i].zw; float e = max(d.x, d.y); if (uPa[i] < .004 || e > 16. * uBl.w) continue; if (n < 0.) n = (texture2D(uNz, px * .0009 / uBl.w).r - .5) * 26. + (texture2D(uNz, px.yx * .0031 / uBl.w).r - .5) * 10. + 1.; e = e / uBl.w + n; float k = smoothstep(1.1, -1.1, e) * uPa[i]; pm = max(pm, k); burn = max(burn, k * smoothstep(-6., -.2, e)); } }
  float um = max(bm, pm); if (um > .002) c = mix(c, texture2D(tBl, vUv).rgb, um);
  vec2 q = vUv - .5; float r2 = dot(q, q), vg = smoothstep(.30, .80, length(q * vec2(mix(1., uAsp, .28), 1.)));
  c *= uP.y * (1. - vg * (.55 + .45 * vg) * uP.z * .62);
  c = c * uGain + uLift * .02;
  c = aces(c);
  float l = dot(c, vec3(.2126, .7152, .0722)); c = max(vec3(0.), mix(vec3(l), c, uG.x)); c = mix(c, c * c * (3. - 2. * c), uG.y);
  c = pow(c, vec3(.4545));
  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5; c += g * uP.w * (1. - l * .6);
  if (um > .002) { float w = dot(c, vec3(.3, .59, .11)); vec3 full = mix(c, w * vec3(1.16, .90, .66), .55) * vec3(.62, .52, .43), plate = mix(c, w * vec3(1.18, .89, .62), .50) * vec3(.43, .335, .255) + vec3(.046, .026, .013); c = mix(c, full, bm * uBl.z); c = mix(c, plate * (1. - burn * .55), pm); }
  c = mix(c, vec3(.55, .02, .01), uG.w * smoothstep(.08, .5, r2));
  c = mix(c, uFlash, uFx.w * (.35 + .65 * smoothstep(.0, .5, r2)));
  gl_FragColor = vec4(c, 1.);
}
`;
export const PARTICLE_VERT = /* glsl */`
attribute vec4 aP; // xyz size
attribute vec4 aQ; // rot, cell, stretch, soft
attribute vec4 aK; // color
varying vec2 vUv; varying vec4 vK; varying float vDist; varying vec3 vVD;
void main() { float c = cos(aQ.x), s = sin(aQ.x); vec2 q = position.xy * vec2(1., aQ.z); q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * aP.w; vec4 v = viewMatrix * vec4(aP.xyz, 1.); vDist = -v.z; v.xy += q; gl_Position = projectionMatrix * v; vK = aK; vK.a *= smoothstep(.2 + aP.w * .5, 1. + aP.w * 1.7, vDist); /* big puffs and flames thin out before they can fill the screen */
  float cell = aQ.y; vUv = (vec2(mod(cell, 4.), 3. - floor(cell * .25)) + (position.xy + .5) * .98 + .01) * .25; }
`;
export const PARTICLE_FRAG = /* glsl */`
uniform sampler2D tFx; varying vec2 vUv; varying vec4 vK; varying float vDist;
void main() { float a = texture2D(tFx, vUv).a * vK.a * smoothstep(.3, 1.4, vDist); if (a < .003) discard;
#ifdef ADD
  gl_FragColor = vec4(vK.rgb * a, 1.);
#else
  gl_FragColor = vec4(vK.rgb, a);
#endif
}
`;
// Infinite ambient particles: positions wrap around the camera on the GPU, zero CPU cost
export const MOTE_VERT = /* glsl */`
attribute vec4 aR; uniform float uTime; uniform vec3 uBox, uVel; uniform vec4 uM; // size, wobble, stretch, cell
uniform vec3 uCol, uSunDir; varying vec2 vUv; varying vec4 vK;
void main() {
  vec3 p = aR.xyz * uBox + uVel * uTime * (.6 + aR.w * .8) + vec3(sin(uTime * .7 + aR.w * 40.), sin(uTime * .5 + aR.w * 70.), cos(uTime * .6 + aR.w * 55.)) * uM.y;
  vec3 c = cameraPosition; p = mod(p - c + uBox * .5, uBox) - uBox * .5; vec3 w = p + c;
  vec4 v = viewMatrix * vec4(w, 1.); float d = -v.z;
  float edge = 1. - smoothstep(.36, .5, max(max(abs(p.x) / uBox.x, abs(p.y) / uBox.y), abs(p.z) / uBox.z));
  vec2 q = position.xy * uM.x * (.4 + aR.w * 1.1);
  if (uM.z > 1.) { vec3 sv = mat3(viewMatrix) * normalize(uVel); vec2 dr = normalize(sv.xy + 1e-4); q = vec2(dr.y, -dr.x) * q.x + dr * q.y * uM.z; }
  else { float a = uTime * (aR.w - .5) * 2. + aR.x * 6.; q = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a)); }
  v.xy += q; gl_Position = projectionMatrix * v;
  float tw = .55 + .45 * sin(uTime * (1. + aR.w * 2.) + aR.x * 50.);
  vK = vec4(uCol * (.4 + 1.6 * pow(max(0., dot(normalize(w - c), uSunDir)), 3.)), edge * smoothstep(.4, 2.2, d) * tw);
  vUv = (vec2(mod(uM.w, 4.), 3. - floor(uM.w * .25)) + (position.xy + .5) * .98 + .01) * .25;
}
`;
export const MOTE_FRAG = /* glsl */`uniform sampler2D tFx; uniform float uMA; varying vec2 vUv; varying vec4 vK; void main() { float a = texture2D(tFx, vUv).a * vK.a * uMA; if (a < .003) discard;
#ifdef ADD
gl_FragColor = vec4(vK.rgb * a, 1.);
#else
gl_FragColor = vec4(vK.rgb, a);
#endif
}`;
export const SHAFT_VERT = /* glsl */`varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const SHAFT_FRAG = /* glsl */`uniform float uTime; uniform vec3 uSunCol; uniform float uI; uniform sampler2D uNoise; varying vec2 vUv; varying vec3 vW;
void main() { vec3 V = cameraPosition - vW; float d = length(V); float e = sin(vUv.x * 3.14159); e *= e * smoothstep(.06, .55, abs(dot(V / d, normalize(cross(dFdx(vW), dFdy(vW)))))); /* a sheet seen from its edge would show as a hard line, so it fades out first */ float n = texture2D(uNoise, vec2(vUv.x * .7 + uTime * .006, vUv.y * .12 + uTime * .003)).r; float a = e * smoothstep(0., .25, vUv.y) * smoothstep(1., .55, vUv.y) * (.35 + n) * smoothstep(3., 14., d) * uI; gl_FragColor = vec4(uSunCol * a, 1.); }`;
