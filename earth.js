// The whole Earth, streamed: from orbit down to the trees, at any latitude and longitude.
// Shape: Terrain Tiles on AWS (worldwide). Photos: USGS aerial imagery inside the United States,
// Sentinel-2 cloudless 2016 by EOX (CC BY 4.0) everywhere else.
// Positions are kept in double precision (Earth-centred); each tile is drawn relative to a moving local frame.
import { THREE, G, mat, scatter, merge } from './kit.js?v=1798519692';

export const R = 6371000; const PI = Math.PI, RAD = PI / 180;
const EOX = (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/${z}/${y}/${x}.jpg`;
const USGS = (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`;
const ELEV = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

// ---- small double-precision vectors
export const V = { add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: a => Math.hypot(a[0], a[1], a[2]), norm: a => V.mul(a, 1 / (V.len(a) || 1)) };
export const dirOf = (lat, lon) => { const p = lat * RAD, l = lon * RAD; return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)]; };
export const geoOf = n => [Math.asin(Math.max(-1, Math.min(1, n[1]))) / RAD, Math.atan2(n[0], n[2]) / RAD];
export const eastOf = n => { const e = [n[2], 0, -n[0]], l = Math.hypot(e[0], e[2]); return l < 1e-9 ? [1, 0, 0] : [e[0] / l, 0, e[2] / l]; };
export const northOf = n => V.cross(n, eastOf(n));
export const headOf = (n, h) => { const e = eastOf(n), o = northOf(n); return V.add(V.mul(e, Math.sin(h)), o, Math.cos(h)); };
export const headingOf = (n, f) => Math.atan2(V.dot(f, eastOf(n)), V.dot(f, northOf(n)));
// step along the surface: angle a (radians) in the direction f
export const step = (n, f, a) => { const c = Math.cos(a), s = Math.sin(a); return [V.norm(V.add(V.mul(n, c), f, s)), V.norm(V.add(V.mul(f, c), n, -s))]; };

export async function bitmap(url, opts, tries = 3, min = 0) {
  for (let i = 0; ; i++) try { const r = await fetch(url); if (!r.ok) { const e = new Error(r.status); e.gone = r.status === 404; throw e; } const b = await r.blob(); if (b.size < min) { const e = new Error('blank'); e.gone = true; throw e; } return await createImageBitmap(b, opts); }
  catch (e) { if (e.gone || i >= tries - 1) throw e; await new Promise(r => setTimeout(r, 600 * (i + 1))); }
}
export function bmpTexture(b, aniso = 8) { const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; t.needsUpdate = true; return t; }
const pad = document.createElement('canvas'); pad.width = pad.height = 256; const px = pad.getContext('2d', { willReadFrequently: true });
export function pixels(b, w, h) { if (pad.width < w || pad.height < h) { pad.width = Math.max(pad.width, w); pad.height = Math.max(pad.height, h); } px.clearRect(0, 0, w, h); px.drawImage(b, 0, 0, w, h); return px.getImageData(0, 0, w, h).data; }

