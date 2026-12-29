// Plays soundscapes that were rendered ahead of time (see bake/). The headset only decodes a file,
// so sound stays smooth however busy the picture is. Each file fades in and out over XF seconds;
// two players overlap by that much, which makes an endless loop without a seam.

export const SOUNDS = [
  { id: 'pads', name: 'Warm pads', note: 'Slow Lydian chords, no beat' },
  { id: 'handpan', name: 'Handpan', note: 'Steel drum in D minor, steady rhythm' },
  { id: 'santur', name: 'Santur', note: 'Hammered strings in the mode of Shur' },
  { id: 'pulse', name: 'Slow pulse', note: 'Electronic, 80 bpm, soft kick' },
  { id: 'strings', name: 'Strings', note: 'Low cellos, minor, cinematic' },
  { id: 'flute', name: 'Bamboo flute', note: 'One breathy voice, long echoes' },
  { id: 'piano', name: 'Night piano', note: 'Sparse notes, long decay' },
  { id: 'bowls', name: 'Singing bowls', note: 'Long metal tones that beat' },
  { id: 'choir', name: 'Choir', note: 'Wordless voices around you' },
  { id: 'none', name: 'Nature only', note: 'Wind, birds, sea' }
];
const XF = 6, files = new Map();
// the whole file is fetched before it plays, so a slow connection can delay a sound but never chop it
const load = id => { if (!files.has(id)) files.set(id, fetch(`audio/${id}.mp3`).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(b => URL.createObjectURL(b)).catch(e => { files.delete(id); throw e; })); return files.get(id); };

export class Sound {
  constructor() { this.ctx = null; this.scape = 'pads'; this.place = 'gorge'; this.musicVol = .75; this.natureVol = .6; this.now = {}; this.dying = []; }
  prepare() { load(this.scape).catch(() => {}); load(this.place).catch(() => {}); }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' }); c.resume();
    this.master = c.createGain(); this.master.gain.value = 0; this.master.gain.linearRampToValueAtTime(1, c.currentTime + 3); this.master.connect(c.destination);
    this.music = c.createGain(); this.music.gain.value = this.musicVol * 1.33; this.music.connect(this.master);
    // nature comes from two fixed directions, so it stays put when you turn your head
    this.nature = c.createGain(); this.nature.gain.value = this.natureVol * 1.33; const sp = c.createChannelSplitter(2); this.nature.connect(sp);
    [-1, 1].forEach((d, i) => { const p = c.createPanner(); p.panningModel = 'equalpower'; p.rolloffFactor = 0; p.positionX.value = d * 2.6; p.positionZ.value = -1.5; sp.connect(p, i); p.connect(this.master); });
    // a small pool of players, unlocked by the tap that started the flight
    this.pool = [...Array(8)].map(() => { const el = new Audio(); el.preload = 'auto'; const g = c.createGain(); g.gain.value = 0; c.createMediaElementSource(el).connect(g); el.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA='; el.play().catch(() => {}); return { el, g, busy: 0 }; });
    const n = c.sampleRate * 3; this.noise = c.createBuffer(1, n, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.swap('scape', this.scape, this.music, 2); this.swap('place', this.place, this.nature, 2);
    this.timer = setInterval(() => this.tick(), 250);
  }
  setMix(music, nature) { this.musicVol = music; this.natureVol = nature; if (!this.ctx) return; const t = this.ctx.currentTime; this.music.gain.setTargetAtTime(music * 1.33, t, .15); this.nature.gain.setTargetAtTime(nature * 1.33, t, .15); }
  pause(p) { if (!this.ctx) return; this.paused = p; for (const L of Object.values(this.now)) for (const v of L.voices) p ? v.el.pause() : v.el.play().catch(() => {}); p ? this.ctx.suspend() : this.ctx.resume(); }
  setScape(id) { if (id === this.scape) return; this.scape = id; if (this.ctx) this.swap('scape', id, this.music, 2.5); }
  setPlace(id) { if (id === this.place) return; this.place = id; if (this.ctx) this.swap('place', id, this.nature, 3.5); }
  // fetch quietly before it is needed
  warm(id) { if (id && id !== 'none') load(id).catch(() => {}); }

  voice(L, url) {
    let v = this.pool.find(p => !p.busy); if (!v && this.dying.length) { const o = this.dying[0]; this.bury(o); v = this.pool.find(p => !p.busy); } if (!v) return; v.busy = 1; v.g.disconnect(); v.g.connect(L.out); v.g.gain.cancelScheduledValues(0); v.g.gain.value = 1; v.el.src = url; v.el.currentTime = 0; if (!this.paused) v.el.play().catch(() => {}); v.next = false; L.voices.push(v);
  }
  // a layer that is fading out gives its players back, at once if they are needed
  bury(o) { const i = this.dying.indexOf(o); if (i < 0) return; this.dying.splice(i, 1); o.voices.forEach(v => this.release(v)); o.out.disconnect(); }
  release(v) { v.el.pause(); v.g.disconnect(); v.busy = 0; }
  async swap(slot, id, bus, fade) {
    const c = this.ctx, L = { id, voices: [], out: c.createGain() }; L.out.gain.value = 0; L.out.connect(bus); const old = this.now[slot]; this.now[slot] = L;
    const drop = () => { if (!old) return; old.dead = true; old.out.gain.setTargetAtTime(0, c.currentTime, fade / 3); this.dying.push(old); setTimeout(() => this.bury(old), fade * 1600); };
    if (id === 'none') return drop();
    try { L.url = await load(id); } catch (e) { console.warn('sound', id, e.message); return drop(); }
    drop(); if (this.now[slot] !== L) { L.out.disconnect(); return; } this.voice(L, L.url); if (L.voices[0]) L.voices[0].el.currentTime = 2.5; L.out.gain.setTargetAtTime(1, c.currentTime, fade / 3);
  }
  tick() { if (this.paused) return; for (const L of Object.values(this.now)) { if (!L.url || L.dead) continue; for (const v of [...L.voices]) { if (v.el.paused && !v.el.ended) v.el.play().catch(() => {}); const { currentTime: t, duration: d } = v.el; if (!v.next && d > 0 && t > d - XF) { v.next = true; this.voice(L, L.url); } if (v.el.ended) { L.voices.splice(L.voices.indexOf(v), 1); this.release(v); } } } }

  listen(pos, fwd, up) { if (!this.ctx) return; const l = this.ctx.listener, t = this.ctx.currentTime; if (l.forwardX) { const s = (p, v) => p.setTargetAtTime(v, t, .05); s(l.forwardX, fwd.x); s(l.forwardY, fwd.y); s(l.forwardZ, fwd.z); s(l.upX, up.x); s(l.upY, up.y); s(l.upZ, up.z); } else l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
  splash() { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = 'lowpass'; b.frequency.setValueAtTime(4200, t); b.frequency.exponentialRampToValueAtTime(220, t + 1.8); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.4 * this.natureVol, t + .06); g.gain.setTargetAtTime(0, t + .12, .45); s.connect(b).connect(g).connect(this.master); s.start(t); s.stop(t + 2.9); }
}
