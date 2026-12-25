// KAAN simülatörü: gökyüzü, arazi, meydan, köyler, bulutlar ve izler.
// Uçak hep sahnenin merkezinde durur; dünya onun etrafında kayar (uzak mesafede titreme olmaz).
window.K = window.K || {};
(function () {
  'use strict';
  const T = THREE, P = 40000, HN = 1024, CS = 2500, CT = K.city, RWY = CT ? CT.elev : 841, HDG = CT ? CT.hdg : 30 * Math.PI / 180, FX = CT ? CT.fx : 0, FZ = CT ? CT.fz : 0, RL = CT ? CT.len : 3000, RW = CT ? CT.wid : 45;
  K.RWY = RWY; K.HDG = HDG; K.PERIOD = P; K.FX = FX; K.FZ = FZ; K.RL = RL;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, sm = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const mod = (a, n) => ((a % n) + n) % n;

  // Tekrarlanabilir gürültü
  function lattice(n, seed) { const a = new Float32Array(n * n); let s = seed * 7919 + 17; for (let i = 0; i < a.length; i++) { s = Math.imul(s ^ (s >>> 15), 2246822519) + 374761393 | 0; const t = Math.imul(s ^ (s >>> 13), 3266489917); a[i] = ((t ^ (t >>> 16)) >>> 0) / 4294967295; } return a; }
  function addNoise(out, N, n, amp, seed, f) {
    const L = lattice(n, seed), k = n / N;
    const X0 = new Int32Array(N), X1 = new Int32Array(N), FX = new Float32Array(N);
    for (let x = 0; x < N; x++) { const u = x * k, i = Math.floor(u), t = u - i; X0[x] = i % n; X1[x] = (i + 1) % n; FX[x] = t * t * t * (t * (t * 6 - 15) + 10); }
    for (let y = 0; y < N; y++) { const a = X0[y] * n, b = X1[y] * n, fy = FX[y]; for (let x = 0; x < N; x++) { const p = L[a + X0[x]], q = L[a + X1[x]], r = L[b + X0[x]], s = L[b + X1[x]], fx = FX[x]; const v = p + (q - p) * fx + (r - p) * fy + (p - q - r + s) * fx * fy; out[y * N + x] += amp * (f ? f(v) : v); } }
  }

  // ---------- Yükseklik haritası ----------
  const H = new Float32Array(HN * HN), rock = new Float32Array(HN * HN);
  function buildHeight() {
    const mask = new Float32Array(HN * HN), hill = new Float32Array(HN * HN), rid = f => 1 - Math.abs(f * 2 - 1);
    addNoise(mask, HN, 5, 0.75, 4); addNoise(mask, HN, 11, 0.25, 9);
    addNoise(rock, HN, 14, 0.5, 21, v => rid(v) ** 1.25); addNoise(rock, HN, 29, 0.27, 22, v => rid(v) ** 1.4); addNoise(rock, HN, 61, 0.13, 23, rid); addNoise(rock, HN, 127, 0.065, 24, rid); addNoise(rock, HN, 255, 0.03, 25); addNoise(rock, HN, 511, 0.012, 26);
    addNoise(hill, HN, 23, 0.6, 31); addNoise(hill, HN, 51, 0.28, 32); addNoise(hill, HN, 113, 0.12, 33);
    for (let y = 0; y < HN; y++) for (let x = 0; x < HN; x++) {
      const i = y * HN + x, dx = (x > HN / 2 ? x - HN : x) * P / HN, dy = (y > HN / 2 ? y - HN : y) * P / HN, d = Math.hypot(dx, dy);
      const far = sm(5200, 13500, d), m = sm(0.44, 0.66, mask[i]) * far, hl = sm(2600, 6500, d);
      H[i] = RWY + hl * (sm(0.25, 0.9, hill[i]) * 260 - 40) * (0.5 + m) + m * (150 + rock[i] * 1180);
    }
  }
  K.ground = CT ? CT.ground : function (x, z) {
    const u = mod(x, P) / P * HN, v = mod(z, P) / P * HN, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = i % HN, b = (i + 1) % HN, c = (j % HN) * HN, d = ((j + 1) % HN) * HN;
    return (H[c + a] * (1 - f) + H[c + b] * f) * (1 - g) + (H[d + a] * (1 - f) + H[d + b] * f) * g;
  };

  // ---------- Işık ön ayarları ----------
  const PRE = K.SKIES = {
    ilk: { name: 'İlk uçuş, kış ikindisi', el: 17, az: 236, sun: '#ffe3c4', si: 2.5, zen: '#6f8399', mid: '#aab4bf', hor: '#cfcac6', glow: '#ffc7a0', gnd: '#6e6558', amb: '#a9b6c6', ai: 1.15, cov: 0.78, cu: 0.35, vc: 0.4, haze: 1 / 21000, exp: 0.92, env: 0.9 },
    acik: { name: 'Açık öğle', el: 52, az: 160, sun: '#fff6e6', si: 3.4, zen: '#1f5fae', mid: '#6ea6d8', hor: '#c3d7e6', glow: '#fff3da', gnd: '#787670', amb: '#9dbbe0', ai: 1.0, cov: 0.32, cu: 1, vc: 0.5, haze: 1 / 30000, exp: 0.86, env: 0.85 },
    batim: { name: 'Gün batımı', el: 5.5, az: 268, sun: '#ffae6b', si: 2.9, zen: '#3b4f78', mid: '#9a8a98', hor: '#f0a26c', glow: '#ff9a4a', gnd: '#54453d', amb: '#8a87a6', ai: 0.85, cov: 0.55, cu: 0.6, vc: 0.46, haze: 1 / 22000, exp: 0.95, env: 0.85 },
    gece: { name: 'Mehtaplı gece', el: 38, az: 120, sun: '#b9cdf2', si: 0.42, zen: '#070d1c', mid: '#111b30', hor: '#26344c', glow: '#5a6c8c', gnd: '#0c1016', amb: '#2c3d5e', ai: 0.42, cov: 0.35, cu: 0.6, vc: 0.42, haze: 1 / 24000, exp: 1.25, env: 1.0, night: 1 }
  };
  const GP = K.gpu, uf = v => GP ? GP.uniform(v) : { value: v }; // GP: WebGPU motoru açıksa gpu.js
  const U = K.U = { uSun: uf(new T.Vector3()), uSunC: uf(new T.Color()), uZen: uf(new T.Color()), uMid: uf(new T.Color()), uHor: uf(new T.Color()), uGlow: uf(new T.Color()), uAmb: uf(new T.Color()), uGnd: uf(new T.Color()), uHaze: uf(1 / 24000), uCov: uf(0.5), uCu: uf(0.5), uNight: uf(0), uTime: uf(0), uOff: uf(new T.Vector3()), uN: { value: null } };
  const COMMON = `
  uniform vec3 uSun,uSunC,uZen,uMid,uHor,uGlow,uAmb,uGnd;uniform float uHaze,uCov,uNight,uTime;uniform vec3 uOff;uniform sampler2D uN;
  vec3 skyBase(vec3 d){float y=max(d.y,0.);vec3 c=mix(uHor,uMid,1.-exp(-y*7.));c=mix(c,uZen,1.-exp(-y*2.1));
    float s=max(dot(d,uSun),0.);vec3 h=normalize(vec3(uSun.x,0.,uSun.z));float a=max(dot(normalize(vec3(d.x,0.0001,d.z)),h),0.);
    c+=uGlow*(pow(s,6.)*.16+pow(s,60.)*.35)*(1.-uNight*.6);c=mix(c,uGlow,pow(a,4.)*exp(-y*9.)*.30*(1.-uNight*.7));return c;}
  vec3 fogMix(vec3 c,vec3 rel){float D=length(rel);vec3 d=rel/D;float f=1.-exp(-pow(D*uHaze,1.45));vec3 h=skyBase(normalize(vec3(d.x,max(d.y,.012),d.z)));return mix(c,h,f);}`;

  // ---------- Gürültü dokusu ----------
  function noiseTex() {
    const N = 256, out = new Uint8Array(N * N * 4);
    [[4, 8, 16, 32, 64], [8, 16, 32, 64, 128], [16, 32, 64, 128, 256], [64, 128, 256]].forEach((oc, k) => { const a = new Float32Array(N * N); let am = 1, tot = 0; oc.forEach((n, i) => { addNoise(a, N, n, am, 50 + k * 9 + i); tot += am; am *= 0.52; }); for (let i = 0; i < a.length; i++) out[i * 4 + k] = clamp(((a[i] / tot - 0.5) * 1.75 + 0.5) * 255, 0, 255); });
    const t = new T.DataTexture(out, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  }

  // Dönük kutular (x, taban, z, açı, en, yükseklik, boy, -) ile nokta kümesi kesişiyor mu
  const hitBoxes = K.hitBoxes = (d, x, y, z, pts, R) => { for (let k = 0; k < d.length; k += 8) { const X = x - d[k], Z = z - d[k + 2], r = (d[k + 4] + d[k + 6]) * 0.5 + R; if (X > r || X < -r || Z > r || Z < -r || y - R > d[k + 1] + d[k + 5] + 4) continue; const c = Math.cos(d[k + 3]), s = Math.sin(d[k + 3]), hw = d[k + 4] / 2 + 0.3, hd = d[k + 6] / 2 + 0.3, tp = d[k + 1] + d[k + 5] + (d[k + 5] > 34 ? 0.4 : Math.min(d[k + 4], d[k + 6]) * 0.1); for (let i = 0; i < pts.length; i += 3) { const a = X + pts[i], b = Z + pts[i + 2], q = y + pts[i + 1]; if (q < tp && q > d[k + 1] && Math.abs(a * c - b * s) < hw && Math.abs(a * s + b * c) < hd) return true; } } return false; };
  const hangars = [];
  K.buildWorld = function (scene, renderer, hi) {
    if (!CT) buildHeight(); U.uN.value = noiseTex();
    const W = {}, fwd = new T.Vector3();

    // --- Gökyüzü kubbesi
    const skyM = GP ? GP.sky(U) : new T.ShaderMaterial({
      uniforms: U, side: T.BackSide, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: `varying vec3 vD;${COMMON}
      float cl(vec2 p){vec4 a=texture2D(uN,p*.045+uTime*.00008);vec4 b=texture2D(uN,p.yx*vec2(.16,.05)+.3);return a.r*.62+b.g*.26+texture2D(uN,p*.31).b*.12;}
      void main(){vec3 d=normalize(vD);vec3 c=skyBase(d);
        if(d.y>.002){vec2 p=d.xz/(d.y+.09)*1.1+uOff.xz*.00003;mat2 R=mat2(.94,-.34,.34,.94);p=R*p;p.x*=.42;
          float n=cl(p*2.1),th=mix(.72,.33,uCov);float a=smoothstep(th,th+.26,n);float sh=cl(p*2.1+normalize(uSun.xz+1e-4)*.16);
          float lit=clamp(.62+(n-sh)*2.2,0.,1.);vec3 dark=mix(uZen,uMid,.55)*.86,br=mix(uMid,vec3(1.)*max(uHor.r,uMid.r),.5)*1.12+uGlow*pow(max(dot(d,uSun),0.),5.)*.5;
          vec3 cc=mix(dark,br,lit);cc=mix(cc,mix(uHor,uGlow,.45)*1.06,exp(-d.y*8.)*.75);
          c=mix(c,cc,a*smoothstep(.0,.07,d.y)*.93);}
        float s=dot(d,uSun);float cov=1.-smoothstep(.55,.95,uCov)*.55;c+=uSunC*(smoothstep(.99982,.99994,s)*3.+pow(max(s,0.),900.)*.7)*cov*step(0.,d.y+.02);
        if(uNight>.5&&d.y>0.){vec3 q=floor(d*190.);float h=fract(sin(dot(q,vec3(12.99,78.2,37.7)))*43758.5);c+=step(.9972,h)*smoothstep(.45,0.,length(fract(d*190.)-.5))*vec3(.8,.88,1.)*.8*smoothstep(.02,.2,d.y);}
        if(d.y<0.)c=mix(c,uGnd*(uAmb*.6+uSunC*max(uSun.y,0.)*.35),smoothstep(0.,-.12,d.y));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    });
    const dome = new T.Mesh(new T.SphereGeometry(100, 48, 32), skyM); dome.frustumCulled = false; dome.renderOrder = -10; scene.add(dome);
    const envScene = new T.Scene(), envDome = new T.Mesh(dome.geometry, GP ? GP.sky(U) : skyM.clone()); if (!GP) envDome.material.uniforms = U; envDome.material.toneMapped = false; envScene.add(envDome);
    const pm = new T.PMREMGenerator(renderer); let envRT = null;

    const sun = W.sun = new T.DirectionalLight('#fff', 2); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 80 });
    sun.shadow.mapSize.setScalar(GP ? (hi ? 4096 : 2048) : hi ? 2048 : 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.022; scene.add(sun, sun.target); const hemi = new T.HemisphereLight('#fff', '#888', 1); scene.add(hemi);

    // --- Arazi: örnekli ızgara parçaları, uzaklaştıkça seyrelir
    const hT = CT ? null : new T.DataTexture(H, HN, HN, T.RedFormat, T.FloatType); if (hT) hT.needsUpdate = true;
    const nA = new Uint8Array(HN * HN * 4), cell = P / HN;
    for (let y = 0; y < HN; y++) for (let x = 0; x < HN; x++) { const a = H[y * HN + (x + 1) % HN] - H[y * HN + (x + HN - 1) % HN], b = H[((y + 1) % HN) * HN + x] - H[((y + HN - 1) % HN) * HN + x], l = Math.hypot(a, b, 2 * cell), i = (y * HN + x) * 4; nA[i] = (-a / l * 0.5 + 0.5) * 255; nA[i + 1] = (2 * cell / l * 0.5 + 0.5) * 255; nA[i + 2] = (-b / l * 0.5 + 0.5) * 255; nA[i + 3] = 255; }
    const nT = new T.DataTexture(nA, HN, HN, T.RGBAFormat); nT.wrapS = nT.wrapT = T.RepeatWrapping; nT.magFilter = T.LinearFilter; nT.minFilter = T.LinearMipmapLinearFilter; nT.generateMipmaps = true; nT.anisotropy = 4; nT.needsUpdate = true;
    const terU = Object.assign({ uH: { value: hT }, uNr: { value: nT }, uPy: uf(0) }, U);
    const terM = CT ? CT.terrain(U, COMMON, terU.uPy, CS) : GP ? GP.terrain(U, hT, nT, terU.uPy, HN, CS) : new T.ShaderMaterial({
      uniforms: terU,
      vertexShader: `uniform highp sampler2D uH;uniform float uPy;attribute vec4 aO;varying vec3 vR;varying vec2 vW;varying float vH;
      void main(){vec2 g=position.xz;ivec2 id=ivec2(mod(aO.zw*64.+g+.5,${HN}.));float h=texelFetch(uH,id,0).r-position.y;vec2 l=g*${(CS / 64).toFixed(4)};
        vR=vec3(aO.x+l.x,h-uPy,aO.y+l.y);vW=aO.zw*${CS}.+l;vH=h;gl_Position=projectionMatrix*viewMatrix*vec4(vR,1.);}`,
      fragmentShader: `precision highp float;varying vec3 vR;varying vec2 vW;varying float vH;uniform sampler2D uNr;${COMMON}
      float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
      vec3 pal(float h){return h<.2?vec3(.150,.105,.066):h<.4?vec3(.255,.190,.112):h<.58?vec3(.345,.275,.170):h<.72?vec3(.085,.135,.045):h<.84?vec3(.195,.160,.100):h<.93?vec3(.120,.165,.060):vec3(.42,.36,.25);}
      vec3 fields(vec2 w,float D){
        float reg=texture2D(uN,w/21000.).r;float a=reg<.42?.35:reg<.56?1.1:-.5;float c=cos(a),s=sin(a);vec2 q=mat2(c,-s,s,c)*w;q+=(texture2D(uN,w/5200.).rg-.5)*240.;
        float row=floor(q.y/210.);float wd=150.+h2(vec2(row,3.))*330.;q.x+=h2(vec2(row,9.))*900.;vec2 id=vec2(floor(q.x/wd),row);vec2 f=vec2(fract(q.x/wd)*wd,fract(q.y/210.)*210.);
        float h=h2(id+11.);vec3 col=pal(h);float e=min(min(f.x,wd-f.x),min(f.y,210.-f.y));float fw=max(fwidth(q.x),fwidth(q.y));
        float fur=sin((h>.5?f.x:f.y)*1.1);col*=1.+.05*fur*smoothstep(1.2,.3,fw);
        col=mix(col*.62,col,smoothstep(1.5,4.+fw*2.,e+fw*1.5));
        vec3 avg=mix(vec3(.215,.175,.105),vec3(.135,.140,.070),smoothstep(.35,.7,texture2D(uN,w/9000.).g));col=mix(col,avg,.38);return mix(col,avg,smoothstep(60.,240.,fw));}
      void main(){float D=length(vR);vec3 n=normalize(texture2D(uNr,(vW/${P}.)+${(0.5 / HN).toFixed(8)}).xyz*2.-1.);
        vec2 vP=vW+vec2(vH*.3,-vH*.22);vec4 t1=texture2D(uN,vP/1700.),t2=texture2D(uN,vP/230.),t3=texture2D(uN,vW/31.);float near=smoothstep(2600.,200.,D);
        float slope=1.-n.y;n=normalize(n+vec3(t2.r-.5,0.,t2.g-.5)*.34*smoothstep(16000.,1500.,D));
        vec3 f=fields(vW,D);f*=.72+.56*t1.g;
        vec3 steppe=mix(vec3(.205,.155,.095),vec3(.30,.245,.155),t1.r);steppe=mix(steppe,vec3(.10,.105,.058),smoothstep(.55,.75,t2.b*.45+t1.b*.55)*.8);
        vec3 rk=mix(vec3(.17,.145,.12),vec3(.31,.27,.225),t2.g*.6+t1.g*.4);
        float hilly=smoothstep(.018,.075,slope+(t1.r-.5)*.03);vec3 c=mix(f,steppe,hilly);c=mix(c,rk,smoothstep(.10,.26,slope+(t2.r-.5)*.08));
        float wood=smoothstep(.57,.63,texture2D(uN,vW/6200.+.4).g+.08*(t2.b-.5))*smoothstep(1500.,1150.,vH)*hilly;c=mix(c,vec3(.040,.055,.028)*(.7+.7*t2.b),wood*.85);
        float sn=smoothstep(1330.,1620.,vH+(t1.r-.5)*380.+(t2.g-.5)*160.)*smoothstep(.42,.16,slope);c=mix(c,vec3(.80,.83,.88),sn);
        float rv=abs(texture2D(uN,vW/13000.+.17).r-.5);
        c*=1.+(t3.r-.5)*.5*near+(t2.b-.5)*.22;
        float air=1.-smoothstep(1500.,2100.,length(vW-${P}.*step(${P / 2}.,vW)));c=mix(c,mix(vec3(.30,.245,.13),vec3(.23,.21,.10),t2.g)*(.85+.4*t3.g),air*.8);
        float cs=texture2D(uN,(vW+uSun.xz/max(uSun.y,.12)*-1800.)/15000.+uTime*.0006).r;float shd=1.-smoothstep(.45,.62,cs)*.55*smoothstep(.2,.4,uCov)*(1.-smoothstep(.65,.8,uCov)*.6);
        float dl=max(dot(n,uSun),0.);vec3 L=uSunC*dl*shd*(1.-smoothstep(.6,.95,uCov)*.3)+uAmb*(.55+.45*n.y);
        c=fogMix(c*L*.78,vR);gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    });
    const LOD = [1, 2, 4, 8], meshes = [], RNG = GP ? (hi ? 24 : 14) : hi ? 13 : 10, CAP = Math.max(700, (RNG * 2 + 1) ** 2);
    LOD.forEach((st, li) => {
      const n = 64 / st, p = [], id = [], q = n + 1; for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) p.push(x * st, 0, y * st);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = y * q + x; id.push(a, a + q, a + 1, a + 1, a + q, a + q + 1); }
      const sk = (f) => { const b = p.length / 3; for (let i = 0; i <= n; i++) { const [x, y] = f(i); p.push(x * st, 0, y * st, x * st, 90 * st, y * st); } for (let i = 0; i < n; i++) { const a = b + i * 2; id.push(a, a + 1, a + 2, a + 2, a + 1, a + 3, a, a + 2, a + 1, a + 2, a + 3, a + 1); } }; sk(i => [i, 0]); sk(i => [i, n]); sk(i => [0, i]); sk(i => [n, i]);
      const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(id); const a = new T.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute('aO', a); g.instanceCount = 0;
      const m = new T.Mesh(g, terM); m.frustumCulled = false; m.renderOrder = -5; scene.add(m); meshes.push({ g, a, m });
    });
    const fr = new T.Frustum(), pmx = new T.Matrix4(), sp = new T.Sphere(new T.Vector3(), 2300);
    function terrain(pos, cam) {
      pmx.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pmx); terU.uPy.value = pos.y;
      const ci = Math.floor(pos.x / CS), cj = Math.floor(pos.z / CS), cnt = [0, 0, 0, 0];
      for (let j = -RNG; j <= RNG; j++) for (let i = -RNG; i <= RNG; i++) {
        const ox = (ci + i) * CS - pos.x, oz = (cj + j) * CS - pos.z, cx = ox + CS / 2, cz = oz + CS / 2, d = Math.hypot(cx, cz); if (d > RNG * CS) continue;
        sp.center.set(cx, 1250 - pos.y, cz); if (d > 3000 && !fr.intersectsSphere(sp)) continue;
        const l = d < (hi ? (GP ? 7500 : 5200) : 3800) ? 0 : d < (GP && hi ? 16000 : 10500) ? 1 : d < (GP && hi ? 30000 : 19000) ? 2 : 3, k = cnt[l]++; meshes[l].a.setXYZW(k, ox, oz, CT ? ci + i : mod(ci + i, 16), CT ? cj + j : mod(cj + j, 16));
      }
      meshes.forEach((m, l) => { m.g.instanceCount = cnt[l]; m.m.visible = cnt[l] > 0; m.a.needsUpdate = true; });
    }

    // --- Yer nesneleri için ortak malzeme
    const objM = (map, inst) => GP ? GP.object(U, map, inst) : new T.ShaderMaterial({
      uniforms: Object.assign({ uM: { value: map || null } }, U), polygonOffset: !!map, polygonOffsetFactor: -6, polygonOffsetUnits: -60, defines: Object.assign({}, map ? { MAP: 1 } : {}, inst ? { INST: 1 } : {}),
      vertexShader: `varying vec3 vR,vN,vC;varying vec2 vU;attribute vec3 aC;
      void main(){vU=uv;vC=aC;vec4 p=vec4(position,1.);vec3 n=normal;
      #ifdef INST
      p=instanceMatrix*p;n=mat3(instanceMatrix)*(n/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)));
      #ifdef USE_INSTANCING_COLOR
      if(aC.r>.98)vC=instanceColor;
      #endif
      #endif
      p=modelMatrix*p;vR=p.xyz;vN=normalize(mat3(modelMatrix)*n);gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader: `varying vec3 vR,vN,vC;varying vec2 vU;uniform sampler2D uM;${COMMON}
      void main(){vec3 c=vC;
      #ifdef MAP
      vec4 t=texture2D(uM,vU);if(t.a<.02)discard;c=t.rgb;
      #endif
      vec3 n=normalize(vN);vec3 e=vec3(0.);
      if(uNight>.5&&abs(n.y)<.4&&c.r>.3){vec2 w=floor(vec2(vU.x*7.,vU.y*5.));vec2 q=fract(vec2(vU.x*7.,vU.y*5.));float h=fract(sin(dot(w+floor(vC.xy*91.),vec2(12.9,78.2)))*43758.);e=vec3(1.,.72,.38)*step(.62,h)*step(.25,q.x)*step(q.x,.75)*step(.3,q.y)*step(q.y,.8)*.55;}
      c=c*(uSunC*max(dot(n,uSun),0.)+uAmb*(.6+.4*n.y))*.8+e;c=fogMix(c,vR);
      #ifdef MAP
      gl_FragColor=vec4(c,t.a);
      #else
      gl_FragColor=vec4(c,1.);
      #endif
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`
    });
    const col = (g, f) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), N = g.attributes.normal; for (let i = 0; i < n; i++) { const c = f(N.getY(i)); a.set(c, i * 3); } g.setAttribute('aC', new T.BufferAttribute(a, 3)); return g; };

    // WebGPU'da örnek renkleri ayrı bir öznitelikten okunur
    const tint = im => { if (GP) { im.geometry.setAttribute('aI', new T.InstancedBufferAttribute(im.instanceColor.array.slice(), 3)); im.instanceColor = null; } return im; };

    // --- Mürted'i andıran meydan: 03-21 pisti
    const field = new T.Group(); scene.add(field); field.rotation.y = -HDG;
    { const L = RL, Wd = RW, cv = document.createElement('canvas'); cv.width = 256; cv.height = 4096; const g = cv.getContext('2d'), my = m => (m + L / 2) / L * 4096, mx = m => (m + Wd / 2) / Wd * 256;
      g.fillStyle = '#4b4d50'; g.fillRect(0, 0, 256, 4096); for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${Math.random() > 0.5 ? '20,20,22' : '120,118,112'},${Math.random() * 0.08})`; g.fillRect(Math.random() * 256, Math.random() * 4096, 2 + Math.random() * 30, 10 + Math.random() * 60); }
      g.fillStyle = '#e8e6de'; g.fillRect(mx(-Wd / 2 + 1), 0, 5, 4096); g.fillRect(mx(Wd / 2 - 1.9), 0, 5, 4096);
      for (let m = 120 - L / 2; m < L / 2 - 120; m += 60) g.fillRect(mx(-0.45), my(m), 5, my(m + 33) - my(m));
      for (const e of [-1, 1]) { for (let i = -6; i < 6; i++) { const y0 = my(e * (L / 2 - 12)), y1 = my(e * (L / 2 - 52)); g.fillRect(mx(i * 3.4 + 0.8), Math.min(y0, y1), 10, Math.abs(y1 - y0)); } for (const s of [-1, 1]) { const a = my(e * (L / 2 - 310)), b = my(e * (L / 2 - 360)); g.fillRect(mx(s * 8) - 18, Math.min(a, b), 36, Math.abs(a - b)); }
        g.save(); g.translate(128, my(e * (L / 2 - 76))); g.scale(1, 0.24 * 1); if (e < 0) g.rotate(Math.PI); g.font = '700 130px "Barlow Semi Condensed",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e > 0 ? (CT ? CT.num[0] : '03') : CT ? CT.num[1] : '21', 0, 0); g.restore();
        for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(12,12,13,${0.06 + Math.random() * 0.08})`; const a = my(e * (L / 2 - 500 + Math.random() * 300)); g.fillRect(mx((Math.random() > 0.5 ? 1 : -1) * (2 + Math.random() * 3.5)), a, 6, 60 + Math.random() * 120); } g.fillStyle = '#e8e6de'; }
      const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8;
      const flat = (w, l, x, z, m, y) => { const g = new T.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2); col(g, () => [0.075, 0.078, 0.082]); const o = new T.Mesh(g, m); o.position.set(x, y || 0.12, z); o.renderOrder = -4; field.add(o); return o; };
      flat(Wd, L, 0, 0, objM(tx)).material.transparent = false;
      const cg = document.createElement('canvas'); cg.width = 8; cg.height = 64; const q = cg.getContext('2d'); q.fillStyle = '#5b5c5c'; q.fillRect(0, 0, 8, 64); q.fillStyle = '#c9a72c'; q.fillRect(3.5, 0, 1, 64); const tw = new T.CanvasTexture(cg); tw.colorSpace = T.SRGBColorSpace; const tm = objM(tw);
      flat(20, L - 100, 190, 0, tm, 0.08); for (const z of [80 - L / 2, -500, 500, L / 2 - 80]) { const o = flat(22, 172, 105, z, tm, 0.09); o.rotation.y = Math.PI / 2; } 
      const ca = document.createElement('canvas'); ca.width = ca.height = 64; const r = ca.getContext('2d'); r.fillStyle = '#8b8a85'; r.fillRect(0, 0, 64, 64); r.strokeStyle = '#6f6e6a'; for (let i = 0; i < 64; i += 8) { r.strokeRect(i, -1, 8, 66); r.strokeRect(-1, i, 66, 8); } const ta = new T.CanvasTexture(ca); ta.colorSpace = T.SRGBColorSpace; flat(260, 700, 335, 200, objM(ta), 0.1);
      const bx = col(new T.BoxGeometry(1, 1, 1), y => y > 0.5 ? [0.30, 0.31, 0.32] : [0.99, 0.99, 0.99]); bx.translate(0, 0.5, 0); const hg = new T.InstancedMesh(bx, objM(null, true), 16), o = new T.Object3D(); let k = 0; const c = new T.Color();
      for (const [x, z, w, h, d, cl] of [[500, -60, 70, 19, 90, '#c9ccca'], [500, 50, 70, 19, 90, '#c2c6c5'], [500, 165, 70, 22, 100, '#d4d4ce'], [500, 290, 70, 19, 90, '#c9ccca'], [500, 400, 60, 16, 80, '#b9bdbd'], [500, 500, 60, 16, 80, '#c4c1b8'], [430, -190, 14, 30, 14, '#d8d5cb'], [430, -190, 19, 5, 19, '#4c5358'], [610, 100, 80, 12, 260, '#cdc9bd'], [620, 420, 60, 14, 120, '#c4bfb2']]) { o.position.set(x, k === 7 ? 30 : 0, z); o.scale.set(w, h, d); o.updateMatrix(); hangars.push(x, o.position.y, z, 0, w, h, d, 0); hg.setMatrixAt(k, o.matrix); hg.setColorAt(k++, c.set(cl)); } hg.count = k; hg.frustumCulled = false; field.add(tint(hg));
    }
    // --- Yerleşimler: beyaz bloklar, kiremit çatılar
    const vil = [], CB = CT ? CT.build(scene, objM, U, COMMON, hi) : null, rnd = (() => { let s = 77; return () => { s = Math.imul(s, 1103515245) + 12345 | 0; return ((s >>> 8) & 0xffff) / 65536; }; })();
    { const bg = col(new T.BoxGeometry(1, 1, 1), y => y > 0.5 ? [0.30, 0.095, 0.05] : y < -0.5 ? [0.1, 0.1, 0.1] : [0.99, 0.99, 0.99]); bg.translate(0, 0.5, 0); const m = objM(null, true), o = new T.Object3D(), c = new T.Color(), nV = CT ? 0 : hi ? 46 : 30; let tries = 0;
      while (vil.length < nV && tries++ < 900) {
        const x = rnd() * P, z = rnd() * P, dx = x > P / 2 ? x - P : x, dz = z > P / 2 ? z - P : z, h = K.ground(x, z), R = 300 + rnd() * 700; if (Math.hypot(dx, dz) < 3600 || h > 1050 || Math.abs(K.ground(x + 500, z) - h) > 45 || Math.abs(K.ground(x, z + 500) - h) > 45) continue;
        const n = Math.round(50 + R * 0.24), hs = [], im = new T.InstancedMesh(GP ? bg.clone() : bg, m, n), rot = rnd() * 3; for (let i = 0; i < n; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * R, gx = Math.round(Math.cos(a) * r / 48) * 48 + rnd() * 10, gz = Math.round(Math.sin(a) * r / 40) * 40 + rnd() * 8, wx = gx * Math.cos(rot) + gz * Math.sin(rot), wz = -gx * Math.sin(rot) + gz * Math.cos(rot), big = rnd() < 0.3; o.position.set(wx, K.ground(x + wx, z + wz) - h - 1, wz); o.rotation.y = rot + (rnd() < 0.5 ? 0 : Math.PI / 2); o.scale.set(big ? 16 + rnd() * 8 : 9 + rnd() * 8, big ? 14 + rnd() * 18 : 5 + rnd() * 5, big ? 14 + rnd() * 6 : 8 + rnd() * 6); o.updateMatrix(); hs.push(wx, o.position.y + h, wz, o.rotation.y, o.scale.x, o.scale.y, o.scale.z, 0); im.setMatrixAt(i, o.matrix); c.setHSL(0.09 + rnd() * 0.04, 0.12 + rnd() * 0.25, 0.50 + rnd() * 0.24); im.setColorAt(i, c); }
        im.frustumCulled = false; scene.add(tint(im)); vil.push({ im, x, z, h, R, hs });
      } }

    // --- Bulutlar ve parçacıklar (kameraya dönük dörtgenler)
    const puffC = document.createElement('canvas'); puffC.width = puffC.height = 128; { const g = puffC.getContext('2d'); for (let i = 0; i < 34; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 34, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r * 0.8, q = 12 + rnd() * 20, k = g.createRadialGradient(x, y, 0, x, y, q); k.addColorStop(0, 'rgba(255,255,255,.17)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128); } }
    const pT = new T.CanvasTexture(puffC);
    function puffs(n, cloud) {
      const g = new T.InstancedBufferGeometry(), b = new T.PlaneGeometry(1, 1); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('uv', b.attributes.uv);
      const a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4), c = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(T.DynamicDrawUsage); c.setUsage(T.DynamicDrawUsage); g.instanceCount = n; g.setAttribute('aP', a); g.setAttribute('aQ', c);
      const m = GP ? GP.puffs(U, pT) : new T.ShaderMaterial({
        uniforms: Object.assign({ uT: { value: pT }, uCu: { value: 1 } }, U), transparent: true, depthWrite: false,
        vertexShader: `attribute vec4 aP,aQ;varying vec2 vU,vS;varying vec4 vQ;varying vec3 vR;void main(){vQ=aQ;vU=uv;float a=aQ.x*6.28;vec2 q=position.xy*aP.w;vS=vec2(position.x*cos(a)-position.y*sin(a),position.x*sin(a)+position.y*cos(a));vec4 v=viewMatrix*vec4(aP.xyz,1.);v.xy+=vec2(q.x*cos(a)-q.y*sin(a),q.x*sin(a)+q.y*cos(a))*vec2(${cloud ? '1.5,.8' : '1.,1.'});vR=aP.xyz;gl_Position=projectionMatrix*v;}`,
        fragmentShader: `varying vec2 vU,vS;varying vec4 vQ;varying vec3 vR;uniform sampler2D uT;uniform float uCu;${COMMON}void main(){float t=texture2D(uT,vU).a;float D=length(vR);
          ${cloud ? `float a=smoothstep(.04,.75,t)*vQ.y*uCu*smoothstep(60.,420.,D)*(1.-smoothstep(9500.,14500.,D));float l=clamp(.55+vS.y*.9+vQ.z*.3,0.,1.);vec3 c=mix(uAmb*.62+uMid*.12,uSunC*.36+uAmb*.72,l);c+=uGlow*.25*pow(max(dot(normalize(vR),uSun),0.),6.);c=fogMix(c,vR);` : `float a=t*vQ.y;vec3 c=(uSunC*.3+uAmb*.6)*vQ.z+vec3(1.,.5,.16)*vQ.w*3.;`}
          if(a<.004)discard;gl_FragColor=vec4(c,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
      });
      const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = cloud ? 2 : 4; scene.add(o); return { a, c, m, g, n };
    }
    if (GP) GP.clouds(scene);
    const cu = GP ? { n: 0, m: { uniforms: { uCu: { value: 0 } } } } : puffs(hi ? 560 : 280, true), cuP = [], CW = 26000; { const per = 14; for (let i = 0; i < cu.n / per; i++) { const x = rnd() * CW, z = rnd() * CW, y = 2700 + rnd() * 900, s = 260 + rnd() * 520; for (let k = 0; k < per; k++) { const up = rnd(); cuP.push([x + (rnd() + rnd() - 1) * s * 1.7, y + up * s * 0.3, z + (rnd() - 0.5) * s * 1.7, s * (0.75 + rnd() * 0.7)]); cu.c.setXYZW(i * per + k, rnd() * 0.12 - 0.06, 0.42 + rnd() * 0.3, up, 0); } } }
    const N2 = 420, smk = puffs(N2, false), S = []; let si = 0; for (let i = 0; i < N2; i++) S.push({ l: 0, m: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, a: 0, b: 1, h: 0 });
    W.puff = (x, y, z, vx, vy, vz, s0, s1, life, a, b, hot) => { const p = S[si = (si + 1) % N2]; Object.assign(p, { x, y, z, vx, vy, vz, s0, s1, l: life, m: life, a, b, h: hot || 0 }); };

    // --- Kanat ucu girdapları
    const TN = 46; W.trails = [0, 1].map(() => { const g = new T.BufferGeometry(), p = new Float32Array(TN * 6), a = new Float32Array(TN * 2), id = []; for (let i = 0; i < TN - 1; i++) id.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('aA', new T.BufferAttribute(a, 1)); g.setIndex(id); const m = new T.Mesh(g, GP ? GP.trail() : new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: 'attribute float aA;varying float vA;void main(){vA=aA;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: `varying float vA;${COMMON}void main(){gl_FragColor=vec4(uSunC*.32+uAmb*.7,vA);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); m.frustumCulled = false; m.renderOrder = 4; scene.add(m); return { g, h: [] }; });
    W.trail = (i, x, y, z, str) => { const t = W.trails[i]; t.h.unshift([x, y, z, str]); if (t.h.length > TN) t.h.pop(); };

    W.setSky = id => {
      const s = PRE[id] || PRE.ilk, e = s.el * Math.PI / 180, a = s.az * Math.PI / 180; W.sky = s;
      U.uSun.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); U.uSunC.value.set(s.sun).multiplyScalar(s.si); U.uZen.value.set(s.zen); U.uMid.value.set(s.mid); U.uHor.value.set(s.hor); U.uGlow.value.set(s.glow); U.uGnd.value.set(s.gnd); U.uAmb.value.set(s.amb).multiplyScalar(s.ai); U.uHaze.value = s.haze * (GP ? 0.74 : 1); U.uCov.value = s.cov; U.uNight.value = s.night ? 1 : 0; cu.m.uniforms.uCu.value = GP ? 0 : s.cu; U.uCu.value = s.vc; if (GP) GP.reset();
      sun.color.set(s.sun); sun.intensity = s.si; sun.position.copy(U.uSun.value).multiplyScalar(40); renderer.toneMappingExposure = s.exp;
      const old = envRT; envRT = pm.fromScene(envScene, 0, 0.1, 200); scene.environment = envRT.texture; if (old) old.dispose(); W.envI = s.env * 1.45; hemi.color.set(s.amb); hemi.groundColor.set(s.gnd); hemi.intensity = s.ai * 0.95;
    };

    // Binalar, hangarlar, köprüler ve gemilerle çarpışma. Çarpılan şeyin adını döndürür
    W.hit = (x, y, z, pts, R) => {
      const wr = v => CT ? v : mod(v + P / 2, P) - P / 2, fx = wr(x - FX), fz = wr(z - FZ);
      if (Math.abs(fx) < 2200 && Math.abs(fz) < 2200 && y - R < RWY + 45) { const a = field.rotation.y, c = Math.cos(a), s = Math.sin(a), rot = (u, v) => [u * c - v * s, u * s + v * c], p = new Float32Array(pts.length); for (let i = 0; i < pts.length; i += 3) { const q = rot(pts[i], pts[i + 2]); p[i] = q[0]; p[i + 1] = pts[i + 1]; p[i + 2] = q[1]; } const o = rot(fx, fz); if (hitBoxes(hangars, o[0], y - RWY, o[1], p, R)) return 'Binaya'; }
      if (CT) return CT.hit(x, y, z, pts, R);
      for (const v of vil) { const dx = wr(x - v.x), dz = wr(z - v.z); if (Math.abs(dx) < v.R + 60 && Math.abs(dz) < v.R + 60 && y - R < v.h + 90 && hitBoxes(v.hs, dx, y, dz, pts, R)) return 'Binaya'; }
      return null;
    };

    W.update = (pos, cam, dt, time) => {
      U.uTime.value = time; U.uOff.value.set(GP ? mod(pos.x, P * 2) : pos.x, pos.y, GP ? mod(pos.z, P * 2) : pos.z); dome.position.copy(cam.position);
      terrain(pos, cam);
      const wr = v => mod(v + P / 2, P) - P / 2; CT ? field.position.set(FX - pos.x, RWY - pos.y, FZ - pos.z) : field.position.set(wr(-pos.x), RWY - pos.y, wr(-pos.z)); if (CT) CT.update(pos, time, W.first !== 1), W.first = 1; field.visible = Math.hypot(field.position.x, field.position.z) < 17000;
      for (const v of vil) { const x = wr(v.x - pos.x), z = wr(v.z - pos.z), d = Math.hypot(x, z); v.im.visible = d < 13000; if (v.im.visible) v.im.position.set(x, v.h - pos.y, z); }
      if (cu.m.uniforms.uCu.value > 0.02) { for (let i = 0; i < cu.n; i++) { const q = cuP[i]; cu.a.setXYZW(i, mod(q[0] - pos.x + CW / 2, CW) - CW / 2, q[1] - pos.y, mod(q[2] - pos.z + CW / 2, CW) - CW / 2, q[3]); } cu.a.needsUpdate = true; }
      for (let i = 0; i < N2; i++) { const p = S[i]; if (p.l > 0) { p.l -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const t = 1 - p.l / p.m; smk.a.setXYZW(i, p.x - pos.x, p.y - pos.y, p.z - pos.z, p.s0 + (p.s1 - p.s0) * Math.sqrt(t)); smk.c.setXYZW(i, i * 0.37 % 1, Math.max(0, p.a * (1 - t) * Math.min(1, t * 20 + 0.2)), p.b, p.h * Math.max(0, 1 - t * 9)); } else smk.c.setXYZW(i, 0, 0, 0, 0); } smk.a.needsUpdate = smk.c.needsUpdate = true;
      for (const t of W.trails) { const p = t.g.attributes.position, a = t.g.attributes.aA; for (let i = 0; i < TN; i++) { const h = t.h[Math.min(i, t.h.length - 1)]; if (!h) { a.setX(i * 2, 0); a.setX(i * 2 + 1, 0); continue; } const w = 0.05 + i * 0.012; p.setXYZ(i * 2, h[0] - pos.x, h[1] - pos.y + w, h[2] - pos.z); p.setXYZ(i * 2 + 1, h[0] - pos.x, h[1] - pos.y - w, h[2] - pos.z); const f = i < t.h.length ? h[3] * (1 - i / TN) : 0; a.setX(i * 2, f); a.setX(i * 2 + 1, f); } p.needsUpdate = a.needsUpdate = true; }
    };
    return W;
  };
})();
