// Shared tools: noise, terrain, shader code, small geometry builders.
import * as THREE from './three.module.min.js';
THREE.ColorManagement.enabled = false; // shaders below work directly in display colour

export const lerp = (a, b, k) => a + (b - a) * k;
export const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

// ---- repeatable noise
let s = 7; export const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const P = new Uint8Array(256).map((_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
const q5 = t => t * t * t * (t * (t * 6 - 15) + 10);
export function noise2(x, y, per, seed) { // tiles every `per` cells
  const x0 = Math.floor(x), y0 = Math.floor(y), u = q5(x - x0), v = q5(y - y0);
  const a = ((x0 % per) + per) % per, b = (a + 1) % per, c = ((y0 % per) + per) % per, d = (c + 1) % per;
  const h = (i, j) => P[(P[(i + seed * 37) & 255] + j + seed) & 255] / 255;
  return lerp(lerp(h(a, c), h(b, c), u), lerp(h(a, d), h(b, d), u), v);
}
export function fbm2(u, v, f, oct, seed) { let r = 0, a = .5, n = 0; for (let i = 0; i < oct; i++) { r += a * noise2(u * f, v * f, f, seed + i); n += a; a *= .5; f *= 2; } return r / n; }
export function ridge2(u, v, f, oct, seed) { let r = 0, a = .5, n = 0, w = 1; for (let i = 0; i < oct; i++) { let k = 1 - Math.abs(2 * noise2(u * f, v * f, f, seed + i) - 1); k *= k; r += a * k * w; w = Math.min(1, k * 1.6); n += a; a *= .5; f *= 2; } return r / n; }
export function fbm3(x, y, z, oct, seed) {
  let r = 0, a = .5, n = 0;
  for (let i = 0; i < oct; i++) {
    { const X = .8 * y + .6 * z, Y = -.8 * x + .36 * y - .48 * z, Z = -.6 * x - .48 * y + .64 * z; x = X + 60; y = Y + 60; z = Z + 60; } // turn each octave so no grid shows
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = q5(x - X), v = q5(y - Y), w = q5(z - Z), sd = seed + i * 11;
    const h = (i, j, k) => P[(P[(P[(X + i + sd) & 255] + Y + j) & 255] + Z + k) & 255] / 255;
    r += a * lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
    n += a; a *= .5; x *= 2.03; y *= 2.03; z *= 2.03;
  } return r / n;
}

// ---- textures
function tex(data, w, h, type = THREE.UnsignedByteType, mip = true) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, type); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mip; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export function noiseTexture() {
  const N = 256, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, i = (y * N + x) * 4; d[i] = fbm2(u, v, 4, 6, 1) * 255; d[i + 1] = fbm2(u, v, 4, 6, 31) * 255; d[i + 2] = fbm2(u, v, 32, 3, 61) * 255; d[i + 3] = ridge2(u, v, 6, 4, 90) * 255; }
  return tex(d, N, N);
}
export function sphereTexture(W, H, fn) { // fn(x,y,z) on the unit sphere returns four values 0..1
  const d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) { const th = (y + .5) / H * Math.PI, sy = -Math.cos(th), r = Math.sin(th); for (let x = 0; x < W; x++) { const ph = (x + .5) / W * Math.PI * 2, o = fn(r * Math.cos(ph), sy, r * Math.sin(ph)), i = (y * W + x) * 4; for (let k = 0; k < 4; k++) d[i + k] = Math.max(0, Math.min(255, o[k] * 255)); } }
  return tex(d, W, H, THREE.UnsignedByteType, false);
}

