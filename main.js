import { THREE, G, CAP, ss, lerp } from './kit.js?v=1798519692';
import { V, dirOf, geoOf, step as walk, R as ER } from './earth.js?v=1798519692';
import { buildEarth, skyDome, setPal, palette, track } from './globe.js?v=1798519692';
import { buildSea } from './sea.js?v=1798519692';
import { buildMicro } from './micro.js?v=1798519692';
import { buildSpace } from './space.js?v=1798519692';
import { PHOTO } from './photos.js?v=1798519692';
import { bitmap, bmpTexture } from './earth.js?v=1798519692';
import { noiseTexture } from './kit.js?v=1798519692';
import { Sound, SOUNDS } from './sound.js?v=1798519692';
import { CITIES } from './cities.js?v=1798519692';

const $ = id => document.getElementById(id), params = new URLSearchParams(location.search);
const headset = /OculusBrowser|Quest|PicoBrowser/i.test(navigator.userAgent) || params.has('hs'), phone = /Mobi|Android|iPhone/i.test(navigator.userAgent) && !headset;
const quality = +params.get('q') || (headset ? .5 : phone ? .45 : 1), N = n => Math.max(1, Math.round(n * quality));

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
CAP.float = renderer.extensions.has('OES_texture_float_linear');
renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.3 : 1.5)); renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local'); document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, .3, 4e5), rig = new THREE.Group(); rig.rotation.order = 'YXZ'; rig.add(camera); scene.add(rig);
const snd = new Sound();

// ---- what covers a crossing: cloud, a burst of water, the dark, or light
const cover = new THREE.Mesh(new THREE.SphereGeometry(20, 40, 24), new THREE.ShaderMaterial({ uniforms: { ...G, c: { value: new THREE.Color() }, a: { value: 1 }, wisp: { value: 1 }, flow: { value: 0 } },
  vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',
  fragmentShader: `uniform vec3 c;uniform float a,wisp,flow;uniform sampler2D tN;varying vec3 d;void main(){vec3 n=normalize(d);vec2 q=n.xy/(abs(n.z)+.45);float k=texture2D(tN,q*.21+flow*.15).r*.6+texture2D(tN,q*.5-flow*.21).g*.4;float m=smoothstep(1.-a,1.-a+.42,k*.55+a*.62);float al=mix(a,m*smoothstep(0.,.06,a),wisp*(1.-smoothstep(.75,1.,a)));gl_FragColor=vec4(c*(.9+.2*k*wisp),al);}`, transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide }));
cover.renderOrder = 999; cover.frustumCulled = false; rig.add(cover); const cu = cover.material.uniforms;

// ---- captions, city names and the lap menu
const panelTex = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; return [x, new THREE.CanvasTexture(c)]; };
const board = (tex, w, h, ro) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })); m.renderOrder = ro; m.frustumCulled = false; m.visible = false; rig.add(m); return m; };
const [cx, ct] = panelTex(1024, 128), cap = board(ct, 1.1, .1375, 1000), capQ = []; let capT = 0;
function captions(...l) { capQ.length = 0; capQ.push(...l.slice(1)); caption(l[0]); }
function caption(s) { cx.clearRect(0, 0, 1024, 128); cx.font = '500 44px "Albert Sans",sans-serif'; const w = Math.min(1010, cx.measureText(s).width + 80); cx.fillStyle = 'rgba(8,16,20,.62)'; cx.beginPath(); cx.roundRect(512 - w / 2, 20, w, 88, 44); cx.fill(); cx.fillStyle = '#fff'; cx.fillText(s, 512, 66, 960); ct.needsUpdate = true; capT = 3.6; if (!renderer.xr.isPresenting) { $('say').textContent = s; $('say').classList.add('on'); clearTimeout(caption.h); caption.h = setTimeout(() => $('say').classList.remove('on'), 3400); } }
const [nx, nt] = panelTex(512, 96), tag = board(nt, 1, .1875, 998); let tagName = '', tagA = 0;
function drawTag(s) { if (s === tagName) return; tagName = s; nx.clearRect(0, 0, 512, 96); nx.font = '500 40px "Albert Sans",sans-serif'; nx.shadowColor = 'rgba(0,0,0,.9)'; nx.shadowBlur = 10; nx.fillStyle = '#fff'; nx.fillText(s, 256, 34, 500); nx.beginPath(); nx.arc(256, 78, 6, 0, 7); nx.fill(); nt.needsUpdate = true; }
const [lx, lt] = panelTex(1024, 288), lap = board(lt, .78, .2194, 1001); lap.material.opacity = 0; const menu = { open: false, at: -1, armed: null, drawn: '' };
function drawLap() { const L = [free.on ? 'Rejoin trip' : 'Next place', 'Next sound', 'Exit VR'], k = menu.at, id = k + L[0]; if (menu.drawn === id) return; menu.drawn = id; lx.clearRect(0, 0, 1024, 288); lx.fillStyle = 'rgba(8,16,20,.72)'; lx.beginPath(); lx.roundRect(4, 4, 1016, 280, 60); lx.fill(); lx.font = '500 44px "Albert Sans",sans-serif'; L.forEach((s, i) => { lx.fillStyle = i === k ? '#ffd9a0' : 'rgba(255,255,255,.16)'; lx.beginPath(); lx.roundRect(32 + i * 326, 40, 308, 208, 44); lx.fill(); lx.fillStyle = i === k ? '#1d1408' : '#fff'; lx.fillText(s, 186 + i * 326, 146); }); lt.needsUpdate = true; }
function lapStep(dt) {
  if (!renderer.xr.isPresenting) { menu.open = false; lap.visible = false; return; }
  const d = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), pitch = Math.asin(d.y);
  if (!menu.open && pitch < -.78) { menu.open = true; const y = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y; lap.position.set(-Math.sin(y) * .5, -.72, -Math.cos(y) * .5).add(camera.position); lap.rotation.set(-1, y, 0, 'YXZ'); } else if (menu.open && pitch > -.5 && !menu.armed) menu.open = false;
  lap.material.opacity += ((menu.open ? 1 : 0) - lap.material.opacity) * Math.min(1, dt * 7); lap.visible = lap.material.opacity > .02; if (!lap.visible) return;
  const q = lap.quaternion.clone().invert(), o = camera.position.clone().sub(lap.position).applyQuaternion(q); d.applyQuaternion(q); const s = -o.z / d.z, x = o.x + d.x * s, y = o.y + d.y * s; menu.at = s > 0 && Math.abs(y) < .13 && Math.abs(x) < .41 ? Math.max(0, Math.min(2, Math.floor((x + .39) / .26))) : -1; drawLap();
}
function lapClick() { const k = menu.at; if (k === 0) { skip(); menu.open = false; } else if (k === 1) nextSound(); else if (k === 2) exitVR(); }