const NZ = 14, NN = 2 ** NZ; // level used for ground height
export class Earth {
  constructor(o = {}) {
    Object.assign(this, { zmax: 16, split: 2.1, treeR: 1100, trees: 700, maxTiles: 620 }, o);
    this.group = new THREE.Group(); this.group.matrixAutoUpdate = false; this.nodes = new Map(); this.elev = new Map(); this.big = new Map(); this.queue = new Map(); this.busy = 0; this.done = []; this.tick = 0; this.S = 1;
    this.land = null; // [n vector, radius] kept clear of trees
    this.u = { uRiver: { value: -1e5 }, uLow: { value: 0 }, uSite: { value: new THREE.Vector4() }, uSiteOn: { value: 0 }, uTreeR: { value: this.treeR }, uS: { value: 1 }, uSpace: { value: 0 }, tNight: { value: null }, uNight: { value: 0 } };
    this.cone = conifer(); this.anchor(dirOf(45.7, -121.8), headOf(dirOf(45.7, -121.8), 0));
  }
  // ---- the local frame: origin on the surface below `n`, -Z along f, y up
  anchor(n, f) { n = V.norm(n); f = V.norm(V.add(f, n, -V.dot(f, n))); this.n = n; this.f = f; this.x = V.cross(f, n); this.zed = V.mul(f, -1); this.rev = (this.rev || 0) + 1; }
  toWorld(n, h) { const p = V.add(V.mul(n, R + h), this.n, -R); return [V.dot(p, this.x), V.dot(p, this.n), V.dot(p, this.zed)]; }
  toEarth(w) { const p = V.add(V.add(V.add(V.mul(this.n, R + w[1]), this.x, w[0]), this.zed, w[2]), [0, 0, 0]); const r = V.len(p); return [V.mul(p, 1 / r), r - R]; }
  dirToWorld(d) { return [V.dot(d, this.x), V.dot(d, this.n), V.dot(d, this.zed)]; }
  dirToEarth(d) { return V.add(V.add(V.mul(this.x, d[0]), this.n, d[1]), this.zed, d[2]); }