// ---- shared uniforms and shader code
export const G = {
  uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, .3, -1).normalize() },
  uSunC: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uBot: { value: new THREE.Color() },
  uFog: { value: .003 }, uStars: { value: 0 }, uCloud: { value: 0 }, tN: { value: null }
};
export const COMMON = `
precision highp float;
uniform float uTime,uFog,uStars,uCloud; uniform vec3 uCam,uSun,uSunC,uTop,uHor,uBot; uniform sampler2D tN;
vec3 sky(vec3 d){
  vec3 c=d.y>0.?mix(uHor,uTop,1.-exp(-d.y*3.2)):mix(uHor,uBot,1.-exp(d.y*3.2));
  float s=max(dot(d,uSun),0.); return c+uSunC*(pow(s,5.)*.22+pow(s,48.)*.4);
}
vec3 fogged(vec3 c,vec3 wp){ vec3 d=wp-cameraPosition; float l=length(d); return mix(c,sky(d/l),1.-exp(-pow(l*uFog,1.5))); }
vec3 grade(vec3 c){ c=c/(1.+max(max(c.r,max(c.g,c.b))-1.,0.)); return mix(c,c*c*(3.-2.*c),.3); }
vec2 wrap2(vec2 q,float W){ return mod(q-uCam.xz+W*.5,W)-W*.5+uCam.xz; }
vec3 wrap3(vec3 q,float W){ return mod(q-uCam+W*.5,W)-W*.5+uCam; }
vec3 lit(vec3 a,vec3 N){ float d=dot(N,uSun); return a*(uSunC*max(d*.82+.18,0.)*1.3+mix(uBot,uTop,.5+.5*N.y)*.5+uHor*.28); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
`;
export function mat(vert, frag, uniforms = {}, opts = {}) {
  return new THREE.ShaderMaterial({ uniforms: { ...G, ...uniforms }, vertexShader: COMMON + vert, fragmentShader: COMMON + frag, ...opts });
}
export const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
export const ALPHA = { transparent: true, depthWrite: false };

