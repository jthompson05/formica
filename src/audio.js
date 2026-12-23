// Fully synthesised audio: no sample files, no decode cost, a few KB of code.
export class AudioSys {
  constructor() { this.vol = .8; this.mus = .55; this.on = false; this.last = {}; }
  init() {
    if (this.on) { this.ctx.resume?.(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.ctx = new C(); this.on = true; this.master = c.createGain(); this.master.gain.value = this.vol; const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; this.master.connect(comp); comp.connect(c.destination);
    this.sfxG = c.createGain(); this.sfxG.connect(this.master); this.ambG = c.createGain(); this.ambG.gain.value = .5; this.ambG.connect(this.master); this.musG = c.createGain(); this.musG.gain.value = this.mus * .5; this.musG.connect(this.master);
    const n = c.sampleRate * 2, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; const p = this.pink = c.createBuffer(1, n, c.sampleRate), q = p.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = l * .97 + (Math.random() * 2 - 1) * .03; q[i] = l * 6; }
    const ir = c.createBuffer(2, c.sampleRate * 2.4, c.sampleRate); for (let k = 0; k < 2; k++) { const e = ir.getChannelData(k); for (let i = 0; i < e.length; i++) e[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / e.length, 2.6); } this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .28; this.rev.connect(rg); rg.connect(this.master); this.musG.connect(this.rev);
    this.trkG = c.createGain(); this.trkG.gain.value = this.mus * .95; this.trkG.connect(this.master); this.onReady?.(); if (this.pending) this.theme(this.pending);
  }
  setVol(v) { this.vol = v; if (this.on) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, .05); }
  setMus(v) { this.mus = v; if (this.on) this.trkG.gain.setTargetAtTime(v * .95, this.ctx.currentTime, .05); }
  env(g, t, a, d, v) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
  tone(f0, f1, d, v, type = 'sine', delay = 0, a = .005, out) { const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); this.env(g, t, a, d, v); o.connect(g); g.connect(out || this.sfxG); o.start(t); o.stop(t + a + d + .05); }
  hiss(f0, f1, d, v, q = 1, type = 'bandpass', delay = 0, a = .005, buf, out) { const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf || this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + d); this.env(g, t, a, d, v); s.connect(f); f.connect(g); g.connect(out || this.sfxG); s.start(t, Math.random()); s.stop(t + a + d + .05); }
  play(n, k = 1, vol = 1) {
    if (!this.on || vol < .03) return; const now = this.ctx.currentTime; if (now - (this.last[n] || 0) < (n === 'step' ? .05 : .06)) return; this.last[n] = now; const T = (...a) => { a[3] *= vol; this.tone(...a); }, H = (...a) => { a[3] *= vol; this.hiss(...a); };
    switch (n) {
      case 'step': H(1800 + Math.random() * 1400, 900, .03, .035, 2); break;
      case 'jump': T(300, 620, .14, .10, 'triangle'); H(900, 2600, .12, .08); break;
      case 'land': H(500, 160, .12, .22, .8, 'lowpass'); T(130, 60, .1, .16); break;
      case 'boing': T(160 * k, 520 * k, .16, .22, 'sine'); T(520 * k, 260 * k, .28, .12, 'triangle', .1); break;
      case 'spring': T(220, 900, .1, .16, 'square'); T(900, 500, .3, .08, 'sawtooth', .06); H(3000, 5000, .1, .1); break;
      case 'web': T(90, 340, .22, .2, 'triangle'); H(2400, 800, .15, .05); break;
      case 'crystal': { const f = 1180 * Math.pow(1.0595, [0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, k | 0)]); T(f, f, .35, .10, 'sine'); T(f * 2.01, f * 2, .25, .05, 'sine'); T(f * 3.02, f * 3, .12, .025, 'sine'); break; }
      case 'food': [523, 659, 784, 1046].forEach((f, i) => { T(f, f, .5, .12, 'triangle', i * .08); T(f * 2, f * 2, .3, .05, 'sine', i * .08); }); break;
      case 'check': [659, 988].forEach((f, i) => { T(f, f, .5, .11, 'sine', i * .1); T(f * 1.5, f * 1.5, .4, .05, 'sine', i * .1); }); break;
      case 'win': [523, 659, 784, 1046, 1318].forEach((f, i) => { T(f, f, .9, .13, 'triangle', i * .11); T(f / 2, f / 2, .9, .09, 'sine', i * .11); }); break;
      case 'hurt': T(420, 120, .22, .22, 'sawtooth'); H(1500, 300, .16, .2); break;
      case 'die': T(500, 60, .7, .22, 'sawtooth'); T(330, 50, .8, .15, 'triangle', .05); break;
      case 'splash': H(900, 300, .45, .4, .6, 'lowpass'); H(4000, 1500, .3, .12); break;
      case 'drop': H(1400, 320, .22, .26, .8, 'lowpass'); T(700, 260, .09, .1); break;
      case 'slam': H(260, 50, .35, .8, .7, 'lowpass'); T(90, 35, .32, .5); H(2600, 900, .08, .15); break;
      case 'metal': H(3200, 2600, .3, .25, 9); T(340, 320, .5, .12, 'square'); T(90, 40, .25, .4); break;
      case 'chop': H(2200, 500, .07, .4); T(180, 60, .12, .35); break;
      case 'crack': H(2600, 900, .06, .25, 3); H(1800, 700, .05, .2, 3, 'bandpass', .09); break;
      case 'crumble': H(700, 140, .5, .5, .7, 'lowpass', 0, .01, this.pink); H(1600, 400, .3, .15); break;
      case 'fire': H(300, 900, .9, .30, .6, 'lowpass', 0, .08, this.pink); H(2200, 1200, .6, .05); break;
      case 'steam': H(3800, 5200, .8, .10, .5, 'highpass', 0, .05); break;
      case 'zap': for (let i = 0; i < 5; i++) { H(3000 + Math.random() * 3000, 1200, .06, .20, 4, 'bandpass', i * .05 + Math.random() * .03); } T(110, 100, .5, .10, 'sawtooth'); break;
      case 'saw': H(5200, 4600, .6, .05, 14, 'bandpass', 0, .1); T(1240, 1210, .6, .012, 'sawtooth', 0, .1); break;
      case 'wind': H(260, 700, 1.7, .5, .8, 'bandpass', 0, .4, this.pink); break;
      case 'squash': H(900, 200, .14, .35, 1, 'lowpass'); T(260, 90, .13, .22, 'square'); break;
      case 'hiss': H(5200, 3600, .5, .14, .7, 'highpass', 0, .04); T(170, 90, .35, .07, 'sawtooth'); break;
      case 'chitter': for (let i = 0; i < 5; i++) H(3400 + i * 200, 2600, .03, .13, 7, 'bandpass', i * .055); break;
      case 'buzz': T(178 * k, 192 * k, .85, .045, 'sawtooth', 0, .15); T(181 * k, 186 * k, .85, .035, 'square', 0, .15); break;
      case 'chomp': H(1500, 300, .08, .4); T(140, 60, .16, .3, 'square'); break;
      case 'sticky': H(700, 1500, .12, .07, 3); break;
      case 'acid': H(1800, 4200, .25, .22, 1.2, 'bandpass'); T(900, 300, .12, .05, 'triangle'); break;
      case 'roar': H(120, 420, 1.6, .9, .7, 'lowpass', 0, .3, this.pink); T(60, 44, 1.4, .4, 'sawtooth', 0, .2); break;
      case 'stun': [880, 1175, 1568].forEach((f, i) => { T(f, f * 1.01, .4, .10, 'triangle', i * .07); }); H(5200, 7000, .4, .04, 2); break;
      case 'bosshit': H(320, 60, .4, .9, .7, 'lowpass'); T(110, 38, .42, .6); H(2400, 600, .16, .4); T(880, 220, .25, .16, 'square'); break;
      case 'bossdie': T(220, 34, 2.2, .45, 'sawtooth'); H(500, 60, 2.0, .7, .6, 'lowpass', 0, .02, this.pink); T(1200, 200, 1.4, .10, 'triangle', .1); break;
      case 'boom': H(420, 36, 1.8, 1.0, .6, 'lowpass', 0, .004); T(70, 26, 1.5, .8); H(3200, 700, .6, .3); H(900, 120, 1.4, .5, .6, 'lowpass', .1, .02, this.pink); break;
      case 'blade': H(1800, 7200, .16, .30, 3, 'bandpass'); T(1900, 2600, .12, .04, 'triangle'); break;
      case 'ui': T(880, 990, .06, .05, 'sine'); break; case 'click': T(660, 1320, .09, .08, 'triangle'); break;
      case 'crow': break;
    }
  }
  /* ambience + a slow generative score per theme */
  theme(o) {
    this.pending = o; if (!this.on) return; this.stopTheme(); const c = this.ctx, nodes = this.nodes = [], bed = (f, q, v, type = 'bandpass', lfo = .1, depth = .4, buf = this.pink) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); s.buffer = buf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = v; l.frequency.value = lfo; lg.gain.value = v * depth; l.connect(lg); lg.connect(g.gain); s.connect(fl); fl.connect(g); g.connect(this.ambG); s.start(0, Math.random()); l.start(); nodes.push(s, l); }; const A = o.amb || {};
    if (A.wind) bed(320, .7, .35 * A.wind, 'bandpass', .09, .6); if (A.rain) { bed(2600, .4, .16 * A.rain, 'highpass', .2, .1, this.noise); bed(900, .5, .12 * A.rain, 'bandpass', .13, .2, this.noise); } if (A.water) { bed(620, .8, .5 * A.water, 'bandpass', .37, .35); bed(1700, 1, .07 * A.water, 'bandpass', .8, .5, this.noise); } if (A.fire) { bed(180, .6, .8 * A.fire, 'lowpass', .6, .4); } if (A.hum) { bed(110, 4, .9 * A.hum, 'bandpass', .05, .1); } if (A.leaves) bed(3600, .5, .035 * A.leaves, 'bandpass', .16, .8, this.noise);
    const birds = () => { if (this.nodes !== nodes) return; if (A.birds) { const f = 2200 + Math.random() * 2200, n = 2 + Math.random() * 5 | 0; for (let i = 0; i < n; i++) this.tone(f * (1 + Math.random() * .25), f * (.8 + Math.random() * .5), .07 + Math.random() * .08, .016 * A.birds, 'sine', i * .13, .01, this.rev); } if (A.crickets) for (let i = 0; i < 6; i++) this.tone(4300, 4350, .025, .010 * A.crickets, 'sine', i * .045, .004, this.ambG); if (A.fire && Math.random() < .8) this.hiss(1800 + Math.random() * 2500, 900, .02, .12 * A.fire, 5, 'bandpass', Math.random(), .001, null, this.ambG); this.bt = setTimeout(birds, A.crickets ? 700 + Math.random() * 500 : A.fire ? 220 + Math.random() * 500 : 1500 + Math.random() * 5000); }; birds();
    const S = o.scale || [0, 2, 4, 7, 9], root = o.root || 146.8, bpm = o.bpm || 66, beat = 60 / bpm, ch = o.chords || [0, 3, 4, 1]; let step = 0, next = c.currentTime + .4; const note = (d, oct = 0) => root * Math.pow(2, oct + (S[((d % S.length) + S.length) % S.length] + 12 * Math.floor(d / S.length)) / 12);
    const pad = (f, t, d, v) => { const g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(o.bright || 900, t + d * .5); lp.frequency.linearRampToValueAtTime(280, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * .35); g.gain.linearRampToValueAtTime(0, t + d * 1.15); for (const de of [-5, 4]) { const x = c.createOscillator(); x.type = 'sawtooth'; x.frequency.value = f; x.detune.value = de; x.connect(lp); x.start(t); x.stop(t + d * 1.2); } lp.connect(g); g.connect(this.musG); };
    const pluck = (f, t, v) => { const x = c.createOscillator(), g = c.createGain(), y = c.createOscillator(), yg = c.createGain(); x.type = 'sine'; x.frequency.value = f; y.type = 'sine'; y.frequency.value = f * 3.01; yg.gain.setValueAtTime(f * 1.1, t); yg.gain.exponentialRampToValueAtTime(1, t + .25); y.connect(yg); yg.connect(x.frequency); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + 1.5); x.connect(g); g.connect(this.musG); x.start(t); y.start(t); x.stop(t + 1.6); y.stop(t + 1.6); };
    const sched = () => { if (this.nodes !== nodes || this.trkG) return; while (next < c.currentTime + .6) { const bar = step >> 3, cd = ch[bar % ch.length]; if (step % 8 === 0) { [0, 2, 4].forEach((k, i) => pad(note(cd + k, -1), next, beat * 4, .045)); pad(note(cd, -2), next, beat * 4, .07); } if (Math.random() < (o.dens ?? .42)) pluck(note(cd + [0, 2, 4, 5, 7, 9][Math.random() * 6 | 0], o.oct ?? 1), next + (Math.random() < .15 ? beat * .25 : 0), .05 + Math.random() * .05); if (o.pulse && step % 2 === 0) { const x = c.createOscillator(), g = c.createGain(); x.frequency.setValueAtTime(110, next); x.frequency.exponentialRampToValueAtTime(42, next + .12); g.gain.setValueAtTime(.22 * o.pulse, next); g.gain.exponentialRampToValueAtTime(.0001, next + .22); x.connect(g); g.connect(this.musG); x.start(next); x.stop(next + .25); } step++; next += beat * .5; } if (next < c.currentTime - 1) next = c.currentTime + .1; this.mt = setTimeout(sched, 180); }; sched();
  }
  stopTheme() { clearTimeout(this.bt); clearTimeout(this.mt); this.nodes?.forEach(n => { try { n.stop(); } catch { } }); this.nodes = null; }
  pause(p) { if (this.on) p ? this.ctx.suspend() : this.ctx.resume(); }
}
