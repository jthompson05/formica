import { V, THREE, mat, A, T, tube, blob, O, trail, foodSite, cliff, drop, along } from './common.js';

export default {
  name: 'Morning Garden', blurb: 'Dew on the grass, the sun just over the fence. Somewhere past the puddle, someone dropped a bun.', hint: 'Follow the dotted trail on the map. Food first, then the mound.',
  accent: '#5f6f3a', music: 'garden', env: 'garden', sun: { az: 38, el: 34, col: [5.4, 4.3, 2.9] }, fog: [.0055, .045, -2, .9], fogTint: [1.02, 1.04, .98], fogSun: .08, fogCap: 1, wind: [.8, .6, .32, 1], waterY: -1.55, absorb: [.32, .14, .12], npl: 3,
  look: { exposure: 1.02, sat: 1.10, bloom: .10, lift: [.002, .003, .004], gain: [1.03, 1, .96] }, sky: { glow: 1, haze: .55, k: 1 },
  sets: ['grassmoss', 'dirt', 'mossrock', 'moss', 'bark', 'pinebark', 'roughwood', 'blade', 'cap', 'm:rocks', 'm:stone', 'm:claypot', 'm:gnome', 'm:trowel', 'm:sprinkler', 'm:wateringcan', 'm:dandelion', 'm:sorrel', 'm:fern', 'm:branches', 'm:barkbits', 'm:gazania', 'm:weed'],
  food: { model: 'bun', name: 'bun crumb', size: 1.25, crumb: [2.4, 1.7, 1] }, dust: [.62, .5, .36], audio: { amb: { wind: .5, birds: 1, leaves: .7 }, root: 146.8, scale: [0, 2, 4, 7, 9], chords: [0, 3, 1, 4], bpm: 70 },
  path: trail([[0, 34], [40, 40], [-50, 40, 1], [-55, 40], [30, 38, 1], [70, 44], [40, 40], [-60, 44], [-70, 44, 1], [20, 40]], { a: 10 }),
  cliffs: [{ s: 98, h: 5.5 }, { s: 262, h: -5 }],
  gaps: [{ s0: 32, s1: 47, depth: 4.2 }, { s0: 68, s1: 83, depth: 9 }, { s0: 196, s1: 224, depth: 9.6 }, { s0: 318, s1: 332, depth: 7 }],
  terrain: { a: 'grassmoss', b: 'dirt', c: 'mossrock', width: 6.5, rim: 3.4, hills: 5, rough: .4, macro: .8 },
  build(L) {
    L.setSpawn(6); L.setMound(388);
    L.water(-1.55, { deep: [.018, .045, .035], shallow: [.08, .12, .08], flow: [.12, .08, .7, .28], foam: .25, s1: 95 }); const low = L.water(L.P(210).y - 3.4, { deep: [.016, .045, .04], shallow: [.07, .13, .10], flow: [.10, .10, .6, .3], foam: .25, s0: 180, s1: 240 });
    L.crystalRow(12, 28, 5); // 1. puddle hop
    O.steppingStones(L, 32, 47, { n: 3, size: 2.1, zig: .9, y: .1, moss: { set: 'moss', scale: .14, thr: .72, sharp: .2 } }); L.checkpoint(56);
    O.twigBridge(L, 68, 83, { r: 1.05, y: .15, bow: .9, moss: true }); // 2. first bridge
    cliff(L, 98, { moss: { set: 'moss', scale: .12, thr: .7, sharp: .15 } }); L.crystalRow(102, 114, 4); L.checkpoint(116);
    foodSite(L, 128, { lat: 8.5, big: 13, ry: 2.2 }); // 3. food + gnome shrine
    const g = L.Gd(150, -15); L.model('gnome', 0, g, 34, L.yaw(150) + 1.7, { sink: .01 });
    const pot = L.Gd(170, 10.5); L.model('claypot', 0, pot, 17, .8, { sink: .12, rz: 1.35, rx: .1 });
    for (let i = 0; i < 3; i++) { const s = 158 + i * 9, sd = i % 2 ? 1 : -1; new O.Jet(L, L.Gd(s, sd * 6.4, .5), { kind: 'water', dir: V().subVectors(L.P(s, -sd * 6), L.P(s, sd * 6)).setY(3.2).normalize(), len: 12, r: .7, on: 1.25, off: 1.9, ph: i * 1.05, power: 62 }); } // 4. leaking sprinkler line
    const J = L.ents.slice(-3); L.nav(153, 180, J.flatMap((j, i) => [{ p: L.Gd(155.2 + i * 9, 0, .5), r: .8 }, { p: L.Gd(161 + i * 9, 0, .5), r: 1.4, run: true, wait: () => j.safeFor(.75) }])); const sp = L.Gd(166, -10); L.model('sprinkler', 0, sp, 11, 2.2, { sink: .03 });
    L.checkpoint(187); O.floatLine(L, 196, 224, { n: 4, sway: 2.2, period: 7, size: 7.5, y: low.y + .1, hold: .2 }); // 5. drifting leaves
    new O.Bug(L, 'beetle', L.Gd(236, -4), L.Gd(240, 4.5), { speed: 2.4, scale: 1.05 }); L.crystalRow(230, 248, 4, { lat: t => Math.sin(t * 6) * 3 }); drop(L, 262); L.checkpoint(270);
    // 6. springy toadstools up to a stone and over
    const m1 = O.mushroom(L, L.Gd(282.5, -1), { h: .7, r: 2.5, power: 20 }), m2 = O.mushroom(L, L.Gd(289.5, 1), { h: 4, r: 2.6, power: 20 }), top = L.Gd(297.5, 0, 6.2); L.add(O.flatStone(4.6, 7.4, 4, 5), mat('mossrock', { nrm: 1.2, top: { set: 'moss', scale: .13, thr: .72, sharp: .15 } }), T(top.x, top.y - 5.5, top.z, L.yaw(299)), {});
    L.crystal(m1.p.clone().add(V(0, 4, 0))); L.crystal(m2.p.clone().add(V(0, 4, 0))); L.crystal(top.clone().add(V(0, 1.2, 0))); O.mushroom(L, L.Gd(286, 6.5), { h: 3, r: 1.5, bounce: false }); O.mushroom(L, L.Gd(279, 6), { h: 5, r: 2, bounce: false }); O.mushroom(L, L.Gd(293, -6), { h: 4.2, r: 1.8, bounce: false });
    L.nav(274, 306, [{ p: L.Gd(276.5, -1, .5), r: 1 }, m1.nav, m2.nav, { p: top.clone().add(V(0, .5, 0)), r: 2.5, jump: true, reach: 12 }, { p: L.Gd(306, 0, .5), r: 2 }]); L.checkpoint(310); O.steppingStones(L, 318, 332, { n: 3, size: 1.95, zig: 1.3, y: .1, moss: { set: 'moss', scale: .14, thr: .8, sharp: .2 } }); new O.Bug(L, 'beetle', L.Gd(345, -4.5), L.Gd(348, 4.5), { speed: 3.2 }); new O.Bug(L, 'beetle', L.Gd(357, 4.5), L.Gd(354, -4.5), { speed: 3.4, scale: .9 }); L.crystalRow(338, 370, 7, { lat: t => Math.sin(t * 9) * 3 });
    // dressing
    L.model('trowel', 0, L.Gd(60, 11), 24, 2.4, { sink: .02, rz: .5, rx: -.2 }); L.model('wateringcan', 0, L.Gd(330, 17), 38, -.7, { sink: .02 }); L.rocks(26, { s: [2.5, 7], d: [.5, 9], moss: { set: 'moss', scale: .12, thr: .66, sharp: .2 }, set: 'rocks' }); L.rocks(5, { set: 'stone', s: [9, 15], d: [6, 16], sink: .2, moss: { set: 'moss', scale: .1, thr: .6, sharp: .2 } });
    L.grass(4600, { h: [6, 15], d: [.8, 24], edge: 1 }); L.grass(1500, { h: [13, 25], d: [9, 30], w: [1.1, 2] }); L.plants('sorrel', 60, { s: [8, 15], d: [2, 16] }); L.plants('dandelion', 34, { s: [13, 24], d: [4, 18] }); L.plants('fern', 9, { s: [24, 40], d: [14, 28] }); L.plants('gazania', 14, { s: [12, 20], d: [6, 18] }); L.plants('weed', 26, { s: [10, 18], d: [5, 20] });
    L.pebbles(1300, { s: [.1, .42] }); L.leaves(160, { size: [3, 6.5], autumn: .22, d: [-5, 14] }); L.sticks(16, { d: [1.5, 12] }); L.sticks(24, { set: 'barkbits', s: [2, 5], d: [-2, 8] }); L.dew(420); L.motes({ n: 240 }); L.shafts(9, .05);
  },
};
