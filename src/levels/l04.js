import { V, mat, A, T, O, trail, foodSite, cliff, drop, along, box, tube, blob, lathe, GB, smooth, noise2 } from './common.js';

const plastic = c => mat('plate', { color: c, rough: [1, .22], nrm: .35 }), pad = (p, x = {}) => ({ p: p.clone().add(V(0, .45, 0)), r: 1.4, jump: true, ...x });
const swatter = () => { const g = new GB(), s = 3.7; for (let i = -4; i <= 4; i++) { g.add(box(.24, .16, s * 2, .06, .4), T(i * s / 4.6, .12, 0)); g.add(box(s * 2, .16, .24, .06, .4), T(0, .12, i * s / 4.6)); } for (const q of [-1, 1]) { g.add(box(.5, .34, s * 2 + .5, .14, .3), T(q * s, .2, 0)); g.add(box(s * 2 + .5, .34, .5, .14, .3), T(0, .2, q * s)); } g.add(tube([V(s, .25, 0), V(s + 6, .5, 0), V(s + 18, 1.2, 0), V(s + 34, 3, 0)], t => .34 + t * .4, { seg: 9, rings: 16 })); return g; };
const swat = (L, s, o = {}) => O.slamOf(L, s, { h: 8.5, arm: 34, r: 3.7, rz: 3.7, period: 2.9, down: .13, hold: .55, dust: [.9, .85, .8], cause: 'swatted', shake: .7, look: () => [[swatter(), plastic(o.col || [.9, .12, .1])]], ...o });
const cube = () => box(3.4, 3.2, 3.4, .16, .16, 2);

