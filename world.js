// The seven places. Each one has: a build step, a palette over time, and update(dt,k,t,rig)
// k runs 0..1 through the visit. Units are metres in the landscapes, arbitrary in the small and large worlds.
import { THREE, G, lerp, ss, rand, fbm2, ridge2, fbm3, noiseTexture, sphereTexture, mat, ADD, ALPHA, Terrain, TERR, scatter, merge, blob, ribbon } from './kit.js';

const C = h => new THREE.Color(h), TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
const PK = { top: 'uTop', hor: 'uHor', bot: 'uBot', sun: 'uSunC' };
function palette(frames) {
  const F = frames.map(([k, p]) => [k, { ...p, top: C(p.top), hor: C(p.hor), bot: C(p.bot), sun: C(p.sun), dir: new THREE.Vector3(...p.dir).normalize() }]);
  return k => {
    let i = 0; while (i < F.length - 2 && k > F[i + 1][0]) i++;
    const [ka, a] = F[i], [kb, b] = F[Math.min(i + 1, F.length - 1)], m = kb > ka ? ss(ka, kb, k) : 0;
    for (const n in PK) G[PK[n]].value.copy(a[n]).lerp(b[n], m);
    G.uSun.value.copy(a.dir).lerp(b.dir, m).normalize();
    G.uFog.value = lerp(a.fog, b.fog, m); G.uStars.value = lerp(a.stars || 0, b.stars || 0, m); G.uCloud.value = lerp(a.cloud || 0, b.cloud || 0, m);
  };
}
const DS = { side: THREE.DoubleSide };

