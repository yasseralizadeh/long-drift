// Everything you meet on and around the Earth: the Gorge and its meadow, the sea surface, clouds, sun, moon and night.
import { THREE, G, lerp, ss, rand, fbm2, mat, ADD, ALPHA, Terrain, TERR, scatter, merge, blob, ribbon } from './kit.js?v=1798519189';
import { Earth, R as ER, V, GRADE, RIPPLE, bitmap, bmpTexture, dirOf, geoOf, headOf, headingOf, step } from './earth.js?v=1798519189';
const C = h => new THREE.Color(h), TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
const PK = { top: 'uTop', hor: 'uHor', bot: 'uBot', sun: 'uSunC' };
export function palette(frames) {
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
export function skyDome() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.SphereGeometry(32000, 32, 20), mat(`varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    `varying vec3 vD; void main(){ vec3 d=normalize(vD),c=sky(d); float s=max(dot(d,uSun),0.); float sd=0.;
      if(uCloud>0.&&d.y>.01){ vec2 q=d.xz/(d.y+.14); float n=texture2D(tN,q*.05+uTime*.0009).r*.62+texture2D(tN,q*.17-uTime*.0013).g*.38; float a=smoothstep(.47,.72,n)*smoothstep(.01,.22,d.y)*uCloud;
        vec3 cc=mix(uHor*1.05+uSunC*.25,uTop*.6+uHor*.45,smoothstep(.55,.8,n)); cc+=uSunC*pow(s,8.)*.5; c=mix(c,cc,a*.85); sd*=1.-a*.6; } c=mix(c,mix(uSunC,vec3(1.),.65),sd);
      gl_FragColor=vec4(grade(c),1.); }`, {}, { side: THREE.BackSide, depthWrite: false, depthTest: false }));
  m.renderOrder = -100; g.add(m);
  const n = 2600, p = new Float32Array(n * 3), a = new Float32Array(n);
  for (let i = 0; i < n; i++) { const y = rand() * 2 - 1, r = Math.sqrt(1 - y * y), t = rand() * TAU; p.set([r * cos(t) * 30000, y * 30000, r * sin(t) * 30000], i * 3); a[i] = rand(); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3)); sg.setAttribute('aS', new THREE.BufferAttribute(a, 1));
  const st = new THREE.Points(sg, mat(`attribute float aS; varying float vS; void main(){ vS=aS; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.9999; gl_PointSize=1.6+pow(aS,14.)*4.; }`,
    `varying float vS; void main(){ float r=length(gl_PointCoord-.5); vec3 c=mix(vec3(1.,.82,.66),vec3(.72,.84,1.),fract(vS*37.)); gl_FragColor=vec4(c*uStars*smoothstep(.5,.1,r)*(.3+.7*pow(vS,3.))*(.85+.15*sin(uTime*.8+vS*90.)),1.); }`, {}, ADD));
  st.renderOrder = -99; st.frustumCulled = false; g.add(st); return g;
}
function flyers(n, W, size, y0, y1, hz, colour, speed) { // birds or butterflies: two wings
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, -.35, 0, 0, .3, 1, 0, -.02, 0, 0, -.35, 1, 0, -.02, .55, 0, -.38, 0, 0, -.35, -1, 0, -.02, 0, 0, .3, 0, 0, -.35, -.55, 0, -.38, -1, 0, -.02]), 3));
  return scatter(g, n, mat(`attribute vec4 aO; varying vec3 vW; varying float vS,vX; void main(){ float T=uTime+aO.w*50.; float a=aO.w*.9-.45; vec2 dir=vec2(sin(a),-cos(a));
      vec2 w=wrap2(aO.xz*${W.toFixed(1)}+dir*uTime*${speed.toFixed(2)}+vec2(sin(T*.31),cos(T*.23))*${(size * 5).toFixed(2)},${W.toFixed(1)}); vec3 p=position; float f=sin(T*${hz.toFixed(2)})*(.35+.45*sin(T*.4)*sin(T*.4)); p.y+=abs(p.x)*f; vX=abs(position.x); p.xz=rot(-a)*p.xz;
      vW=vec3(w.x,mix(${y0.toFixed(2)},${y1.toFixed(2)},aO.y)+sin(T*.6)*${(size * 1.5).toFixed(2)},w.y)+p*${size.toFixed(3)}*(.7+.6*aO.w); vS=aO.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `varying vec3 vW; varying float vS,vX; void main(){ vec3 c; ${colour} gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`, {}, DS));
}

