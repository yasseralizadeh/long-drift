// All sound is generated live with Web Audio. Nothing is recorded or downloaded.
// A "layer" is a set of parts (note schedulers) and drones feeding one fader.

const mtof = m => 440 * 2 ** ((m - 69) / 12);
const pick = a => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

// measured so every sample plays at a similar loudness
const TRIM = { pads: 2.1, bowls: 1.8, kalimba: 1.5, choir: 2.6, drone: .5, piano: 1.9, jungle: 4, mountains: 2.5, grass: 2.7, water: 2.1, micro: 1.2, orbit: .75, space: .5 };

export const SOUNDS = [
  { id: 'pads', name: 'Warm pads', note: 'Slow Lydian chords' },
  { id: 'bowls', name: 'Singing bowls', note: 'Long metal tones that beat' },
  { id: 'kalimba', name: 'Kalimba', note: 'Soft plucks with echo' },
  { id: 'choir', name: 'Choir', note: 'Wordless voices around you' },
  { id: 'drone', name: 'Deep drone', note: 'Low harmonics, almost still' },
  { id: 'piano', name: 'Felt piano', note: 'Sparse notes, long decay' },
  { id: 'none', name: 'Nature only', note: 'Wind, birds, water' }
];

export class Sound {
  constructor() { this.ctx = null; this.scape = 'pads'; this.place = 'jungle'; this.musicVol = .75; this.natureVol = .6; }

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
    kalimba(L) {
      const sc = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79]; let i = 4;
      const send = this.ctx.createGain(); send.gain.value = .5; L.out.connect(send); send.connect(this.echo);
      this.part(L, t => {
        i = Math.max(0, Math.min(sc.length - 1, i + pick([-2, -1, -1, 1, 1, 2, 3]))); if (i > 8) i -= 4;
        const f = mtof(sc[i]), p = this.at(L, rnd(-1.4, 1.4)), g = rnd(.07, .14);
        this.tone(p, t, f, 2.2, { gain: g, a: .004 }); this.tone(p, t, f * 2.99, .5, { gain: g * .22, a: .002 }); this.tone(p, t, f * 6.2, .14, { gain: g * .12, a: .001 });
        return pick([.54, .54, .54, 1.08, 1.08, 1.62, 2.7]);
      });
      this.part(L, t => { [[45, 52], [41, 48], [48, 55], [43, 50]][L.n++ % 4].forEach(m => this.pad(L, t, mtof(m), 12, .034, 480)); return 8.64; });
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
    drone(L) {
      const f = 55; [1, 1.5, 2, 3, 4, 5, 7].forEach((h, i) => { this.hum(L, f * h, .13 / (1 + i * .8), .03 + i * .017); this.hum(L, f * h + .23 * (i + 1), .1 / (1 + i * .8), .041 + i * .013); });
      this.part(L, t => { this.pad(L, t, f * pick([2, 3, 4, 4.5, 5, 6]), 18, .025, 700); return rnd(7, 12); }, 4);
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
    jungle(L) {
      this.bed(L, { f: 420, gain: .13, lfo: .06 }); this.bed(L, { type: 'bandpass', f: 1500, q: .5, gain: .05, lfo: .11, az: 1.8 });
      this.bed(L, { type: 'bandpass', f: 5200, q: 7, gain: .035, lfo: 5.5, depth: .8, az: -2 });
      this.part(L, t => { this.chirp(L, t, rnd(1700, 3600), { n: pick([1, 2, 3, 5]), sweep: rnd(.7, 1.5), gap: rnd(.1, .22) }); return rnd(.8, 3.5); }, 1);
      this.part(L, t => { this.chirp(L, t, rnd(520, 760), { n: 2, sweep: .8, len: .3, gap: .5, gain: .04 }); return rnd(8, 16); }, 5);
    },
    mountains(L) {
      this.bed(L, { f: 330, gain: .24, lfo: .05, depth: .6 }); this.bed(L, { type: 'bandpass', f: 720, q: 2.5, gain: .1, lfo: .09, depth: .7, az: -1.2 }); this.bed(L, { type: 'bandpass', f: 1050, q: 4, gain: .05, lfo: .13, depth: .8, az: 1.4 });
      this.part(L, t => { this.chirp(L, t, 2300, { n: 1, sweep: .62, len: .8, gain: .02 }); return rnd(14, 26); }, 7);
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