// ---------- pieces used in more than one place
function skyDome() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 20), mat(`varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    `varying vec3 vD; void main(){ vec3 d=normalize(vD),c=sky(d); float s=max(dot(d,uSun),0.); float sd=smoothstep(.9988,.9994,s)*step(.001,uCloud);
      if(uCloud>0.&&d.y>.01){ vec2 q=d.xz/(d.y+.14); float n=texture2D(tN,q*.05+uTime*.0009).r*.62+texture2D(tN,q*.17-uTime*.0013).g*.38; float a=smoothstep(.47,.72,n)*smoothstep(.01,.22,d.y)*uCloud;
        vec3 cc=mix(uHor*1.05+uSunC*.25,uTop*.6+uHor*.45,smoothstep(.55,.8,n)); cc+=uSunC*pow(s,8.)*.5; c=mix(c,cc,a*.85); sd*=1.-a*.6; } c=mix(c,mix(uSunC,vec3(1.),.65),sd);
      gl_FragColor=vec4(grade(c),1.); }`, {}, { side: THREE.BackSide, depthWrite: false, depthTest: false }));
  m.renderOrder = -100; g.add(m);
  const n = 2600, p = new Float32Array(n * 3), a = new Float32Array(n);
  for (let i = 0; i < n; i++) { const y = rand() * 2 - 1, r = Math.sqrt(1 - y * y), t = rand() * TAU; p.set([r * cos(t) * 6500, y * 6500, r * sin(t) * 6500], i * 3); a[i] = rand(); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3)); sg.setAttribute('aS', new THREE.BufferAttribute(a, 1));
  const st = new THREE.Points(sg, mat(`attribute float aS; varying float vS; void main(){ vS=aS; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=1.6+pow(aS,14.)*4.; }`,
    `varying float vS; void main(){ float r=length(gl_PointCoord-.5); vec3 c=mix(vec3(1.,.82,.66),vec3(.72,.84,1.),fract(vS*37.)); gl_FragColor=vec4(c*uStars*smoothstep(.5,.1,r)*(.3+.7*pow(vS,3.))*(.85+.15*sin(uTime*.8+vS*90.)),1.); }`, {}, ADD));
  st.renderOrder = -99; st.frustumCulled = false; g.add(st); return g;
}
function puffs(n, W, size, y0, y1, alpha) { // soft clouds that turn to face you and fade when close
  return scatter(new THREE.PlaneGeometry(1, 1), n, mat(`attribute vec4 aO; varying vec2 vU; varying float vA,vS; varying vec3 vW;
    void main(){ vec2 w=wrap2(aO.xz*${W.toFixed(1)}+vec2(uTime*.8,0.),${W.toFixed(1)}); vec3 c=vec3(w.x,mix(${y0.toFixed(1)},${y1.toFixed(1)},aO.y),w.y),d=uCam-c; float l=length(d); vec3 r=normalize(vec3(d.z,0.,-d.x)),u=normalize(cross(d/l,r));
      float s=${size.toFixed(1)}*(.6+.8*aO.w); vW=c+r*position.x*s*1.8+u*position.y*s; vU=uv; vS=aO.w; vA=smoothstep(s*.25,s*1.1,l)*smoothstep(${(W * .5).toFixed(1)},${(W * .36).toFixed(1)},l); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `varying vec2 vU; varying float vA,vS; varying vec3 vW; void main(){ vec2 p=vU-.5; float n=texture2D(tN,vU*.32+vS*7.+uTime*.0015).r; float a=smoothstep(.5,.08,length(p)+(.5-n)*.55)*vA*${alpha.toFixed(2)};
      vec3 c=mix(uHor*.8+uTop*.12,uHor*.75+uSunC*.5,smoothstep(-.35,.45,p.y+(n-.5))); gl_FragColor=vec4(grade(fogged(c,vW)),a); }`, {}, ALPHA));
}
function flyers(n, W, size, y0, y1, hz, colour, speed) { // birds or butterflies: two wings
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, -.35, 0, 0, .3, 1, 0, -.02, 0, 0, -.35, 1, 0, -.02, .55, 0, -.38, 0, 0, -.35, -1, 0, -.02, 0, 0, .3, 0, 0, -.35, -.55, 0, -.38, -1, 0, -.02]), 3));
  return scatter(g, n, mat(`attribute vec4 aO; varying vec3 vW; varying float vS,vX; void main(){ float T=uTime+aO.w*50.; float a=aO.w*.9-.45; vec2 dir=vec2(sin(a),-cos(a));
      vec2 w=wrap2(aO.xz*${W.toFixed(1)}+dir*uTime*${speed.toFixed(2)}+vec2(sin(T*.31),cos(T*.23))*${(size * 5).toFixed(2)},${W.toFixed(1)}); vec3 p=position; float f=sin(T*${hz.toFixed(2)})*(.35+.45*sin(T*.4)*sin(T*.4)); p.y+=abs(p.x)*f; vX=abs(position.x); p.xz=rot(-a)*p.xz;
      vW=vec3(w.x,mix(${y0.toFixed(2)},${y1.toFixed(2)},aO.y)+sin(T*.6)*${(size * 1.5).toFixed(2)},w.y)+p*${size.toFixed(3)}*(.7+.6*aO.w); vS=aO.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `varying vec3 vW; varying float vS,vX; void main(){ vec3 c; ${colour} gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`, {}, DS));
}
function water(y, size, deep, scale) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), mat(`varying vec3 vW; void main(){ vW=vec3(position.x+uCam.x,${y.toFixed(2)},position.z+uCam.z); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `varying vec3 vW; void main(){ vec3 V=vW-cameraPosition; float l=length(V); V/=l; vec2 q=vW.xz*${scale.toFixed(4)}; vec2 n=texture2D(tN,q+uTime*.006).rg+texture2D(tN,q*2.7-uTime*.009).gr-1.; float far=1./(1.+l*.004);
      vec3 N=normalize(vec3(n.x*.34*far,1.,n.y*.34*far)); vec3 R=reflect(V,N); R.y=abs(R.y); float f=.05+.95*pow(1.-max(dot(-V,N),0.),4.);
      vec3 c=mix(vec3(${deep}),sky(R),f)+uSunC*pow(max(dot(R,uSun),0.),420.)*1.2; gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`));
  m.frustumCulled = false; return m;
}
const TREE = `attribute vec4 aO; attribute float aK; uniform float uW,uMin,uMax,uSc,uClr; varying vec3 vW,vN,vP; varying float vK,vS; ${TERR}
  void main(){ vec2 w=wrap2(aO.xz*uW,uW); vec4 t=terr(w); float h=t.r*uAmp; float sc=uSc*(.65+.7*aO.w)*smoothstep(uW*.5,uW*.4,length(w-uCam.xz)); if(h<uMin||h>uMax||length(t.gb)>.72||abs(w.x-uCam.x)<uClr) sc=0.;
    vec3 p=position,n=normal; mat2 r=rot(aO.w*40.); p.xz=r*p.xz; n.xz=r*n.xz; vP=position+aO.w*30.; p*=sc; p.xz+=vec2(sin(uTime*.6+w.x*.07),cos(uTime*.5+w.y*.06))*.012*p.y; vW=vec3(w.x,h-.5*sc,w.y)+p; vN=n; vK=aK; vS=aO.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const LEAF = colour => `varying vec3 vW,vN,vP; varying float vK,vS; void main(){ vec3 N=normalize(vN),V=normalize(cameraPosition-vW); vec3 a; 
    if(vK<.5){ a=vec3(.2,.14,.09); if(!gl_FrontFacing) N=-N; } else { float n=texture2D(tN,vP.xz*.09+vP.y*.05).b,m=texture2D(tN,vP.zy*.16+vP.x*.04).b; if(vK<1.5&&abs(dot(N,V))<n*.62) discard; N=normalize(N+(vec3(n,m,n*m*2.)-.5)*1.1); ${colour} a*=.45+1.1*n*m*2.; }
    vec3 c=lit(a,N); c+=a*uSunC*pow(max(dot(-V,uSun),0.),4.)*.9; gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`;

// a smooth height for the flight path: looks ahead and behind so the rise starts early
function glide(T, xOf, z, span) { let m = -1e9, a = 0; for (let i = -4; i <= 6; i++) { const y = T.y(xOf(z - i * span), z - i * span); m = Math.max(m, y); a += y; } return m * .6 + a / 11 * .4; }

export async function buildWorld(q, progress) { // q: 0..1 amount of detail
  G.tN.value = noiseTexture(); const N = n => Math.round(n * q), places = []; let done = 0;
  const add = async (def, build) => { const group = new THREE.Group(); group.visible = false; Object.assign(def, build(group), { group }); places.push(def); progress(++done / 7); await new Promise(r => setTimeout(r)); };
  const dome = skyDome();

  await add({ id: 'jungle', name: 'Jungle', dur: 80, veil: 0xf3dcc0, pitch: -.16 }, g => {
    const S = 1024, rx = z => 512 + 58 * sin(z / S * TAU) + 13 * sin(z / S * TAU * 2 + 1);
    const T = new Terrain(S, 170, 512, (u, v) => { let d = Math.abs(u * S - rx(v * S)); d = Math.min(d, S - d); return -5 + 8 * ss(13, 36, d) + ss(20, 260, d) * (105 * ridge2(u, v, 3, 4, 3) ** 1.2 + 26 * fbm2(u, v, 6, 3, 9)); });
    g.add(T.mesh(2.5, `float n=texture2D(tN,vW.xz*.03).b,m=texture2D(tN,vW.xz*.0045).r; N=normalize(N+vec3(texture2D(tN,vW.xz*.034).r-.5,0.,texture2D(tN,vW.xz*.034).g-.5)*2.2); c=mix(vec3(.03,.11,.05),vec3(.2,.34,.08),n*n*1.3*(.4+m)); c=mix(vec3(.4,.33,.22),c,smoothstep(1.2,3.6,vW.y+n)); c=lit(c,N)*(.55+.6*n);`));
    g.add(water(0, 5000, '.02,.085,.065', .045));
    const u = { ...T.u, uW: { value: 460 }, uMin: { value: 2.4 }, uMax: { value: 999 }, uSc: { value: 1 } };
    const broad = merge([[new THREE.CylinderGeometry(.3, .6, 10, 5, 1, true).translate(0, 5, 0), 0], [blob(4.6, 0, 12, 0, .74), 1], [blob(3.5, 3.6, 9.6, 1.4, .78), 1], [blob(3.2, -3, 10.2, -2.2, .8), 1], [blob(2.8, -.6, 8.6, 3.4, .8), 1]]);
    const col = `a=mix(vec3(.05,.22,.07),vec3(.3,.46,.09),fract(vS*13.)); if(vS>.985) a=vec3(.8,.42,.14); else if(vS>.968) a=vec3(.66,.26,.44); else if(vS>.955) a=vec3(.75,.68,.3);`;
    g.add(scatter(broad, N(2100), mat(TREE, LEAF(col), u)));
    g.add(scatter(merge([[blob(1.7, 0, .9, 0, .8), 1], [blob(1.2, 1.5, .6, .5, .8), 1]]), N(1500), mat(TREE, LEAF('a=mix(vec3(.05,.2,.05),vec3(.28,.44,.1),fract(vS*23.));'), { ...u, uW: { value: 210 }, uMin: { value: 1.6 }, uSc: { value: 1.3 } })));
    const fr = []; for (let i = 0; i < 11; i++) { const r = ribbon(1.1, 5.6, 5, .9), p = r.attributes.position; for (let j = 0; j < p.count; j++) { const h = p.getY(j) / 5.6; p.setXYZ(j, p.getX(j), 9 + sin(h * 2.3) * 1.7 - h * h * 1.6, h * 4.6); } r.rotateY(i / 11 * TAU + (i % 2) * .2); r.computeVertexNormals(); fr.push([r, 2]); }
    g.add(scatter(merge([[new THREE.CylinderGeometry(.16, .3, 9.2, 5, 2, true).translate(0, 4.6, 0), 0], ...fr]), N(520), mat(TREE, LEAF('a=vec3(.2,.42,.1);'), { ...u, uW: { value: 300 }, uMin: { value: 1.2 }, uMax: { value: 30 } }, DS)));
    g.add(puffs(N(30), 620, 60, 14, 80, .5), flyers(46, 260, 1.5, 26, 74, 7, 'c=mix(vec3(.95,.95,.92),vec3(.85,.12,.08),step(.7,vS))*(.4+uHor*.6);', 9));
    const pal = palette([[0, { top: '#5d86b8', hor: '#f3c79c', bot: '#4a5a48', sun: '#ffb070', dir: [.35, .16, -1], fog: .0021, cloud: .8 }], [.45, { top: '#3f86c8', hor: '#d8e6dc', bot: '#4c6a4c', sun: '#ffe3ae', dir: [.6, .6, -.7], fog: .0016, cloud: .7 }], [.8, { top: '#4a5fa0', hor: '#f6a878', bot: '#4c4a50', sun: '#ff9458', dir: [-.4, .17, -1], fog: .0019, cloud: .9 }], [1, { top: '#3d4c8c', hor: '#f0a088', bot: '#4c4456', sun: '#ff8a5c', dir: [-.45, .1, -1], fog: .002, cloud: .9 }]]);
    let z = 0, y = null; return {
      enter() { z = -rand() * S; y = null; }, update(dt, k, t, rig) {
        pal(k); z -= dt * 13; const alt = k < .5 ? lerp(62, 13, ss(0, .42, k)) : lerp(13, 105, ss(.55, 1, k)), yt = Math.max(0, glide(T, rx, z, 14)) + alt; y = y === null ? yt : y + (yt - y) * Math.min(1, dt * .5); rig.position.set(rx(z), y, z);
      } };
  });

  await add({ id: 'mountains', name: 'Mountains', dur: 80, veil: 0xf4f1f2, pitch: -.1 }, g => {
    const S = 4096, rx = z => 2048 + 150 * sin(z / S * TAU * 2) + 45 * sin(z / S * TAU * 3 + 2);
    const T = new Terrain(S, 1000, 512, (u, v) => { let d = Math.abs(u * S - rx(v * S)); return -25 + 34 * ss(50, 170, d) + ss(90, 850, d) * (900 * ridge2(u, v, 5, 7, 14) ** 1.25 + 60) + ss(60, 300, d) * 60 * fbm2(u, v, 24, 3, 5); });
    g.add(T.mesh(9, `float n=texture2D(tN,vW.xz*.004).r,m=texture2D(tN,vW.xz*.02).b,st=texture2D(tN,vec2(vW.y*.006,n*.6)).b; vec3 M=normalize(N+vec3(texture2D(tN,vW.xz*.007).a-.4,0.,texture2D(tN,vW.zx*.007).a-.4)*.75); float sl=N.y;
      vec3 rock=mix(vec3(.3,.27,.29),vec3(.62,.55,.52),st*.6+m*.5); vec3 low=mix(vec3(.08,.17,.07),vec3(.3,.36,.13),m*.8+n*.3); c=mix(rock,low,smoothstep(.62,.8,sl)*smoothstep(260.,120.,vW.y+n*90.)); float sn=smoothstep(.45,.62,sl+m*.12)*smoothstep(150.,300.,vW.y+(n-.5)*190.+cv*60.);
      c=lit(c,M); c=mix(c,1.25*lit(vec3(.93,.95,1.),normalize(mix(N,M,.55))),sn); c*=.9+.25*clamp(cv,-1.,1.);`));
    g.add(water(0, 14000, '.02,.12,.15', .011));
    const pine = merge([[new THREE.CylinderGeometry(.5, .7, 4, 5, 1, true).translate(0, 2, 0), 0], [new THREE.ConeGeometry(4.6, 9, 7, 1, true).translate(0, 7, 0), 1], [new THREE.ConeGeometry(3.6, 8, 7, 1, true).translate(0, 11.5, 0), 1], [new THREE.ConeGeometry(2.3, 7, 7, 1, true).translate(0, 16, 0), 1]]);
    g.add(scatter(pine, N(3000), mat(TREE, LEAF('a=mix(vec3(.04,.13,.08),vec3(.12,.24,.1),fract(vS*17.)); a=mix(a,vec3(.9,.8,.3),step(.93,vS)*.5);').replace('n*.62', 'n*.3'), { ...T.u, uW: { value: 1100 }, uMin: { value: 5 }, uMax: { value: 230 }, uSc: { value: 1.1 } })));
    g.add(puffs(N(40), 3600, 420, 230, 480, .75), flyers(10, 700, 5, 150, 330, 2.2, 'c=vec3(.1,.08,.07)+uHor*.12;', 14));
    const pal = palette([[0, { top: '#2f6fb8', hor: '#cfe2ee', bot: '#7f94a4', sun: '#fff0d0', dir: [.7, .55, -.6], fog: .00016, cloud: .6 }], [.5, { top: '#4568b4', hor: '#f4d3bd', bot: '#7a7a92', sun: '#ffc48c', dir: [.6, .24, -.85], fog: .00018, cloud: .8 }], [1, { top: '#3a4490', hor: '#f0a9a4', bot: '#6a5c82', sun: '#ff9a86', dir: [.5, .1, -.95], fog: .0002, cloud: .9, stars: .5 }]]);
    let z = 0, y = null; return {
      enter() { z = -rand() * S; y = null; }, update(dt, k, t, rig) {
        pal(k); z -= dt * 42; const yt = Math.max(0, glide(T, rx, z, 60)) + (k < .5 ? lerp(230, 75, ss(0, .4, k)) : lerp(75, 560, ss(.5, 1, k))); y = y === null ? yt : y + (yt - y) * Math.min(1, dt * .4); rig.position.set(rx(z), y, z);
      } };
  });

  await add({ id: 'grass', name: 'Into the grass', dur: 85, veil: 0xbfe6e4, pitch: -.05 }, g => {
    const S = 256, T = new Terrain(S, 32, 256, (u, v) => 30 * fbm2(u, v, 2, 4, 21)), rx = () => 128;
    g.add(T.mesh(.5, `float n=texture2D(tN,vW.xz*.12).b,m=texture2D(tN,vW.xz*.013).r; c=mix(vec3(.05,.13,.03),vec3(.33,.45,.1),n*.8*(.5+m)); N=normalize(N+vec3(n-.5,0.,m-.5)*.8); float dd=length(vW-cameraPosition),near=smoothstep(14.,2.,dd); float fl=smoothstep(.5,.62,texture2D(tN,vW.xz*.21).b)*smoothstep(.45,.54,texture2D(tN,vW.zx*.011).g); c=mix(c,m<.45?vec3(.85,.25,.14):m<.53?vec3(.9,.8,.35):vec3(.58,.42,.85),fl*.8*smoothstep(8.,20.,dd)); c=lit(c,N)*mix(1.,.55,near);`));
    const blades = (n, W, wd, lo, hi, seg) => scatter(ribbon(wd, 1, seg, 1), N(n), mat(`attribute vec4 aO; varying vec3 vW,vN; varying float vH,vS; ${TERR}
      void main(){ vec2 w=wrap2(aO.xz*${W.toFixed(1)},${W.toFixed(1)}); float d=length(w-uCam.xz),h=mix(${lo},${hi},aO.y)*smoothstep(${(W * .5).toFixed(1)},${(W * .36).toFixed(1)},d),v=uv.y; float gust=texture2D(tN,w*.012+vec2(uTime*.013,uTime*.006)).r-.42;
        vec3 p=vec3(position.x,position.y*h,0.); float b=(.1+.35*aO.w+gust*1.1)*h*v*v; float a=aO.w*50.; p.xz=rot(a)*vec2(p.x,p.z+b*.5)+vec2(gust*.9,-.35*gust)*h*v*v; p.y-=b*b*.5;
        vec2 away=(w-uCam.xz)/max(d,.001); p.xz+=away*smoothstep(.75,.05,d)*.8*smoothstep(0.,.25,v); 
        vW=vec3(w.x,terr(w).r*uAmp-.02,w.y)+p; vN=vec3(sin(a),.6,cos(a)); vH=v; vS=aO.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `varying vec3 vW,vN; varying float vH,vS; void main(){ vec3 V=normalize(cameraPosition-vW),a=mix(vec3(.03,.12,.02),mix(vec3(.24,.5,.08),vec3(.52,.62,.16),fract(vS*9.)),vH); vec3 c=lit(a,normalize(vN))*(.5+.7*vH); c+=a*uSunC*(.25+1.3*pow(max(dot(-V,uSun),0.),3.))*vH; gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`, T.u, DS));
    g.add(blades(9000, 11, .014, '.28', '.72', 5), blades(11000, 52, .045, '.35', '.8', 2));
    const oak = merge([[new THREE.CylinderGeometry(.4, .8, 7, 6, 1, true).translate(0, 3.5, 0), 0], [blob(5, 0, 9.5, 0, .75), 1], [blob(3.6, 3.6, 8, 1, .75), 1], [blob(3.4, -3.2, 8, -1.6, .75), 1], [blob(3, .4, 8, 3.8, .75), 1]]);
    g.add(scatter(oak, N(150), mat(TREE, LEAF('a=mix(vec3(.1,.27,.06),vec3(.32,.45,.1),fract(vS*13.));'), { ...T.u, uW: { value: 620 }, uMin: { value: 0 }, uMax: { value: 99 }, uSc: { value: 1.25 }, uClr: { value: 16 } })));
    const pet = [[ribbon(.012, 1, 3, .3), 0]]; for (let i = 0; i < 9; i++) pet.push([ribbon(.03, .15, 3, -1.1).rotateX(1.15).translate(0, 1, 0).rotateY(i / 9 * TAU), 1]); pet.push([blob(.036, 0, 1.012, 0, .6), 2]);
    g.add(scatter(merge(pet), N(420), mat(`attribute vec4 aO; attribute float aK; varying vec3 vW,vN; varying float vK,vS; varying vec2 vU; ${TERR} void main(){ vec2 w=wrap2(aO.xz*22.,22.); float d=length(w-uCam.xz),s=mix(.36,.8,aO.y)*smoothstep(11.,8.,d); float gu=texture2D(tN,w*.012+vec2(uTime*.013,uTime*.006)).r-.42; vec3 p=position; if(aK>.5) p.xz=p.xz*(.8+.5*aO.y)*(1.+.08*sin(uTime*.7+aO.w*30.)); p*=s; p.xz=rot(aO.w*30.)*p.xz; p.xz+=(vec2(gu,-.35*gu)*.7+(w-uCam.xz)/max(d,.01)*smoothstep(.7,.05,d)*.7)*position.y*position.y; vW=vec3(w.x,terr(w).r*uAmp-.02,w.y)+p; vN=normal; vK=aK; vS=aO.w; vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `varying vec3 vW,vN; varying float vK,vS; varying vec2 vU; void main(){ vec3 a=vec3(.15,.34,.07); float q=fract(vS*7.); if(vK>.5) a=q<.3?vec3(.95,.95,.92):q<.55?vec3(.92,.16,.09):q<.8?vec3(.55,.34,.9):vec3(1.,.74,.12); if(vK>.5&&vK<1.5) a*=.55+.6*vU.y; if(vK>1.5) a=q<.55?vec3(.95,.66,.1):vec3(.16,.08,.1); vec3 V=normalize(cameraPosition-vW); vec3 c=lit(a,vec3(0.,1.,0.))+a*uSunC*.5*pow(max(dot(-V,uSun),0.),2.); gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`, T.u, DS)));
    const DROP = `varying vec3 vW,vN; void main(){ vec3 N=normalize(vN),V=normalize(vW-cameraPosition); float f=pow(1.-max(dot(-V,N),0.),3.); vec3 R=refract(V,N,.75); R.y=-R.y; vec3 c=R.y>0.?sky(R):mix(vec3(.16,.34,.08),uHor*.7,exp(R.y*3.)); c=mix(c,sky(reflect(V,N)),f*.8)+uSunC*pow(max(dot(reflect(V,N),uSun),0.),180.)*2.5; gl_FragColor=vec4(grade(c*1.05),1.); }`;
    g.add(scatter(new THREE.IcosahedronGeometry(1, 2), N(150), mat(`attribute vec4 aO; varying vec3 vW,vN; ${TERR} void main(){ vec2 w=wrap2(aO.xz*7.,7.); float d=length(w-uCam.xz); vec3 c=vec3(w.x,terr(w).r*uAmp+mix(.1,.5,aO.y),w.y); c.xz+=(w-uCam.xz)/max(d,.01)*smoothstep(.8,.1,d)*.7; vN=normal; vW=c+position*(.007+.016*aO.w*aO.w)*smoothstep(3.5,2.5,d); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`, DROP, T.u)));
    const drop = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 5), mat(`varying vec3 vW,vN; void main(){ vec3 p=position*(1.+.03*sin(position.y*4.+uTime*2.)); vN=normal; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, DROP)); drop.frustumCulled = false; g.add(drop);
    g.add(flyers(12, 9, .055, .5, 1.1, 15, 'c=mix(vec3(1.,.5,.1),vec3(.3,.55,1.),step(.5,vS)); c=mix(c,vec3(.06,.04,.05),smoothstep(.7,.95,vX)); c*=.55+uSunC*.6;', .25), puffs(N(10), 700, 110, 45, 90, .6));
    const pal = palette([[0, { top: '#3f8ad0', hor: '#dcecec', bot: '#5a7a40', sun: '#fff0c4', dir: [.5, .5, -.8], fog: .0035, cloud: .7 }], [1, { top: '#4f86bc', hor: '#fbdc9e', bot: '#55702f', sun: '#ffd07c', dir: [.3, .2, -1], fog: .011, cloud: .6 }]]);
    let z = 0, y = null, dz = null; return {
      enter() { z = -rand() * S; y = null; dz = null; }, update(dt, k, t, rig) {
        pal(ss(.1, .6, k)); const e = ss(0, .42, k), alt = .3 * (46 / .3) ** (1 - e); z -= dt * lerp(.42, 9, (1 - e) ** 1.6);
        const yt = T.y(128, z - alt * .5) + alt; y = y === null ? yt : y + (yt - y) * Math.min(1, dt * 3); rig.position.set(128, y, z);
        if (k > .8 && dz === null) dz = z - .42 * 85 * (1 - k) - .1; drop.visible = dz !== null; if (dz !== null) { drop.position.set(128, y - .02, dz - .5); drop.scale.setScalar(.62 * ss(.8, .92, k) + .001); }
      } };
  });

  await add({ id: 'water', name: 'Underwater', dur: 85, veil: 0x0b4f63, pitch: -.02 }, g => {
    const S = 512, rx = z => 256 + 30 * sin(z / S * TAU) + 12 * sin(z / S * TAU * 3), T = new Terrain(S, 60, 384, (u, v) => { const d = Math.abs(u * S - rx(v * S)); return 1 + 3 * fbm2(u, v, 12, 3, 40) + ss(6, 70, d) * 44 * ridge2(u, v, 6, 5, 44) ** 1.5; });
    g.add(T.mesh(1.2, `float n=texture2D(tN,vW.xz*.05).b,m=texture2D(tN,vW.xz*.02).r; float a=texture2D(tN,vW.xz*.03+uTime*.009).r,b=texture2D(tN,vW.xz*.034-uTime*.008+.3).g; float ca=pow(max(0.,1.-abs(a-b)*7.),3.);
      vec3 sand=mix(vec3(.5,.46,.34),vec3(.74,.68,.5),n); c=mix(mix(vec3(.16,.13,.2),vec3(.44,.24,.3),m*1.2*n+.1),sand,smoothstep(.72,.92,N.y)); c=mix(c,vec3(.12,.34,.22),smoothstep(.5,.62,m)*.6); N=normalize(N+vec3(n-.5,0.,m-.5)*.6); c=lit(c,N)*(.6+.5*n)+uSunC*c*ca*1.5*N.y;`));
    const top = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(Math.PI / 2), mat(`varying vec3 vW; void main(){ vW=vec3(position.x+uCam.x,58.,position.z+uCam.z); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `varying vec3 vW; void main(){ float a=texture2D(tN,vW.xz*.016+uTime*.007).r,b=texture2D(tN,vW.xz*.019-uTime*.006).g; float w=pow(max(0.,1.-abs(a-b)*6.),2.5); vec3 V=normalize(vW-cameraPosition); float win=smoothstep(.35,.95,V.y+(a-.5)*.4); vec3 c=mix(uTop*.8,vec3(.8,1.,.98),win*.75)+uSunC*w*(.25+win*.6); gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`)); top.frustumCulled = false; g.add(top);
    g.add(scatter(ribbon(.55, 1, 14, .6), N(900), mat(`attribute vec4 aO; varying vec3 vW; varying vec2 vU; varying float vS; ${TERR} void main(){ vec2 w=wrap2(aO.xz*130.,130.); float d=length(w-uCam.xz); float h=mix(7.,24.,aO.y)*smoothstep(65.,55.,d)*step(.5,texture2D(tN,w*.009).r+aO.w*.08); vec4 t=terr(w); float v=uv.y; vec3 p=vec3(position.x*(.55+.6*abs(sin(v*h*1.3+aO.w*9.))),v*h,0.); p.xz=rot(aO.w*30.+v*1.5)*p.xz; float T=uTime*.45; p.xz+=vec2(sin(T+v*3.+w.x*.1),cos(T*.8+v*2.6+w.y*.1))*v*v*2.2; p.xz+=(w-uCam.xz)/max(d,.01)*smoothstep(6.,0.,d)*4.*v; vW=vec3(w.x,t.r*uAmp-.9,w.y)+p; vU=uv; vS=aO.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `varying vec3 vW; varying vec2 vU; varying float vS; void main(){ vec3 a=mix(vec3(.07,.15,.05),vec3(.36,.36,.08),vU.y*.8+.2*fract(vS*9.)); a*=.75+.35*texture2D(tN,vec2(vU.x*.3,vU.y*2.+vS)).b; vec3 V=normalize(cameraPosition-vW); vec3 c=lit(a,vec3(0.,1.,0.))*(.5+.7*vU.y)+a*uSunC*pow(max(dot(-V,uSun),0.),2.)*1.1; gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`, T.u, DS)));
    const CV = `attribute vec4 aO; attribute float aK; varying vec3 vW,vN,vP; varying float vS; ${TERR} void main(){ vec2 w=wrap2(aO.xz*WW,WW); float d=length(w-uCam.xz); vec4 t=terr(w); float s=mix(.5,1.7,aO.y*aO.y)*smoothstep(WW*.5,WW*.4,d); vec3 p=position; p.xz=rot(aO.w*30.)*p.xz; p.x+=sin(uTime*.8+aO.w*20.+p.y)*.05*p.y; vP=position; vN=normal; vN.xz=rot(aO.w*30.)*vN.xz; vW=vec3(w.x,t.r*uAmp-.15,w.y)+p*s; vS=aO.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
    const CF = `varying vec3 vW,vN,vP; varying float vS; void main(){ float q=fract(vS*11.); vec3 a=q<.25?vec3(1.,.36,.42):q<.45?vec3(1.,.6,.2):q<.65?vec3(.66,.35,.95):q<.85?vec3(.95,.45,.8):vec3(.4,.85,.75); float n=texture2D(tN,vP.xz*.35+vP.y*.3).b; vec3 N=normalize(vN+(n-.5)*.9); a*=.4+1.2*n; vec3 c=lit(a,N)+a*.16; c+=a*pow(1.-abs(dot(normalize(cameraPosition-vW),N)),3.)*.4; gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`;
    const tubes = []; for (let i = 0; i < 9; i++) { const h = .7 + rand() * 1.6, a = i / 9 * TAU, l = .12 + .3 * rand(); tubes.push([new THREE.CylinderGeometry(.17, .09, h, 7, 3).translate(0, h / 2, 0).rotateZ(-l).rotateY(a).translate(cos(a) * .25, 0, -sin(a) * .25), 0]); }
    const fan = []; const br = (x, y, a, l, w, n) => { const X = x + sin(a) * l, Y = y + cos(a) * l; fan.push([new THREE.CylinderGeometry(w * .7, w, l, 4, 1).translate(0, l / 2, 0).rotateZ(-a).translate(x, y, 0), 0]); if (n) { br(X, Y, a - .42 + rand() * .15, l * .8, w * .68, n - 1); br(X, Y, a + .42 - rand() * .15, l * .8, w * .68, n - 1); } }; br(0, 0, 0, .55, .09, 5);
    const cor = (geo, n, W) => g.add(scatter(geo, N(n), mat(CV.replaceAll('WW', W), CF, T.u))); cor(merge(tubes), 300, '80.'); cor(merge(fan), 170, '80.'); cor(merge([[blob(.8, 0, .2, 0, .8, 2), 0], [blob(.5, .9, .1, .3, .8, 2), 0]]), 200, '80.');
    const fish = merge([[new THREE.SphereGeometry(1, 8, 6).scale(.1, .22, .5), 0], [new THREE.ConeGeometry(.2, .36, 3).scale(.15, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, .6), 1]]);
    g.add(scatter(fish, N(520), mat(`attribute vec4 aO; attribute float aK; varying vec3 vW,vN; varying float vI,vY; void main(){ float id=floor(aO.w*7.),h=fract(sin(id*12.9)*43758.),h2=fract(sin(id*78.2)*43758.); float a=h*6.28+sin(uTime*.05+id)*.8; vec2 dir=vec2(sin(a),-cos(a)); vec2 c=wrap2(vec2(h,h2)*95.+dir*uTime*(.7+h),95.); vec3 o=aO.xyz-.5; o=normalize(o+.001)*pow(length(o),.7); float T=uTime*.5+aO.w*70.; o+=vec3(sin(T),sin(T*1.3),cos(T))*.06; vec3 p=position; p.x+=sin(uTime*9.+aO.w*300.+p.z*4.)*.09*(p.z+.4); vN=normal; p.xz=rot(-a)*p.xz; vN.xz=rot(-a)*vN.xz; o*=vec3(9.,5.,13.); o.xz=rot(-a)*o.xz; vec3 P=vec3(c.x,mix(10.,25.,h2),c.y)+o; vec3 d=P-uCam; float l=length(d); P+=d/l*max(0.,3.5-l); vW=P+p*(.5+.55*h); vI=id; vY=position.y; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `varying vec3 vW,vN; varying float vI,vY; void main(){ vec3 a=mod(vI,3.)<.5?vec3(1.,.72,.16):mod(vI,3.)<1.5?vec3(.45,.72,.95):vec3(.98,.42,.3); a=mix(a,vec3(.92,.97,1.),smoothstep(.02,-.15,vY)); vec3 N=normalize(vN),V=normalize(cameraPosition-vW); vec3 c=lit(a,N)+uSunC*pow(max(dot(reflect(-V,N),vec3(0.,1.,0.)),0.),12.)*.7+a*.22; gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`)));
    const jp = [[new THREE.SphereGeometry(1, 24, 12, 0, TAU, 0, Math.PI * .56), 0]]; for (let i = 0; i < 10; i++) jp.push([ribbon(.09, 4.4, 12, .8).rotateX(Math.PI).translate(0, .05, .72 - (i % 3) * .2).rotateY(i / 10 * TAU), 1]);
    g.add(scatter(merge(jp), 18, mat(`attribute vec4 aO; attribute float aK; varying vec3 vW,vN; varying float vK,vS,vY; void main(){ float W=74.; vec2 w=wrap2(aO.xz*W,W); float T=uTime*1.3+aO.w*40.,pu=sin(T); vec3 c=vec3(w.x,mix(11.,34.,aO.y)+sin(T-.8)*.35,w.y),p=position; float R=.8+1.5*aO.w; if(aK<.5){ p.xz*=1.+.17*pu*(1.-p.y*.6); p.y*=1.-.13*pu; } else { float v=max(0.,-p.y); p.xz*=1.+.12*pu-v*.09; p.x+=sin(T*.6-v*1.7)*v*.13; p.z+=cos(T*.5-v*1.5)*v*.13; } vec3 d=c-uCam; float l=length(d); c+=d/l*max(0.,R+3.-l)*smoothstep(-9.,0.,l); vW=c+p*R; vN=normal; vK=aK; vS=aO.w; vY=p.y; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `varying vec3 vW,vN; varying float vK,vS,vY; void main(){ vec3 V=normalize(cameraPosition-vW); float f=1.-abs(dot(normalize(vN),V)); vec3 a=mix(vec3(1.,.45,.75),vec3(.4,.75,1.),step(.5,fract(vS*5.))); float an=atan(vN.z,vN.x); float g=vK<.5?.16+.8*pow(f,2.5)+.22*pow(abs(cos(an*8.)),12.)*(1.-vY):.34*exp(vY*.42); float fo=exp(-length(vW-cameraPosition)*.028); gl_FragColor=vec4(a*g*fo,1.); }`, {}, { ...ADD, ...DS })));
    const ray = new THREE.PlaneGeometry(2, 2, 28, 10);
    g.add(scatter(ray, 3, mat(`attribute vec4 aO; varying vec3 vW,vN; varying vec2 vP; void main(){ float x=position.x,ax=abs(x),v=position.y; float T=uTime*1.1+aO.w*9.; float ch=pow(1.-ax*.97,.75); vec3 p=vec3(x*2.3,sin(T-ax*1.5)*pow(ax,1.6)*1.,-v*ch*1.05+ax*.55); p.y+=(1.-smoothstep(0.,.35,ax))*(1.-v*v)*.22; float A=uTime*.09+aO.w*6.28; vec3 c=uCam+vec3(sin(A)*15.,4.+3.*sin(A*1.7),-19.+cos(A)*8.); float h=cos(A)*.7; p.xz=rot(-h)*p.xz; p.y+=p.x*.0; vW=c+p*1.25; vN=vec3(-x*.3,1.,0.); vP=vec2(ax,v); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `varying vec3 vW,vN; varying vec2 vP; void main(){ float under=step(cameraPosition.y,vW.y); vec3 a=mix(vec3(.06,.09,.15),vec3(.75,.8,.84),under*(1.-smoothstep(.45,.9,vP.x))); a=mix(a,vec3(.7,.76,.8),(1.-under)*smoothstep(.12,.0,abs(vP.y-.35-vP.x*.4))*smoothstep(.1,.3,vP.x)*.6); gl_FragColor=vec4(grade(fogged(lit(a,vec3(0.,1.-under*1.4,0.))+a*.25,vW)),1.); }`, {}, DS)));
    g.add(scatter(new THREE.PlaneGeometry(1, 1), N(26), mat(`attribute vec4 aO; varying vec2 vU; varying float vA; void main(){ vec2 w=wrap2(aO.xz*90.,90.); vec3 c=vec3(w.x,30.,w.y); vec2 d=uCam.xz-w; float l=length(d); vec2 r=vec2(d.y,-d.x)/max(l,.01); vec3 p=c+vec3(r.x,0.,r.y)*position.x*(3.+6.*aO.w)*(1.2-position.y)+vec3(.32,1.,-.22)*position.y*58.; vU=uv; vA=smoothstep(5.,16.,l)*smoothstep(45.,30.,l)*(.55+.45*sin(uTime*.35+aO.w*40.)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      `varying vec2 vU; varying float vA; void main(){ float e=smoothstep(0.,.5,vU.x)*smoothstep(1.,.5,vU.x); gl_FragColor=vec4(uSunC*e*vA*vU.y*vU.y*.24,1.); }`, {}, { ...ADD, ...DS })));
    const pal = palette([[0, { top: '#58cfd6', hor: '#1f94a6', bot: '#0a4a62', sun: '#d8fff0', dir: [.3, .9, -.35], fog: .014 }], [.6, { top: '#2fa6bc', hor: '#10708c', bot: '#06344e', sun: '#a8f0e4', dir: [.3, .9, -.35], fog: .016 }], [1, { top: '#1c6c92', hor: '#0b4666', bot: '#041f38', sun: '#7fd8e0', dir: [.3, .9, -.35], fog: .02 }]]);
    let z = 0, y = null; return {
      enter() { z = -rand() * S; y = null; }, update(dt, k, t, rig) { pal(k); z -= dt * 3.4; const yt = glide(T, rx, z, 4) + lerp(44, 6.5, ss(0, .35, k)) - ss(.75, 1, k) * 3; y = y === null ? yt : y + (yt - y) * Math.min(1, dt * .9); rig.position.set(rx(z), y, z); }
    };
  });

  await add({ id: 'micro', name: 'Microscopic', dur: 80, veil: 0xd9f1ff, pitch: 0 }, g => {
    // everything here drifts in a repeating box and moves aside before it can touch you
    const V = (W, R, body, turn = true) => `attribute vec4 aO; attribute float aK; varying vec3 vW,vN,vP; varying vec2 vU; varying float vS,vK,vR; void main(){ float S=aO.w,T=uTime+S*60.; vec3 c=wrap3(aO.xyz*${W}+vec3(sin(T*.11),cos(T*.09),sin(T*.07))*1.6,${W}); float R=${R}; vec3 p=position,n=normal; ${body}
      ${turn ? 'float A=T*.07+S*20.,B=S*30.+T*.05; p.xz=rot(A)*p.xz; n.xz=rot(A)*n.xz; p.yz=rot(B)*p.yz; n.yz=rot(B)*n.yz;' : ''} vec3 d=c-uCam; float l=length(d); c+=d/max(l,.01)*max(0.,R*1.15+1.5-l); vR=smoothstep(${W}*.5,${W}*.4,l); vW=c+p*R; vN=n; vP=position; vU=uv; vS=S; vK=0.; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
    const F = body => `varying vec3 vW,vN,vP; varying vec2 vU; varying float vS,vK,vR; void main(){ vec3 N=normalize(vN),V=normalize(cameraPosition-vW); float d=length(vW-cameraPosition),nv=abs(dot(N,V)),f=1.-nv,fo=exp(-d*.045)*vR; vec3 c; ${body} gl_FragColor=vec4(c*fo,1.); }`;
    const HUE = `vec3 a=vS<.3?vec3(.2,.85,.8):vS<.55?vec3(.95,.45,.6):vS<.8?vec3(.5,.55,1.):vec3(1.,.7,.3);`, OPT = { ...ADD, ...DS };
    const wob = 'float w=.07*sin(p.x*3.+T*.8)+.06*sin(p.y*4.-T*.6)+.05*sin(p.z*5.+T*.5); p*=1.+w;';
    g.add(scatter(new THREE.IcosahedronGeometry(1, 7), N(95), mat(V('46.', '(.8+2.6*S*S)', wob), F(`${HUE} float n=texture2D(tN,vP.xy*.22+vP.z*.13+uTime*.004).b; c=a*(.05+.95*pow(f,3.)+.1*smoothstep(.55,.75,n)*nv); c+=vec3(1.)*pow(f,9.)*.35;`), {}, { ...ADD }), true));
    g.add(scatter(new THREE.IcosahedronGeometry(1, 5), N(130), mat(V('46.', '(.1+.32*S*S)', wob), F(`vec3 a=mix(vec3(1.,.55,.25),vec3(.8,.3,.9),step(.5,fract(vS*9.))); float n=texture2D(tN,vP.xy*.5+vP.z*.3).b; c=a*(.12+.3*n+.55*f*f);`), {}, { ...ADD }), true));
    // glass-shelled diatoms: ribs that split as they spread, slowly breathing
    g.add(scatter(new THREE.CylinderGeometry(1, 1, .1, 64, 1), N(52), mat(V('50.', '(.9+1.9*fract(S*7.))', 'p.x*=1.-.45*step(.6,S); p*=1.+.05*sin(T*.7);'), F(`${HUE} float r=length(vP.xz),an=atan(vP.z,vP.x),b=uTime*.35+vS*20.,q=0.; float k=6.+floor(vS*5.)*2.; for(int i=0;i<4;i++){ float ring=float(i)*.24+.05*sin(b+float(i)); float w=smoothstep(ring,ring+.06,r); q=max(q,w*pow(abs(cos(an*k*.5+float(i)*.6*sin(b*.4))),6.+float(i)*4.)*(1.-smoothstep(ring+.24,ring+.34,r))); k*=2.; } float rings=pow(.5+.5*cos(r*46.-b*1.6),6.)*.35; float edge=smoothstep(.9,.95,r); c=mix(a,vec3(1.,.95,.8),q*.5)*(.07+q*.8+rings*(.3+q)+edge*.55);`), {}, OPT), true));
    // branching growth, a natural fractal
    const parts = [], tip = new THREE.Vector3(); const grow = (p, dir, l, w, n) => { const m = new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), new THREE.Vector3(1, 1, 1)); parts.push([new THREE.CylinderGeometry(w * .62, w, l, 5, 1, true).translate(0, l / 2, 0).applyMatrix4(m), n]); const e = tip.copy(dir).multiplyScalar(l).add(p).clone(); if (!n) { parts.push([new THREE.IcosahedronGeometry(w * 2.2, 1).translate(e.x, e.y, e.z), 0]); return; } for (let i = 0; i < 2; i++) grow(e, dir.clone().add(new THREE.Vector3(rand() - .5, rand() - .5, rand() - .5).multiplyScalar(1.5)).normalize(), l * .76, w * .62, n - 1); };
    for (let i = 0; i < 6; i++) { const y = 1 - (i + .5) / 3, r = Math.sqrt(1 - y * y); grow(new THREE.Vector3(), new THREE.Vector3(r * cos(i * 2.4), y, r * sin(i * 2.4)), .34, .045, 4); }
    g.add(scatter(merge(parts), N(20), mat(V('54.', '(2.6+2.4*fract(S*3.))', 'float rr=length(p); p*=1.+.13*sin(T*.55-rr*2.2); p.xy=rot(.18*rr*sin(T*.21))*p.xy;'), F(`vec3 a=mix(vec3(.25,.7,1.),vec3(1.,.4,.7),smoothstep(.2,1.4,length(vP)+.2*sin(uTime*.3+vS*9.))); float pu=smoothstep(.85,1.,sin(length(vP)*4.-uTime*.9+vS*30.)); c=a*(.16+.7*f*f+pu*.7);`), {}, { ...ADD }), true));
    // green algae threads with a spiral of chlorophyll
    g.add(scatter(new THREE.CylinderGeometry(1, 1, 1, 12, 60, true), N(20), mat(V('60.', '1.', 'float y=p.y*46.; p=vec3(p.x*.42+sin(y*.16+T*.2)*2.2,y,p.z*.42+cos(y*.13+T*.17)*2.2); if(fract(S*9.)>.4) p.yz=vec2(-p.z,p.y); if(fract(S*5.)>.5) p.xz=vec2(-p.z,p.x); vec3 q=c+p-uCam; float ql=length(q); p+=q/max(ql,.01)*max(0.,1.8-ql); c-=vec3(0.);', false).replace('c+=d/max(l,.01)*max(0.,R*1.15+1.5-l);', ''), F(`float s=abs(fract(vU.x-vU.y*7.+uTime*.01)-.5); float sp=smoothstep(.17,.1,s); float seg=smoothstep(.47,.5,abs(fract(vU.y*11.)-.5)); c=vec3(.25,.95,.35)*sp*.42+vec3(.5,.95,.75)*(pow(f,3.)*.6+seg*.3+.03);`), {}, OPT), true));
    // volvox: a hollow ball of tiny green cells
    const vb = []; for (let i = 0; i < 190; i++) { const y = 1 - (i + .5) / 95, r = Math.sqrt(1 - y * y), a = i * 2.39996; vb.push([new THREE.IcosahedronGeometry(.027, 1).translate(r * cos(a), y, r * sin(a)), 0]); } for (let i = 0; i < 5; i++) vb.push([new THREE.IcosahedronGeometry(.16 + .05 * (i % 3), 2).translate(cos(i * 1.3) * .45, sin(i * 2.1) * .4, sin(i * 1.3) * .45), 0]);
    g.add(scatter(merge(vb), N(14), mat(V('48.', '(1.8+1.6*S)', ''), F(`c=mix(vec3(.35,1.,.3),vec3(.8,1.,.4),fract(vS*5.))*(.35+.6*f);`), {}, { ...ADD }), true));
    const pal = palette([[0, { top: '#0b4a5e', hor: '#0c5566', bot: '#052a3e', sun: '#3fb8b0', dir: [.2, .3, -1], fog: .03 }], [.5, { top: '#2a2358', hor: '#4a2f68', bot: '#141036', sun: '#c86a9a', dir: [-.3, .2, -1], fog: .03 }], [1, { top: '#17486a', hor: '#5f7f9a', bot: '#1a2c52', sun: '#ffd9a0', dir: [0, .4, -1], fog: .03 }]]);
    let z = 0; return { enter() { z = -rand() * 200; }, update(dt, k, t, rig) { pal(k); z -= dt * 1.5; rig.position.set(0, ss(.75, 1, k) * 9 + sin(t * .05), z); } };
  });

  await add({ id: 'orbit', name: 'Lift off', dur: 75, veil: 0x05060f, pitch: -.12 }, g => {
    const tE = { value: sphereTexture(768, 384, (x, y, z) => { const w = fbm3(x * 2 + 9, y * 2 + 9, z * 2 + 9, 3, 5) - .5, l = fbm3(x * 1.7 + 20 + w, y * 1.7 + 20 + w, z * 1.7 + 20, 6, 9), c = fbm3(x * 3 + 40 + w * 3, y * 6 + 40 + w * 2, z * 3 + 40, 6, 70); return [l, c, fbm3(x * 9 + 60, y * 9 + 60, z * 9 + 60, 4, 33), 0]; }) };
    const UV = `uniform sampler2D tE; uniform vec3 uC; uniform float uRot; varying vec3 vW,vN; vec2 suv(vec3 d){ return vec2(fract(atan(d.z,d.x)/6.28318),acos(clamp(-d.y,-1.,1.))/3.14159); }`, u = { tE, uC: { value: new THREE.Vector3() }, uRot: { value: 0 } };
    const VS = r => `${UV} void main(){ vN=normal; vW=uC+normal*${r}; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
    const HAZE = `float mu=max(dot(-V,N),0.); float day=smoothstep(-.12,.35,dot(N,uSun));`;
    const sp = new THREE.SphereGeometry(1, 220, 140), mk = (fs, r, o) => { const m = new THREE.Mesh(sp, mat(VS(r), UV + fs, u, o)); m.frustumCulled = false; g.add(m); return m; };
    mk(`void main(){ vec3 N=normalize(vN),V=normalize(vW-cameraPosition),d=N; d.xy=rot(1.3)*d.xy; d.xz=rot(uRot)*d.xz; vec4 t=texture2D(tE,suv(d)); vec2 q=d.xz*9.+d.y*5.; float n=texture2D(tN,q).b,h=t.r+(n-.5)*.03; ${HAZE} float land=smoothstep(.505,.515,h),lat=abs(d.y);
      vec3 sea=mix(vec3(.01,.06,.17),vec3(.03,.32,.4),smoothstep(.44,.51,h)); vec3 gr=mix(vec3(.1,.24,.07),vec3(.55,.43,.24),smoothstep(.42,.6,t.b+(.35-abs(lat-.35))*.4)); gr=mix(gr,vec3(.4,.34,.3),smoothstep(.66,.8,h)); vec3 c=mix(sea,gr*(.7+.6*n),land); c=mix(c,vec3(.93,.96,1.),smoothstep(.78,.86,lat+(n-.5)*.1));
      vec3 R=reflect(V,N); c=c*day*1.35+(1.-land)*uSunC*pow(max(dot(R,uSun),0.),40.)*.8*day; c+=vec3(1.,.72,.35)*land*(1.-day)*smoothstep(.62,.75,n)*smoothstep(.42,.55,t.b)*1.6; c=mix(c,vec3(.36,.62,1.)*day*1.05,.1+.75*pow(1.-mu,4.)); gl_FragColor=vec4(grade(c),1.); }`, '100.', {}).renderOrder = 1;
    mk(`void main(){ vec3 N=normalize(vN),V=normalize(vW-cameraPosition),d=N; d.xy=rot(1.3)*d.xy; d.xz=rot(uRot*1.25)*d.xz; float c1=texture2D(tE,suv(d)).g,n=texture2D(tN,d.xz*4.+d.y*3.).r,n2=texture2D(tN,d.xy*17.+d.z*9.).r; ${HAZE} float a=smoothstep(.53,.72,c1+(n-.5)*.5+(n2-.5)*.3); vec3 c=mix(vec3(.72,.8,.92),vec3(1.),a)*(day*1.05+.02); c+=vec3(1.,.45,.2)*exp(-pow(dot(N,uSun)*7.-.4,2.))*.35; gl_FragColor=vec4(grade(c),a*.92*smoothstep(0.,.25,mu+.08)); }`, '100.7', { ...ALPHA }).renderOrder = 2;
    mk(`void main(){ vec3 V=normalize(vW-cameraPosition),o=cameraPosition-uC; float b=min(dot(o,V),0.); vec3 cl=o-V*b; float h=length(cl)-100.; vec3 N=normalize(cl); float day=smoothstep(-.25,.4,dot(N,uSun)); float gl=exp(-max(h,0.)/1.7)*smoothstep(3.,16.,length(o)-100.); vec3 c=mix(vec3(1.,.42,.2),vec3(.3,.62,1.),smoothstep(.0,.5,day))*gl*day*1.25; gl_FragColor=vec4(c,1.); }`, '112.', { ...ADD, side: THREE.BackSide }).renderOrder = 0;
    const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 48, 32), mat(`varying vec3 vN,vW; void main(){ vN=normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, `varying vec3 vN,vW; void main(){ vec3 N=normalize(vN); float n=texture2D(tN,N.xy*.5+N.z*.2).r,m=texture2D(tN,N.yz*1.6).a; vec3 M=normalize(N+(vec3(n,m,n)-.5)*.35); gl_FragColor=vec4(grade(vec3(.75,.73,.7)*(.5+n*.8)*max(dot(M,uSun),0.)*1.3),1.); }`)); g.add(moon);
    const pal = palette([[0, { top: '#3f7fd0', hor: '#dcebf6', bot: '#a8c6e4', sun: '#fff2dc', dir: [-.75, .42, .25], fog: 0 }], [.22, { top: '#0d2f78', hor: '#6fa4e0', bot: '#3f6cae', sun: '#ffeecc', dir: [-.8, .4, .15], fog: 0, stars: .15 }], [.5, { top: '#010208', hor: '#040a1c', bot: '#02040c', sun: '#ffe8c8', dir: [-.85, .38, .2], fog: 0, stars: .8 }], [1, { top: '#010207', hor: '#02040e', bot: '#010207', sun: '#ffe2c0', dir: [-.8, .4, .32], fog: 0, stars: 1 }]]);
    let r0 = 0; return { enter() { r0 = rand() * 6; }, update(dt, k, t, rig) {
      pal(k); const e = ss(-.05, 1, k), alt = 3 * (190 / 3) ** e, D = 100 + alt, a = lerp(1.5, .2, ss(.2, .95, k)); rig.position.set(0, 0, 0); u.uC.value.set(D * .12 * ss(.4, 1, k), -sin(a) * D, -cos(a) * D); u.uRot.value = r0 + k * .55; moon.visible = k > .4; moon.position.set(150, 60, -330);
    } };
  });

  await add({ id: 'space', name: 'Deep space', dur: 90, veil: 0xffe9cf, pitch: 0 }, g => {
    const tE = { value: sphereTexture(768, 384, (x, y, z) => { const w = fbm3(x * 1.5 + 9, y * 1.5 + 9, z * 1.5 + 9, 4, 5), v = fbm3(x * 1.5 + 30, y * 1.5 + 30, z * 1.5 + 30, 4, 15); return [fbm3(x * 2 + w * 3 + 12, y * 3 + v * 3 + 12, z * 2 + 12, 6, 25), w, fbm3(x * 4 + v * 2 + 50, y * 4 + w * 2 + 50, z * 4 + 50, 6, 45), v]; }) };
    const neb = new THREE.Mesh(new THREE.SphereGeometry(6800, 40, 24), mat(`varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, `uniform sampler2D tE; varying vec3 vD; void main(){ vec3 d=normalize(vD); vec4 t=texture2D(tE,vec2(fract(atan(d.z,d.x)/6.28318),acos(clamp(-d.y,-1.,1.))/3.14159)); float br=.5+.5*sin(uTime*.05); float band=exp(-pow(dot(d,normalize(vec3(.35,.85,.2)))*2.3,2.)); float n=smoothstep(.4,.74,t.r)*(.35+.9*band); vec3 c=mix(vec3(.1,.16,.5),vec3(.85,.25,.5),smoothstep(.4,.62,t.g+.05*br)); c=mix(c,vec3(.15,.65,.75),smoothstep(.5,.66,t.a)); c=mix(c,vec3(1.,.72,.42),smoothstep(.6,.78,t.r)*.7); c*=n*(1.-.75*smoothstep(.48,.66,t.b)); gl_FragColor=vec4(c*.95,1.); }`, { tE }, { ...ADD, side: THREE.BackSide })); neb.renderOrder = -98; neb.frustumCulled = false; g.add(neb);
    const BV = `varying vec3 vN,vW,vP; void main(){ vP=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
    const planet = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(30, 80, 56), mat(BV, `varying vec3 vN,vW,vP; void main(){ vec3 N=normalize(vN),V=normalize(cameraPosition-vW),d=normalize(vP); float w=texture2D(tN,vec2(atan(d.z,d.x)*.32+uTime*.001,d.y*.5)).r; float b=texture2D(tN,vec2(.3,d.y*.55+w*.07)).r,e=texture2D(tN,vec2(d.x*.2+w*.2,d.y*1.6+w*.12)).b; vec3 a=mix(vec3(.62,.36,.3),vec3(.98,.82,.62),smoothstep(.3,.7,b)); a=mix(a,vec3(.5,.62,.75),smoothstep(.52,.7,e)*.5); float L=dot(N,uSun); vec3 c=a*smoothstep(-.12,.7,L)*1.25; c+=vec3(1.,.7,.5)*pow(1.-max(dot(N,V),0.),3.)*smoothstep(-.3,.5,L)*.5; gl_FragColor=vec4(grade(c),1.); }`));
    const ring = new THREE.Mesh(new THREE.RingGeometry(38, 78, 160, 1).rotateX(-Math.PI / 2), mat(BV, `varying vec3 vN,vW,vP; void main(){ float r=(length(vP.xz)-38.)/40.; float n=texture2D(tN,vec2(r*.9,.37)).b,m=texture2D(tN,vec2(r*3.1,.8)).b; float a=smoothstep(0.,.06,r)*smoothstep(1.,.9,r)*(.18+.9*n*m*1.8)*(1.-.85*smoothstep(.03,.0,abs(r-.62))); vec3 S=inverse(mat3(1.))*uSun; float sh=1.; gl_FragColor=vec4(vec3(1.,.86,.7)*(.45+.7*n)*sh,clamp(a,0.,.92)); }`, {}, { ...ALPHA, ...DS })); planet.add(body, ring); planet.rotation.set(.32, 0, .38); g.add(planet);
    const moons = [[34, 16, -120, 3.2], [-26, -13, -60, 1.6], [20, -20, -330, 4.5]].map(([x, y, z, r]) => { const m = new THREE.Mesh(blob(r, 0, 0, 0, .92, 4), mat(BV, `varying vec3 vN,vW,vP; void main(){ float n=texture2D(tN,vP.xy*.06+vP.z*.03).r,m=texture2D(tN,vP.yz*.14).a; vec3 N=normalize(vN+(vec3(n,m,n)-.5)*.7); gl_FragColor=vec4(grade(vec3(.7,.62,.58)*(.4+n)*max(dot(N,uSun)*1.2,.015)),1.); }`)); g.add(m); return Object.assign(m, { home: [x, y, z] }); });
    const n = N(30000), p = new Float32Array(n * 3), c = new Float32Array(n * 4), gR = 330;
    for (let i = 0; i < n; i++) { const core = rand() < .24, r = core ? 60 * rand() ** 1.8 : gR * (.1 + .9 * rand() ** 1.15), arm = Math.floor(rand() * 2) * Math.PI, sp = (rand() + rand() + rand() - 1.5) * .62, a = arm + Math.log(r / 14 + 1) * 2.6 + (core ? rand() * TAU : sp), th = core ? (rand() + rand() - 1) * (5 + r * .55) : (rand() + rand() - 1) * 9; p.set([cos(a) * r, th, sin(a) * r], i * 3); const h = r / gR, k = rand(), pink = !core && k > .93; c.set(pink ? [1, .35, .55, 2.4] : [lerp(1, .45, h) * (.6 + .4 * k), lerp(.78, .62, h) * (.6 + .4 * k), lerp(.5, 1, h), .7 + k * k * 1.6], i * 4); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(p, 3)); gg.setAttribute('aC', new THREE.BufferAttribute(c, 4));
    const uPx = { value: 900 }, gal = new THREE.Points(gg, mat(`attribute vec4 aC; uniform float uPx; varying vec3 vC; void main(){ vec3 q=position; float r=length(q.xz); q.xz=rot(uTime*.012)*q.xz; vec4 m=modelViewMatrix*vec4(q,1.); float s=uPx*aC.w*1.3/max(-m.z,1.); gl_PointSize=clamp(s,1.6,20.); vC=aC.rgb*.5*min(1.,s/1.6)*smoothstep(4.,40.,-m.z)*(s>20.?20./s:1.); gl_Position=projectionMatrix*m; }`, `varying vec3 vC; void main(){ float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vC*pow(max(0.,1.-r),1.8),1.); }`, { uPx }, ADD)); gal.frustumCulled = false; gal.rotation.set(.52, 0, -.22); g.add(gal);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat(`varying vec2 vU; void main(){ vU=uv; vec3 c=modelMatrix[3].xyz,d=normalize(uCam-c),r=normalize(vec3(d.z,0.,-d.x)),u=cross(d,r); vec3 w=c+(r*position.x*1.25+u*position.y*.8)*330.; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`, `varying vec2 vU; void main(){ float r=length(vU-.5)*2.; gl_FragColor=vec4(vec3(1.,.76,.5)*pow(max(0.,1.-r),3.2)*(.75+.08*sin(uTime*.4)),1.); }`, {}, { ...ADD, ...DS })); glow.frustumCulled = false; g.add(glow);
    // nearby stars that slide past and give a sense of speed
    g.add(scatter(new THREE.PlaneGeometry(1, 1), N(420), mat(`attribute vec4 aO; varying vec2 vU; varying float vA,vS; void main(){ vec3 c=wrap3(aO.xyz*260.,260.),d=uCam-c; float l=length(d); d/=l; vec3 r=normalize(vec3(d.z,0.,-d.x)),u=cross(d,r); float s=.22+.5*aO.w*aO.w; s=max(s,l*.0045); vU=uv; vS=aO.w; vA=smoothstep(2.,16.,l)*smoothstep(130.,80.,l); gl_Position=projectionMatrix*viewMatrix*vec4(c+(r*position.x+u*position.y)*s,1.); }`, `varying vec2 vU; varying float vA,vS; void main(){ float r=length(vU-.5)*2.; gl_FragColor=vec4(mix(vec3(1.,.8,.6),vec3(.65,.8,1.),vS)*pow(max(0.,1.-r),2.5)*vA,1.); }`, {}, { ...ADD, ...DS }), true));
    const pal = palette([[0, { top: '#02030a', hor: '#03040d', bot: '#02030a', sun: '#ffe6c8', dir: [.75, .4, .35], fog: 0, stars: 1 }], [1, { top: '#04040c', hor: '#070510', bot: '#04040c', sun: '#ffe0bc', dir: [.75, .4, .35], fog: 0, stars: 1 }]]);
    return { setPx(v) { uPx.value = v; }, enter() {}, update(dt, k, t, rig) {
      pal(k); const z = -(420 * k + 420 * k ** 3); rig.position.set(0, 0, z); planet.position.set(-62, 5, -215); body.rotation.y = t * .015; gal.position.set(20, 30, -960); glow.position.copy(gal.position); moons.forEach((m, i) => { m.position.set(...m.home); m.rotation.y = t * .04 * (i + 1); });
    } };
  });
  return { places, dome };
}
