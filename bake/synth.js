// All sound is generated live with Web Audio. Nothing is recorded or downloaded.
// A "layer" is a set of parts (note schedulers) and drones feeding one fader.

const mtof = m => 440 * 2 ** ((m - 69) / 12);
const pick = a => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

// measured so every sample plays at a similar loudness
const TRIM = { pads: 2.2, handpan: 1.35, santur: 2.3, pulse: 1.8, strings: 2.3, flute: 1.5, piano: 2.1, bowls: 1.45, choir: 3.6, gorge: 2, grass: 4, coast: 2.2, water: 1.7, deep: .65, micro: 1.4, air: 1.4, orbit: .65, space: .55 };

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

export class Sound {
  constructor() { this.ctx = null; this.scape = 'pads'; this.place = 'gorge'; this.musicVol = .75; this.natureVol = .6; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    c.resume();
    const out = c.createDynamicsCompressor();
    out.threshold.value = -16; out.ratio.value = 4; out.attack.value = .02; out.release.value = .4;
    this.master = c.createGain(); this.master.gain.value = 0;
    this.master.gain.linearRampToValueAtTime(.9, c.currentTime + 4);
    this.master.connect(out).connect(c.destination);
    // Reverb: five seconds of decaying, softened noise
    const len = c.sampleRate * 5, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len; lp += (Math.random() * 2 - 1 - lp) * (.55 - .48 * k);
        d[i] = lp * (1 - k) ** 2.6 * Math.min(1, i / 900);
      }
    }
    this.verb = c.createConvolver(); this.verb.buffer = ir;
    const wet = c.createGain(); wet.gain.value = .85; this.verb.connect(wet).connect(this.master);
    // Echo used by the plucked sounds
    this.echo = c.createDelay(2); this.echo.delayTime.value = .54;
    const fb = c.createGain(); fb.gain.value = .46;
    const soft = c.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 1900;
    this.echo.connect(soft).connect(fb).connect(this.echo); soft.connect(this.verb); soft.connect(this.master);
    this.music = c.createGain(); this.nature = c.createGain();
    this.music.gain.value = this.musicVol; this.nature.gain.value = this.natureVol;
    this.musicWet = c.createGain(); this.musicWet.connect(this.verb);
    this.music.connect(this.master); this.music.connect(this.musicWet);
    this.nature.connect(this.master);
    const nl = c.sampleRate * 6; this.noise = c.createBuffer(1, nl, c.sampleRate);
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nl; i++) nd[i] = Math.random() * 2 - 1;
    this.layers = {};
    this.setScape(this.scape); this.setPlace(this.place);
    this.timer = setInterval(() => this.tick(), 100);
  }

  setMix(music, nature) {
    this.musicVol = music; this.natureVol = nature;
    if (!this.ctx) return;
    this.music.gain.setTargetAtTime(music, this.ctx.currentTime, .15);
    this.nature.gain.setTargetAtTime(nature, this.ctx.currentTime, .15);
  }
  pause(p) { if (this.ctx) p ? this.ctx.suspend() : this.ctx.resume(); }
  setScape(id) { this.scape = id; if (this.ctx) this.swap('scape', id, this.music, 3); }
  setPlace(id) { this.place = id; if (this.ctx) this.swap('place', id, this.nature, 4); }

  swap(slot, id, bus, fade) {
    const c = this.ctx, old = this.layers[slot], t = c.currentTime;
    if (old) {
      if (old.id === id) return;
      old.dead = true; old.out.gain.cancelScheduledValues(t);
      old.out.gain.setTargetAtTime(0, t, fade / 3);
      setTimeout(() => { old.nodes.forEach(n => { try { n.stop(); } catch (e) {} }); old.out.disconnect(); }, fade * 2500);
    }
    const L = { id, out: c.createGain(), parts: [], nodes: [], n: 0 };
    L.out.gain.value = 0; L.out.gain.setTargetAtTime(TRIM[id] ?? 1, t + .1, fade / 3); L.out.connect(bus);
    this.layers[slot] = L;
    (slot === 'scape' ? this.scapes : this.places)[id]?.call(this, L);
  }
  part(L, fn, delay = .2) { L.parts.push({ fn, next: this.ctx.currentTime + delay }); }
  tick() {
    const now = this.ctx.currentTime;
    for (const L of Object.values(this.layers)) for (const p of L.parts) {
      if (p.next < now - 1) p.next = now;             // after a pause, don't catch up
      while (p.next < now + .35) p.next += p.fn(p.next);
    }
  }
  // Head tracking: turning your head moves the sound field
  listen(pos, fwd, up) {
    if (!this.ctx) return; const l = this.ctx.listener, t = this.ctx.currentTime;
    if (l.forwardX) {
      const s = (p, v) => p.setTargetAtTime(v, t, .03);
      s(l.forwardX, fwd.x); s(l.forwardY, fwd.y); s(l.forwardZ, fwd.z); s(l.upX, up.x); s(l.upY, up.y); s(l.upZ, up.z);
    } else l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
  }

  // ---- building blocks
  at(L, az = rnd(-Math.PI, Math.PI), el = rnd(-.1, .6)) {
    const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.rolloffFactor = 0;
    p.positionX.value = Math.sin(az) * 3; p.positionY.value = el * 3; p.positionZ.value = -Math.cos(az) * 3;
    p.connect(L.out); return p;
  }
  tone(dest, t, f, dur, { type = 'sine', gain = .1, a = .01, detune = 0, curve = 'exp' } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = f; o.detune.value = detune;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + a);
    if (curve === 'exp') g.gain.setTargetAtTime(0, t + a, dur / 5);
    else { g.gain.setValueAtTime(gain, t + Math.max(a, dur - a)); g.gain.linearRampToValueAtTime(0, t + dur); }
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + .3); return o;
  }
  pad(L, t, f, dur, gain = .05, bright = 900) {
    const c = this.ctx, lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .4;
    lp.frequency.setValueAtTime(bright * .35, t); lp.frequency.linearRampToValueAtTime(bright, t + dur * .5);
    lp.frequency.linearRampToValueAtTime(bright * .3, t + dur);
    lp.connect(this.at(L));
    for (const d of [-7, 1, 8]) this.tone(lp, t, f, dur, { type: d === 1 ? 'triangle' : 'sawtooth', gain: gain * (d === 1 ? 1 : .45), a: dur * .4, detune: d, curve: 'lin' });
  }
  bed(L, { type = 'lowpass', f = 500, q = .5, gain = .2, lfo = .08, depth = .4, az, rate = 1 }) {
    const c = this.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), og = c.createGain();
    s.buffer = this.noise; s.loop = true; s.playbackRate.value = rate; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = gain;
    o.frequency.value = lfo; og.gain.value = gain * depth; o.connect(og).connect(g.gain);
    const of = c.createGain(); of.gain.value = f * depth * .5; o.connect(of).connect(b.frequency);
    s.connect(b).connect(g).connect(az === undefined ? L.out : this.at(L, az, .1));
    s.start(0, Math.random() * 5); o.start(); L.nodes.push(s, o);
  }
  hum(L, f, gain, lfo = .05, type = 'sine') {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), m = c.createOscillator(), mg = c.createGain();
    o.type = type; o.frequency.value = f; g.gain.value = gain; m.frequency.value = lfo; mg.gain.value = gain * .6;
    m.connect(mg).connect(g.gain); o.connect(g).connect(L.out); o.start(); m.start(); L.nodes.push(o, m);
  }

  tick1(L, t, g) { const c = this.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(), v = c.createGain(); s.buffer = this.noise; b.type = 'highpass'; b.frequency.value = 6500; v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.0004, t + .07); s.connect(b).connect(v).connect(L.out); s.start(t, rnd(0, 5)); s.stop(t + .1); }
  splash() { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = 'lowpass'; b.frequency.setValueAtTime(4200, t); b.frequency.exponentialRampToValueAtTime(220, t + 1.8); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.5 * this.natureVol, t + .06); g.gain.setTargetAtTime(0, t + .12, .45); s.connect(b).connect(g).connect(this.master); s.start(t, rnd(0, 2)); s.stop(t + 4); }

  // ---- music samples
  scapes = {
    pads(L) {
      const chords = [[41, 48, 57, 64, 67], [43, 50, 59, 62, 69], [40, 47, 55, 62, 66], [45, 52, 60, 64, 71]];
      this.part(L, t => {
        chords[L.n++ % 4].forEach((m, i) => this.pad(L, t + i * .5, mtof(m), 15, i ? .034 : .06, i ? 1100 : 420));
        return 10.5;
      });
      this.part(L, t => { this.tone(this.at(L), t, mtof(pick([76, 79, 83, 86])), 6, { gain: .022, a: .4 }); return rnd(4, 9); }, 8);
    },
    bowls(L) {
      const strike = (t, f, g) => {
        const p = this.at(L);
        [[1, 1, 14], [2.74, .5, 9], [5.2, .22, 5], [8.3, .08, 2.5]].forEach(([r, a, d]) => {
          this.tone(p, t, f * r, d, { gain: g * a, a: .012 + .03 / r }); this.tone(p, t, f * r + .55 + r * .18, d, { gain: g * a * .8, a: .02 });
        });
      };
      this.part(L, t => { strike(t, mtof(pick([45, 50, 52, 57])), .12); return rnd(7, 10); });
      this.part(L, t => { strike(t, mtof(pick([62, 64, 69, 71, 74])), .045); return rnd(4, 8); }, 3);
      this.hum(L, mtof(33), .06, .07);
    },
    handpan(L) {
      const send = this.ctx.createGain(); send.gain.value = .3; L.out.connect(send); send.connect(this.echo);
      const hit = (t, m, g, az) => { const f = mtof(m), p = this.at(L, az, 0); this.tone(p, t, f, 3.4, { gain: g, a: .004 }); this.tone(p, t, f * 2.003, 2.4, { gain: g * .55, a: .003 }); this.tone(p, t, f * 3.01, 1.3, { gain: g * .28, a: .002 }); this.tone(p, t, f * 5.4, .12, { gain: g * .2, a: .001 }); };
      const sc = [57, 58, 60, 62, 64, 65, 69], B = .34, pat = [[1, 0, 0, 1, 0, 0, 1, 0], [1, 0, 1, 0, 0, 1, 0, 1], [1, 0, 0, 1, 0, 1, 0, 0]]; let i = 3, s = 0, bar = pat[0];
      this.part(L, t => { const k = s++ % 8; if (!k) bar = pick(pat); if (!k) hit(t, s % 32 === 1 ? 46 : 50, .17, 0); else if (bar[k] || Math.random() < .22) { i = Math.max(0, Math.min(6, i + pick([-2, -1, 1, 1, 2, -1]))); hit(t, sc[i], (k % 4 ? .07 : .1) * rnd(.7, 1.15), (i - 3) * .28); } else if (Math.random() < .3) this.tick1(L, t, .012); return B; });
      this.part(L, t => { [[38, 45], [34, 41], [41, 48], [36, 43]][L.n++ % 4].forEach(m => this.pad(L, t, mtof(m), 13, .028, 420)); return B * 32; });
    },
    santur(L) {
      const sc = [50, 51.5, 53, 55, 57, 58, 60, 62, 63.5, 65, 67]; let i = 3; // D, E half-flat, F, G, A, B flat, C
      const hit = (t, m, g) => { const p = this.at(L, rnd(-.8, .8), .1), f = mtof(m + 12); for (const d of [-4, 5]) [1, 2.003, 3.01, 4.03, 5.06, 6.1].forEach((h, n) => this.tone(p, t, f * h, 2.6 / (1 + n * .55), { gain: g * [.5, .38, .24, .16, .1, .06][n], a: .002, detune: d })); };
      this.part(L, t => {
        const n = pick([3, 4, 5, 7]); let u = t; for (let k = 0; k < n; k++) { i = Math.max(0, Math.min(10, i + pick([-1, -1, 1, 1, 2, -2]))); if (k === n - 1) i = pick([0, 3, 3, 7]); const g = rnd(.045, .08);
          if (k === n - 1 || Math.random() < .2) { const c = pick([9, 13, 17]); for (let r = 0; r < c; r++) hit(u + r * .082, sc[i], g * (.35 + .5 * Math.sin((r + 1) / c * Math.PI))); u += c * .082 + .3; } else { hit(u, sc[i], g); if (Math.random() < .3) hit(u + .11, sc[Math.min(10, i + 1)], g * .5); u += pick([.26, .26, .52, .78]); } }
        return u - t + rnd(1, 2.4);
      }, .6);
      this.part(L, t => { this.pad(L, t, mtof(38), 14, .035, 380); this.pad(L, t, mtof(45), 14, .024, 480); return 11; });
    },
    pulse(L) {
      const B = 60 / 80, S4 = B / 4, c = this.ctx, lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 5; lp.frequency.value = 500; lp.connect(L.out); const o = c.createOscillator(), og = c.createGain(); o.frequency.value = .035; og.gain.value = 420; o.connect(og).connect(lp.frequency); o.start(); L.nodes.push(o); lp.frequency.value = 760;
      const send = c.createGain(); send.gain.value = .35; lp.connect(send); send.connect(this.echo);
      const ch = [[45, 57, 60, 64, 67, 71], [41, 57, 60, 64, 65, 72], [48, 55, 60, 64, 67, 74], [43, 55, 59, 62, 67, 69]]; let s = 0;
      this.part(L, t => { const k = s++, h = ch[(k >> 6) % 4], b = k % 16;
        if (k > 32 && (b === 0 || b === 8 || (b === 14 && k % 64 > 48))) { const q = this.tone(L.out, t, 95, .5, { gain: .34, a: .004 }); q.frequency.setValueAtTime(110, t); q.frequency.exponentialRampToValueAtTime(43, t + .09); }
        if (k > 64 && b % 4 === 2) this.tick1(L, t, .02); if (b === 0) this.tone(L.out, t, mtof(h[0] - 12), 4 * B, { type: 'triangle', gain: .11, a: .05 });
        const m = h[1 + [0, 2, 4, 1, 3, 2, 4, 3][k % 8]] + (k % 16 > 11 ? 12 : 0); this.tone(lp, t, mtof(m), .7, { type: 'sawtooth', gain: .05 * (b % 4 ? .7 : 1), a: .006 }); return S4; });
      this.part(L, t => { ch[L.n++ % 4].slice(1, 5).forEach(m => this.pad(L, t, mtof(m), 14, .02, 900)); return 16 * B; });
    },
    strings(L) {
      const voice = (t, m, dur, g, az) => { const c = this.ctx, lp = c.createBiquadFilter(), v = c.createOscillator(), vg = c.createGain(); lp.type = 'lowpass'; lp.Q.value = .7; lp.frequency.setValueAtTime(260, t); lp.frequency.linearRampToValueAtTime(1500, t + dur * .55); lp.frequency.linearRampToValueAtTime(300, t + dur); lp.connect(this.at(L, az, 0)); v.frequency.value = rnd(4.6, 5.6); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(9, t + dur * .5); v.connect(vg); v.start(t); v.stop(t + dur + .3); for (const d of [-11, -3, 5, 12]) vg.connect(this.tone(lp, t, mtof(m), dur, { type: 'sawtooth', gain: g, a: dur * .3, detune: d, curve: 'lin' }).detune); };
      const ch = [[33, 45, 52, 60], [29, 45, 53, 60], [36, 43, 52, 64], [31, 47, 50, 62], [38, 45, 53, 65], [28, 44, 52, 59]], top = [76, 72, 79, 74, 77, 71];
      this.part(L, t => { const k = L.n++ % 6; ch[k].forEach((m, i) => voice(t + i * .15, m, 8.6, i ? .02 : .034, (i - 1.5) * .6)); if (L.n > 3) { voice(t + 2.2, top[k], 5.5, .012, .5); } return 7; });
    },
    flute(L) {
      const send = this.ctx.createGain(); send.gain.value = .6; L.out.connect(send); send.connect(this.echo); const sc = [57, 60, 62, 64, 67, 69, 72, 74, 76]; let i = 4;
      this.part(L, t => { const c = this.ctx, p = this.at(L, rnd(-.5, .5), .1); let u = t; const n = pick([2, 3, 4, 5]);
        for (let k = 0; k < n; k++) { const from = sc[i]; i = Math.max(0, Math.min(8, i + pick([-2, -1, -1, 1, 1, 2]))); const dur = k === n - 1 ? rnd(2.6, 4) : pick([.5, .8, 1.3]), f = mtof(sc[i] + 5), g = rnd(.09, .13);
          const v = c.createOscillator(), vg = c.createGain(); v.frequency.value = 5; vg.gain.setValueAtTime(0, u); vg.gain.linearRampToValueAtTime(dur > 1.5 ? 22 : 8, u + dur * .7); v.connect(vg); v.start(u); v.stop(u + dur + .4);
          [[1, 1], [2, .22], [3, .07]].forEach(([h, a]) => { const o = this.tone(p, u, f * h, dur, { gain: g * a, a: .11, curve: 'lin' }); o.frequency.setValueAtTime(mtof(from + 5) * h * .985, u); o.frequency.exponentialRampToValueAtTime(f * h, u + .12); vg.connect(o.detune); });
          const s = c.createBufferSource(), b = c.createBiquadFilter(), ng = c.createGain(); s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = f * 2; b.Q.value = 3; ng.gain.setValueAtTime(0, u); ng.gain.linearRampToValueAtTime(g * .5, u + .05); ng.gain.setTargetAtTime(g * .16, u + .08, .1); ng.gain.setTargetAtTime(0, u + dur - .1, .08); s.connect(b).connect(ng).connect(p); s.start(u, rnd(0, 4)); s.stop(u + dur + .5); u += dur * .94; }
        return u - t + rnd(1.6, 4); }, .5);
      this.part(L, t => { this.pad(L, t, mtof(38), 16, .03, 320); this.pad(L, t, mtof(50), 16, .016, 420); return 12; });
    },
    choir(L) {
      const voice = (t, f, dur, g) => {
        const c = this.ctx, p = this.at(L), src = c.createGain(), vib = c.createOscillator(), vg = c.createGain();
        vib.frequency.value = rnd(4.3, 5.4); vg.gain.value = 7; vib.connect(vg); vib.start(t); vib.stop(t + dur + .3);
        for (const d of [-9, 0, 8]) vg.connect(this.tone(src, t, f, dur, { type: 'sawtooth', gain: g, a: dur * .35, detune: d, curve: 'lin' }).detune);
        [[pick([420, 640]), 6, 1], [1050, 8, .5], [2650, 9, .13]].forEach(([ff, q, a]) => {
          const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.frequency.value = ff; b.Q.value = q; bg.gain.value = a; src.connect(b).connect(bg).connect(p);
        });
      };
      const ch = [[50, 57, 62, 66], [47, 54, 62, 69], [43, 55, 62, 67], [45, 57, 61, 69]];
      this.part(L, t => { ch[L.n++ % 4].forEach((m, i) => voice(t + i * .8, mtof(m), 13, .075)); return 10; });
    },
    piano(L) {
      const note = (t, m, g) => { const p = this.at(L, rnd(-.9, .9), .1), f = mtof(m); [1, 2.001, 3.004, 4.01, 5.02].forEach((h, i) => this.tone(p, t, f * h, 6 / (1 + i * .7), { gain: g / (1 + i * i * 1.3), a: .012 })); };
      const bars = [[38, [62, 66, 69, 73]], [43, [59, 62, 66, 74]], [40, [59, 64, 67, 71]], [45, [61, 64, 67, 76]]];
      this.part(L, t => {
        const [b, n] = bars[L.n++ % 4]; note(t, b, .16); note(t + .02, b + 12, .06);
        for (let i = 0; i < 4; i++) if (Math.random() < .8) note(t + 1.2 * (i + 1) + rnd(-.04, .06), pick(n) + (Math.random() < .2 ? 12 : 0), rnd(.05, .1));
        return 7.2;
      });
    },
    none() {}
  };

  // ---- nature beds, one for each place
  chirp(L, t, f, { n = 3, gain = .03, sweep = 1.3, len = .09, gap = .13 } = {}) {
    const p = this.at(L, undefined, rnd(.2, 1)); const s = this.ctx.createGain(); s.gain.value = .35; p.connect(s).connect(this.verb);
    for (let i = 0; i < n; i++) { const o = this.tone(p, t + i * gap, f, len * 3, { gain, a: .015 }); o.frequency.setValueAtTime(f, t + i * gap); o.frequency.exponentialRampToValueAtTime(f * sweep, t + i * gap + len); }
  }
  places = {
    gorge(L) {
      this.bed(L, { f: 330, gain: .22, lfo: .05, depth: .6 }); this.bed(L, { type: 'bandpass', f: 720, q: 2.2, gain: .08, lfo: .09, depth: .7, az: -1.2 }); this.bed(L, { type: 'bandpass', f: 1500, q: .5, gain: .04, lfo: .07, az: 1.6 });
      this.part(L, t => { this.chirp(L, t, 2350, { n: 1, sweep: .6, len: .9, gain: .016 }); return rnd(13, 24); }, 7);
    },
    coast(L) {
      this.bed(L, { f: 300, gain: .2, lfo: .06, depth: .5 }); this.bed(L, { f: 900, gain: .24, lfo: .1, depth: .95, az: -.7 }); this.bed(L, { f: 1300, gain: .17, lfo: .073, depth: .95, az: .9 }); this.bed(L, { type: 'highpass', f: 3500, gain: .025, lfo: .1, depth: .9 });
      this.part(L, t => { this.chirp(L, t, rnd(1300, 1700), { n: pick([2, 3, 5]), sweep: .72, len: .22, gap: .34, gain: .018 }); return rnd(6, 13); }, 5);
    },
    air(L) { this.bed(L, { f: 420, gain: .42, lfo: .12, depth: .4 }); this.bed(L, { type: 'bandpass', f: 900, q: 1.5, gain: .16, lfo: .2, depth: .6 }); this.hum(L, 55, .05, .08); },
    deep(L) {
      this.bed(L, { f: 110, gain: .6, lfo: .04, depth: .4 }); this.hum(L, 46, .1, .05); this.hum(L, 69, .035, .07);
      this.part(L, t => { this.chirp(L, t, rnd(85, 150), { n: 1, sweep: rnd(1.3, 1.9), len: 3.4, gain: .08 }); return rnd(10, 17); }, 3);
      this.part(L, t => { this.tone(this.at(L), t, rnd(1200, 2600), 3, { gain: .008, a: .02 }); return rnd(2, 6); }, 2);
    },
    grass(L) {
      this.bed(L, { type: 'bandpass', f: 2300, q: .4, gain: .06, lfo: .12, depth: .7 }); this.bed(L, { f: 300, gain: .07, lfo: .07 });
      this.part(L, t => { this.chirp(L, t, rnd(4100, 4500), { n: 4, sweep: 1.02, len: .025, gap: .055, gain: .014 }); return rnd(.5, 1.3); });
      this.part(L, t => { this.chirp(L, t, rnd(2600, 4200), { n: pick([3, 6, 8]), sweep: rnd(.8, 1.3), len: .05, gap: .09, gain: .018 }); return rnd(3, 7); }, 2);
    },
    water(L) {
      this.bed(L, { f: 190, gain: .5, lfo: .07, depth: .4 }); this.bed(L, { type: 'bandpass', f: 460, q: 1.2, gain: .08, lfo: .16, depth: .6, az: 1 });
      this.part(L, t => { const n = pick([2, 4, 6]); for (let i = 0; i < n; i++) this.chirp(L, t + i * rnd(.05, .12), rnd(320, 800), { n: 1, sweep: 1.9, len: .06, gain: .03 }); return rnd(2.5, 6); });
      this.part(L, t => { this.chirp(L, t, rnd(150, 230), { n: 1, sweep: rnd(1.4, 2), len: 2.2, gain: .055 }); return rnd(11, 19); }, 6);
    },
    micro(L) {
      this.bed(L, { f: 140, gain: .4, lfo: .11, depth: .5 }); this.hum(L, 62, .05, .13);
      this.part(L, t => { this.tone(L.out, t, 48, .7, { gain: .22, a: .04 }); this.tone(L.out, t + .32, 42, .7, { gain: .13, a: .04 }); return 2.6; }, 1);
      this.part(L, t => { this.chirp(L, t, rnd(480, 1300), { n: pick([1, 2]), sweep: rnd(1.2, 1.7), len: .08, gain: .017 }); return rnd(1, 3); });
    },
    orbit(L) {
      this.bed(L, { f: 240, gain: .22, lfo: .04, depth: .7 }); this.hum(L, 49, .08, .05); this.hum(L, 73.6, .05, .037);
      this.part(L, t => { this.tone(this.at(L), t, rnd(1500, 2600), 5, { gain: .007, a: 1.5 }); return rnd(3, 7); }, 5);
    },
    space(L) {
      this.bed(L, { f: 90, gain: .5, lfo: .03, depth: .6 }); this.hum(L, 41, .1, .04); this.hum(L, 41.3, .08, .031); this.hum(L, 123, .018, .06);
      this.part(L, t => { this.tone(this.at(L), t, pick([880, 1318, 1760, 1975]), 8, { gain: .009, a: 2.5 }); return rnd(3, 8); }, 2);
    }
  };
}