// ================= swimming. A moving palm pushes water; the water pushes you back.
// Force grows with the square of hand speed, so a firm stroke moves you and the slow return hardly does.
// With hand tracking, a flat palm pushes fully and an edge-on hand slips through, as in real water.
const swim = { turn: 0, rise: 0, ahead: 0, side: 0, busy: 0, h: {} };
function stroke(vx, vy, vz, k, dt) { // hand velocity in body axes, metres per second
  const s = Math.hypot(vx, vy, vz); if (s < .22) return; const g = k * s * ss(.22, .6, s) * dt; swim.turn += vx * g * 1.5; swim.rise -= vy * g * 1.7; swim.ahead += vz * g * 1.7; if (s > .45) swim.busy = 1.2;
}
const pV = new THREE.Vector3(), hV = new THREE.Vector3(), qI = new THREE.Quaternion();
function hands(frame, dt) {
  const s = renderer.xr.getSession(); if (!s || !frame || dt <= 0) return; const rs = renderer.xr.getReferenceSpace(), e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ'); qI.setFromAxisAngle(pV.set(0, 1, 0), -e.y);
  for (const i of s.inputSources) {
    if (i.handedness !== 'left' && i.handedness !== 'right') continue; const m = swim.h[i.handedness] ||= { p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0 }; let P = null, nrm = null;
    if (i.hand) { const J = ['wrist', 'index-finger-metacarpal', 'pinky-finger-metacarpal', 'middle-finger-phalanx-proximal'].map(j => { const q = i.hand.get(j); return q && frame.getJointPose?.(q, rs); }); if (J.every(Boolean)) { const a = J.map(j => new THREE.Vector3().copy(j.transform.position)); P = a[3]; nrm = a[1].clone().sub(a[0]).cross(a[2].clone().sub(a[0])).normalize(); } }
    if (!P) { const o = frame.getPose(i.gripSpace || i.targetRaySpace, rs); if (o) P = new THREE.Vector3().copy(o.transform.position); }
    if (!P) { m.t = 0; continue; } P.sub(camera.position); if (m.t < 3) { m.p.copy(P); m.v.set(0, 0, 0); m.t++; continue; }
    hV.copy(P).sub(m.p).divideScalar(dt); m.p.copy(P); if (hV.length() > 5) { m.t = 0; continue; } m.v.lerp(hV, Math.min(1, dt * 16)); let k = 1; if (nrm) { const c = Math.abs(nrm.dot(pV.copy(m.v).normalize())); k = .2 + .95 * c * c; }
    if ((i.handedness === 'left' ? left : right).on) continue; // pinching is for sound and places, never for steering
    hV.copy(m.v).applyQuaternion(qI); stroke(hV.x, hV.y, hV.z, k, dt);
  }
}
const keys = {}; function flat(dt) { const k = dt * 1.5; if (keys.ArrowLeft) swim.turn += k * .5; if (keys.ArrowRight) swim.turn -= k * .5; if (keys.ArrowUp) swim.ahead += k; if (keys.ArrowDown) swim.ahead -= k; if (keys.PageUp || keys.e) swim.rise += k; if (keys.PageDown || keys.q) swim.rise -= k; if (Object.keys(keys).length) swim.busy = 1.2; }

