import { V, mat, A, T, O, trail, foodSite, cliff, drop, along, box, tube, blob, GB, smooth, noise2 } from './common.js';

const side = (L, s, k = 1) => { const d = L.dir(s); return V(-d.z * k, 0, d.x * k); };
const weed = r => { const g = new GB(); for (let i = 0; i < 9; i++) { const pts = [], ax = r.s(1), ay = r.s(1), R = .47 - i * .012; for (let k = 0; k <= 10; k++) { const a = k / 10 * 6.283; pts.push(V(Math.cos(a) * R + r.s(.03), Math.sin(a) * R + r.s(.03), r.s(.05)).applyEuler({ isEuler: true, _x: ax * 3, _y: ay * 3, _z: 0, _order: 'XYZ', x: ax * 3, y: ay * 3, z: 0, order: 'XYZ' })); } g.add(tube(pts, () => .017, { seg: 4, rings: 16, cap: false }), T(0, .45, 0)); } return g.geo(); };

export default {
  name: 'Antlion Desert', blurb: 'The sandpit behind the shed. Things live under it, and they are patient.', hint: 'Sand slides towards the middle of a pit. Go around, or jump out early.',
  accent: '#a0702a', music: 'wilds', env: 'desert', sun: { az: 140, el: 42, col: [7.2, 5.6, 3.7] }, fog: [.0062, .05, 0, .92], fogTint: [1.08, .98, .84], fogSun: .10, wind: [.9, .4, .5, 1.4], npl: 2, waterY: null,
  look: { exposure: .92, sat: 1.05, bloom: .10, lift: [.004, .002, 0], gain: [1.03, 1, .94], contrast: .28 }, sky: { glow: 1.1, haze: .7, k: 1 },
  sets: ['sand', 'cracked', 'sandstone', 'gravel', 'bark', 'willow', 'roughwood', 'mossrock', 'blade', 'm:rocks', 'm:desertrock', 'm:boulder', 'm:deadbranch', 'm:trowel', 'm:branches', 'm:barkbits', 'm:can', 'm:duck'],
  food: { model: 'kiwi', name: 'kiwi', size: 1.2, crumb: [1.1, 1.2, .5] }, dust: [.86, .68, .45], audio: { amb: { wind: 1, crickets: .4 }, root: 110, scale: [0, 1, 4, 5, 7, 8, 10], chords: [0, 1, 0, 5], bpm: 76, bright: 1200, pulse: .5 },
  path: trail([[0, 36], [50, 44], [-60, 44], [-40, 44], [60, 44], [50, 44], [-60, 48], [-20, 44], [60, 48], [-20, 50]], { a: 20 }),
  cliffs: [{ s: 192, h: 9 }, { s: 246, h: -9 }], ridges: [{ s0: 300, s1: 332, depth: 12 }],
  pits: [{ s: 26, lat: -4, r: 5.4, depth: 2.7 }, { s: 42, lat: 2.8, r: 6, depth: 3.2 }, { s: 54, lat: -3, r: 6.2, depth: 3.4 }, { s: 66, lat: 2.8, r: 6, depth: 3.2 }, { s: 356, lat: -3, r: 6.2, depth: 3.4 }, { s: 368, lat: 3, r: 6.2, depth: 3.6 }, { s: 380, lat: -3, r: 6.2, depth: 3.6 }, { s: 394, lat: 3.2, r: 6, depth: 3.4 }],
  gaps: [{ s0: 80, s1: 106, depth: 13 }, { s0: 208, s1: 234, depth: 12 }],
  terrain: { a: 'sand', b: 'sand', c: 'sandstone', width: 7, rim: 5.5, hills: 9, rough: .4, macro: .6, s2: .06, cl0: .86, cl1: .66, height: (x, z, d, s, h) => h - 12 * smooth(2.9, 5, d) * smooth(17, 12, d) * smooth(299, 303, s) * smooth(333, 329, s) + (noise2(x * .5 + z * .22, 7) - .5) * .16 },
  build(L) {
    L.setSpawn(6); L.setMound(434, { pellet: [.6, .46, .3] }); L.pits.forEach(p => new O.Pit(L, p)); const stone = O.stoneMat('sandstone', { nrm: 1.3 });
    // 1. antlion pits
    const weave = (list, a, b) => L.nav(a, b, list.map(([s, l]) => ({ p: L.Gd(s, l, .5), r: 1.3, lim: 9 }))); weave([[18, 1], [26, 3.8], [35, 0], [42, -5.2], [48, 0], [54, 5.2], [60, 0], [66, -5.2], [73, 0]], 17, 74); L.crystalRow(26, 26, 1, { lat: 4 }); [[35, 0], [42, -5.2], [48, 0], [54, 5.2], [60, 0], [66, -5.2]].forEach(([s, l]) => L.crystal(L.Gd(s, l, 1))); L.checkpoint(74);
    // 2. crumbling ledges in a gusting canyon
    const W = new O.Wind(L, { s0: 80, s1: 106, dir: side(L, 93), power: 21, on: 1.7, off: 3.9 }), cr = [[84.6, -1.2], [90, 1.2], [95.6, -1.2], [101.2, 1]].map(([s, l], i) => { const c = O.crumble(L, L.P(s, l, i * .2), { r: 2.25, h: 2, delay: .85, dust: [.85, .65, .4] }); L.crystal(c.p.clone().add(V(0, 1.2, 0))); return { ...c.nav, wait: i ? null : () => W.safeFor(2.9) }; }); O.hopNav(L, 80, 106, cr);
    for (let i = 0; i < 4; i++) { const p = L.P(84.6 + i * 5.55, [-1.2, 1.2, -1.2, 1][i], -14); L.add(O.flatStone(1.5, 8, 1.5, i + 3), stone, T(p.x, p.y, p.z, i), { col: false }); }
    L.checkpoint(112); foodSite(L, 122, { lat: -8.5, big: 9.5, ry: 1, rx: 1.3, sink: .06, pm: stone }); // 3
    // 4. tumbleweeds
    const tw = weed(L.r), tm = mat('willow', { color: [1.5, 1.05, .6], uv: [1, 1] }); new O.Rollers(L, { s0: 138, s1: 180, n: 5, v: 10.5, r: 2, lanes: [-4, 0, 4], gap: 10, look: () => [tw, tm], cy: 1, bob: 1.5, cause: 'bowled over by a tumbleweed' }); L.crystalRow(142, 176, 7, { lat: t => Math.sin(t * 12) * 4 }); L.checkpoint(184);
    // 5. sandstone wall under a sandfall
    const sf = new O.Jet(L, L.P(190.4, 0, 11), { kind: 'sand', dir: V(0, -1, 0).addScaledVector(L.dir(190), -.1).normalize(), len: 11, r: 1.6, on: 1.5, off: 2.6, power: 60 }); cliff(L, 192, { mat: mat('sandstone', { nrm: 1.5, macro: .5 }), wait: () => sf.safeFor(2) }); L.crystal(L.P(190.8, 0, 5)); L.checkpoint(200);
    // 6. slabs riding on geysers
    const lf = [[213, -1, 0], [221, 1.2, .8], [229, -1, 1.6]].map(([s, l, ph]) => { const m = O.lift(L, s, { a: [0, l, -2.3], b: [0, l, 1.1], period: 5.2, ph, geo: O.flatStone(2.4, 1, 2.4, s), material: stone, top: .7, hold: .2, run: true }); new O.Jet(L, L.P(s, l, -11.5), { kind: 'sand', len: 7.5, r: 1.8, off: 0, on: 1, power: 0 }); L.crystal(L.P(s, l, 4)); return m.nav; }); O.hopNav(L, 208, 234, lf); L.checkpoint(239);
    drop(L, 246); L.checkpoint(253);
    // 7. bramble slalom with beetles
    [[262, -3.4], [270, 3.4], [278, -3.4], [286, 3.4]].forEach(([s, l]) => O.thorns(L, L.Gd(s, l, .1), { len: 9.5, yaw: L.yaw(s) + .06, h: 1.9, n: 40 })); weave([[256, 0], [262, 4.8], [266, 0], [270, -4.8], [274, 0], [278, 4.8], [282, 0], [286, -4.8], [292, 0]], 255, 294); [[262, 4.8], [270, -4.8], [278, 4.8], [286, -4.8]].forEach(([s, l]) => L.crystal(L.Gd(s, l, 1))); new O.Bug(L, 'beetle', L.Gd(266, -4), L.Gd(266, 4), { speed: 3.4, skin: 'fire', chase: 6, leash: 6 }); new O.Bug(L, 'beetle', L.Gd(282, 4), L.Gd(282, -4), { speed: 3.8, skin: 'fire', chase: 6, leash: 6 }); L.checkpoint(295);
    // 8. knife-edge dune with side gusts and shelter stones
    const g1 = new O.Wind(L, { s0: 301, s1: 331, dir: side(L, 316, -1), power: 25, on: 1.5, off: 2.4 }); O.gates(L, [[300, 311], [311, 321], [321, 333]].map(([a, b]) => ({ a, b, safe: () => g1.safeFor(1.35) }))); [311, 321].forEach(s => { const q = L.Gd(s + .8, 1.7); L.model('rocks', 1, q, 3.4, s, { sink: .15 }); L.crystal(L.Gd(s, -.6, 1)); }); L.checkpoint(340);
    // 9. pits and tumbleweeds together
    new O.Rollers(L, { s0: 346, s1: 404, n: 4, v: 9, r: 1.7, lanes: [-4.5, 0, 4.5], gap: 15, look: () => [tw, tm], cy: 1, bob: 1.8, cause: 'bowled over by a tumbleweed' }); weave([[349, 0], [356, 5], [362, 0], [368, -5.2], [374, 0], [380, 5.2], [387, 0], [394, -5], [401, 0]], 347, 402); [[356, 5], [368, -5.2], [380, 5.2], [394, -5]].forEach(([s, l]) => L.crystal(L.Gd(s, l, 1))); L.checkpoint(406);
    // dressing
    L.model('trowel', 0, L.Gd(120, 17), 44, 1, { sink: .1, rx: -.5, rz: .3 }); L.model('duck', 0, L.Gd(210, 22), 24, 1, { sink: .25, rz: .35 }); L.model('can', 0, L.Gd(276, -19), 20, 0, { sink: .15, rz: 1.35 }); L.rocks(26, { set: 'desertrock', s: [6, 15], d: [3, 16], sink: .25 }); L.rocks(34, { s: [1.5, 5], d: [.5, 10], sink: .25, color: [1.5, 1.15, .8] }); L.plants('deadbranch', 20, { s: [12, 26], d: [4, 18] }); L.sticks(26, { d: [1, 13] }); L.sticks(20, { set: 'barkbits', s: [2, 4], d: [-3, 10] }); L.pebbles(1500, { s: [.1, .4] }); L.grass(700, { h: [5, 13], d: [3, 18], w: [.4, .7], tint: [.75, 1.1] });
    L.motes({ n: 420, vel: [6, .2, 3], size: .06, stretch: 3, col: [1.5, 1.15, .7], a: .5 });
  },
};