  // ---- elevation
  loadElev(z, x, y) {
    const k = `${z}/${x}/${y}`; let p = this.elev.get(k);
    if (!p) { p = bitmap(ELEV(z, x, y), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).then(b => { const d = pixels(b, 256, 256), h = new Float32Array(65536); for (let i = 0; i < 65536; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768; b.close?.(); return h; }); p.t = this.tick; this.elev.set(k, p); p.then(h => p.h = h).catch(() => this.elev.delete(k)); }
    p.t = this.tick; return p;
  }
  static sample(h, u, v) { u = Math.max(0, Math.min(254.999, u * 256 - .5)); v = Math.max(0, Math.min(254.999, v * 256 - .5)); const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * 256 + i; return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + 256] * (1 - a) + h[k + 257] * a) * b; }
  static frac(n) { const [la, lo] = geoOf(n), r = Math.max(-85.05, Math.min(85.05, la)) * RAD; return [(lo + 180) / 360, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / PI) / 2]; }
  static unfrac(X, Y) { return dirOf(Math.atan(Math.sinh(PI * (1 - 2 * Y))) / RAD, X * 360 - 180); }
  // ground height under n: best level that has arrived, or null
  ground(n) { const [X, Y] = Earth.frac(n); for (let z = NZ; z >= 5; z--) { const m = 2 ** z, i = Math.floor(X * m), j = Math.floor(Y * m), h = this.elev.get(`${z}/${i}/${j}`)?.h; if (h) return Earth.sample(h, X * m - i, Y * m - j); } return null; }
  wantHeight(n) { const [X, Y] = Earth.frac(n); this.loadElev(NZ, Math.floor(X * NN), Math.floor(Y * NN)).catch(() => {}); }
  async loadHeights(n, r) { const [Xa, Ya] = Earth.frac(n), d = r / (2 * PI * R * Math.cos(geoOf(n)[0] * RAD)) * NN, L = []; for (let i = Math.floor(Xa * NN - d); i <= Math.floor(Xa * NN + d); i++) for (let j = Math.floor(Ya * NN - d); j <= Math.floor(Ya * NN + d); j++) L.push(this.loadElev(NZ, i, j)); await Promise.all(L); }

  // ---- photos
  async photo(z, x, y) {
    const m = 2 ** z, lat = Y => Math.atan(Math.sinh(PI * (1 - 2 * Y / m))) / RAD, north = lat(y), south = lat(y + 1), w = x / m * 360 - 180, e = (x + 1) / m * 360 - 180;
    const us = z >= 9 && north < 49.0 && south > 24.4 && w > -125.2 && e < -66.8 && !(w > -95 && north > 47.6) && !(w > -83 && w < -76 && north > 43.2 && south > 42.9);
    if (us) try { const b = await bitmap(USGS(z, x, y), undefined, 3, 2600); b.us = 1; return b; } catch (err) { if (!err.gone) throw err; }
    if (z <= 14) return bitmap(EOX(z, x, y));
    const f = 2 ** (z - 14), k = `${x / f | 0}/${y / f | 0}`; let p = this.big.get(k); if (!p) { p = bitmap(EOX(14, x / f | 0, y / f | 0)); this.big.set(k, p); p.catch(() => this.big.delete(k)); if (this.big.size > 60) this.big.delete(this.big.keys().next().value); }
    const b = await p, s = 256 / f; return createImageBitmap(b, (x % f) * s, (y % f) * s, s, s, { resizeWidth: 256, resizeHeight: 256, resizeQuality: 'high' });
  }

  // ---- the tree of tiles
  node(z, x, y) {
    const k = `${z}/${x}/${y}`; let n = this.nodes.get(k); if (n) return n;
    const m = 2 ** z, c = Earth.unfrac((x + .5) / m, (y + .5) / m), a = Earth.unfrac(x / m, y / m), b = Earth.unfrac((x + 1) / m, (y + 1) / m), e = eastOf(c), o = northOf(c), P = V.mul(c, R);
    n = { k, z, x, y, c, e, o, P, hw: Math.max(1, Math.abs(V.dot(V.add(b, a, -1), e)) * R / 2), hh: Math.abs(V.dot(V.add(b, a, -1), o)) * R / 2, ang: Math.acos(Math.min(1, V.dot(c, a))), h: 0, mesh: null, used: 0, rev: -1 }; n.size = Math.max(n.hw, n.hh) * 2; this.nodes.set(k, n); return n;
  }
  dist(n, q) { const d = V.add(q, n.P, -1), a = Math.abs(V.dot(d, n.e)), b = Math.abs(V.dot(d, n.o)), u = V.dot(d, n.c) - n.h, sag = n.z < 6 ? n.size * n.size / (8 * R) : 0; return Math.hypot(Math.max(0, a - n.hw), Math.max(0, b - n.hh), Math.max(0, Math.abs(u) - sag)); }
  want(n, pr) { if (n.mesh || n.loading || n.dead) return; const o = this.queue.get(n.k); if (!o || pr < o.pr) this.queue.set(n.k, { n, pr, t: this.tick }); }
  hidden(n, c) { return n.z > 2 && Math.acos(Math.max(-1, Math.min(1, V.dot(n.c, c.n)))) > c.hz + n.ang + .02; }
  visit(n, c, pr, draw) {
    n.used = this.tick; if (this.hidden(n, c)) return; const d = this.dist(n, c.q);
    if (n.z < this.zmax && d < n.size * this.split) {
      const K = [0, 1, 2, 3].map(i => this.node(n.z + 1, n.x * 2 + (i & 1), n.y * 2 + (i >> 1))); let ok = true;
      for (const k of K) { k.used = this.tick; if (!k.mesh && !k.dead) { if (this.hidden(k, c)) continue; ok = false; this.want(k, pr + k.z * .02 + Math.min(.5, d / 1e6)); } }
      if (ok || !draw) { for (const k of K) this.visit(k, c, pr, draw); if (!draw) this.want(n, pr + n.z * .02); return; }
    }
    if (!n.mesh) { this.want(n, pr + n.z * .02); return; }
    if (draw) { this.shown++; n.mesh.visible = true; this.place(n); if (n.tree) { n.tree.visible = d < this.treeR; } }
  }
  cam(n, alt) { return { n, q: V.mul(n, R + alt), hz: Math.acos(R / (R + Math.max(2, alt))) + .045 }; }
  walk(c, pr, draw) { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) this.visit(this.node(2, i, j), c, pr, draw); }
  place(n) { // Earth axes -> local frame, scaled
    if (n.rev === this.rev && n.s === this.S) return; n.rev = this.rev; n.s = this.S; const S = this.S, p = V.add(n.P, this.n, -R), w = [V.dot(p, this.x) * S, V.dot(p, this.n) * S, V.dot(p, this.zed) * S], { x, n: y, zed: z } = this;
    n.mesh.matrixWorld.set(x[0] * S, x[1] * S, x[2] * S, w[0], y[0] * S, y[1] * S, y[2] * S, w[1], z[0] * S, z[1] * S, z[2] * S, w[2], 0, 0, 0, 1);
    if (n.tree) { const b = [n.e, n.c, V.mul(n.o, -1)], a = [x, y, z], m = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m.push(V.dot(a[i], b[j]) * S); n.tree.matrixWorld.set(m[0], m[1], m[2], w[0], m[3], m[4], m[5], w[1], m[6], m[7], m[8], w[2], 0, 0, 0, 1); }
  }
  update(n, alt, ahead = []) {
    this.tick++; this.shown = 0; for (let i = 0; i < (this.done.length > 60 ? 3 : 1) && this.done.length; i++) this.finish(this.done.shift());
    for (const d of this.nodes.values()) if (d.mesh) { d.mesh.visible = false; if (d.tree) d.tree.visible = false; }
    this.walk(this.cam(n, alt), 0, true); if (this.tick % 14 === 1) ahead.forEach(([m, a], i) => this.walk(this.cam(m, a), i + 1, false));
    this.wantHeight(n); this.pump(); if (this.tick % 90 === 0) this.sweep();
  }
  request(n, alt, pr = 0) { this.tick++; this.walk(this.cam(n, alt), pr, false); this.wantHeight(n); this.pump(); }
  settle(k = 3) { for (let i = 0; i < k && this.done.length; i++) this.finish(this.done.shift()); return !this.queue.size && !this.done.length && !this.busy; }
  pump() {
    while (this.busy < 12 && this.queue.size) {
      let b = null; for (const [k, q] of this.queue) { if (this.tick - q.t > 150) { this.queue.delete(k); continue; } if (!b || q.pr < b.pr) b = q; } if (!b) break; this.queue.delete(b.n.k); const n = b.n; n.loading = true; this.busy++; const ze = Math.min(n.z, NZ), f = 2 ** (n.z - ze);
      Promise.all([this.photo(n.z, n.x, n.y), this.loadElev(ze, Math.floor(n.x / f), Math.floor(n.y / f))]).then(([img, h]) => this.done.push([n, img, h, f])).catch(() => { n.loading = false; n.miss = (n.miss || 0) + 1; if (n.miss > 1) n.dead = true; }).finally(() => { this.busy--; this.pump(); });
    }
  }
  sweep() {
    let L = [...this.nodes.values()].filter(n => n.mesh && n.z > 4 && this.tick - n.used > 60); const have = [...this.nodes.values()].filter(n => n.mesh).length, drop = have - this.maxTiles;
    if (drop > 0) { L.sort((a, b) => a.used - b.used); L.slice(0, drop + 40).forEach(n => { this.free(n); this.nodes.delete(n.k); }); }
    for (const [k, n] of this.nodes) if (!n.mesh && !n.loading && !n.dead && this.tick - n.used > 2000) this.nodes.delete(k);
    if (this.elev.size > 260) for (const [k, p] of this.elev) { if (this.elev.size < 200) break; if (this.tick - p.t > 1500 && !p.keep) this.elev.delete(k); }
  }
  free(n) { if (n.mesh) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); n.mesh.material.uniforms.map.value.dispose(); n.mesh.material.dispose(); } if (n.tree) { this.group.remove(n.tree); n.tree.geometry.dispose(); } n.mesh = n.tree = null; }

  finish([n, img, H, f]) {
    n.loading = false; if (n.mesh) return; const N = n.z >= 14 ? 32 : n.z < 5 ? 40 : 34, W = N + 3, pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), uv = new Float32Array(W * W * 2), raw = new Float32Array(W * W), geo = new Float32Array(W * W * 2), nz = new Float32Array(W * W * 2), idx = [];
    const ou = (n.x % f) / f, ov = (n.y % f) / f, m = 2 ** n.z, S = (u, v) => Earth.sample(H, ou + u / f, ov + v / f), e = Math.max(1 / N, f / 256), C = 2 * PI * R, per = 8192, bx = (n.x / m * C) % per, by = (n.y / m * C) % per; let sum = 0;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const u = Math.min(1, Math.max(0, (i - 1) / N)), v = Math.min(1, Math.max(0, (j - 1) / N)), sk = i === 0 || j === 0 || i === W - 1 || j === W - 1, k = j * W + i, h = S(u, v), X = (n.x + u) / m, Y = (n.y + v) / m, d = Earth.unfrac(X, Y), y = h > 0 ? h : 0; sum += y;
      const p = V.add(V.mul(d, R + y - (sk ? n.size * (n.z < 7 ? .05 : .03) : 0)), n.P, -1); pos.set(p, k * 3); raw[k] = h;
      const la = Math.atan(Math.sinh(PI * (1 - 2 * Y))), st = 2 * e / m * C * Math.cos(la), de = (Math.max(0, S(Math.min(1, u + e), v)) - Math.max(0, S(Math.max(0, u - e), v))) / st, dn = -(Math.max(0, S(u, Math.min(1, v + e))) - Math.max(0, S(u, Math.max(0, v - e)))) / st, ex = n.z < 9 ? 2.2 : 1;
      nor.set(V.norm(V.add(V.add(d, eastOf(d), -de * ex), northOf(d), -dn * ex)), k * 3); uv[k * 2] = u; uv[k * 2 + 1] = v; geo[k * 2] = X; geo[k * 2 + 1] = .5 - la / PI; nz[k * 2] = bx + u / m * C; nz[k * 2 + 1] = by + v / m * C;
      if (i && j) idx.push(k - W - 1, k - 1, k, k - W - 1, k, k - W);
    }
    n.h = sum / (W * W); const g = new THREE.BufferGeometry(), A = (k, a, s) => g.setAttribute(k, new THREE.BufferAttribute(a, s)); A('position', pos, 3); A('normal', nor, 3); A('uv', uv, 2); A('aRaw', raw, 1); A('aG', geo, 2); A('aN', nz, 2); g.setIndex(idx); g.computeBoundingSphere();
    n.mesh = new THREE.Mesh(g, mat(GROUND_V, GROUND_F, { ...this.u, map: { value: bmpTexture(img) }, uGain: { value: new THREE.Vector3(...(img.us ? [1.16, 1.04, .9] : [1.32, 1.24, 1.2])).multiplyScalar(img.us ? 1.45 : 1.5) } })); n.mesh.matrixAutoUpdate = n.mesh.matrixWorldAutoUpdate = false; n.mesh.visible = false; n.rev = -1; this.group.add(n.mesh);
    if (n.z === 16 && this.trees) this.plant(n, img, S);
  }
  // forest: wherever the photo shows dark green, stand real trees in the photo's own colour
  plant(n, img, S) {
    const M = 48, d = pixels(img, M, M), P = [], C = [], us = img.us, m = 2 ** 16; let r = (n.x * 73856093 ^ n.y * 19349663) >>> 0; const rnd = () => (r = (r * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < this.trees * 3; i++) {
      const u = rnd(), v = rnd(), k = ((v * M | 0) * M + (u * M | 0)) * 4, q = us ? 1 : 1.25, Rr = d[k] * q, g = d[k + 1] * q, b = d[k + 2] * q, h = S(u, v); if (g < Rr * 1.12 || g < b * .9 || Rr + g + b > 300 || h < 2) continue;
      const D = Earth.unfrac((n.x + u) / m, (n.y + v) / m); if (this.land) { const a = V.add(D, this.land.n, -1), x = V.dot(a, this.land.x) * R, z = -V.dot(a, this.land.f) * R; if (Math.hypot(x, z) < 42 || (x > -28 && x < 170 && z > -190 && z < 70)) continue; if (h < 28.6 && Math.hypot(x, z) < 6e4) continue; }
      const p = V.add(V.mul(D, R + h - 1), n.P, -1); P.push(V.dot(p, n.e), V.dot(p, n.c), -V.dot(p, n.o), 15 + 20 * rnd() * (.6 + .4 * rnd())); C.push(Rr / 255, g / 255, b / 255);
    }
    if (!P.length) return; const ig = new THREE.InstancedBufferGeometry(); for (const k in this.cone.attributes) ig.setAttribute(k, this.cone.attributes[k]); ig.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); ig.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(C), 3)); ig.instanceCount = P.length / 4; ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, n.h, 0), n.size);
    n.tree = new THREE.Mesh(ig, this.treeMat ||= mat(TREE_V, TREE_F, this.u, { side: THREE.DoubleSide })); n.tree.matrixAutoUpdate = n.tree.matrixWorldAutoUpdate = false; n.tree.visible = false; this.group.add(n.tree);
  }
}
function conifer() { const c = (r, h, y, s) => [new THREE.ConeGeometry(r, h, s, 1, true).translate(0, y, 0), y]; return merge([c(.19, .5, .33, 7), c(.145, .42, .56, 6), c(.09, .36, .82, 5)]); }