// ================= the trip
let W, cur = 0, t = 0, running = true, begun = false, want = null, wantA = 0, pace = 1, clock = 0, waiting = false, settle = 0, first = true;
const leg = () => W.legs[cur], after = i => (i + 1) % W.legs.length, go = { yaw: 0, x: 0, y: 0, z: 0 }, free = { on: false, n: null, f: null, alt: 0, v: 0 }, vec = a => new THREE.Vector3(...a);
function enter(i, at = 0, cut = false) {
  const was = W.legs[cur]; cur = i; t = at; const L = leg(); free.on = false; $('rejoin').hidden = true; for (const k in W.worlds) W.worlds[k].visible = W.worlds[k] === L.group; if (L.world !== was.world || cut) Object.assign(go, { yaw: 0 }); Object.assign(go, { x: 0, y: 0, z: 0 }); Object.assign(swim, { turn: 0, rise: 0, ahead: 0 });
  if (L.earth) { W.E.at = null; if (cut || !was.earth) W.earth.snap(); } if (!cut && (L.in[0] === 'splash' || was.out[0] === 'splash')) snd.splash(); mark();
}
function jump(i, at = 0, f = null) { want = { i, at, f }; mark(i); }
// Next: dip to dark, land just before this place ends, then ride its real crossing into the next one.
function skip() { if (want) return; const L = leg(); if (free.on) { jump(after(cur)); return; } if (t < L.go - 1) jump(cur, L.go); else jump(after(cur)); }
function mark(i = cur) { [...$('places').children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.i === i)); [...$('sounds').children].forEach((b, j) => b.setAttribute('aria-pressed', SOUNDS[j].id === snd.scape)); }
function sound(j) { snd.setScape(SOUNDS[j].id); mark(want ? want.i : cur); if (renderer.xr.isPresenting) caption(SOUNDS[j].name); }
const nextSound = () => sound((SOUNDS.findIndex(x => x.id === snd.scape) + 1) % SOUNDS.length);
function takeOver(P, speed) { Object.assign(free, { on: true, n: P.n, alt: P.alt, v: Math.min(1, (speed || 0) / Math.max(2.2, Math.min(P.alt, 5e6) * .55)) }); const c = Math.cos(go.yaw), s = Math.sin(go.yaw), f = P.f, l = V.cross(P.n, f); free.f = V.norm(V.add(V.mul(f, c), l, s)); go.yaw = 0; W.earth.blend(); $('rejoin').hidden = false; caption(renderer.xr.isPresenting ? 'You are flying. Hold right pinch to rejoin the trip' : 'You are flying. Press N to rejoin the trip'); }