// ---- a flight path: rows of [time, ...values], joined by smooth curves
export function track(rows) {
  const T = rows.map(r => r[0]), n = rows[0].length - 1, sl = (i, k) => (rows[i + 1][k + 1] - rows[i][k + 1]) / (T[i + 1] - T[i]), m = rows.map((r, i) => r.slice(1).map((_, k) => { // monotone: never swings past a point it is asked to pass through
    if (i === 0) return sl(0, k); if (i === rows.length - 1) return sl(i - 1, k); const a = sl(i - 1, k), b = sl(i, k); return a * b <= 0 ? 0 : 2 * a * b / (a + b); }));
  return t => { let i = 0; while (i < T.length - 2 && t > T[i + 1]) i++; const h = T[i + 1] - T[i], s = Math.max(0, Math.min(1, (t - T[i]) / h)), s2 = s * s, s3 = s2 * s, o = []; for (let k = 0; k < n; k++) o.push((2 * s3 - 3 * s2 + 1) * rows[i][k + 1] + (s3 - 2 * s2 + s) * h * m[i][k] + (3 * s2 - 2 * s3) * rows[i + 1][k + 1] + (s3 - s2) * h * m[i + 1][k]); return o; };
}
export const setPal = (o) => { for (const n in PK) if (o[n]) G[PK[n]].value.setRGB(...o[n]); if (o.dir) G.uSun.value.set(...o.dir).normalize(); G.uFog.value = o.fog ?? 0; G.uStars.value = o.stars ?? 0; G.uCloud.value = o.cloud ?? 0; };