export const RIPPLE = `vec2 ripple(vec2 p,float l){ vec2 a=rot(.7)*p,b=rot(-1.1)*p; float n=smoothstep(900.,60.,l),m=smoothstep(5000.,500.,l); return (texture2D(tN,p*.0129+uTime*.0035).rg-.5)*.7*m+(texture2D(tN,a*.0471-uTime*.007).gr-.5)*n+(texture2D(tN,b*.0031+uTime*.0009).rg-.5)*.9+(texture2D(tN,a*.00047-uTime*.0002).gr-.5)*.6; }`;
export const GRADE = `vec3 photo(vec3 a){ a*=vec3(1.16,1.04,.9)*1.45; float l=dot(a,vec3(.3,.55,.15)); return max(mix(vec3(l),a,1.06)-.01,0.); }
  vec3 sunlit(vec3 a,vec3 N){ return a*(uSunC*(.3+.85*max(dot(N,uSun),0.))+uTop*.27+uHor*.2); }`;
const GROUND_V = `attribute float aRaw; attribute vec2 aG,aN; uniform vec4 uSite; uniform float uSiteOn,uLow,uS; varying vec3 vW,vN,vU3; varying vec2 vU,vG,vM; varying float vR;
  void main(){ vec3 up=normalize(vec3(0.,6371000.*uS,0.)+(modelMatrix*vec4(position,1.)).xyz); vec4 w=modelMatrix*vec4(position,1.); w.y-=uSiteOn*8.*(1.-smoothstep(150.,205.,length(w.xz-uSite.xy))); w.xyz+=up*uLow*(aRaw>0.?0.:aRaw>-6.?.25:-min(600.,-aRaw*30.)); vW=w.xyz; vN=mat3(modelMatrix)*normal; vU3=up; vU=uv; vR=aRaw; vG=aG; vM=aN; gl_Position=projectionMatrix*viewMatrix*w; }`;