const f3 = new THREE.Vector3(), u3 = new THREE.Vector3(), qn = new THREE.Quaternion(), cW = { cloud: 1, splash: .6, dark: 0, light: 0, none: 0 }; let last = 0, yaw = 0, pit = 0, tp = 0, warmT = 6, lastP = null, lastY = 0, seaY = 0;
const coverC = k => k === 'cloud' ? cu.c.value.copy(G.uHor.value) : k === 'splash' ? cu.c.value.set(.62, .86, .9) : k === 'light' ? cu.c.value.set(1, .93, .84) : cu.c.value.set(.004, .008, .014);
function step(dt) {
  let L = leg(); const E = W.E; waiting = false; flat(dt);
  // drag: the water takes your speed back
  swim.busy = Math.max(0, swim.busy - dt); swim.turn = Math.max(-1.1, Math.min(1.1, swim.turn)) * Math.exp(-dt * .95); for (const k of ['rise', 'ahead']) swim[k] = Math.max(-2.2, Math.min(2.2, swim[k])) * Math.exp(-dt * .5);
  if (L.earth && !free.on && t < 1 && !E.settle(3) && settle <= 0) { const P = L.pose(1); if (E.ground(P.n) === null) { E.request(P.n, P.alt); waiting = true; } }
  if (settle > 0) { settle -= dt; if (L.earth && settle > .1) { E.settle(5); if (settle < 5.2 && !E.queue.size && !E.done.length && !E.busy) settle = 0; else waiting = true; } else settle = 0; }
  if (running) clock += dt * pace; const moving = running && !waiting; if (moving && !free.on) t += dt * pace;
  if (t >= L.len && !free.on) { enter(after(cur), t - L.len); L = leg(); }
  let a = 0, kind = 'none'; if (!free.on) { const [ki, ti] = L.in, [ko, to] = L.out; if (ti && t < ti && !(first && cur === 0)) { a = 1 - ss(ti * .12, ti, t); kind = ki; } if (to && t > L.len - to) { const b = ss(L.len - to, L.len - to * .1, t); if (b > a) { a = b; kind = ko; } } if (cur) first = false; }
  if (want) { wantA = Math.min(1, wantA + dt / .9); if (wantA >= 1) { const w = want; want = null; enter(w.i, w.at, true); if (w.f) w.f(); settle = 6; L = leg(); } } else if (!waiting) wantA = Math.max(0, wantA - dt / 1.2); if (wantA > a) { a = wantA; if (kind === 'none') kind = 'dark'; }
  G.uTime.value = clock; go.yaw += swim.turn * dt;
  let near = .3, pitch = 0;
  if (L.earth) {
    let P; if (!free.on) {
      P = L.pose(t); const q = L.pose(t + .05), sp = Math.acos(Math.min(1, V.dot(P.n, q.n))) * ER / .05; E.wantHeight(P.n);
      if (begun && running && a < .5 && t > 1.2 && (Math.abs(swim.rise) > .3 || Math.abs(swim.ahead) > .3 || Math.abs(go.yaw) > .5)) takeOver(P, sp); else { const l = V.cross(P.n, P.f), c = Math.cos(go.yaw), s = Math.sin(go.yaw); P.f = V.add(V.mul(P.f, c), l, s); }
    }
    if (free.on) { // speeds follow height, so the ground always slides by at the same calm rate
      const gr = Math.max(0, E.ground(free.n) ?? 0), agl = Math.max(.5, free.alt - gr), unit = Math.max(2.2, Math.min(agl, 5e6) * .55); if (moving) {
        free.v += (lerp(.16, .025, ss(3e4, 2e6, agl)) - free.v) * Math.min(1, dt * .3); const d = (free.v + swim.ahead) * unit * dt / (ER + free.alt); [free.n, free.f] = walk(free.n, free.f, d);
        const l = V.cross(free.n, free.f); free.f = V.norm(V.add(free.f, l, swim.turn * dt)); go.yaw = 0; const climb = swim.rise * Math.max(1.6, agl * .42) * dt; free.alt = Math.min(1.1e8, free.alt + climb);
        const g2 = E.ground(free.n) ?? 0, low = Math.max(0, g2) + (g2 > 1 ? 1.2 : .25); if (g2 < -8 && free.alt < .6 && swim.rise < -.12) { const back = { n: free.n, f: free.f }; W.surface = back; enter(W.id.reef, 0); return; } if (free.alt < low) free.alt += (low - free.alt) * Math.min(1, dt * 4); if (free.alt > 9e7) { jump(W.id.solar); }
      } P = free;
    }
    const o = W.earth.place(P, L.id, t, dt, free.on), fw = E.dirToWorld(P.f); rig.position.set(...o.w); rig.rotation.set(-o.tilt, Math.atan2(-fw[0], -fw[2]), 0); pitch = free.on ? lerp(-.2, -.03, ss(3, .1, Math.log10(Math.max(2, P.alt)) - 1)) * (1 - ss(2e4, 3e5, P.alt)) : L.pitch(t); near = P.alt < 12 || (L.id === 'gorge' && t > 100 && t < 145) ? .04 : .3; lastP = P;
    const ah = []; if (free.on) { for (const s of [5, 12]) { const [n] = walk(P.n, P.f, (free.v + swim.ahead) * Math.min(P.alt, 5e6) * .55 * s / ER); ah.push([n, Math.max(5, P.alt * Math.exp(swim.rise * .42 * s * .5))]); } } else for (const s of [5, 13]) { const q = L.pose(Math.min(L.len, t + s)); ah.push([q.n, q.alt]); } E.update(P.n, P.alt, ah); names(P, dt);
  } else {
    tag.visible = false; const p = L.pos(t), u = L.unit(t), c = Math.cos(L.yaw + go.yaw), s = Math.sin(L.yaw + go.yaw), k = u * dt; go.x += -s * swim.ahead * k; go.z += -c * swim.ahead * k; go.y += swim.rise * k; const m = L.room; go.x = Math.max(-m[0], Math.min(m[0], go.x)); go.y = Math.max(-m[1], Math.min(m[2], go.y)); go.z = Math.max(-m[0], Math.min(m[0], go.z));
    if (!swim.busy) { const b = Math.exp(-dt * .035); go.x *= b; go.y *= b; go.z *= b; } let y = p[1] + go.y; if (L.floor) y = Math.max(y, L.floor(p[0] + go.x, p[2] + go.z, p[1]));
    if (L.id === 'reef' && t > 3 && y > -.15 && a < .4) { // up through the surface, back into the air
      const s0 = W.surface || { n: dirOf(45.8803, -123.99), f: W.earth.beachF }; const rise = Math.max(.9, swim.rise); enter(W.id.coast, 60); takeOver({ n: s0.n, f: s0.f, alt: .5 }, 1); swim.rise = rise; snd.splash(); return; }
    rig.position.set(p[0] + go.x, y, p[2] + go.z); rig.rotation.set(0, L.yaw + go.yaw, 0); pitch = L.pitch(t); near = L.near; L.pal(t, y, dt);
  }
  coverC(kind === 'none' ? 'dark' : kind); cu.a.value = a; cu.wisp.value = cW[kind] || 0; cu.flow.value = clock * (kind === 'splash' ? .6 : .09); cover.visible = a > .002; cover.position.copy(camera.position);
  if (Math.abs(camera.near - near) > .001) { camera.near = near; camera.updateProjectionMatrix(); }
  if (!renderer.xr.isPresenting) { tp += (pitch - tp) * Math.min(1, dt * .8); camera.position.set(0, 0, 0); camera.rotation.set(pit + tp, yaw, 0, 'YXZ'); }
  rig.updateMatrixWorld(true); G.uCam.value.setFromMatrixPosition(camera.matrixWorld); W.dome.position.copy(rig.position); camera.getWorldQuaternion(qn); f3.set(0, 0, -1).applyQuaternion(qn); if (L.after) L.after(t, G.uCam.value, f3, dt);
  if (!L.earth && L.next !== undefined && L.len - t < 40) { const q = W.legs[L.next]; if (E.tick++ % 20 === 0) for (const s of [0, 6, 14]) { const P = q.pose(s); E.request(P.n, P.alt, s); } E.settle(1); }
  if (begun) { const pl = free.on ? (free.alt > 6e4 ? 'orbit' : free.alt > 2500 ? 'air' : (E.ground(free.n) ?? 1) < 0 ? 'coast' : free.alt - Math.max(0, E.ground(free.n) ?? 0) < 25 ? 'grass' : 'gorge') : L.place(t); snd.setPlace(pl); if ((warmT -= dt) < 0) { warmT = 4; snd.warm(L.place(L.len - 1)); snd.warm(W.legs[after(cur)].place(0)); snd.warm(SOUNDS[(SOUNDS.findIndex(x => x.id === snd.scape) + 1) % SOUNDS.length].id); } }
  if (capT <= .05 && capQ.length) caption(capQ.shift()); if (capT > 0) { capT -= dt; cap.visible = capT > 0 && renderer.xr.isPresenting; cap.material.opacity = Math.min(1, capT); f3.set(0, 0, -1).applyQuaternion(camera.quaternion); cap.position.copy(camera.position).addScaledVector(f3, 1.6); cap.position.y -= .28; cap.quaternion.copy(camera.quaternion); }
  snd.listen(null, f3.set(0, 0, -1).applyQuaternion(qn), u3.set(0, 1, 0).applyQuaternion(qn));
}
// when you roam, the city nearest your gaze shows its name
const cityN = CITIES.map(([s, a, o, k]) => [s, dirOf(a, o), k]);
function names(P, dt) {
  let best = null; if (free.on && P.alt > 1500 && P.alt < 9e6) { const g = f3.set(0, 0, -1).applyQuaternion(qn).toArray(), ge = W.E.dirToEarth(g), eye = V.mul(P.n, ER + P.alt); let b = Math.cos(.16); for (const [s, n, k] of cityN) { const d = V.add(V.mul(n, ER), eye, -1), l = V.len(d); if (V.dot(d, n) > -.04 * l || (k > 1 && P.alt > 2.5e6)) continue; const c = V.dot(d, ge) / l; if (c > b) { b = c; best = [s, V.mul(d, 1 / l)]; } } }
  if (best && best[0] !== tagName && tagA > .05) best = null; else if (best) { drawTag(best[0]); f3.set(...W.E.dirToWorld(best[1])).applyQuaternion(rig.quaternion.clone().invert()); tag.position.copy(camera.position).addScaledVector(f3, 14); tag.position.addScaledVector(u3.set(0, 1, 0).applyQuaternion(camera.quaternion), .6); tag.quaternion.copy(camera.quaternion); tag.scale.setScalar(5); }
  tagA += ((best ? 1 : 0) - tagA) * Math.min(1, dt * 4); if (tagA < .04 && !best) tagName = ''; tag.material.opacity = tagA; tag.visible = tagA > .04;
}

