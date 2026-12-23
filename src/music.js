import J from './music.json';
import * as A from './assets.js';
// Streams the soundtrack from compressed blobs (no big decoded buffers in memory). Every track is cut at a musically
// matching point, so a loop is simply the same track started again underneath with a short crossfade.
const FADE = 1.6;
class Deck {
  constructor(m, name) { const url = A.blobUrl(`mus_${name}.ogg`); this.url = url || `mus_${name}.ogg`; this.blob = !!url; this.loop = J[name].loop; this.m = m; this.g = m.ctx.createGain(); this.g.gain.value = 0; this.g.connect(m.out); this.v = [0, 1].map(() => { const e = new Audio(); e.preload = 'auto'; e.src = this.url; const g = m.ctx.createGain(); g.gain.value = 0; m.ctx.createMediaElementSource(e).connect(g); g.connect(this.g); return { e, g }; }); this.i = 0; this.on = false; }
  ramp(g, to, t) { const c = this.m.ctx.currentTime; g.gain.cancelScheduledValues(c); g.gain.setValueAtTime(g.gain.value, c); g.gain.linearRampToValueAtTime(to, c + t); }
  start(fade) { this.on = true; const v = this.v[this.i]; v.e.currentTime = 0; v.g.gain.value = 1; v.e.play().catch(() => { }); this.ramp(this.g, 1, fade); }
  tick() { if (!this.on) return; const v = this.v[this.i]; if (v.e.currentTime >= this.loop) { this.i ^= 1; const n = this.v[this.i]; n.e.currentTime = Math.max(0, v.e.currentTime - this.loop); n.g.gain.value = 0; n.e.play().catch(() => { }); this.ramp(n.g, 1, FADE * .8); this.ramp(v.g, 0, FADE); setTimeout(() => { if (this.v[this.i] !== v) v.e.pause(); }, FADE * 1000 + 60); } }
  stop(fade) { this.on = false; this.ramp(this.g, 0, fade); setTimeout(() => { for (const v of this.v) { v.e.pause(); v.e.removeAttribute('src'); v.e.load(); } this.g.disconnect(); if (this.blob) URL.revokeObjectURL(this.url); }, fade * 1000 + 120); }
  pause(p) { for (const v of this.v) { if (p) { v.was = !v.e.paused; v.e.pause(); } else if (v.was) { v.e.play().catch(() => { }); v.was = false; } } }
}
export class Music {
  constructor(audio) { this.a = audio; this.name = null; this.deck = null; audio.onReady = () => { this.ctx = audio.ctx; this.out = audio.trkG; const n = this.name; this.name = null; if (n) this.play(n); }; }
  play(name, fade = 1.4) { if (!J[name] || name === this.name) return; this.name = name; if (!this.ctx) return; this.deck?.stop(fade); this.deck = new Deck(this, name); this.deck.start(fade); if (this.held) this.deck.pause(true); }
  tick() { this.deck?.tick(); }
  pause(p) { this.held = p; this.deck?.pause(p); }
}
