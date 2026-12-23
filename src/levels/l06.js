import { BOSSES, ringOf, bossNav, V, mat, A, T, O, trail, foodSite, cliff, drop, along, box, tube, blob, GB, smooth, noise2 } from './common.js';

const spring = w => ({ p: w.p.clone().add(V(0, .3, 0)), r: 1.6, jump: true, near: w.r + 2.4, reach: 16, lim: 9 });
const swing = mv => { const c = V(); return { p: () => c.copy(mv.pos).setY(mv.pos.y + .85), r: 1.3, jump: true, lim: 28 }; };

export default {
  name: 'The Weaver', blurb: 'Under the roots the light goes grey, and every thread leads to the same place.', hint: 'Tight webs bounce. Loose webs hold you. Acid (F) stuns spiders for a moment.',
  accent: '#5b3f5e', music: 'witch', guard: 'spider', noAid: [[318, 334]], arena: { s: 456, r: 15 }, widths: [{ s0: 443, s1: 469, w: 14.5 }], env: 'dusk', sun: { az: 200, el: 24, col: [2.6, 1.35, .95] }, fog: [.0125, .06, -1, .97], fogTint: [.82, .8, 1.08], fogSun: .10, fogCap: .5, wind: [.8, .5, .2, .7], npl: 6, waterY: null, lamp: [1.5, 1.25, 1.1, 9],
  look: { exposure: 1.28, sat: .98, bloom: .15, lift: [.002, .002, .008], gain: [1, .98, 1.05], contrast: .3 }, sky: { glow: 1, haze: .8, k: .75 },
  sets: ['forest', 'leaflitter', 'darkrock', 'moss', 'bark', 'pinebark', 'willow', 'roughwood', 'blade', 'web', 'mossrock', 'm:rocks', 'm:boulder', 'm:stump', 'm:trunk', 'm:branches', 'm:barkbits', 'm:fern', 'm:deadbranch'],
  food: { model: 'pomegranate', name: 'pomegranate', size: 1.2, crumb: [1.6, .3, .3] }, dust: [.42, .38, .36], audio: { amb: { wind: .7, crickets: .8 }, root: 98, scale: [0, 1, 3, 5, 7, 8], chords: [0, 1, 3, 0], bpm: 52, dens: .3, bright: 600 },
  path: trail([[0, 36], [60, 44], [40, 44], [-70, 44], [-60, 44], [40, 44], [70, 48], [-50, 48], [-60, 48], [30, 56], [0, 54]], { a: 0 }),
  cliffs: [{ s: 196, h: 10 }, { s: 342, h: -9 }],
  gaps: [{ s0: 54, s1: 80, depth: 13 }, { s0: 150, s1: 182, depth: 14 }, { s0: 264, s1: 288, depth: 14 }, { s0: 356, s1: 390, depth: 14 }],
  terrain: { a: 'forest', b: 'leaflitter', c: 'darkrock', width: 6.8, rim: 6.5, hills: 9, rough: .5, macro: .9 },
  build(L) {
    L.setSpawn(6); L.setMound(492); const shroom = (s, l, c = [.25, 1.5, 1.4], h = 2) => { const p = L.Gd(s, l); O.glowShroom(L, p, { h, r: h * .42, col: c, rl: 13 }); for (let i = 0; i < 4; i++) O.glowShroom(L, L.Gd(s + L.r.s(2.2), l + L.r.s(1.6)), { h: L.r.r(.5, 1.3) * h / 2, r: L.r.r(.2, .5) * h / 2, col: c, light: false }); };
    const floorWeb = (s, l, r) => new O.Web(L, L.Gd(s, l, .45), r, { sag: .04, yaw: s, k: .34 });
    // 1. floor webs
    [[20, -3, 3.4], [27, 3.2, 3.6], [34, -2.6, 3.6], [41, 3, 3.6]].forEach(q => floorWeb(...q)); [[20, 3.4], [27, -3.6], [34, 3.6], [41, -3.6]].forEach(([s, l]) => L.crystal(L.Gd(s, l, 1))); L.nav(16, 47, [[16, 1], [20, 3.4], [27, -3.6], [34, 3.8], [41, -3.6], [47, 0]].map(([s, l]) => ({ p: L.Gd(s, l, .5), r: 1.3 }))); shroom(18, -8); shroom(38, 8, [.9, .5, 1.8]);
    // 2. web trampolines
    L.checkpoint(49); const post = (s, l, y, r) => { for (const k of [-1, 1]) { const a = L.P(s, l + k * (r + 5), y + 3.5), b = L.P(s, l + k * r * .8, y); L.add(tube([b, b.clone().lerp(a, .5).add(V(0, -.25, 0)), a], () => .045, { seg: 4, rings: 6, cap: false }), silk(), T(), { col: false }); } }, tr = (s, l, y, b = 20, r = 2.9) => { const w = new O.Web(L, L.P(s, l, y), r, { bounce: b, sag: .2, yaw: L.yaw(s) }); post(s, l, y, r); L.crystal(w.p.clone().add(V(0, 4.6, 0))); return w; };
    O.hopNav(L, 54, 80, [tr(59.5, -1, -.2), tr(67, 1.2, .2), tr(74.4, -.8, -.1)].map(spring)); shroom(52, 7.6); shroom(83, -7.8, [.9, .5, 1.8]);
    // 3. abseiling spiders
    L.checkpoint(86); const D = [[96, 0, 0], [105, -1.5, 1.4], [114, 1.5, 2.6], [122, 0, .7]].map(([s, l, ph]) => new O.Dangler(L, L.Gd(s, l), { ph, scale: 1.25, period: 3.8 })); O.gates(L, D.map((d, i) => { const s = [96, 105, 114, 122][i]; return { a: s - 4.2, b: s + 3.9, la: 0, safe: () => d.safeFor(.9) }; })); L.crystalRow(92, 126, 6); shroom(100, 8.4); shroom(118, -8.2);
    // 4. food in silk
    foodSite(L, 136, { lat: 8.5, big: 10, ry: .5 }); const fp = L.Gd(136, 8.5, 4); for (let i = 0; i < 9; i++) { const a = i * .7, q = fp.clone().add(V(Math.cos(a) * 11, 5 + Math.sin(i) * 3, Math.sin(a) * 11)); L.add(tube([fp, fp.clone().lerp(q, .5).add(V(0, -.6, 0)), q], () => .05, { seg: 4, rings: 6, cap: false }), silk(), T(), { col: false }); } L.checkpoint(144);
    // 5. silk swings
    const pb = mat('bark', { nrm: 1.3, top: { set: 'moss', scale: .12, thr: .62, sharp: .2 } }), fwd = L.dir(166), lat = V(-fwd.z, 0, fwd.x), P5 = [[155, 0, fwd, 0], [162.4, .4, lat, 1.2], [169.8, -.4, fwd, 2.2], [177, 0, lat, 3.4]].map(([s, l, d, ph]) => { const m = O.pendulum(L, L.P(s, l, -.5), { len: 15, amp: .17, speed: 1.15, ph, dir: d, size: 2.5, material: pb }); L.crystal(L.P(s, l, 1.8)); return swing(m); }); O.hopNav(L, 150, 182, P5); shroom(148, -7.6); shroom(185, 7.6, [.9, .5, 1.8]);
    // 6. root wall
    cliff(L, 196, { set: 'pinebark' }); L.crystal(L.P(194.6, 0, 4)); L.crystal(L.P(194.6, 0, 7.5)); L.checkpoint(205); shroom(191, 7.5); shroom(201, -7);
    // 7. the weaver
    const big = new O.Bug(L, 'spider', L.Gd(232, 3), L.Gd(240, -3), { scale: 2.3, speed: 3.6, cspeed: 7.2, chase: 19, leash: 21, rest: 2.8, lunge: true, stomp: false, sMin: 212, cause: 'caught by the weaver' }); [[218, -3.6, 5], [226, 3.8, 5.5], [236, -.4, 5], [245, 4, 5], [246, -4.4, 4.6]].forEach(([s, l, k], i) => L.model('rocks', i, L.Gd(s, l), k, i * 2, { sink: .15 })); L.crystalRow(214, 250, 7, { lat: t => Math.cos(t * 10) * 4.4 }); floorWeb(230, -4.6, 2.6); floorWeb(241, 1.5, 2.4); L.nav(212, 254, [[212, 0], [219, .6], [226, -.6], [232, 3.2], [240, 4], [248, 0], [254, 0]].map(([s, l]) => ({ p: L.Gd(s, l, .5), r: 1.7, run: true }))); shroom(222, 8.6); shroom(242, -8.8, [.9, .5, 1.8]); L.checkpoint(257);
    // 8. twig bridge with danglers either side of the beat
    O.twigBridge(L, 264, 288, { r: .95, bow: .7, nav: false }); const B = [[271.5, 0], [280.5, 2]].map(([s, ph]) => new O.Dangler(L, L.P(s, 0, 1), { ph, scale: 1.05, period: 3.4 })); L.nav(260, 292, [{ p: L.Gd(261, 0, .5), r: .8 }, { p: L.P(267, 0, 1.2), r: .8, slow: .7 }, { p: L.P(276, 0, 1.4), r: .8, wait: () => B[0].safeFor(1.15) }, { p: L.P(285.4, 0, 1.2), r: .9, wait: () => B[1].safeFor(1.2) }, { p: L.Gd(291.5, 0, .5), r: 1.4 }]); [268, 276, 284].forEach(s => L.crystal(L.P(s, 0, 2.1))); shroom(262, 7.4); shroom(291, -7.6);
    // 9. brambles and hunters
    L.checkpoint(296); [[304, -3.2], [313, 3.2], [322, -3.2]].forEach(([s, l]) => O.thorns(L, L.Gd(s, l * 1.25, .1), { len: 6.4, yaw: L.yaw(s), h: 1.8, n: 32 })); L.nav(299, 334, [[299, 0], [304, 3.8], [308.5, 0], [313, -3.8], [317.5, 0], [322, 3.8], [328, 0]].map(([s, l]) => ({ p: L.Gd(s, l, .5), r: 1.2 }))); new O.Bug(L, 'spider', L.Gd(309, -4), L.Gd(309, 4), { scale: .95, speed: 3.6, chase: 8, leash: 7 }); new O.Bug(L, 'spider', L.Gd(318, 4), L.Gd(318, -4), { scale: .95, speed: 3.4, chase: 5.2, leash: 5 }); L.crystalRow(300, 330, 6, { lat: t => Math.sin(t * 10 + 1) * 4 }); shroom(310, 8.4); shroom(326, -8.4, [.9, .5, 1.8]); drop(L, 342); L.checkpoint(349);
    // 10. swings and springs
    const f2 = L.dir(373), l2 = V(-f2.z, 0, f2.x), q1 = tr(361.5, 0, -.3, 20, 2.7), p1 = O.pendulum(L, L.P(368.8, .4, .4), { len: 14, amp: .2, speed: 1.3, dir: l2, size: 2.4, material: pb }), q2 = tr(376.2, 0, 0, 20, 2.7), p2 = O.pendulum(L, L.P(383.6, -.4, .4), { len: 14, amp: .2, speed: 1.4, ph: 2, dir: l2, size: 2.4, material: pb }); O.hopNav(L, 356, 390, [spring(q1), { ...swing(p1), near: 0 }, spring(q2), swing(p2)]); shroom(354, 7.4); shroom(393, 7.8, [.9, .5, 1.8]);
    // 11. the brood
    L.checkpoint(396); [[404, -4, 4], [417, 4, -3]].forEach(([s, a, b], i) => new O.Bug(L, 'spider', L.Gd(s, a), L.Gd(s + 1, b), { scale: .8, speed: 3.4, cspeed: 5.4, chase: 6.5, leash: 6 })); floorWeb(408, 3.6, 2.8); floorWeb(416, -3.4, 2.8); L.crystalRow(400, 424, 5, { lat: t => Math.sin(t * 9) * 3 }); shroom(414, 8.6);
    // 12. the mother of the hollow
    L.checkpoint(434); bossNav(L, 456, 15); new BOSSES.widow(L, 456); L.checkpoint(475); ringOf(L, 456, 18.4, 16, (p, a, i) => { if (i % 2) O.glowShroom(L, p, { h: 2.6 + i % 3, r: 1.2, col: i % 4 === 1 ? [1.6, .3, .3] : [.9, .5, 1.8], rl: 12 }); else L.model('rocks', i % 6, p, 5.5 + i % 3, i * 2, { sink: .2 }); }); ringOf(L, 456, 19.5, 9, (p, a, i) => { const q = p.clone(); q.y += 5 + i % 3; new O.Web(L, q, 4, { sag: .05, yaw: a, rx: 1.3, k: 1 }); });
    // dressing: webs between roots
    along(14, 424, 17, (s, i) => { const sd = i % 2 ? 1 : -1, p = L.Gd(s, sd * 10.5, 4 + L.r() * 2); new O.Web(L, p, L.r.r(3, 4.6), { sag: .05, yaw: L.yaw(s) + sd * .5, rx: 1.35, k: .6 }); }); along(24, 420, 38, (s, i) => { const sd = i % 2 ? -1 : 1, a = L.Gd(s, sd * 16, -2), b = L.P(s + 6, -sd * 13, 14); L.add(tube([a, a.clone().lerp(b, .35).add(V(0, 9, 0)), a.clone().lerp(b, .7).add(V(0, 8, 0)), b], t => 1.9 - t * .9, { seg: 12, rings: 26, us: .12, vs: .08 }), mat('bark', { nrm: 1.4, macro: .5 }), T(), { c: { noCam: true } }); });
    L.model('stump', 0, L.Gd(110, 20), 32, 1, { sink: .05 }); L.model('stump', 0, L.Gd(300, -21), 34, 2, { sink: .05 }); L.model('trunk', 0, L.Gd(236, -20), 60, L.yaw(236) + 1.5, { sink: .06, rest: 1 }); L.rocks(34, { s: [2.5, 8], d: [1, 10], moss: { set: 'moss', scale: .12, thr: .68, sharp: .2 } }); L.rocks(8, { set: 'boulder', s: [8, 15], d: [6, 15] }); L.plants('fern', 22, { s: [18, 30], d: [6, 22] }); L.plants('deadbranch', 22, { s: [14, 30], d: [4, 18] }); L.sticks(40, { d: [.5, 13] }); L.sticks(30, { set: 'barkbits', s: [2, 5], d: [-3, 9] }); L.leaves(320, { autumn: .8, size: [3, 6.5], d: [-5, 15] }); L.pebbles(800, { s: [.1, .4] }); L.grass(500, { h: [5, 11], d: [3, 18], tint: [.3, .8] });
    L.motes({ n: 200, col: [.8, .85, 1.2], a: .5 }); L.motes({ n: 70, size: .2, col: [.7, 2.6, 2.2], vel: [.4, .25, .3], seed: 4, cell: 0 }); L.shafts(10, .10);
  },
};
const silk = () => mat('chitin', { color: [1.5, 1.5, 1.65], rough: [.4, .1], nrm: .1, uv: [1, 1] });
