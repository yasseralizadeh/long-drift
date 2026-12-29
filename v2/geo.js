// Real terrain, streamed while you fly.
// Shape: AWS Terrain Tiles (Mapzen/USGS elevation). Photos: USGS The National Map aerial imagery, public domain.
// Nothing here is tied to one place: a Geo is any latitude, longitude and heading.
import { THREE, G, mat, scatter, merge } from './kit.js?v=1798510798';

const EARTH = 40075016.68557849;
const IMG = (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`;
const ELEV = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
export const merc = (lat, lon) => { const r = lat * Math.PI / 180; return [(lon + 180) / 360, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2]; };

export async function bitmap(url, opts) {
  for (let i = 0; ; i++) try { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return await createImageBitmap(await r.blob(), opts); }
  catch (e) { if (i >= 2) throw e; await new Promise(r => setTimeout(r, 600 * (i + 1))); }
}
export function bmpTexture(b, aniso = 8) {
  const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
const pad = document.createElement('canvas'); pad.width = pad.height = 256; const px = pad.getContext('2d', { willReadFrequently: true });
export function pixels(b, w, h) { if (pad.width < w || pad.height < h) { pad.width = w; pad.height = h; } px.clearRect(0, 0, w, h); px.drawImage(b, 0, 0, w, h); return px.getImageData(0, 0, w, h).data; }

export class Geo {
  constructor(lat, lon, heading, o = {}) {
    [this.X0, this.Y0] = merc(lat, lon); this.c = EARTH * Math.cos(lat * Math.PI / 180); const h = heading * Math.PI / 180; this.ch = Math.cos(h); this.sh = Math.sin(h);
    Object.assign(this, { zmin: 11, zmax: 16, range: 32000, split: 2.1, treeR: 1100, trees: 700, river: -1e5, sea: 0 }, o);
    this.group = new THREE.Group(); this.nodes = new Map(); this.elev = new Map(); this.queue = new Map(); this.busy = 0; this.done = []; this.fails = 0;
    this.u = { uRiver: { value: this.river }, uSea: { value: this.sea }, uSite: { value: new THREE.Vector4(0, 0, 0, 0) }, tSite: { value: null }, uRot2: { value: new THREE.Vector2(this.ch, this.sh) }, tGrass: { value: null }, uSiteOn: { value: 0 }, uTreeR: { value: this.treeR } };
    this.tick = 0; this.cone = conifer();
  }
  // world fraction (0..1 web mercator) <-> local metres; -Z is the heading
  local(X, Y) { const e = (X - this.X0) * this.c, n = (this.Y0 - Y) * this.c; return [e * this.ch - n * this.sh, -(e * this.sh + n * this.ch)]; }
  at(lat, lon) { return this.local(...merc(lat, lon)); }
  frac(x, z) { const e = x * this.ch - z * this.sh, n = -x * this.sh - z * this.ch; return [this.X0 + e / this.c, this.Y0 - n / this.c]; }

  loadElev(z, x, y) {
    const k = `${z}/${x}/${y}`; let p = this.elev.get(k);
    if (!p) {
      p = bitmap(ELEV(z, x, y), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).then(b => { const d = pixels(b, 256, 256), h = new Float32Array(65536); for (let i = 0; i < 65536; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768; b.close?.(); return h; });
      this.elev.set(k, p); p.then(h => p.h = h).catch(() => this.elev.delete(k));
    } return p;
  }
  static sample(h, u, v) { u = Math.max(0, Math.min(254.999, u * 256 - .5)); v = Math.max(0, Math.min(254.999, v * 256 - .5)); const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * 256 + i; return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + 256] * (1 - a) + h[k + 257] * a) * b; }
  // height at a local point, from elevation that is already loaded (level 14)
  height(x, z) { const [X, Y] = this.frac(x, z), n = 16384, tx = Math.floor(X * n), ty = Math.floor(Y * n), h = this.elev.get(`14/${tx}/${ty}`)?.h; return h ? Geo.sample(h, X * n - tx, Y * n - ty) : null; }
  async loadHeights(x, z, r) { const [Xa, Ya] = this.frac(x, z), n = 16384, d = r / this.c * n, L = []; for (let i = Math.floor(Xa * n - d); i <= Math.floor(Xa * n + d); i++) for (let j = Math.floor(Ya * n - d); j <= Math.floor(Ya * n + d); j++) L.push(this.loadElev(14, i, j)); await Promise.all(L); }

  node(z, x, y) {
    const k = `${z}/${x}/${y}`; let n = this.nodes.get(k);
    if (!n) { const s = 2 ** -z, [cx, cz] = this.local((x + .5) * s, (y + .5) * s); n = { k, z, x, y, size: this.c * s, cx, cz, h: 0, mesh: null, used: 0 }; this.nodes.set(k, n); }
    return n;
  }
  dist(n, p) { const [ex, ez] = [p.x - n.cx, p.z - n.cz], a = Math.abs(ex * this.ch - ez * this.sh), b = Math.abs(ex * this.sh + ez * this.ch), h = n.size / 2; return Math.hypot(Math.max(0, a - h), Math.max(0, b - h), Math.max(0, p.y - n.h) * .9); }
  want(n, pr) { if (n.mesh || n.loading || n.dead) return; const o = this.queue.get(n.k); if (!o || pr < o.pr) this.queue.set(n.k, { n, pr }); }
  // walk the tree; draw=true shows what is ready, draw=false only asks for what will be needed
  visit(n, p, pr, draw) {
    n.used = this.tick; const d = this.dist(n, p);
    if (n.z < this.zmax && d < n.size * this.split) {
      const kids = [0, 1, 2, 3].map(i => this.node(n.z + 1, n.x * 2 + (i & 1), n.y * 2 + (i >> 1))); let ok = true;
      for (const c of kids) { c.used = this.tick; if (!c.mesh && !c.dead) { ok = false; this.want(c, pr + d / 1e5 + (c.z - this.zmin) * .01); } }
      if (ok || !draw) { for (const c of kids) this.visit(c, p, pr, draw); return; }
    }
    if (!n.mesh) { this.want(n, pr); return; }
    if (draw) { n.mesh.visible = true; if (n.tree) n.tree.visible = d < this.treeR; }
  }
  roots(p) { const n = 2 ** this.zmin, [X, Y] = this.frac(p.x, p.z), r = this.range / this.c * n, L = []; for (let i = Math.floor(X * n - r); i <= Math.floor(X * n + r); i++) for (let j = Math.floor(Y * n - r); j <= Math.floor(Y * n + r); j++) L.push(this.node(this.zmin, i, j)); return L; }
  update(p, ahead = []) {
    this.tick++; if (this.done.length) this.finish(this.done.shift());
    for (const n of this.nodes.values()) if (n.mesh) { n.mesh.visible = false; if (n.tree) n.tree.visible = false; }
    for (const r of this.roots(p)) this.visit(r, p, 0, true);
    if (this.tick % 12 === 1) ahead.forEach((q, i) => { for (const r of this.roots(q)) this.visit(r, q, i + 1, false); });
    this.pump(); if (this.tick % 200 === 0) this.sweep();
  }
  request(p, pr) { this.tick++; for (const r of this.roots(p)) { this.want(r, pr); this.visit(r, p, pr + .001, false); } this.pump(); }
  ready(p) { for (let i = 0; i < 2 && this.done.length; i++) this.finish(this.done.shift()); const L = this.roots(p); let ok = 0; for (const r of L) if (r.mesh || r.dead) ok++; return ok / L.length; }
  pump() {
    while (this.busy < 10 && this.queue.size) {
      let b = null; for (const q of this.queue.values()) if (!b || q.pr < b.pr) b = q; this.queue.delete(b.n.k); const n = b.n; n.loading = true; this.busy++;
      const ze = Math.min(n.z, 14), f = 2 ** (n.z - ze);
      Promise.all([bitmap(IMG(n.z, n.x, n.y)), this.loadElev(ze, Math.floor(n.x / f), Math.floor(n.y / f))]).then(([img, h]) => { this.done.push([n, img, h, f]); }).catch(() => { n.loading = false; n.dead = true; this.fails++; }).finally(() => { this.busy--; this.pump(); });
    }
  }
  sweep() { for (const [k, n] of this.nodes) if (this.tick - n.used > 900 && n.z > this.zmin) { this.free(n); this.nodes.delete(k); } }
  free(n) { if (n.mesh) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); n.mesh.material.uniforms.map.value.dispose(); n.mesh.material.dispose(); } if (n.tree) { this.group.remove(n.tree); n.tree.geometry.dispose(); } n.mesh = n.tree = null; }

  finish([n, img, H, f]) {
    n.loading = false; const N = n.z >= 14 ? 32 : 40, W = N + 3, pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), uv = new Float32Array(W * W * 2), raw = new Float32Array(W * W), idx = [];
    const ou = (n.x % f) / f, ov = (n.y % f) / f, s = 2 ** -n.z, S = (u, v) => Geo.sample(H, ou + u / f, ov + v / f), e = Math.max(1 / N, f / 256), step = e * n.size; let sum = 0, land = !this.sea;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const u = Math.min(1, Math.max(0, (i - 1) / N)), v = Math.min(1, Math.max(0, (j - 1) / N)), skirt = i === 0 || j === 0 || i === W - 1 || j === W - 1, k = j * W + i, h = S(u, v), [x, z] = this.local((n.x + u) * s, (n.y + v) * s);
      let y = h; if (this.sea) { y = h > 0 ? h : h > -6 ? .25 : Math.max(-600, h * 30); if (h > 1.5) land = true; } sum += y;
      pos[k * 3] = x - n.cx; pos[k * 3 + 1] = y - (skirt ? n.size * .03 : 0); pos[k * 3 + 2] = z - n.cz; raw[k] = h;
      const de = (S(Math.min(1, u + e), v) - S(Math.max(0, u - e), v)) / (2 * step), dn = -(S(u, Math.min(1, v + e)) - S(u, Math.max(0, v - e))) / (2 * step), nx = -(de * this.ch - dn * this.sh), nz = de * this.sh + dn * this.ch, m = Math.hypot(nx, 1, nz);
      nor.set([nx / m, 1 / m, nz / m], k * 3); uv[k * 2] = u; uv[k * 2 + 1] = v;
      if (i && j) idx.push(k - W - 1, k - 1, k, k - W - 1, k, k - W);
    }
    if (!land) { n.dead = true; img.close?.(); return; }
    n.h = sum / (W * W); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aRaw', new THREE.BufferAttribute(raw, 1)); g.setIndex(idx); g.computeBoundingSphere();
    n.mesh = new THREE.Mesh(g, mat(GROUND_V, GROUND_F, { ...this.u, map: { value: bmpTexture(img) } })); n.mesh.position.set(n.cx, 0, n.cz); n.mesh.updateMatrixWorld(); n.mesh.visible = false; this.group.add(n.mesh);
    if (n.z === 16 && this.trees) this.plant(n, img, S);
  }
  // forest: wherever the photo shows dark green, stand real trees in the photo's own colour
  plant(n, img, S) {
    const M = 48, d = pixels(img, M, M), P = [], C = []; const tries = this.trees * 3; let r = (n.x * 73856093 ^ n.y * 19349663) >>> 0; const rnd = () => (r = (r * 1664525 + 1013904223) >>> 0) / 4294967296;
    const site = this.u.uSite.value, s = 2 ** -n.z;
    for (let i = 0; i < tries && P.length < this.trees * 4; i++) {
      const u = rnd(), v = rnd(), k = ((v * M | 0) * M + (u * M | 0)) * 4, R = d[k], g = d[k + 1], b = d[k + 2], h = S(u, v);
      if (g < R * 1.12 || R + g + b > 300 || h < this.river + 4 || (this.sea && h < 6)) continue;
      const [x, z] = this.local((n.x + u) * s, (n.y + v) * s); if (site.z && Math.hypot(x - this.land[0], z - this.land[1]) < 42 || (site.z && x > -28 && x < 170 && z > -190 && z < 70)) continue;
      P.push(x - n.cx, h - 1, z - n.cz, 15 + 20 * rnd() * (.6 + .4 * rnd())); C.push(R / 255, g / 255, b / 255);
    }
    if (!P.length) return; const ig = new THREE.InstancedBufferGeometry(); for (const k in this.cone.attributes) ig.setAttribute(k, this.cone.attributes[k]);
    ig.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); ig.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(C), 3)); ig.instanceCount = P.length / 4; ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, n.h, 0), n.size);
    n.tree = new THREE.Mesh(ig, this.treeMat ||= mat(TREE_V, TREE_F, this.u, { side: THREE.DoubleSide })); n.tree.position.copy(n.mesh.position); n.tree.updateMatrixWorld(); n.tree.visible = false; this.group.add(n.tree);
  }
}
function conifer() { const c = (r, h, y, s) => [new THREE.ConeGeometry(r, h, s, 1, true).translate(0, y, 0), y]; return merge([c(.19, .5, .33, 7), c(.145, .42, .56, 6), c(.09, .36, .82, 5)]); }

export const RIPPLE = `vec2 ripple(vec2 p,float l){ vec2 a=rot(.7)*p,b=rot(-1.1)*p; float n=smoothstep(900.,60.,l),m=smoothstep(5000.,500.,l); return (texture2D(tN,p*.0129+uTime*.0035).rg-.5)*.7*m+(texture2D(tN,a*.0471-uTime*.007).gr-.5)*n+(texture2D(tN,b*.0031+uTime*.0009).rg-.5)*.9+(texture2D(tN,a*.00047-uTime*.0002).gr-.5)*.6; }`;
const GRADE = `vec3 photo(vec3 a){ a*=vec3(1.16,1.04,.9)*1.45; float l=dot(a,vec3(.3,.55,.15)); return max(mix(vec3(l),a,1.06)-.01,0.); }
  vec3 sunlit(vec3 a,vec3 N){ return a*(uSunC*(.3+.85*max(dot(N,uSun),0.))+uTop*.27+uHor*.2); }`;
const GROUND_V = `attribute float aRaw; uniform vec4 uSite; uniform float uSiteOn; varying vec3 vW,vN; varying vec2 vU; varying float vR;
  void main(){ vec4 w=modelMatrix*vec4(position,1.); w.y-=uSiteOn*8.*(1.-smoothstep(150.,205.,length(w.xz-uSite.xy))); vW=w.xyz; vN=normal; vU=uv; vR=aRaw; gl_Position=projectionMatrix*viewMatrix*w; }`;
const GROUND_F = `uniform sampler2D map,tGrass; uniform float uRiver,uSea; varying vec3 vW,vN; varying vec2 vU; varying float vR; ${GRADE} ${RIPPLE}
  void main(){ vec3 a=texture2D(map,vU).rgb,N=normalize(vN),V=vW-cameraPosition; float l=length(V); V/=l;
    float n=texture2D(tN,vW.xz*.011).b,m=texture2D(tN,vW.xz*.09).b; float near=1.-smoothstep(300.,2600.,l); a*=mix(1.,(.62+.76*n)*(.72+.56*m),near*.75); N=normalize(N+vec3(n-.5,0.,m-.5)*.5*near); vec3 c=sunlit(photo(a),N);
    float w=1.-smoothstep(uRiver+.5,uRiver+3.,vW.y); if(uSea>.5) w=1.-smoothstep(-9.,-3.,vR);
    if(w>0.){ float far=1./(1.+l*.0009); vec2 r=ripple(vW.xz,l)*1.5; vec3 M=normalize(vec3(r.x*.32*far,1.,r.y*.32*far)),R=reflect(V,M); R.y=abs(R.y); float f=.04+.96*pow(1.-max(dot(-V,M),0.),4.5);
      vec3 q2=mix(vec3(.03,.085,.09),vec3(.045,.12,.12),texture2D(tN,vW.xz*.0006).r); c=mix(c,mix(q2*(uSunC*.7+uHor*.4),sky(R),f*.9)+uSunC*pow(max(dot(R,uSun),0.),110.)*.75,w); }
    gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`;
const TREE_V = `attribute vec4 aP; attribute vec3 aC; attribute float aK; uniform float uTreeR; varying vec3 vW,vN,vC; varying float vH,vS;
  void main(){ vec3 c=(modelMatrix*vec4(aP.xyz,1.)).xyz; float d=length(c-uCam); float s=aP.w*smoothstep(uTreeR,uTreeR*.72,d); float a=fract(aP.x*.137)*6.28; vec3 p=position,n=normal; p.xz=rot(a)*p.xz; n.xz=rot(a)*n.xz; p.x+=sin(uTime*.7+c.x)*.004*p.y; vH=position.y; vS=fract(aP.z*.71); vC=aC; vN=n; vW=c+p*s*vec3(1.15,1.,1.15); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const TREE_F = `varying vec3 vW,vN,vC; varying float vH,vS; ${GRADE}
  void main(){ float n=texture2D(tN,vec2(vW.x+vW.z,vW.y*1.7)*.045).b; vec3 N=normalize(vN+vec3(0.,.35,0.)+(n-.5)*1.1); vec3 a=photo(vC*(.55+.95*vH)*(.45+1.1*n)*(.85+.4*vS)); vec3 V=normalize(vW-cameraPosition); vec3 c=sunlit(a,N)+a*uSunC*pow(max(dot(V,uSun),0.),4.)*.5; gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`;
export { GRADE };