const GROUND_F = `uniform sampler2D map,tNight; uniform vec3 uGain; uniform float uRiver,uS,uSpace,uNight; varying vec3 vW,vN,vU3; varying vec2 vU,vG,vM; varying float vR; ${GRADE} ${RIPPLE}
  vec3 tone(vec3 a){ a*=uGain; float l=dot(a,vec3(.3,.55,.15)); a*=1.-.45*smoothstep(.28,.8,l); a=mix(a,vec3(dot(a,vec3(.33))),.3*smoothstep(.3,.7,l)); l=dot(a,vec3(.3,.55,.15)); return max(mix(vec3(l),a,1.06)-.01,0.); }
  void main(){ vec3 t=texture2D(map,vU).rgb,a=t,N=normalize(vN),U=normalize(vU3),V=vW-cameraPosition; float l=length(V); V/=l; float L=l/uS; // L: metres
    float n=texture2D(tN,vM*(90./8192.)).b,m=texture2D(tN,vM*(737./8192.)).b,near=1.-smoothstep(300.,2600.,L); a*=mix(1.,(.62+.76*n)*(.72+.56*m),near*.75); N=normalize(N+vec3(n-.5,0.,m-.5)*.5*near); vec3 c=sunlit(tone(a),N);
    float day=smoothstep(-.1,.22,dot(U,uSun)); c=mix(c,tone(a)*(day*(.35+.85*max(dot(N,uSun),0.))*1.15+vec3(.045,.066,.11)*(1.-day)),uSpace);
    float lum=dot(t,vec3(.33)),h=(vR>0.?vR:0.); float w=max(1.-smoothstep(uRiver+.5,uRiver+3.,h),(1.-smoothstep(-9.,-1.5,vR))*smoothstep(.0,.03,t.b-t.r+.02)*smoothstep(.5,.3,lum));
    if(w>0.){ float far=1./(1.+L*.0009); vec2 r=ripple(vW.xz/uS,L)*1.5; vec3 M=normalize(U+vec3(r.x*.32*far,0.,r.y*.32*far)),Rr=reflect(V,M); Rr=mix(Rr,Rr+U*2.*max(0.,-dot(Rr,U)),1.); float f=.04+.96*pow(1.-max(dot(-V,M),0.),4.5); vec3 q=mix(vec3(.03,.085,.09),vec3(.045,.12,.12),texture2D(tN,vM*(5./8192.)).r); vec3 o=mix(q*(uSunC*.7+uHor*.4),sky(Rr),f*.9)+uSunC*pow(max(dot(Rr,uSun),0.),110.)*.75;
      vec3 sp=mix(vec3(.008,.03,.08),vec3(.01,.06,.12),smoothstep(-4000.,-100.,vR))*(day*2.+vec3(.55,.32,.3)*(1.-day))+uSunC*day*pow(max(dot(reflect(V,U),uSun),0.),26.)*.5; c=mix(c,mix(o,sp,uSpace),w); }
    vec3 li=texture2D(tNight,vG).rgb; float lg=max(0.,li.r*1.25-li.b*.9); c+=vec3(1.,.72,.38)*pow(lg,1.25)*2.6*(1.-smoothstep(-.12,.06,dot(U,uSun)))*uNight*(.5+m)*mix(.12,1.,uSpace);
    float mu=max(dot(-V,U),0.); vec3 lo=fogged(c,vW); c=mix(lo,mix(c,vec3(.34,.58,.95)*day,.05+.8*pow(1.-mu,3.4)),uSpace);
    gl_FragColor=vec4(grade(c),1.); }`;