export const LAND = [45.7138, -121.69985], BEACH = [45.8841, -123.9686], D2 = Math.PI / 180;
export async function buildEarth({ N, photo, own, loads, headset, phone }) {
  const DS = { side: THREE.DoubleSide }, BLACK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); BLACK.needsUpdate = true;
  const E = new Earth({ treeR: headset ? 850 : 1300, trees: headset ? 420 : 900, split: headset ? 1.7 : 2.1, maxTiles: headset ? 420 : 760 }), root = new THREE.Group(); root.add(E.group);
  const landN = dirOf(...LAND), landF = headOf(landN, 66 * D2), beachN = dirOf(...BEACH), beachF = headOf(beachN, 262 * D2); E.anchor(landN, landF); E.land = { n: landN, x: E.x, f: E.f };
  const tGrass = own('grass.jpg', true); await E.loadHeights(landN, 420);
  // ================= the summit meadow
  const S = 512, H0 = (x, z) => { const [n] = E.toEarth([x, 0, z]); return E.ground(n); }, base = Math.floor(H0(0, 0) - 120), site = new Terrain(S, 260, 512, (u, v) => H0((u - .5) * S, (v - .5) * S) + (fbm2(u, v, 64, 3, 8) - .5) * .8, base); site.u.uO.value.set(-S / 2, -S / 2);
  const land = new THREE.Group(), gg = land, tSite = { value: BLACK }, gorge = { u: { uRot2: { value: new THREE.Vector2(Math.cos(66 * D2), Math.sin(66 * D2)) } } }; root.add(land); let siteReady = false; {
    const k = 20037508.34, mx = (LAND[1] + 180) / 360, r = LAND[0] * D2, my = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2, x = (mx * 2 - 1) * k, y = (1 - my * 2) * k, h = S * .75 / Math.cos(r);
    loads.push(async () => { try { tSite.value = bmpTexture(await bitmap(`https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?bbox=${x - h},${y - h},${x + h},${y + h}&bboxSR=3857&imageSR=3857&size=1536,1536&format=jpg&f=image`)); siteReady = true; } catch (e) { console.warn('site photo', e.message); } });
  }
  const siteMesh = site.mesh(.5, `float r=length(vW.xz); if(r>200.) discard; vec2 q=vec2(vW.x*uRot2.x-vW.z*uRot2.y,vW.x*uRot2.y+vW.z*uRot2.x)/${(S * 1.5).toFixed(1)}+.5; vec3 a=texture2D(tSite,q).rgb; float l=length(vW-cameraPosition),n=texture2D(tN,vW.xz*.05).b,m=texture2D(tN,vW.xz*.31).b;
    float gr=smoothstep(.22,.4,a.r); a=mix(a,mix(a,vec3(.34,.4,.17),.55),gr); a*=mix(1.,(.6+.8*n)*(.7+.6*m),smoothstep(500.,60.,l)); vec3 g=texture2D(tGrass,vW.xz*.45).rgb; a=mix(a,a*(.35+1.5*g.g),smoothstep(60.,6.,l));
    a=mix(a,vec3(.15,.23,.07)*(.5+g.g*1.5),max(gr,.75)*smoothstep(16.,3.,l)*.9); float fl=smoothstep(.52,.64,texture2D(tN,vW.xz*.19).b)*smoothstep(.4,.55,texture2D(tN,vW.zx*.013).g)*gr*smoothstep(12.,40.,l); a=mix(a,vec3(.86,.66,.08),fl*.75); N=normalize(N+vec3(n-.5,0.,m-.5)*.5); c=sunlit(photo(a),N)*mix(1.,.8,smoothstep(10.,1.,l));`, 112, 4, { tSite, tGrass, uRot2: gorge.u.uRot2 }, `uniform sampler2D tSite,tGrass; uniform vec2 uRot2; ${GRADE}`);
  siteMesh.visible = false; gg.add(siteMesh); const meadow = new THREE.Group(); gg.add(meadow); { const g = meadow, T = site;
    const blades = (n, W, wd, lo, hi, seg, inner = 0) => scatter(ribbon(wd, 1, seg, 1), N(n), mat(`attribute vec4 aO; varying vec3 vW,vN; varying float vH,vS; ${TERR}
      void main(){ vec2 w=wrap2(aO.xz*${W.toFixed(1)},${W.toFixed(1)}); float d=length(w-uCam.xz),h=mix(${lo},${hi},aO.y)*smoothstep(${(W * .5).toFixed(1)},${(W * .36).toFixed(1)},d)*(${inner.toFixed(1)}>0.?smoothstep(${inner.toFixed(1)},${(inner * 1.8 + .01).toFixed(2)},d):1.),v=uv.y; float gust=texture2D(tN,w*.012+vec2(uTime*.013,uTime*.006)).r-.42;
        vec3 p=vec3(position.x,position.y*h,0.); float b=(.1+.35*aO.w+gust*1.1)*h*v*v; float a=aO.w*50.; p.xz=rot(a)*vec2(p.x,p.z+b*.5)+vec2(gust*.9,-.35*gust)*h*v*v; p.y-=b*b*.5;
        vec2 away=(w-uCam.xz)/max(d,.001); p.xz+=away*smoothstep(.75,.05,d)*.8*smoothstep(0.,.25,v); 
        vW=vec3(w.x,terr(w).r*uAmp-.02,w.y)+p; vN=vec3(sin(a),.6,cos(a)); vH=v; vS=aO.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `varying vec3 vW,vN; varying float vH,vS; void main(){ vec3 V=normalize(cameraPosition-vW),a=mix(vec3(.07,.16,.04),mix(vec3(.2,.38,.09),vec3(.56,.54,.24),fract(vS*9.)),vH); vec3 c=lit(a,normalize(vN))*(.5+.7*vH); c+=a*uSunC*(.25+1.3*pow(max(dot(-V,uSun),0.),3.))*vH; gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`, T.u, DS));
    g.add(blades(15000, 11, .012, '.28', '.72', 5), blades(14000, 46, .04, '.35', '.8', 2, 3.2), blades(12000, 6, .009, '.05', '.2', 2));
    const pet = [[ribbon(.012, 1, 3, .3), 0]]; for (let i = 0; i < 9; i++) pet.push([ribbon(.03, .15, 3, -1.1).rotateX(1.15).translate(0, 1, 0).rotateY(i / 9 * TAU), 1]); pet.push([blob(.036, 0, 1.012, 0, .6), 2]);
    g.add(scatter(merge(pet), N(560), mat(`attribute vec4 aO; attribute float aK; varying vec3 vW,vN; varying float vK,vS; varying vec2 vU; ${TERR} void main(){ vec2 w=wrap2(aO.xz*22.,22.); float d=length(w-uCam.xz),s=mix(.36,.8,aO.y)*smoothstep(11.,8.,d); float gu=texture2D(tN,w*.012+vec2(uTime*.013,uTime*.006)).r-.42; vec3 p=position; if(aK>.5) p.xz=p.xz*(.8+.5*aO.y)*(1.+.08*sin(uTime*.7+aO.w*30.)); p*=s; p.xz=rot(aO.w*30.)*p.xz; p.xz+=(vec2(gu,-.35*gu)*.7+(w-uCam.xz)/max(d,.01)*smoothstep(.7,.05,d)*.7)*position.y*position.y; vW=vec3(w.x,terr(w).r*uAmp-.02,w.y)+p; vN=normal; vK=aK; vS=aO.w; vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `varying vec3 vW,vN; varying float vK,vS; varying vec2 vU; void main(){ vec3 a=vec3(.15,.34,.07); float q=fract(vS*7.); if(vK>.5) a=q<.62?vec3(1.,.74,.06):q<.86?vec3(.45,.36,.85):vec3(.95,.93,.88); if(vK>.5&&vK<1.5) a*=.55+.6*vU.y; if(vK>1.5) a=q<.62?vec3(.78,.42,.03):vec3(.85,.7,.25); vec3 V=normalize(cameraPosition-vW); vec3 c=lit(a,vec3(0.,1.,0.))+a*uSunC*.5*pow(max(dot(-V,uSun),0.),2.); gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`, T.u, DS)));
  }
  { const h = site.y(0, 0); meadow.add(flyers(9, 9, .05, h + .2, h + 1.6, 14, 'c=mix(vec3(.95,.62,.12),vec3(.9,.92,.95),step(.5,vS)); c=mix(c,vec3(.06,.04,.05),smoothstep(.7,.95,vX)); c*=.55+uSunC*.5;', .22)); }

  const eagles = flyers(3, 700, 2.3, 420, 560, 1.1, 'c=mix(vec3(.13,.1,.08),vec3(.85),step(.96,1.-vX))*(.5+uHor*.5);', 11); land.add(eagles);
  // ================= the sea surface
  const seaTop = new THREE.Group(), cg = seaTop; root.add(seaTop); {
    const R = 84, A = 120, p = new Float32Array((R + 1) * A * 3), ix = []; for (let i = 0; i <= R; i++) for (let j = 0; j < A; j++) { const r = i ? .25 * (120000 / .25) ** ((i - 1) / (R - 1)) : 0, a = j / A * TAU; p.set([cos(a) * r, 0, sin(a) * r], (i * A + j) * 3); if (i < R) { const k = i * A + j, l = i * A + (j + 1) % A; ix.push(k, l, k + A, l, l + A, k + A); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(ix);
    const WAVES = `vec3 wv(vec2 p,float r,out vec3 N){ vec3 o=vec3(0.); vec2 d; N=vec3(0.,1.,0.); for(int i=0;i<6;i++){ float k=i==0?.085:i==1?.14:i==2?.24:i==3?.43:i==4?.8:1.5,am=i==0?.42:i==1?.27:i==2?.15:i==3?.08:i==4?.042:.02,an=i==0?.3:i==1?-.35:i==2?.9:i==3?-1.:i==4?.1:1.6; d=vec2(sin(an),cos(an)); am*=smoothstep(26./k,9./k,r); float f=k*dot(d,p)+sqrt(9.8*k)*uTime*.8; o.y+=am*sin(f); o.xz+=d*am*.7*cos(f); N.xz-=d*k*am*cos(f); } return o; }`;
    const m = new THREE.Mesh(g, mat(`${WAVES} varying vec3 vW,vN; varying float vY; void main(){ vec3 p=position; p.xz+=uCam.xz; vec3 o=wv(p.xz,length(position.xz),vN); vY=o.y; vW=p+o; { float rr=length(position.xz); vW.y-=rr*rr/12742000.; } gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      `${RIPPLE} varying vec3 vW,vN; varying float vY; void main(){ vec3 V=vW-cameraPosition; float l=length(V); V/=l; float far=1./(1.+l*.0022),n1=texture2D(tN,vW.xz*.0021+uTime*.0006).r; vec2 r=ripple(vW.xz,l)*1.7+(texture2D(tN,vW.xz*.43+uTime*.03).rb-.5)*smoothstep(50.,4.,l)*.8; vec3 N=normalize(vec3(vN.x+r.x*.42*far,1.,vN.z+r.y*.42*far)); vec3 R=reflect(V,N); R.y=abs(R.y); float f=.03+.97*pow(1.-max(dot(-V,N),0.),4.8);
        vec3 deep=mix(vec3(.012,.07,.1),vec3(.02,.12,.15),n1); vec3 c=deep*(uSunC*.7+uTop*.6)+vec3(.04,.3,.28)*uSunC*max(0.,vY+.35)*.32*smoothstep(90.,8.,l); c=mix(c,sky(R),f*.92)+uSunC*pow(max(dot(R,uSun),0.),130.)*1.; float fo=smoothstep(.72,.92,vY*.5+texture2D(tN,vW.xz*.06).b)*smoothstep(260.,30.,l); c=mix(c,vec3(.85,.92,.94)*(uSunC*.8+.15),fo*.7); gl_FragColor=vec4(grade(fogged(c,vW)),1.); }`, {}, DS)); m.frustumCulled = false; cg.add(m);
  }
  const gulls = flyers(16, 300, .85, 26, 90, 2.6, 'c=mix(vec3(.93,.94,.95),vec3(.32,.35,.4),smoothstep(.5,.9,vX))*(.35+uHor*.6);', 7); seaTop.add(gulls);

  // ================= around the globe: a coarse map underneath, clouds, air, sun and moon
  const uM = { value: new THREE.Matrix3() }, uC = { value: new THREE.Vector3() }, uRad = { value: 1 }, uCl = { value: 0 }, uAir = { value: 0 }, U = { uM, uC, uRad, uCl, uAir }, tE = own('earth.jpg'), tCl = photo('clouds', headset ? 3072 : 4096), tNight = photo('night', headset ? 3072 : 4096), tMoon = photo('moon', 2048); E.u.tNight = tNight;
  const sph = new THREE.SphereGeometry(1, 256, 180), LL = `vec2 ll(vec3 d){ return vec2(atan(d.x,d.z)/6.2831853+.5,.5-asin(clamp(d.y,-1.,1.))/3.14159265); }`, HD = `uniform mat3 uM; uniform vec3 uC; uniform float uRad,uCl,uAir; varying vec3 vW,vN; ${LL}`, shell = (k, fs, u, o, ro) => { const m = new THREE.Mesh(sph, mat(`${HD} void main(){ vN=normal; vW=uC+normal*uRad*${k}; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`, HD + fs, { ...U, ...u }, o)); m.frustumCulled = false; m.renderOrder = ro; root.add(m); return m; };
  const under = shell('.9972', `uniform sampler2D tE; void main(){ vec3 N=normalize(vN),V=normalize(vW-cameraPosition); vec3 a=textureLod(tE,ll(uM*N),0.).rgb*1.2; float day=smoothstep(-.1,.22,dot(N,uSun)),mu=max(dot(-V,N),0.); vec3 c=a*day; c=mix(c,vec3(.34,.58,.95)*day,.05+.8*pow(1.-mu,3.4)); gl_FragColor=vec4(grade(c),1.); }`, { tE }, {}, -3);
  const cloudS = shell('1.0014', `uniform sampler2D tC; void main(){ vec3 N=normalize(vN),V=normalize(vW-cameraPosition),d=uM*N; vec2 u=ll(d); u.x+=uTime*.00006; vec2 dx=vec2(1./4096.,0.); float h=textureLod(tC,u,0.).r*.5+(textureLod(tC,u+dx,0.).r+textureLod(tC,u-dx,0.).r)*.25,n=texture2D(tN,d.xz*9.+d.y*6.).r,n2=texture2D(tN,d.xy*31.+d.z*17.).b,n3=texture2D(tN,d.zy*83.+d.x*47.).b; float a=smoothstep(.14,.8,h+((n-.5)*.35+(n2-.5)*.3+(n3-.5)*.2)*smoothstep(.02,.35,h)); float mu=max(dot(-V,N),0.),e=dot(N,uSun),day=smoothstep(-.12,.35,e); vec3 c=vec3(1.)*(day*1.04+.01)+vec3(1.,.4,.16)*exp(-pow(e*7.-.3,2.))*.35; c=mix(c,vec3(.45,.66,.98)*day,.5*pow(1.-mu,3.)); gl_FragColor=vec4(grade(c),a*.88*uCl*smoothstep(0.,.14,mu+.03)); }`, { tC: tCl }, ALPHA, 2);
  const air = shell('1.05', `void main(){ vec3 V=normalize(vW-cameraPosition),o=cameraPosition-uC; float b=min(dot(o,V),0.); vec3 q=o-V*b; float h=length(q)/uRad-1.; vec3 N=normalize(q); float e=dot(N,uSun),day=smoothstep(-.22,.3,e); float g=exp(-max(h,0.)*190.); vec3 c=mix(vec3(1.,.36,.12),vec3(.28,.58,1.),smoothstep(-.02,.28,e))*g*day*1.3; c+=vec3(.12,.5,.28)*exp(-pow((h-.0145)*330.,2.))*.1*(1.-day); gl_FragColor=vec4(c*uAir,1.); }`, {}, { ...ADD, side: THREE.BackSide }, 3);
  const sunQ = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(`uniform vec3 uDir; uniform float uSz; varying vec2 vU; void main(){ vU=position.xy; vec3 r=normalize(cross(vec3(0.,1.,0.),uDir)+1e-5),u=cross(uDir,r); vec4 p=projectionMatrix*viewMatrix*vec4(cameraPosition+(uDir+(r*position.x+u*position.y)*uSz)*200.,1.); p.z=p.w*.99995; gl_Position=p; }`, `uniform float uVis,uGl,uSpace; varying vec2 vU; void main(){ float r=length(vU); float d=smoothstep(.0135,.0118,r); float g=exp(-r*26.)*.9+exp(-r*7.)*.3*(.5+.5*uSpace)+.012/(r+.02)*smoothstep(1.,.2,r)*uSpace; float an=atan(vU.y,vU.x); g*=1.+.18*uSpace*pow(abs(cos(an*3.)),30.); vec3 c=uSunC*(uGl>.5?g*uVis*smoothstep(1.,.7,r):d*3.); gl_FragColor=vec4(c,1.); }`, { uDir: G.uSun, uSz: { value: .39 }, uVis: { value: 1 }, uGl: { value: 0 }, uSpace: E.u.uSpace }, { ...ADD, ...DS })), glare = new THREE.Mesh(sunQ.geometry, sunQ.material.clone()); glare.material.uniforms = { ...sunQ.material.uniforms, uGl: { value: 1 }, uVis: { value: 1 } }; glare.material.depthTest = false; for (const m of [sunQ, glare]) { m.frustumCulled = false; m.renderOrder = m === glare ? 5 : 1; root.add(m); }
  const uMd = { value: new THREE.Vector3(0, 1, 0) }, uMs = { value: 1 }, moon = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat(`uniform vec3 uMd; varying vec3 vN; varying vec2 vU; void main(){ vN=normal; vU=vec2(uv.x,1.-uv.y); vec4 p=projectionMatrix*viewMatrix*vec4(cameraPosition+uMd*200.+position*1.95,1.); p.z=p.w*.9999; gl_Position=p; }`, `uniform sampler2D tP; uniform vec3 uMs3; uniform float uMs; varying vec3 vN; varying vec2 vU; void main(){ gl_FragColor=vec4(min(vec3(1.),texture2D(tP,vU).rgb*(smoothstep(-.03,.5,dot(normalize(vN),uMs3))*2.1+.012))*uMs,1.); }`.replace('uMs3; uniform float uMs;', 'uMs3; uniform float uMs;'), { tP: tMoon, uMd, uMs, uMs3: G.uSun }, { ...ADD })); moon.frustumCulled = false; moon.renderOrder = 1; root.add(moon);

  // ================= paths
  E.anchor(landN, landF);
  const gp = track([[0, 45.6838, -121.912, 900], [12, 45.6912, -121.884, 640], [28, 45.7045, -121.842, 420], [46, 45.7082, -121.802, 330], [60, 45.7030, -121.766, 300], [72, 45.6985, -121.739, 480], [84, 45.7035, -121.7175, 800], [94, 45.7100, -121.7062, 900], [103, 45.71335, -121.7010, 830], [111, 45.71372, -121.70005, 800], [138, 45.71385, -121.6997, 800], [152, 45.7146, -121.6975, 990], [166, 45.7165, -121.692, 1600]].map(([t, a, b, h]) => [t, ...E.toWorld(dirOf(a, b), h)]));
  const agl = track([[96, 95], [104, 44], [108, 17], [111, 5], [118, .55], [124, .36], [136, .42], [141, 3], [148, 45]]);
  const pGorge = palette([[0, { top: '#4a78b4', hor: '#f0dcc4', bot: '#8a8f8c', sun: '#ffd2a0', dir: [.55, .3, -.8], fog: .00006, cloud: .7 }], [.4, { top: '#3a74bc', hor: '#d6e2ea', bot: '#7f8c90', sun: '#fff0d2', dir: [.62, .52, -.6], fog: .00005, cloud: .6 }], [.75, { top: '#4a80bc', hor: '#f0e2c4', bot: '#7d8670', sun: '#ffdfa6', dir: [.42, .3, -.86], fog: .00006, cloud: .6 }], [1, { top: '#5a88be', hor: '#f4ece2', bot: '#aab0b4', sun: '#ffe4bc', dir: [.42, .32, -.86], fog: .0002, cloud: .5 }]]);
  const pCoast = palette([[0, { top: '#5a8cc4', hor: '#eef0ee', bot: '#a4acb0', sun: '#fff0d8', dir: [-.5, .42, -.75], fog: .00016, cloud: .6 }], [.3, { top: '#3c7cc0', hor: '#dfe9ec', bot: '#8a9aa2', sun: '#fff2d6', dir: [-.45, .4, -.8], fog: .00005, cloud: .7 }], [1, { top: '#3f78b4', hor: '#f4dcc0', bot: '#6a8a94', sun: '#ffdcae', dir: [-.35, .24, -.9], fog: .00006, cloud: .8 }]]);
  const cp = track([[0, 45.9005, -123.915, 1500], [10, 45.8975, -123.932, 820], [24, 45.8900, -123.956, 330], [35, 45.8858, -123.9705, 115], [46, 45.8825, -123.9825, 38], [56, 45.8808, -123.9885, 9], [63, 45.8803, -123.9900, .2]]);
  const op = track([[0, 45.879, -124.02, Math.log(.12), 82], [3, 45.879, -124.0197, Math.log(14), 82], [10, 45.8795, -124.017, Math.log(330), 80], [18, 45.885, -124.0, Math.log(1700), 76], [28, 45.95, -123.8, Math.log(7000), 72], [40, 46.3, -122.6, Math.log(42e3), 74], [52, 46.6, -118, Math.log(2.2e5), 82], [66, 46, -106, Math.log(8.2e5), 90], [82, 43.5, -84, Math.log(1.75e6), 92], [110, 43, -28, Math.log(2.1e6), 90], [138, 42, 26, Math.log(2.1e6), 95], [166, 34, 80, Math.log(2.3e6), 95], [180, 30, 98, Math.log(9e6), 90], [196, 26, 108, Math.log(7e7), 80]]);
  const guided = { // each returns where you are, how high, and which way the path faces
    gorge(t) { if (E.at !== 'land') { E.anchor(landN, landF); E.at = 'land'; } let [x, y, z] = gp(t); const b = ss(94, 104, t) * (1 - ss(140, 149, t)); if (b > 0) y = lerp(y, site.y(x, z) + agl(t)[0], b); const [n, h] = E.toEarth([x, y, z]); return { n, alt: h, f: E.f }; },
    coast(t) { const [a, b, h] = cp(t); return { n: dirOf(a, b), alt: h, f: beachF }; },
    orbit(t) { const [a, b, h, d] = op(t), n = dirOf(a, b); return { n, alt: Math.exp(h), f: headOf(n, d * D2) }; }
  };
  const SUN = dirOf(9, 176), MOON = dirOf(6, -30); let sunE = SUN; const art = new THREE.Vector3(), CLR = { t: new THREE.Color(), h: new THREE.Color(), b: new THREE.Color(), s: new THREE.Color() };
  // light and air for any height and hour
  function sky(alt, n) {
    const se = V.dot(n, sunE), d = ss(-.14, .16, se), gold = Math.exp(-(((se - .05) / .13) ** 2)), sp = ss(14e3, 1e5, alt), m = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)), k = 1 - sp;
    const hor = m([.035, .055, .11], m([.82, .9, .95], [.98, .72, .5], gold * .85), d), top = m([.008, .012, .035], m([.2, .45, .77], [.26, .4, .68], gold), d), sun = m([0, 0, 0], m([1, .95, .85], [1, .66, .4], gold), ss(-.1, .05, se));
    return { top: m(top, [.002, .003, .008], sp), hor: m(hor, [.003, .005, .013], sp), bot: m(m([.02, .03, .05], [.5, .56, .6], d), [.002, .003, .008], sp), sun: m(sun, [1, .96, .9], sp), dir: E.dirToWorld(sunE), fog: 5.5e-5 * Math.exp(-alt / 7000) + 2.5e-6 * k, stars: Math.max(sp * .9, 1 - ss(-.2, 0, se)), cloud: .7 * k * ss(9000, 2500, alt) };
  }
  let mixK = 1; const cur = {};
  function light(o, dt) { // glide from one light to the next instead of switching
    mixK = Math.min(1, mixK + dt / 5); const k = mixK >= 1 ? 1 : 1 - Math.exp(-dt * 1.1); for (const q of ['top', 'hor', 'bot', 'sun', 'dir']) cur[q] = cur[q] ? cur[q].map((v, i) => lerp(v, o[q][i], k)) : o[q].slice(); for (const q of ['fog', 'stars', 'cloud']) cur[q] = lerp(cur[q] ?? o[q], o[q], k); setPal(cur);
  }
  const readPal = () => ({ top: G.uTop.value.toArray(), hor: G.uHor.value.toArray(), bot: G.uBot.value.toArray(), sun: G.uSunC.value.toArray(), dir: G.uSun.value.toArray(), fog: G.uFog.value, stars: G.uStars.value, cloud: G.uCloud.value });
  // place the world around a traveller at (n, alt); returns scale and head-down angle
  function place(P, leg, t, dt, free) {
    const far = Math.acos(Math.min(1, V.dot(P.n, E.n))) * ER; if (P.alt > 2000 || far > 25000) { E.anchor(P.n, P.f); E.at = null; } E.S = P.alt > 2000 ? 2000 / P.alt : 1; const S = E.S, w = E.toWorld(P.n, P.alt).map(v => v * S);
    let o; if (!free && leg === 'gorge' && E.at === 'land') { pGorge(t / 160); o = readPal(); if (t > 100 && t < 146) o.fog *= 1.3; sunE = V.norm(E.dirToEarth(o.dir)); } else if (!free && leg === 'coast') { pCoast(t / 63); o = readPal(); const b = frame(beachN, beachF); sunE = V.norm(b(o.dir)); o.dir = E.dirToWorld(sunE); } else { sunE = SUN; if (free) { const e = V.dot(P.n, SUN), w = ss(3.5e5, 3e4, P.alt) * ss(.62, .3, e); if (w > 0) { let f = V.add(SUN, P.n, -e); if (V.len(f) < .05) f = P.f; sunE = V.norm(V.add(V.mul(SUN, 1 - w), V.add(V.mul(V.norm(f), .8), P.n, .6), w)); } } o = sky(P.alt, P.n); } // dive anywhere and the day comes with you
    light(o, dt); G.uFog.value /= S;
    const sp = ss(18e3, 1.3e5, P.alt), onSea = P.alt < 2000 && !(leg === 'gorge' && !free && E.at === 'land'); E.u.uS.value = S; E.u.uSpace.value = sp; E.u.uNight.value = 1; E.u.uLow.value = onSea ? 1 : 0; seaTop.visible = onSea; gulls.visible = onSea && P.alt < 400;
    const atLand = E.at === 'land', dl = Math.hypot(w[0], w[2]); land.visible = atLand && P.alt < 2000; siteMesh.visible = siteReady && dl < 3000; meadow.visible = dl < 230 && P.alt - base < 420; E.u.uSiteOn.value = atLand && siteReady ? 1 : 0; E.u.uSite.value.set(0, 0, 200, 0); E.u.uRiver.value = Math.acos(Math.min(1, V.dot(P.n, landN))) * ER < 6e4 ? 24.6 : -1e5;
    uC.value.set(0, -ER * S, 0); uRad.value = ER * S; uM.value.set(E.x[0], E.n[0], E.zed[0], E.x[1], E.n[1], E.zed[1], E.x[2], E.n[2], E.zed[2]); under.visible = true; uCl.value = ss(26e3, 9e4, P.alt); cloudS.visible = uCl.value > .001; uAir.value = ss(15e3, 7e4, P.alt); air.visible = uAir.value > .001;
    const dip = Math.acos(ER / (ER + Math.max(1, P.alt))), se = Math.asin(V.dot(P.n, sunE)); glare.material.uniforms.uVis.value = ss(-dip - .02, -dip + .03, se); sunQ.visible = se > -dip - .05; const md = E.dirToWorld(MOON); uMd.value.set(...md); uMs.value = Math.max(.35, G.uStars.value); moon.visible = Math.asin(V.dot(P.n, MOON)) > -dip - .06;
    return { w, S, tilt: Math.max(0, dip - lerp(-.02, .19, ss(.45, 1.1, Math.PI / 2 - dip))) * ss(2e4, 3e5, P.alt), dip };
  }
  const frame = (n, f) => { const x = V.cross(f, n), z = V.mul(f, -1); return d => V.add(V.add(V.mul(x, d[0]), n, d[1]), z, d[2]); };
  return { E, root, guided, place, site, landN, beachN, beachF, SUN, blend() { mixK = 0; }, snap() { mixK = 1; for (const k in cur) delete cur[k]; } };
}