export default {
  mapWater: [[214, 96, 78], [168, 40, 36]], name: 'Picnic Panic', blurb: 'Sunday lunch. Nobody has noticed you yet. Keep it that way.', hint: 'Watch for the shadow of the swatter. It always lands in the same place.',
  accent: '#a5562a', music: 'heist', env: 'meadow', sun: { az: 60, el: 48, col: [4.9, 4.3, 3.4] }, fog: [.0042, .04, -2, .85], fogTint: [1, 1.02, 1.04], fogSun: .06, fogCap: 1.1, wind: [.8, .6, .28, 1], npl: 3, waterY: -2.4, absorb: [.05, .55, .5],
  look: { exposure: .98, sat: 1.12, bloom: .09, gain: [1.02, 1, .98] }, sky: { glow: .8, haze: .4, k: 1 },
  sets: ['grassmoss', 'gingham', 'soil', 'sandstone', 'plate', 'steel', 'bark', 'roughwood', 'tablewood', 'mossrock', 'blade', 'm:rocks', 'm:teaset', 'm:basket', 'm:spoon', 'm:knife', 'm:apple', 'm:lemon', 'm:lime', 'm:bowl', 'm:jug', 'm:baseball', 'm:board', 'm:dandelion', 'm:weed', 'm:bun'],
  food: { model: 'cake', name: 'slice of cake', size: 1.4, crumb: [2.2, 1.7, 1.2] }, dust: [.8, .75, .7], audio: { amb: { birds: .9, wind: .4, leaves: .3 }, root: 164.8, scale: [0, 2, 4, 7, 9], chords: [0, 4, 3, 1], bpm: 84, pulse: .4 },
  path: trail([[0, 34], [-40, 44], [50, 44], [50, 44], [-40, 44], [-60, 44], [20, 44], [60, 44], [-30, 44], [-30, 60]], { a: -30 }),
  cliffs: [{ s: 186, h: 7 }, { s: 276, h: -7 }],
  gaps: [{ s0: 44, s1: 68, depth: 6 }, { s0: 84, s1: 102, depth: 9 }, { s0: 236, s1: 262, depth: 7 }, { s0: 344, s1: 364, depth: 8 }],
  terrain: { a: 'grassmoss', b: 'gingham', c: 'gingham', width: 7, ramp: 8, rim: 2.2, hills: 3, rough: .5, wob: 0, macro: .25, nrm: .9, s2: .11, s3: .11, path: (x, z, d) => smooth(23, 20.5, d + (noise2(x * .15, z * .15) - .5) * 2.5), cl0: .8, cl1: .55 },
  build(L) {
    L.setSpawn(6); L.setMound(424); const punch = { deep: [.32, .015, .03], shallow: [.6, .06, .07], flow: [.05, .04, .5, .18], foam: .12, absorb: 1 }, y1 = L.P(56).y - 2.4, y2 = L.P(249).y - 2.6; L.water(y1, { ...punch, s0: 38, s1: 76 }); L.water(y2, { ...punch, s0: 230, s1: 268 });
    // 1. spilled jam with biscuits to hop on
    const jam = mat('chitin', { color: [.42, .008, .014], rough: [.14, .02], nrm: .05, sss: [1, .05, .05, .35], uv: [1, 1], dry: 1 }), bis = mat('sandstone', { color: [1.9, 1.35, .82], nrm: 1.2 });
    for (const [s, l, r] of [[19, -2, 4.4], [25, 2.6, 4.8], [31, -1.6, 4.2], [35, 3.4, 3]]) { const p = L.Gd(s, l); L.add(blob(r, .42, r * .8, { u: 26, v: 10, fn: (x, y, z) => { const a = Math.atan2(z, x); return [1 + .13 * Math.sin(a * 3 + s) + .07 * Math.sin(a * 7), 1, 1 + .1 * Math.sin(a * 4 + s)]; } }), jam, T(p.x, p.y, p.z, s), { c: { stick: .62 } }); }
    for (const [s, l] of [[21, 2.4], [27.5, -2.4], [33.5, 2.9]]) { const p = L.Gd(s, l, .95); O.slab(L, p, 4, 1, 4, s, bis, { bevel: .22 }); L.crystal(p.clone().add(V(0, 1.1, 0))); }
    // 2. saucers spinning on spilled punch
    const tea = mat('m:teaset', { rough: [1, 0] }), sc = [[49, -1.2, 0, .8], [56, 1.4, 4, -1.1], [63, -1, 0, 1.3]].map(([s, l, k, v]) => { const p = L.P(s, l).setY(y1 + .1); O.rotor(L, p, A.model('teaset', k ? 5 : 4), tea, { speed: v, s: 7.6 }); L.crystal(p.clone().add(V(0, 2.2, 0))); return pad(p.setY(p.y + .55)); }); O.hopNav(L, 44, 68, sc); L.checkpoint(75);
    // 3. spoon balanced on a lemon
    const fp = L.P(93, 0, -9.4); L.model('lemon', 0, fp, 8.8, 0, {}); const see = O.seesaw(L, 93, { geo: A.model('spoon', 0), gs: 17, len: 17, y: .1, base: L.P(93).y - 1.1, max: .2, material: mat('m:spoon', {}) }); O.hopNav(L, 84, 102, [{ p: L.P(87, 0, .9), r: 1, jump: true, lim: 12 }, { p: L.P(99.5, 0, .8), r: 1.1, slow: .8, lim: 12 }]); L.crystalRow(88, 98, 3, { air: .4, y: 1 });
    // 4. cake
    L.checkpoint(108); foodSite(L, 118, { lat: 22, big: 15, sink: -.042, ry: 2.4, pm: plastic([1, 1, 1]) });
    // 5. fly swatters
    const Z = [[137, 0], [149, .9], [161, 1.9]].map(([s, ph], i) => swat(L, s, { ph, yaw: i % 2 ? Math.PI : 0, col: [[.9, .12, .1], [.1, .35, .9], [.95, .6, .05]][i] })); O.gates(L, Z.map((z, i) => ({ a: 131.6 + i * 12, b: 143 + i * 12, safe: () => z.safeFor(.95) }))); L.crystalRow(131, 167, 7); L.checkpoint(174);
    // 6. chocolate layer cake cliff
    const choc = mat('soil', { color: [2.0, 1.05, .62], nrm: 1.5, macro: .3 }), cream = mat('plate', { color: [1.5, 1.42, 1.25], sss: [1, .9, .7, .4], rough: [1, .3], nrm: .6 }), hi = cliff(L, 186, { mat: choc, uv: .2 }), cm = L.P(186.7), cw = L.widthAt(186) * 2 + 12; for (const f of [.36, .72]) L.add(box(cw, .8, 3.5, .35, .14, 9), cream, T(cm.x, hi - 7 * f, cm.z, L.yaw(186)), { climb: true }); for (let i = 0; i < 11; i++) { const q = L.P(185.4, (i - 5) * 2.1 + L.r.s(.5), 0); if (Math.abs(i - 5) > 1) L.add(blob(1.05, L.r.r(.5, 1.6), .8, { u: 12, v: 8 }), cream, T(q.x, hi - .5, q.z, i), { col: false }); } L.crystal(L.P(185.2, 0).setY(hi - 3.5));
    // 7. wasps over the terrace
    L.checkpoint(194); new O.Wasp(L, L.Gd(207, 0), { gap: 2.8 }); new O.Wasp(L, L.Gd(221, 2), { gap: 2.3 }); L.crystalRow(198, 224, 6, { lat: t => Math.sin(t * 8) * 3.6 }); L.checkpoint(230);
    // 8. dissolving sugar cubes
    const sug = mat('sandstone', { color: [2.3, 2.3, 2.4], nrm: 1.5 }), cr = [[240, -1.4], [245.6, 1.2], [251.2, -1.2], [256.8, 1]].map(([s, l], i) => O.crumble(L, L.P(s, l, -1.6 + i * .15), { geo: cube(), material: sug, r: 2, top: 1.6, delay: .6, dust: [1, 1, 1] })); cr.forEach(c => L.crystal(c.p.clone().add(V(0, 1.2, 0)))); O.hopNav(L, 236, 262, cr.map(c => ({ ...c.nav, wait: null })));
    drop(L, 276); L.checkpoint(283);
    // 9. runaway fruit
    const fruit = ['apple', 'lemon', 'lime', 'baseball'].map(m => [A.model(m, 0), mat('m:' + m, {})]); new O.Rollers(L, { s0: 290, s1: 334, n: 5, v: 9.5, r: 1.9, lanes: [-3.8, 0, 3.8], gap: 10, look: i => fruit[i % 4], cause: 'flattened by fruit' }); L.crystalRow(294, 330, 7, { lat: t => Math.sin(t * 13) * 3.6 }); L.checkpoint(338);
    // 10. butter-knife bridge under swinging tea bags
    const kp = L.P(340.5, 0, -.75), ky = L.yaw(354); L.model('knife', 0, kp, 27, ky, { rx: Math.PI / 2 }); const kn = [];
    const bag = () => { const g = box(2.5, 3, .9, .4, .3, 3); g.add(tube([V(0, 1.4, 0), V(0, 7, 0), V(0, 13, 0)], () => .05, { seg: 5, rings: 3, cap: false })); return g; }, S = [349.5, 358].map((s, i) => new O.Swinger(L, s, { len: 11, amp: .95, speed: 1.9 + i * .3, ph: i * 1.5, r: 1.5, cause: 'swept off by a tea bag', look: () => [[bag(), mat('sandstone', { color: [1.5, 1.2, .85], nrm: 1.2 }), T(0, -11, 0)]] }));
    L.nav(340, 368, [{ p: L.Gd(341.4, 0, .5), r: .8 }, { p: L.P(346, 0, 1), r: .8 }, { p: L.P(353.6, 0, 1), r: .9, wait: () => S[0].safeFor(.85) }, { p: L.P(363, 0, 1), r: 1, wait: () => S[1].safeFor(.85) }, { p: L.Gd(368, 0, .5), r: 1.5 }]); [346, 353.7, 362].forEach(s => L.crystal(L.P(s, 0, 1.8)));
    // 11. last dash: swatters and a wasp
    L.checkpoint(372); const E = [[383, 0], [392.5, 1.2], [402, .3]].map(([s, ph], i) => swat(L, s, { ph, period: 2.3, hold: .4, yaw: i % 2 ? 0 : Math.PI, col: [[.95, .6, .05], [.9, .12, .1], [.15, .6, .25]][i] })); O.gates(L, E.map((z, i) => ({ a: 378 + i * 9.5, b: 387.9 + i * 9.5, safe: () => z.safeFor(.8) }))); new O.Wasp(L, L.Gd(398, 0), { gap: 3 }); L.crystalRow(379, 406, 5);
    // dressing: the picnic itself
    const M = (n, p, s, l, k, y = 0, o = {}) => L.model(n, p, L.Gd(s, l), k, y, { sink: .01, ...o }); M('basket', 0, 60, 34, 52, .5); M('teaset', 8, 22, -20, 22, 1); M('teaset', 0, 40, 16, 13, 2); M('teaset', 4, 40, 16, 0.01, 0); M('jug', 0, 84, -23, 24, 2.2); M('bowl', 0, 112, -20, 24, 0); M('apple', 0, 128, -17, 13, 1); M('lemon', 0, 140, -16, 10, 2, { rz: 1.2 }); M('teaset', 1, 158, 17, 14, .5); M('board', 0, 172, -25, 34, 1.1, { sink: .025 }); M('bun', 0, 172, -25, 17, 1, { sink: -.13 }); M('teaset', 6, 205, 18, 14, 1); M('teaset', 3, 224, -19, 20, .3); M('lime', 0, 224, -19, 8, 1, { sink: -.12 }); M('teaset', 0, 250, 19, 16, 1.4); M('jug', 0, 288, 23, 26, 1); M('basket', 0, 320, -36, 54, 2); M('teaset', 8, 345, 22, 22, 3); M('bowl', 0, 378, -23, 22, 1); M('apple', 0, 410, 18, 13, 2); M('baseball', 0, 300, -17, 13, 0); M('teaset', 2, 118, 22, 24, 0, { sink: .02 });
    L.grass(3600, { h: [8, 17], d: [19, 30] }); L.plants('dandelion', 40, { s: [14, 26], d: [20, 29] }); L.plants('weed', 30, { s: [12, 20], d: [20, 29] }); const crumbs = mat('m:rocks', { color: [2.1, 1.6, 1.0], inst: 1 }); for (let i = 0; i < 260; i++) { const q = L.Gd(L.r.r(8, 425), L.r.s(16)); L.put(A.model('rocks', i % 6), crumbs, T(q.x, q.y, q.z, i, L.r.r(.12, .55)), [1, 1, 1], { small: true }); } L.leaves(50, { size: [3, 6], autumn: .15, d: [-4, 14] }); L.motes({ n: 160 });
  },
};