// ---- terrain: one repeating height map, drawn as nested grids that follow you
export const CAP = { float: false }; // set by the page when the device can filter float textures
export class Terrain {
  constructor(size, amp, N, fn, base = 0) {
    this.size = size; this.amp = amp; this.N = N; const h = this.h = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = fn((i + .5) / N, (j + .5) / N);
    const d = CAP.float ? new Float32Array(N * N * 4) : new Uint16Array(N * N * 4), F = CAP.float ? v => v : THREE.DataUtils.toHalfFloat, st = size / N, w = i => (i + N) % N;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const c = h[j * N + i], l = h[j * N + w(i - 1)], r = h[j * N + w(i + 1)], b = h[w(j - 1) * N + i], f = h[w(j + 1) * N + i], k = (j * N + i) * 4;
      const nx = (l - r) / (2 * st), nz = (b - f) / (2 * st), m = Math.hypot(nx, 1, nz);
      d[k] = F((c - base) / amp); d[k + 1] = F(nx / m); d[k + 2] = F(nz / m); d[k + 3] = F(Math.max(-1, Math.min(1, (l + r + b + f - 4 * c) / st)));
    }
    this.u = { tH: { value: tex(d, N, N, CAP.float ? THREE.FloatType : THREE.HalfFloatType, false) }, uBase: { value: base / amp }, uT: { value: size }, uAmp: { value: amp }, uO: { value: new THREE.Vector2() } };
  }
  y(x, z) { x -= this.u.uO.value.x; z -= this.u.uO.value.y;
    const N = this.N, u = x / this.size * N - .5, v = z / this.size * N - .5, i = Math.floor(u), j = Math.floor(v), w = i => ((i % N) + N) % N, g = (a, b) => this.h[w(b) * N + w(a)];
    return lerp(lerp(g(i, j), g(i + 1, j), u - i), lerp(g(i, j + 1), g(i + 1, j + 1), u - i), v - j);
  }
  mesh(step, colour, cells = 112, levels = 3, extra = {}, decl = '') { // colour: GLSL body that sets c from vW,N,hN(height 0..1),cv
    const g = new THREE.PlaneGeometry(cells, cells, cells, cells).rotateX(-Math.PI / 2), group = new THREE.Group();
    for (let l = 0; l < levels; l++) {
      const st = step * 3 ** l;
      const m = new THREE.Mesh(g, mat(`${TERR} uniform float uS,uIn; varying vec3 vW;
        void main(){ vec2 o=floor(uCam.xz/(uS*2.)+.5)*uS*2.; vec2 p=position.xz*uS+o; float h=terr(p).r*uAmp;
          float m=max(abs(p.x-uCam.x),abs(p.y-uCam.z)); if(uIn>0.) h-=(1.-smoothstep(uIn*.82,uIn*.97,m))*uS*1.6;
          vW=vec3(p.x,h,p.y); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `${TERR} ${decl} varying vec3 vW;
        void main(){ vec4 t=terr(vW.xz); vec3 N=normalize(vec3(t.g,sqrt(max(0.,1.-t.g*t.g-t.b*t.b)),t.b)); float hN=t.r,cv=t.a; vec3 c; ${colour}
          gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`, { ...this.u, ...extra, uS: { value: st }, uIn: { value: l ? cells / 2 * st / 3 : 0 } }));
      m.frustumCulled = false; m.renderOrder = -l; group.add(m);
    }
    return group;
  }
}
export const TERR = `uniform sampler2D tH; uniform float uT,uAmp; uniform float uBase; uniform vec2 uO; vec4 terr(vec2 p){ vec4 t=texture2D(tH,(p-uO)/uT); t.r+=uBase; return t; }`;

// ---- scattered copies: geometry g repeated n times; aO = position in tile 0..1 (xyz) + seed
export function scatter(g, n, material, three = false) {
  const ig = new THREE.InstancedBufferGeometry(); ig.index = g.index; for (const k in g.attributes) ig.setAttribute(k, g.attributes[k]);
  const a = new Float32Array(n * 4), side = Math.ceil(Math.sqrt(n)), order = [...Array(side * side).keys()];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (let i = 0; i < n; i++) { const o = order[i]; a[i * 4] = three ? rand() : (o % side + rand()) / side; a[i * 4 + 1] = rand(); a[i * 4 + 2] = three ? rand() : (Math.floor(o / side) + rand()) / side; a[i * 4 + 3] = rand(); }
  ig.setAttribute('aO', new THREE.InstancedBufferAttribute(a, 4)); ig.instanceCount = n;
  const m = new THREE.Mesh(ig, material); m.frustumCulled = false; m.userData.n = n; return m;
}
// merge parts; k is stored per vertex (which part is it)
export function merge(parts) {
  let nv = 0; const L = parts.map(([g, k]) => { g = g.index ? g.toNonIndexed() : g; nv += g.attributes.position.count; return [g, k]; });
  const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), u = new Float32Array(nv * 2), kk = new Float32Array(nv); let o = 0;
  for (const [g, k] of L) { const c = g.attributes.position.count; p.set(g.attributes.position.array, o * 3); n.set(g.attributes.normal.array, o * 3); if (g.attributes.uv) u.set(g.attributes.uv.array, o * 2); kk.fill(k, o, o + c); o += c; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(p, 3)); r.setAttribute('normal', new THREE.BufferAttribute(n, 3)); r.setAttribute('uv', new THREE.BufferAttribute(u, 2)); r.setAttribute('aK', new THREE.BufferAttribute(kk, 1)); return r;
}
export function blob(r, x, y, z, flat = .7, det = 1) { // lumpy ball with smooth normals
  const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = r * (1 + .16 * Math.sin(a * 5 + x) * Math.sin(b * 6 + z) + .1 * Math.sin(c * 7 + a * 4)); p.setXYZ(i, a * k + x, b * k * flat + y, c * k + z); n.setXYZ(i, a, b, c); }
  return g;
}
export function ribbon(w, h, seg, taper = 1) { // upright blade, base at y=0, uv.y up its length
  const g = new THREE.PlaneGeometry(w, h, 1, seg).translate(0, h / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - taper * Math.max(0, p.getY(i) / h) ** 1.6)); return g;
}
export { THREE };