// keep motion smooth: if frames run late for a while, thin out the scattered detail a little
let slow = 0, seen = 0; const thin = {};
function adapt(dt) {
  if (dt > .2) return; seen++; if (dt > (renderer.xr.isPresenting ? 1 / 62 : 1 / 34)) slow++; if (seen < 90) return; const late = slow / seen, L = leg(), w = L.world, d = thin[w] ?? 1; seen = slow = 0; if (late < .25) return;
  if (d > .3) { thin[w] = d * .82; L.group.traverse(o => { if (o.userData.n > 12) o.geometry.instanceCount = Math.max(2, Math.round(o.userData.n * thin[w])); if (o.isPoints) { const c = o.geometry.attributes.position.count; o.geometry.setDrawRange(0, Math.round(c * thin[w])); } }); }
  if (L.earth && W.E.split > 1.2) { W.E.split *= .94; W.E.treeR *= .93; W.E.u.uTreeR.value = W.E.treeR; }
}
const right = { on: false, t0: 0, used: false }, left = { on: false, t0: 0, used: false }; let bothT = 0, bT = 0;
function exitVR() { const s = renderer.xr.getSession(); if (s) s.end().catch(() => {}); }
function holds(dt) { // right pinch held: next place. Both held, or B / Y held: leave VR
  const s = renderer.xr.getSession(); if (!s) return; let b = false; for (const i of s.inputSources) if (i.gamepad?.buttons[5]?.pressed) b = true; bT = b ? bT + dt : 0; if (bT > 1) { bT = -9; exitVR(); return; }
  if (right.on && left.on) { right.used = left.used = true; bothT += dt; if (bothT > .5 && bothT - dt <= .5) caption('Keep both held to leave VR'); if (bothT > 2.2) { bothT = -9; exitVR(); } return; } bothT = 0;
  if (right.on && !right.used) { const h = performance.now() - right.t0; if (h > 1000) { right.used = true; skip(); } else if (h > 400 && !right.said) { right.said = true; caption(free.on ? 'Keep holding: rejoin the trip' : 'Keep holding: next place'); } }
}
function frame(now, xf) { const raw = (now - last) / 1000 || .016, dt = Math.min(.05, raw); last = now; if (!W) return; if (begun) adapt(raw); hands(xf, Math.min(.1, raw)); holds(raw); step(dt); lapStep(dt); renderer.render(scene, camera); }
function size() { if (renderer.xr.isPresenting) return; renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 80 : 64; camera.updateProjectionMatrix(); W?.space.setPx(renderer.domElement.height * .9); }
addEventListener('resize', size); size();