const TREE_V = `attribute vec4 aP; attribute vec3 aC; attribute float aK; uniform float uTreeR; varying vec3 vW,vN,vC; varying float vH,vS;
  void main(){ vec3 c=(modelMatrix*vec4(aP.xyz,1.)).xyz; float d=length(c-uCam); float s=aP.w*smoothstep(uTreeR,uTreeR*.72,d); float a=fract(aP.x*.137)*6.28; vec3 p=position,n=normal; p.xz=rot(a)*p.xz; n.xz=rot(a)*n.xz; p.x+=sin(uTime*.7+aP.x)*.004*p.y; vH=position.y; vS=fract(aP.z*.71); vC=aC; vN=n; vW=c+p*s*vec3(1.15,1.,1.15); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const TREE_F = `varying vec3 vW,vN,vC; varying float vH,vS; ${GRADE}
  void main(){ float n=texture2D(tN,vec2(vW.x+vW.z,vW.y*1.7)*.045).b; vec3 N=normalize(vN+vec3(0.,.35,0.)+(n-.5)*1.1); vec3 a=photo(vC*(.55+.95*vH)*(.45+1.1*n)*(.85+.4*vS)); vec3 V=normalize(vW-cameraPosition); vec3 c=sunlit(a,N)+a*uSunC*pow(max(dot(V,uSun),0.),4.)*.5; gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`;