let drag = null; const cvs = renderer.domElement;
cvs.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY, yaw, pit]; cvs.setPointerCapture(e.pointerId); wake(); });
cvs.addEventListener('pointermove', e => { if (drag) { yaw = drag[2] + (e.clientX - drag[0]) * .0032; pit = Math.max(-1.3, Math.min(1.3, drag[3] + (e.clientY - drag[1]) * .0032)); } });
cvs.addEventListener('pointerup', () => drag = null); cvs.addEventListener('pointercancel', () => drag = null);
let idle; function wake() { if (!begun) return; $('panel').classList.remove('gone'); clearTimeout(idle); idle = setTimeout(() => { if (!$('panel').matches(':hover,:focus-within')) $('panel').classList.add('gone'); }, 6000); }
addEventListener('pointermove', wake); $('panel').addEventListener('pointerdown', wake);
const FLY = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'q', 'e'];
addEventListener('keydown', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (FLY.includes(k) && e.target.type !== 'range') { keys[k] = 1; e.preventDefault(); } else { if (k === 'n') skip(); wake(); } }); addEventListener('keyup', e => { delete keys[e.key.length === 1 ? e.key.toLowerCase() : e.key]; }); addEventListener('blur', () => { for (const k in keys) delete keys[k]; });

function begin() { if (begun) return; begun = true; snd.start(); first = true; enter(0); wantA = 1; $('intro').classList.add('gone'); setTimeout(() => $('intro').hidden = true, 900); wake(); }
$('begin').onclick = begin; $('info').onclick = () => $('credits').showModal(); $('cx').onclick = () => $('credits').close(); $('next').onclick = $('rejoin').onclick = skip;
$('vm').oninput = $('vn').oninput = () => snd.setMix(+$('vm').value, +$('vn').value); $('pace').oninput = e => pace = +e.target.value;
$('hold').onclick = () => { running = !running; $('hold').textContent = running ? 'Pause' : 'Resume'; $('hold').setAttribute('aria-pressed', !running); };
document.addEventListener('visibilitychange', () => { if (begun && !renderer.xr.isPresenting) snd.pause(document.hidden); });

// ---- headset
async function enterVR() {
  begin();
  try {
    const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] });
    renderer.xr.setFramebufferScaleFactor(1); await renderer.xr.setSession(s); renderer.xr.setFoveation(1); pit = yaw = 0; W.space.setPx(1500); if (s.supportedFrameRates && s.updateTargetFrameRate) s.updateTargetFrameRate(72).catch(() => {});
    const side = i => i.handedness === 'left' ? left : right;
    s.addEventListener('selectstart', e => { const i = e.inputSource; if (menu.open && menu.at >= 0) { menu.armed = i; return; } Object.assign(side(i), { on: true, t0: performance.now(), used: false, said: false }); });
    s.addEventListener('selectend', e => { const i = e.inputSource; if (menu.armed) { if (menu.armed === i) { menu.armed = null; lapClick(); } return; } const h = side(i), tap = h.on && !h.used && performance.now() - h.t0 < 400; h.on = false; if (tap) nextSound(); });
    s.addEventListener('squeeze', e => { if (e.inputSource.gamepad && !e.inputSource.hand) skip(); });
    s.addEventListener('visibilitychange', () => snd.pause(s.visibilityState === 'hidden'));
    s.addEventListener('end', () => { snd.pause(false); left.on = right.on = false; menu.armed = null; menu.open = false; lap.visible = cap.visible = false; capQ.length = 0; swim.h = {}; setTimeout(size, 50); wake(); });
    captions('Push the air with your hands to turn, rise and move', 'Pinch: next music.  Hold right pinch: next place', 'Look down at your lap: menu and exit');
  } catch (e) { $('xrnote').textContent = 'VR did not start: ' + e.message; console.warn(e); }
}
$('vr0').onclick = $('vr1').onclick = enterVR;
async function checkXR() {
  let ok = false; try { ok = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) {}
  $('vr0').hidden = $('vr1').hidden = !ok; if (ok) { $('vr0').className = 'main'; $('begin').className = ''; }
  $('xrnote').textContent = ok ? 'Move your hands as if swimming: push right to turn left, push down to rise, pull back to go forward. Pinch for the next music, hold the right pinch for the next place. To leave VR, look down at your lap. Best seated.' : headset ? 'This page is not allowed to start VR here. Open the hosted link in the headset browser.' : 'Drag to look. Arrow keys fly, E rises, Q sinks, N is the next place. Headphones help.';
}

const load = p => $('begin').textContent = `Loading ${Math.round(p * 100)}%`, tick = () => new Promise(r => setTimeout(r));
try {
  snd.prepare(); G.tN.value = noiseTexture(); const BLACK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); BLACK.needsUpdate = true; const loads = [], reg = {};
  const photo = (id, max = 1600, repeat = false) => reg[id] ||= (() => { const u = { value: BLACK }; loads.push(async () => { try { let b = await bitmap(PHOTO[id] || id); if (b.width > max) b = await createImageBitmap(b, { resizeWidth: max, resizeQuality: 'high' }); const x = bmpTexture(b); if (repeat) x.wrapS = x.wrapT = id === 'brain' ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping; renderer.initTexture(x); u.value = x; } catch (e) { console.warn('photo missing', id, e.message); } }); return u; })();
  const own = (f, rep) => photo('img/' + f, 4096, rep), ctx = { N, photo, own, loads, headset: headset || phone, phone, PHOTO };
  const earth = await buildEarth(ctx); load(.35); await tick(); const sea = await buildSea(ctx); load(.5); await tick(); const micro = buildMicro(ctx); load(.6); await tick(); const space = await buildSpace(ctx); load(.7); await tick();
  const dome = skyDome(), sp = track(sea.path), up = track([[0, 238, -190], [5, 236, -120], [10, 233, -45], [14, 231, -10], [16.5, 230, -.2]]); let vy = 0, py = 0;
  const seaAfter = (t, cam, f, dt) => { vy = lerp(vy, dt > 0 ? (cam.y - py) / dt : 0, .1); py = cam.y; sea.update(t, cam.y, cam, f, Math.abs(vy) > 400 ? 0 : vy); };
  const pMicro = palette([[0, { top: '#01060c', hor: '#020a12', bot: '#01040a', sun: '#0a2a34', dir: [.2, .3, -1], fog: 0 }], [.2, { top: '#04202c', hor: '#07303c', bot: '#02141e', sun: '#0c3034', dir: [.2, .3, -1], fog: 0 }], [.65, { top: '#120f2c', hor: '#201a3e', bot: '#0a081c', sun: '#281a30', dir: [-.3, .2, -1], fog: 0 }], [1, { top: '#01050a', hor: '#020810', bot: '#010308', sun: '#081c24', dir: [0, .4, -1], fog: 0 }]]);
  const VOID = { top: [.002, .003, .007], hor: [.003, .004, .01], bot: [.002, .003, .007], sun: [1, .95, .88], dir: [0, .2, 1], fog: 0, stars: .9, cloud: 0 }, solarG = new THREE.Group(), warpG = new THREE.Group(); solarG.add(space.solarGroup); warpG.add(space.warpGroup);
  const worlds = { earth: earth.root, sea: sea.group, micro: micro.group, solar: solarG, warp: warpG }, E = earth.E; let warpP = [0, 0, 0];
  const legs = [
    { id: 'gorge', name: 'River', world: 'earth', earth: true, len: 160, go: 146, pose: earth.guided.gorge, place: t => t < 96 ? 'gorge' : t < 146 ? 'grass' : 'gorge', pitch: t => t > 104 && t < 142 ? -.02 : -.14, in: ['light', 5], out: ['cloud', 7] },
    { id: 'coast', name: 'Shore', world: 'earth', earth: true, len: 63, go: 51, pose: earth.guided.coast, place: () => 'coast', pitch: t => lerp(-.2, -.02, ss(20, 55, t)), in: ['cloud', 6], out: ['splash', .5] },
    { id: 'reef', name: 'Down to the sea floor', world: 'sea', len: sea.len, go: sea.len - 14, yaw: 0, near: .04, unit: t => t < 60 ? 1.6 : t < 95 ? 4 : 1.1, room: [40, 9, 30], floor: (x, z, y) => y > -30 ? -11.6 : y < -2300 ? -2398.4 : -1e9, pitch: t => t < 58 ? -.1 : -.03, place: t => t < 64 ? 'water' : 'deep', in: ['splash', 1.6], out: ['dark', 5], pos: t => { const [d, y] = sp(t); return [0, y, sea.SS - d]; }, pal: (t, y) => sea.pal(y, setPal), after: seaAfter },
    { id: 'micro', name: 'Living cells', world: 'micro', len: micro.len, go: micro.len - 14, yaw: 0, near: .04, unit: () => 2.4, room: [400, 400, 400], pitch: () => 0, place: () => 'micro', in: ['dark', 3], out: ['dark', 4], pos: t => [0, Math.sin(t * .05) * 2, -1.5 * t], pal: t => { pMicro(t / micro.len); micro.update(t); } },
    { id: 'rise', name: 'Rising', hidden: true, world: 'sea', len: 16.5, go: 0, yaw: Math.PI, near: .04, unit: () => 1.5, room: [6, 4, 1], pitch: () => .12, place: t => t < 9 ? 'deep' : 'water', in: ['dark', 2], out: ['splash', .45], pos: t => { const [d, y] = up(t); return [0, y, sea.SS - d]; }, pal: (t, y) => sea.pal(y, setPal), after: (t, c, f, dt) => seaAfter(0, c, f, dt), next: 5 },
    { id: 'orbit', name: 'Around the Earth', world: 'earth', earth: true, len: 196, go: 172, pose: earth.guided.orbit, place: t => t < 44 ? 'air' : 'orbit', pitch: t => lerp(.05, -.12, ss(3, 16, t)) * (1 - ss(40, 60, t)), in: ['splash', 1.4], out: ['dark', 1.5] },
    { id: 'solar', name: 'Planets', world: 'solar', len: space.solarLen, go: space.plan.at(-1).t + 1.5, yaw: 0, near: .2, unit: () => 0, room: [0, 0, 0], pitch: () => 0, place: () => 'orbit', in: ['dark', 1.5], out: ['dark', 1.4], pos: () => [0, 0, 0], pal: () => setPal(VOID), after: (t, cam) => { const u = 60; space.solar(t, cam, { x: 0, y: 0, z: 0 }); space.uMW.value = .8; } },
    { id: 'warp', name: 'Galaxies', world: 'warp', len: space.warpLen, go: space.warpLen - 14, yaw: 0, near: .3, unit: () => 60, room: [600, 400, 400], pitch: () => 0, place: () => 'space', in: ['dark', 1.4], out: ['light', 6], pos: () => warpP, pal: t => { warpP = space.warp(t); setPal({ ...VOID, stars: .9 * (1 - ss(1, 8, t)) }); }, next: 0 }
  ];
  W = { legs, worlds, dome, E, earth, sea, micro, space, id: Object.fromEntries(legs.map((l, i) => [l.id, i])) }; for (const L of legs) L.group = worlds[L.world]; solarG.add(space.mw); scene.add(dome, ...Object.values(worlds));
  const mwHome = () => { const L = leg(), g = L.earth ? scene : L.world === 'warp' ? warpG : solarG; if (L.earth) space.uMW.value = .42 * G.uStars.value * ss(6e4, 6e5, lastP?.alt || 0); space.mw.visible = space.uMW.value > .01; if (space.mw.parent !== g) g.add(space.mw); space.mw.position.copy(rig.position); }; const st = step; W.tick = mwHome;
  $('places').innerHTML = legs.map((l, i) => l.hidden ? '' : `<button data-i="${i}">${l.name}</button>`).join(''); $('sounds').innerHTML = SOUNDS.map((s, i) => `<button data-i="${i}" title="${s.note}">${s.name}</button>`).join('');
  $('places').onclick = e => { const b = e.target.closest('button'); if (b) jump(+b.dataset.i); }; $('sounds').onclick = e => { const b = e.target.closest('button'); if (b) sound(+b.dataset.i); };
  const q = [...loads], total = q.length; window.drift = { photos: 0, total, renderer, scene, camera, rig, W, snd, swim, go, free, menu, lap, stroke, step(dt) { step(dt); mwHome(); }, enter, jump, skip, takeOver, dirOf, geoOf, get state() { return { cur, id: leg().id, t, wantA, waiting, settle, clock, free: free.on, alt: lastP?.alt, at: lastP && geoOf(lastP.n).map(v => +v.toFixed(3)), yaw: go.yaw, xr: renderer.xr.isPresenting }; }, set begun(x) { begun = x; }, draw() { renderer.render(scene, camera); } };
  const lane = async () => { while (q.length) { await q.shift()(); drift.photos++; } }; lane(); lane(); lane();
  const T0 = performance.now(), p0 = legs[0].pose(0), p1 = legs[0].pose(7); for (let i = 0; i < 500; i++) { E.request(p0.n, p0.alt, 0); if (i % 10 === 0) E.request(p1.n, p1.alt, 1); const done = E.settle(4); load(.7 + .29 * Math.min(1, i / 120)); if ((done && i > 5) || performance.now() - T0 > 9000) break; await new Promise(r => setTimeout(r, 40)); }
  enter(0, 0, true); step(.016); for (const k in worlds) worlds[k].visible = true; renderer.compile(scene, camera); await tick(); { const hid = []; scene.traverse(o => { if (!o.visible) { hid.push(o); o.visible = true; } }); const rt = new THREE.WebGLRenderTarget(16, 16); renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); rt.dispose(); for (const o of hid) o.visible = false; } enter(0, 0, true); size();
  $('begin').disabled = false; $('begin').textContent = headset ? 'Watch flat' : 'Begin'; checkXR(); const fr = frame; if (!params.has('still')) renderer.setAnimationLoop((n, x) => { mwHome(); fr(n, x); });
} catch (e) { console.error(e); $('begin').textContent = 'Could not load'; $('xrnote').textContent = 'The map data did not arrive. Check the connection and reload. (' + e.message + ')'; }
