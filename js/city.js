// KAAN simülatörü: İstanbul.
// Kıyı ve göller: OpenStreetMap (ODbL). Yükseklik: Copernicus DEM GLO-30 (Boğaz'ın iki yakası), dışı yaklaşık.
// Tarihi yarımadanın binaları gerçek tabanlardan, geri kalanı yerleşim yoğunluğuna göre üretilir.
window.K = window.K || {};
(function () {
  'use strict';
  const T = THREE, GP = K.gpu, P = 40000, PO = 120000, HN = 1024, ON = 512, LAT0 = 41.07, LON0 = 29.03, KY = 111050, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
  const at = (la, lo) => [(lo - LON0) * KX, (LAT0 - la) * KY], clamp = (v, a, b) => v < a ? a : v > b ? b : v, mod = (a, n) => ((a % n) + n) % n, D2R = Math.PI / 180;
  const C = K.city = { id: 'istanbul', fx: -17305, fz: 10877, elev: 28, hdg: 58.47 * D2R, len: 2600, wid: 60, num: ['05', '23'] };
  let H, HO, M, E, core;

  // ---------- Veri ----------
  async function img(n) {
    const i = new Image(); i.src = 'data/istanbul-' + n + '.png'; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
    const g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data;
  }
  C.load = async () => {
    const [h, m, d, e, b] = await Promise.all([img('h'), img('m'), img('d'), img('e'), img('b')]);
    const un = (a, n) => { const o = new Float32Array(n * n); for (let i = 0; i < o.length; i++) o[i] = (a[i * 4] * 256 + a[i * 4 + 1]) / 64 - 10; return o; };
    H = C.H = un(h, HN); HO = C.HO = un(d, ON); M = C.M = new Uint8Array(m.buffer); E = C.E = new Uint8Array(e.buffer); for (let i = 0; i < ON * ON; i++) E[i * 4 + 2] = d[i * 4 + 2]; // E: yoğunluk, orman, kıyı uzaklığı
    const by = new Uint8Array(93060); for (let i = 0; i < by.length; i++) by[i] = b[((i / 3) | 0) * 4 + i % 3]; core = new Int16Array(by.buffer);
  };
  const bil = (A, n, per, x, z) => { const u = mod(x, per) / per * n, v = mod(z, per) / per * n, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = i % n, b = (i + 1) % n, c = (j % n) * n, d = ((j + 1) % n) * n; return (A[c + a] * (1 - f) + A[c + b] * f) * (1 - g) + (A[d + a] * (1 - f) + A[d + b] * f) * g; };
  C.ground = (x, z) => { const m = Math.max(Math.abs(x), Math.abs(z)); return m < 19950 ? bil(H, HN, P, x, z) : m < 59500 ? bil(HO, ON, PO, x, z) : 0; };
  const mask = (x, z, k) => { const m = Math.max(Math.abs(x), Math.abs(z)); if (m < 19900) return M[(Math.floor(mod(z, P) / P * 2048) * 2048 + Math.floor(mod(x, P) / P * 2048)) * 4 + k]; if (m > 59000) return k ? 0 : 255; const v = E[(Math.floor(mod(z, PO) / PO * ON) * ON + Math.floor(mod(x, PO) / PO * ON)) * 4 + (k === 0 ? 2 : k - 1)]; return k ? v : clamp((v - 127.5) * 10 + 127.5, 0, 255); };
  C.water = (x, z) => mask(x, z, 0) > 132;

  const tex = (a, n, lin) => { const t = new T.DataTexture(a, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = lin ? T.LinearFilter : T.LinearMipmapLinearFilter; t.generateMipmaps = !lin; t.anisotropy = 4; t.needsUpdate = true; return t; };
  const normals = (A, n, cell) => { const o = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = A[y * n + (x + 1) % n] - A[y * n + (x + n - 1) % n], b = A[((y + 1) % n) * n + x] - A[((y + n - 1) % n) * n + x], l = Math.hypot(a, b, 2 * cell), i = (y * n + x) * 4; o[i] = (-a / l * 0.5 + 0.5) * 255; o[i + 1] = (2 * cell / l * 0.5 + 0.5) * 255; o[i + 2] = (-b / l * 0.5 + 0.5) * 255; o[i + 3] = 255; } return tex(o, n); };

  // ---------- Arazi ve deniz ----------
  C.terrain = (U, COMMON, uPy, CS) => {
    const f1 = a => { const t = new T.DataTexture(a, Math.sqrt(a.length), Math.sqrt(a.length), T.RedFormat, T.FloatType); t.needsUpdate = true; return t; };
    const X = { uH: f1(H), uO: f1(HO), uNr: normals(H, HN, P / HN), uNo: normals(HO, ON, PO / ON), uM: tex(M, 2048), uE: tex(E, ON) };
    if (GP) return GP.terrainCity(U, X, uPy, CS);
    const u = Object.assign({ uPy }, U); for (const k in X) u[k] = { value: X[k] };
    return new T.ShaderMaterial({
      uniforms: u,
      vertexShader: `uniform highp sampler2D uH,uO;uniform float uPy;attribute vec4 aO;varying vec3 vR;varying vec2 vW;varying float vH;
      float oh(ivec2 i){return texelFetch(uO,ivec2(mod(vec2(i)+.5,512.)),0).r;}
      void main(){vec2 g=position.xz,q=aO.zw*64.+g;float h;vec2 a=abs(q);
        if(max(a.x,a.y)<511.5)h=texelFetch(uH,ivec2(mod(q+.5,1024.)),0).r;
        else{vec2 p=q*${(CS / 64 / PO * ON).toFixed(8)};if(max(abs(p.x),abs(p.y))>254.)h=0.;else{vec2 f=floor(p),t=p-f;ivec2 i=ivec2(f);h=mix(mix(oh(i),oh(i+ivec2(1,0)),t.x),mix(oh(i+ivec2(0,1)),oh(i+ivec2(1,1)),t.x),t.y);}}
        h-=position.y;vec2 l=g*${(CS / 64).toFixed(4)};vR=vec3(aO.x+l.x,h-uPy,aO.y+l.y);vW=aO.zw*${CS}.+l;vH=h;gl_Position=projectionMatrix*viewMatrix*vec4(vR,1.);}`,
      fragmentShader: `precision highp float;varying vec3 vR;varying vec2 vW;varying float vH;uniform sampler2D uNr,uNo,uM,uE;${COMMON}
      float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
      void main(){float D=length(vR);vec3 V=vR/D;float mx=max(abs(vW.x),abs(vW.y));float in_=1.-step(19850.,mx),sea=step(59400.,mx);
        vec3 m=texture2D(uM,vW/${P}.+${(0.5 / 2048).toFixed(8)}).rgb,e=texture2D(uE,vW/${PO}.+${(0.5 / ON).toFixed(8)}).rgb;
        float sd=mix((e.b-.5)*2400.,(m.r-.5)*240.,in_);sd=mix(sd,999.,sea);float ur=mix(e.r,m.g,in_)*(1.-sea),fo=mix(e.g,m.b,in_);
        vec3 nb=normalize(mix(texture2D(uNo,vW/${PO}.+${(0.5 / ON).toFixed(8)}).xyz,texture2D(uNr,vW/${P}.+${(0.5 / HN).toFixed(8)}).xyz,in_)*2.-1.);
        vec4 t1=texture2D(uN,vW/1700.),t2=texture2D(uN,vW/230.),t3=texture2D(uN,vW/31.);float near=smoothstep(2600.,200.,D),fw=max(fwidth(vW.x),fwidth(vW.y));
        vec3 n=normalize(nb+vec3(t2.r-.5,0.,t2.g-.5)*.30*smoothstep(16000.,1500.,D)*(1.-ur*.7));
        vec3 c=mix(vec3(.120,.135,.058),vec3(.235,.205,.120),t1.r*.7+t2.g*.3);c=mix(c,vec3(.030,.052,.022)*(.65+.8*t2.b)*(.6+.8*t3.g),fo*smoothstep(.30,.42,t1.b*.6+t2.b*.4+fo*.25));
        vec2 q=vW/19.;vec2 id=floor(q),f=fract(q);float h=h2(id+7.);vec3 rf=h<.45?vec3(.300,.120,.070):h<.75?vec3(.330,.320,.300):h<.9?vec3(.230,.225,.220):vec3(.420,.400,.360);
        float ed=min(min(f.x,1.-f.x),min(f.y,1.-f.y));vec3 blk=mix(vec3(.105,.103,.100),rf,smoothstep(.08,.16,ed));blk=mix(blk,vec3(.235,.158,.118)*(.45+1.1*t2.b),smoothstep(5.,16.,fw));
        blk=mix(mix(vec3(.150,.143,.132),vec3(.100,.110,.065),smoothstep(.55,.7,t2.g)),blk,smoothstep(2200.,5200.,D));c=mix(c,blk*(.8+.4*t1.g),smoothstep(.16,.42,ur+(t2.r-.5)*.25));
        c=mix(c,vec3(.30,.27,.21),smoothstep(-26.,-6.,sd)*.7);c*=1.+(t3.r-.5)*.35*near;
        vec2 ap=vec2(${C.fx}.,${C.fz}.);float air=1.-smoothstep(1500.,1750.,length(vW-ap));c=mix(c,vec3(.15,.165,.075)*(.8+.5*t2.g),air*.85*step(sd,-20.));
        float cs=texture2D(uN,(vW+uSun.xz/max(uSun.y,.12)*-1800.)/15000.+uTime*.0006).r;float shd=1.-smoothstep(.45,.62,cs)*.55*smoothstep(.2,.4,uCov)*(1.-smoothstep(.65,.8,uCov)*.6);
        vec3 L=uSunC*max(dot(n,uSun),0.)*shd*(1.-smoothstep(.6,.95,uCov)*.3)+uAmb*(.55+.45*n.y);vec3 land=c*L*.82+uNight*ur*vec3(1.,.62,.28)*(.05+.5*step(.80,h2(floor(vW/26.)))*step(length(fract(vW/26.)-.5),.2));
        vec2 w1=texture2D(uN,vW/170.+uTime*vec2(.006,.004)).ba,w2=texture2D(uN,vW/47.-uTime*vec2(.012,-.009)).ga,w3=texture2D(uN,vW/900.+uTime*.0011).rg;
        vec3 wn=normalize(vec3((w1.x-.5)*.10+(w2.x-.5)*.08*near+(w3.x-.5)*.05,1.,(w1.y-.5)*.10+(w2.y-.5)*.08*near+(w3.y-.5)*.05));vec3 r=reflect(V,wn);r.y=abs(r.y)+.01;
        float fr=.02+.98*pow(1.-max(dot(-V,wn),0.),5.);vec3 deep=mix(vec3(.010,.052,.066),vec3(.026,.110,.108),smoothstep(260.,20.,sd)*.8)*(uSunC*max(uSun.y,.08)*.9+uAmb*.9);
        vec3 sea_=mix(deep,skyBase(normalize(r))*.92,clamp(fr,0.,.75))+uSunC*pow(max(dot(normalize(r),uSun),0.),180.)*.9*shd;sea_+=vec3(.5)*(uSunC*.2+uAmb*.5)*smoothstep(9.,2.,sd)*smoothstep(.45,.7,t3.g)*near;
        float wt=smoothstep(-1.5-fw,1.5+fw,sd);vec3 o=fogMix(mix(land,sea_,wt),vR);gl_FragColor=vec4(o,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    });
  };

  // ---------- Binalar ----------
  function bGeo() { // 4 duvar ve alçak kırma çatı
    const p = [], n = [], u = [], id = [], q = [[-1, 1, 1, 1, 0, 1], [1, 1, 1, -1, 1, 0], [1, -1, -1, -1, 0, -1], [-1, -1, -1, 1, -1, 0]];
    for (const [a, b, c, d, nx, nz] of q) { const i = p.length / 3; p.push(a / 2, 0, b / 2, c / 2, 0, d / 2, c / 2, 1, d / 2, a / 2, 1, b / 2); for (let k = 0; k < 4; k++) n.push(nx, 0, nz); u.push(0, 0, 1, 0, 1, 1, 0, 1); id.push(i, i + 1, i + 2, i, i + 2, i + 3); }
    for (const [a, b, c, d, nx, nz] of q) { const i = p.length / 3; p.push(a / 2, 1, b / 2, c / 2, 1, d / 2, 0, 2, 0); for (let k = 0; k < 3; k++) n.push(nx * 0.4, 0.92, nz * 0.4); u.push(0, 2, 1, 2, 0.5, 3); id.push(i, i + 1, i + 2); }
    return { p: new T.Float32BufferAttribute(p, 3), n: new T.Float32BufferAttribute(n, 3), u: new T.Float32BufferAttribute(u, 2), i: id };
  }
  C.buildMat = (U, COMMON) => GP ? GP.houses(U) : new T.ShaderMaterial({
    uniforms: U,
    vertexShader: `attribute vec4 aA,aB;varying vec3 vR,vN;varying vec4 vQ;varying vec3 vT;void main(){float tall=step(34.,aB.y);float y=position.y<1.5?position.y*aB.y:aB.y+(tall>.5?.4:min(aB.x,aB.z)*.24);
      float c=cos(aA.w),s=sin(aA.w);vec2 q=position.xz*aB.xz;vec3 p=vec3(q.x*c+q.y*s,y,-q.x*s+q.y*c)+aA.xyz;vN=vec3(normal.x*c+normal.z*s,normal.y,-normal.x*s+normal.z*c);
      vec4 w=modelMatrix*vec4(p,1.);vR=w.xyz;vQ=vec4(uv.x*mix(aB.x,aB.z,step(.5,abs(normal.x)*step(abs(normal.y),.5))),uv.y>1.5?-1.:uv.y*aB.y,aB.w,aB.y);vT=vec3(tall,uv.y,0.);gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec3 vR,vN;varying vec4 vQ;varying vec3 vT;${COMMON}
      void main(){float s=vQ.z,t=fract(s*7.13);vec3 wall=t<.35?vec3(.60,.565,.50):t<.6?vec3(.52,.47,.40):t<.75?vec3(.60,.50,.38):t<.88?vec3(.47,.49,.50):vec3(.55,.36,.28);wall*=.46+.30*fract(s*3.7);
        float glass=step(70.,vQ.w);vec3 n=normalize(vN),V=normalize(vR);float fx=vQ.x/3.4,fy=vQ.y/3.15;vec2 f=vec2(fract(fx),fract(fy)),id=floor(vec2(fx,fy));float fw=max(fwidth(fx),fwidth(fy));
        float win=smoothstep(.2,.26,f.x)*smoothstep(.8,.74,f.x)*smoothstep(.28,.34,f.y)*smoothstep(.84,.78,f.y);win=mix(win,.33,smoothstep(.25,.7,fw));float roof=step(vQ.y,-.5);
        vec3 rc=mix(mix(vec3(.330,.125,.070),vec3(.40,.19,.12),fract(s*5.3)),vec3(.30,.295,.285),max(vT.x,step(.62,fract(s*9.1))));
        vec3 gl=skyBase(normalize(vec3(reflect(V,n).x,abs(reflect(V,n).y)+.02,reflect(V,n).z)))*.5;vec3 L=uSunC*max(dot(n,uSun),0.)+uAmb*(.62+.38*n.y);
        vec3 c=mix(wall*L*.8,mix(vec3(.05,.06,.07)*L,gl,.45),win*.85);c=mix(c,mix(vec3(.10,.13,.16)*L,gl,.62)*(.86+.14*step(.12,f.y)),glass);c=mix(c,rc*L*.60,roof);c*=mix(.72,1.,smoothstep(0.,9.,max(vQ.y,roof*9.)));
        float h=fract(sin(dot(id+floor(s*97.),vec2(12.9,78.2)))*43758.);c+=vec3(1.,.70,.36)*uNight*(1.-roof)*mix(step(.6,h)*mix(win,.5,glass),.10,smoothstep(.3,1.1,fw))*.5;
        gl_FragColor=vec4(fogMix(c,vR),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });

  // Gökdelenler: [enlem, boylam, yükseklik, en, boy]. Yükseklikler yayımlanan listelerden, konumlar yaklaşık
  const TALL = [[41.002, 29.1105, 330, 46, 46], [40.9935, 29.1226, 280, 44, 40], [41.1062, 28.9922, 278, 50, 34], [41.1054, 28.9937, 278, 50, 34], [41.085, 29.0058, 238, 62, 34], [41.0032, 29.0722, 245, 42, 36], [41.0905, 29.0068, 220, 40, 38], [41.1035, 28.9985, 220, 42, 36], [41.0001, 29.1082, 219, 44, 40], [41.0008, 29.1068, 194, 42, 38], [41.1125, 29.0208, 202, 44, 32], [40.9995, 29.1126, 208, 44, 38], [40.9984, 29.1118, 194, 42, 36], [41.0575, 28.9815, 195, 38, 34], [41.0016, 29.0548, 195, 40, 34], [41.0608, 28.979, 195, 34, 34], [41.0603, 28.9803, 195, 34, 34], [41.0695, 29.0125, 194, 38, 32], [41.0701, 29.0133, 194, 38, 32], [40.9925, 29.0985, 186, 38, 38], [40.9975, 29.1005, 184, 44, 34], [41.0842, 29.0106, 181, 38, 38], [41.0846, 29.0118, 118, 34, 34], [41.0837, 29.0122, 118, 34, 34], [40.9865, 29.0985, 180, 38, 34], [41.0818, 29.0085, 170, 40, 36], [41.0875, 29.0085, 168, 44, 40], [41.1146, 29.0172, 167, 34, 34], [41.1152, 29.0183, 167, 34, 34], [41.0668, 28.9948, 165, 34, 32], [41.0675, 28.9955, 165, 34, 32], [41.0668, 29.0170, 150, 40, 36], [41.0678, 29.0158, 150, 40, 36], [41.0676, 28.9932, 155, 40, 38], [41.0683, 28.9925, 145, 38, 36], [41.1095, 29.0225, 160, 40, 36], [41.1107, 29.0195, 145, 40, 34], [41.1085, 29.0190, 137, 40, 36], [41.0795, 29.0130, 143, 36, 36], [41.0785, 29.0118, 129, 36, 36], [40.9885, 29.1250, 150, 34, 32], [40.9890, 29.1238, 150, 34, 32]];
  const CORES = [[41.0815, 29.0095, 800, 0.035], [41.1105, 29.0195, 700, 0.045], [40.9955, 29.112, 1200, 0.04], [41.063, 28.99, 800, 0.02], [40.979, 29.099, 800, 0.025]].map(([a, b, r, p]) => [...at(a, b), r, p]);
  const TW = TALL.map(t => [...at(t[0], t[1]), t[2], t[3], t[4]]);
  const CX = at(41.015, 28.9725), rnd = s => () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 374761393 | 0; const t = Math.imul(s ^ (s >>> 13), 3266489917); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
  const coreMap = new Map(), KEEP = [];

  function chunk(cx, cz, hi) { // 1 km'lik parça: konumlar parçanın köşesine göre
    const out = [], x0 = cx * 1000, z0 = cz * 1000, r = rnd(cx * 73856093 ^ cz * 19349663), st = hi ? 31 : 42; let any = false;
    const put = (x, z, w, h, d, rot) => { const g = C.ground(x, z); out.push(x - x0, g - 3, z - z0, rot, w, h + 3, d, r()); };
    for (const i of coreMap.get(cx + ',' + cz) || []) { const x = core[i] / 2, z = core[i + 1] / 2; put(x, z, core[i + 2] / 10, core[i + 5] / 10, core[i + 3] / 10, core[i + 4] / 10000); }
    for (const t of TW) if (Math.floor(t[0] / 1000) === cx && Math.floor(t[1] / 1000) === cz) put(t[0], t[1], t[3], t[2], t[4], 0.5);
    const a0 = mask(x0 + 500, z0 + 500, 1), n = Math.floor(1000 / st);
    for (let j = 0; j < 3 && !any; j++) for (let i = 0; i < 3; i++) if (mask(x0 + 170 + i * 330, z0 + 170 + j * 330, 1) > 30) any = true;
    if (any || a0 > 30) for (let q = 0; q < 4; q++) { // dört mahalle, her birinin sokak yönü farklı
      const ang = r() * 1.57, ca = Math.cos(ang), sa = Math.sin(ang), mx = x0 + (q % 2) * 500 + 250, mz = z0 + (q >> 1) * 500 + 250, m = Math.ceil(n * 0.75 / 1), k = Math.ceil(360 / st);
      for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) {
        const u = i * st + (j & 1 ? 6 : 0), v = j * st, x = mx + u * ca + v * sa, z = mz - u * sa + v * ca; if (Math.abs(x - mx) > 250 || Math.abs(z - mz) > 250) continue;
        const d = mask(x, z, 1) / 255, p = r(), s1 = r(), s2 = r(), s3 = r(); if (p > d * 1.5 - 0.16 || mask(x, z, 0) > 108 || (i % 5 === 0 && s3 < 0.8)) continue;
        if (Math.abs(x - CX[0]) < 1040 && Math.abs(z - CX[1]) < 1660) continue; if (KEEP.some(o => (x - o[0]) ** 2 + (z - o[1]) ** 2 < o[2] * o[2])) continue;
        let h = 10 + s1 * 13, w = 13 + s2 * (hi ? 13 : 20), l = 12 + s3 * (hi ? 12 : 18); if (d < 0.55 && s1 > 0.9) { h = 34 + s2 * 26; w = l = 22; } for (const o of CORES) if (s1 < o[3] && (x - o[0]) ** 2 + (z - o[1]) ** 2 < o[2] ** 2) { h = 62 + s2 * 70; w = 26 + s3 * 10; l = 26; }
        put(x, z, w, h, l, ang + (s2 > 0.5 ? 0 : 1.5708));
      }
    }
    return out;
  }

  // ---------- Köprüler, kuleler, camiler: köşe renkli tek ağ ----------
  class MB {
    constructor() { this.hits = []; this.p = []; this.n = []; this.c = []; this.o = new T.Object3D(); this.col = new T.Color(); }
    add(g, m, col) { const q = g.index ? g.toNonIndexed() : g, P_ = q.attributes.position, N = q.attributes.normal, v = new T.Vector3(), nm = new T.Matrix3().getNormalMatrix(m); this.col.set(col); for (let i = 0; i < P_.count; i++) { v.fromBufferAttribute(P_, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); this.c.push(this.col.r, this.col.g, this.col.b); } }
    at(g, x, y, z, sx, sy, sz, ry, col) { const o = this.o; o.position.set(x, y, z); o.rotation.set(0, ry || 0, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); this.add(g, o.matrix, col); this.solid(g === BOX ? 0 : g === CYL ? 1 : g === CONE ? 2 : g === DOME ? 3 : g.parameters && g.parameters.openEnded && g.parameters.radiusTop === 1 ? 4 : -1); }
    // Çarpışma gövdesi: birim şeklin ters dönüşümü, pay ve çevreleyen küre
    solid(t) { if (t < 0) return; const m = this.o.matrix, s = this.o.scale, i = m.clone().invert().elements, c = new T.Vector3(0, t ? 0.5 : 0, 0).applyMatrix4(m); this.hits.push({ t, i: Array.from(i), mx: 0.5 / s.x, my: 0.5 / s.y, mz: 0.5 / s.z, x: c.x, y: c.y, z: c.z, r: t ? Math.hypot(Math.max(s.x, s.z), s.y) : Math.hypot(s.x, s.y, s.z) / 2 }); }
    bar(a, b, w, h, col) { const o = this.o, d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); o.rotation.set(0, 0, 0); o.lookAt(o.position.x + d.x, o.position.y + d.y, o.position.z + d.z + (Math.abs(d.x) + Math.abs(d.z) < 1e-4 ? 1e-4 : 0)); o.scale.set(w, h, L); o.updateMatrix(); this.add(BOX, o.matrix, col); this.solid(0); }
    geo() { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('aC', new T.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(this.p.length / 3 * 2), 2)); return g; }
  }
  const BOX = new T.BoxGeometry(1, 1, 1), CYL = new T.CylinderGeometry(1, 1, 1, 14).translate(0, 0.5, 0), CONE = new T.ConeGeometry(1, 1, 14).translate(0, 0.5, 0), DOME = new T.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);

  function bridge(o) { // yerel x: köprü boyunca
    const b = new MB(), [cx, cz] = at(o.la, o.lo), a = o.dir * D2R, dx = Math.cos(a), dz = Math.sin(a), S = o.span / 2, W = o.w / 2, dk = 64, L = (x, y, z) => [x * dx - z * dz, y, x * dz + z * dx], G = x => C.ground(cx + x * dx, cz + x * dz), cab = o.cab, top = o.top;
    let e1 = S + 60, e2 = S + 60; while (e1 < S + 900 && G(-e1) < dk - 3) e1 += 25; while (e2 < S + 900 && G(e2) < dk - 3) e2 += 25;
    const y = x => dk + 5 * (1 - (x / S) ** 2) * (Math.abs(x) < S ? 1 : 0);
    const st = 40; for (let x = -e1; x < e2; x += st) { const x2 = Math.min(x + st, e2); b.bar(L(x, y(x) - 1.6, 0), L(x2, y(x2) - 1.6, 0), o.w, 3, o.deck); b.bar(L(x, y(x) + 0.1, 0), L(x2, y(x2) + 0.1, 0), o.w * 0.86, 0.5, '#3a3c40'); for (const s of [1, -1]) b.bar(L(x, y(x) + 0.8, s * W * 0.95), L(x2, y(x2) + 0.8, s * W * 0.95), 0.4, 1.3, '#c9ccce'); }
    for (const s of [1, -1]) for (let x = S + 60; x < (s > 0 ? e2 : e1) - 20; x += 60) { const g = G(s * x); for (const k of [1, -1]) b.bar(L(s * x, g - 4, k * W * 0.6), L(s * x, dk - 3, k * W * 0.6), 4, 4, '#a8aaa8'); }
    for (const s of [1, -1]) { const g = Math.min(G(s * S), 8);
      if (o.yss) { // üçüncü köprü: birbirine eğilen beton bacaklar
        for (const k of [1, -1]) { b.bar(L(s * S, g - 4, k * (W + 9)), L(s * S, 205, k * (W - 3)), 15, 11, o.tow); b.bar(L(s * S, 205, k * (W - 3)), L(s * S, top, k * 9), 11, 9, o.tow); } b.bar(L(s * S, dk - 8, -W - 5), L(s * S, dk - 8, W + 5), 9, 9, o.tow); b.bar(L(s * S, top - 14, -11), L(s * S, top - 14, 11), 8, 12, o.tow);
      } else { for (const k of [1, -1]) b.bar(L(s * S, g - 4, k * (W + 1.5)), L(s * S, top, k * (W + 0.2)), 5.4, 7, o.tow); for (const h of [dk - 5, dk + (top - dk) * 0.5, top - 4]) b.bar(L(s * S, h, -W - 1), L(s * S, h, W + 1), 5, 5.5, o.tow); } }
    const low = o.yss ? 78 : 71, cz_ = k => o.yss ? k * 9 : k * (W + 0.2), cy = x => { const t = x / S; return low + (top - 2 - low) * t * t; };
    for (const k of [1, -1]) { const n = 36; for (let i = 0; i < n; i++) { const x = -S + i * o.span / n, x2 = x + o.span / n; b.bar(L(x, cy(x), cz_(k)), L(x2, cy(x2), cz_(k)), cab, cab, '#d6d8d8'); }
      for (const s of [1, -1]) { const e = s > 0 ? e2 : e1, be = Math.min(S + 330, e); b.bar(L(s * S, top - 2, cz_(k)), L(s * be, Math.max(G(s * be) + 2, dk), cz_(k)), cab, cab, '#d6d8d8'); }
      if (o.yss) for (const s of [1, -1]) for (let i = 1; i <= 22; i++) { const x = i * 24, yy = 215 + i * 4.2; b.bar(L(s * S, yy, k * 8), L(s * (S - x), y(S - x), k * W * 0.92), 0.5, 0.5, '#e4e6e6'); if (x < e1 - S && x < e2 - S) b.bar(L(s * S, yy, k * 8), L(s * (S + x * 0.62), dk, k * W * 0.92), 0.5, 0.5, '#e4e6e6'); }
      const hs = o.yss ? 40 : 18, m = Math.floor(S / hs), lim = o.yss ? S * 0.42 : S - 12; for (let i = -m; i <= m; i++) { const x = i * hs; if (Math.abs(x) > lim) continue; const z = o.zig ? hs * 0.5 * (i & 1 ? 1 : -1) : 0; b.bar(L(x, cy(x), cz_(k)), L(clamp(x + z, -S, S), y(x), k * W), 0.4, 0.4, '#d9dbdb'); } }
    return { b, x: cx, z: cz, r: S + 900, k: 'Köprüye' };
  }
  function mosque(la, lo, o) { // o: r kubbe yarıçapı, h kubbe tepesi, w gövde, mins: minare konumları
    const b = new MB(), [x, z] = at(la, lo), g = C.ground(x, z) - 3, ro = o.rot || 0, c = Math.cos(ro), s = Math.sin(ro), R = (u, v) => [u * c + v * s, -u * s + v * c], dc = o.dome || '#7f8b93', wc = o.wall || '#b9b2a3', put = (geo, u, y, v, sx, sy, sz, col) => { const [px, pz] = R(u, v); b.at(geo, px, y, pz, sx, sy, sz, ro, col); }, bh = o.h - o.r * 0.95 + 3;
    put(BOX, 0, g + bh * 0.34, 0, o.w, bh * 0.68, o.w, wc); put(BOX, 0, g + bh * 0.46, 0, o.w * 0.72, bh * 0.92, o.w * 0.72, wc); put(CYL, 0, g + bh * 0.88, 0, o.r * 1.03, bh * 0.14, o.r * 1.03, wc); put(DOME, 0, g + bh, 0, o.r, o.r * 0.86, o.r, dc); put(CONE, 0, g + bh + o.r * 0.84, 0, 0.5, 5, 0.5, '#c9a94a');
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(DOME, u * o.r * 0.95, g + bh * 0.66, v * o.r * 0.95, o.r * 0.78, o.r * 0.7, o.r * 0.78, dc); for (const [u, v] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) put(DOME, u * o.w * 0.39, g + bh * 0.68, v * o.w * 0.39, o.w * 0.1, o.w * 0.09, o.w * 0.1, dc);
    put(BOX, 0, g + bh * 0.18, o.w * 0.95, o.w * 0.95, bh * 0.36, o.w * 0.8, wc); put(BOX, 0, g + bh * 0.37, o.w * 0.95, o.w * 0.6, 0.6, o.w * 0.5, '#8d8a80');
    for (const [u, v, h] of o.mins) { put(CYL, u, g, v, 2.1, h * 0.62, 2.1, o.min || wc); put(CYL, u, g + h * 0.62, v, 1.5, h * 0.22, 1.5, o.min || wc); for (const t of [0.42, 0.61, 0.74]) put(CYL, u, g + h * t, v, 2.9, 1.3, 2.9, o.min || wc); put(CONE, u, g + h * 0.84, v, 1.8, h * 0.16, 1.8, dc); }
    KEEP.push([x, z, o.w * 1.25]); return { b, x, z, r: 200 };
  }
  function towers() {
    const L = [], add = (la, lo, r, f) => { const b = new MB(), [x, z] = at(la, lo), g = C.ground(x, z); f(b, Math.max(g, 0)); KEEP.push([x, z, r]); L.push({ b, x, z, r: 400, k: 'Kuleye' }); };
    add(41.01642, 29.06554, 90, (b, g) => { const c = '#dfe3e6', d = '#69757f'; b.at(CYL, 0, g - 4, 0, 11, 150, 11, 0, c); b.at(CYL, 0, g + 146, 0, 8, 60, 8, 0, c); for (let i = 0; i < 12; i++) { const t = i / 11, r = 12 + 15 * Math.sin(Math.PI * (0.12 + t * 0.82)) ** 1.4; b.at(CYL, 0, g + 120 + i * 9, 0, r, 6.6, r * 0.82, 0.4, i % 3 === 1 ? c : d); } for (let i = 0; i < 6; i++) b.at(CYL, 0, g - 2 + i * 4, 0, 26 - i * 2.5, 4, 26 - i * 2.5, 0, c); b.at(CYL, 0, g + 228, 0, 4.6, 80, 4.6, 0, c); b.at(CYL, 0, g + 305, 0, 2, 64, 2, 0, '#c33'); });
    const [gx, gz] = [CX[0] + 143.8, CX[1] - 1184]; { const b = new MB(), g = C.ground(gx, gz) - 2; b.at(CYL, 0, g, 0, 8.4, 40, 8.4, 0, '#a99a83'); b.at(CYL, 0, g + 40, 0, 9.4, 1.6, 9.4, 0, '#c2b49c'); b.at(CYL, 0, g + 41, 0, 7.6, 11, 7.6, 0, '#a99a83'); b.at(CONE, 0, g + 52, 0, 8.4, 16, 8.4, 0, '#5a6b72'); KEEP.push([gx, gz, 30]); L.push({ b, x: gx, z: gz, r: 100, k: 'Kuleye' }); }
    add(41.0211, 29.0041, 60, (b) => { b.at(CYL, 0, -3, 0, 24, 5, 18, 0, '#8f8a7d'); b.at(BOX, 0, 6, 0, 22, 9, 13, 0, '#cfc7b4'); b.at(BOX, 0, 13, 0, 8, 18, 8, 0, '#d9d2c0'); b.at(CYL, 0, 22, 0, 3.4, 4, 3.4, 0, '#d9d2c0'); b.at(DOME, 0, 26, 0, 3.8, 3.6, 3.8, 0, '#59676d'); b.at(CONE, 0, 29, 0, 0.4, 8, 0.4, 0, '#c9a94a'); });
    for (const [la, lo, r, h, ry, c1] of [[41.10345, 28.9909, 118, 42, 0.3, '#d9d9d6'], [41.0393, 28.9947, 92, 36, 0.9, '#c9ccd0'], [40.9876, 29.0369, 100, 38, 0.2, '#d6d4cc']]) add(la, lo, r + 25, (b, g) => { const o = new T.CylinderGeometry(1, 0.94, 1, 40, 1, true).translate(0, 0.5, 0), i = new T.CylinderGeometry(0.66, 0.5, 1, 40, 1, true).translate(0, 0.5, 0), rg = new T.RingGeometry(0.62, 1.02, 40).rotateX(-Math.PI / 2); b.at(o, 0, g - 3, 0, r, h, r * 0.82, ry, c1); b.at(rg, 0, g + h - 3, 0, r, 1, r * 0.82, ry, '#eceae4'); const q = i.clone(); q.index && q.setIndex([...q.index.array].reverse()); b.at(q, 0, g - 2, 0, r, h - 3, r * 0.82, ry, '#8a3038'); const f = new T.CircleGeometry(0.52, 30).rotateX(-Math.PI / 2); b.at(f, 0, g + 1.6, 0, r, 1, r * 0.8, ry, '#3f7a35'); });
    // Haliç'teki alçak köprüler
    for (const [a, c, d, e, y, w] of [[41.01785, 28.97195, 41.0222, 28.97435, 9, 42], [41.02055, 28.9651, 41.0246, 28.96845, 14, 13], [41.0229, 28.9606, 41.0266, 28.9660, 8, 25], [41.0398, 28.9392, 41.0453, 28.9458, 23, 34]]) { const [x1, z1] = at(a, c), [x2, z2] = at(d, e), b = new MB(), mx = (x1 + x2) / 2, mz = (z1 + z2) / 2; b.bar([x1 - mx, y, z1 - mz], [x2 - mx, y, z2 - mz], w, 2, '#a5a7a6'); b.bar([x1 - mx, y + 1.1, z1 - mz], [x2 - mx, y + 1.1, z2 - mz], w * 0.8, 0.4, '#45474a'); for (let i = 1; i < 10; i++) { const t = i / 10 - 0.5; b.bar([(x2 - x1) * t, -4, (z2 - z1) * t], [(x2 - x1) * t, y - 1, (z2 - z1) * t], 3.5, w * 0.6, '#8f9190'); } if (w === 13) for (const s of [-0.13, 0.13]) { const p = [(x2 - x1) * s, (z2 - z1) * s]; b.bar([p[0], 0, p[1]], [p[0], 68, p[1]], 4, 4, '#dcdedd'); for (let i = 1; i < 8; i++) for (const q of [1, -1]) b.bar([p[0], 66 - i, p[1]], [p[0] + (x2 - x1) * 0.016 * i * q, y + 1, p[1] + (z2 - z1) * 0.016 * i * q], 0.4, 0.4, '#e8eaea'); } L.push({ b, x: mx, z: mz, r: 700, k: 'Köprüye' }); }
    return L;
  }
  function ship(kind) { const b = new MB(); if (kind) { b.at(BOX, 0, 3, 0, 26, 12, 178, 0, '#7c2f28'); b.bar([0, 3, -100], [0, 3, -88], 14, 11, '#7c2f28'); b.at(BOX, 0, 17, 72, 24, 18, 20, 0, '#e4e2da'); b.at(BOX, 0, 30, 74, 8, 9, 8, 0, '#c8702c'); for (let i = 0; i < 5; i++) b.at(BOX, 0, 12, -70 + i * 27, 22, 8 + (i % 3) * 3, 23, 0, ['#2f5d8a', '#b5532f', '#5a7a4a', '#c9a23a', '#8a3a4a'][i]); } else { b.at(BOX, 0, 1.4, 0, 12, 4.4, 58, 0, '#e8e6de'); b.at(BOX, 0, 5.2, 1, 11, 3.4, 48, 0, '#f2f0e8'); b.at(BOX, 0, 8.4, -2, 9.5, 3, 34, 0, '#f2f0e8'); b.at(CYL, 0, 9, 5, 1.6, 6, 1.6, 0, '#d9b02a'); b.at(BOX, 0, 0.6, 0, 12.3, 1.6, 58.5, 0, '#26303a'); } const g = b.geo(); g.userData.hits = b.hits; return g; }

  C.build = (scene, objM, U, COMMON, hi) => {
    for (let i = 0; i < core.length; i += 6) { const k = Math.floor(core[i] / 2000) + ',' + Math.floor(core[i + 1] / 2000); coreMap.has(k) || coreMap.set(k, []); coreMap.get(k).push(i); }
    const S = [], solid = objM(null, false), cl = (u, v) => [41.015 + v / KY, 28.9725 + u / KX];
    const all = [bridge({ la: 41.0453, lo: 29.0343, dir: 57, span: 1074, w: 33.4, top: 165, cab: 1.3, deck: '#9fa6ab', tow: '#8d979e', zig: 1 }), bridge({ la: 41.0913, lo: 29.062, dir: 162, span: 1090, w: 39.4, top: 169, cab: 1.4, deck: '#a4abb0', tow: '#949ea5' }), bridge({ la: 41.2029, lo: 29.1116, dir: 32, span: 1408, w: 58.5, top: 322, cab: 1.6, deck: '#c4c8ca', tow: '#cfd0cc', yss: 1 }),
      mosque(...cl(615, -713), { r: 16, h: 55, w: 72, rot: 0.55, wall: '#a17b68', dome: '#8b9499', min: '#c3b8a4', mins: [[38, -36, 60], [-38, -36, 60], [38, 36, 60], [-38, 36, 60]] }), mosque(...cl(348, -1079), { r: 12.5, h: 43, w: 56, rot: 0.72, mins: [[30, -29, 64], [-30, -29, 64], [30, 29, 64], [-30, 29, 64], [30, 78, 58], [-30, 78, 58]] }), mosque(...cl(-736, 146), { r: 14, h: 53, w: 60, rot: 0.75, mins: [[31, 31, 74], [-31, 31, 74], [31, 76, 56], [-31, 76, 56]] }), mosque(...cl(-33, 224), { r: 9, h: 36, w: 42, rot: 0.6, mins: [[23, 22, 52], [-23, 22, 52]] }),
      mosque(41.0197, 28.9497, { r: 13, h: 44, w: 56, rot: 0.6, mins: [[30, 29, 62], [-30, 29, 62]] }), mosque(41.0344, 29.0703, { r: 18, h: 72, w: 92, rot: 0.55, wall: '#d6d2c6', dome: '#8f9aa0', min: '#dedbd0', mins: [[52, -48, 107], [-52, -48, 107], [52, 48, 107], [-52, 48, 107], [58, 112, 90], [-58, 112, 90]] }), mosque(41.0471, 29.0269, { r: 6.5, h: 27, w: 24, rot: 0.4, wall: '#d8cfbd', mins: [[13, 12, 36], [-13, 12, 36]] }), ...towers()];
    for (const o of all) { const m = new T.Mesh(o.b.geo(), solid); m.geometry.computeBoundingSphere(); o.hits = o.b.hits; m.userData = o; o.b = null; scene.add(m); S.push(m); }
    // Boğaz trafiği: vapurlar ve yük gemileri
    const way = [[-3300, 7900], [-1900, 5200], [-600, 3700], [361, 2743], [1500, 1500], [2300, 300], [2250, -1200], [2686, -2365], [3500, -3900], [3750, -5600], [2900, -7600], [3900, -9600], [5200, -12600], [6848, -14759], [8600, -17500]], sg = [ship(0), ship(1)], ships = [];
    const pt = t => { t = clamp(t, 0, 0.9999) * (way.length - 1); const i = Math.floor(t), f = t - i, a = way[i], b = way[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[0] - a[0], -(b[1] - a[1]))]; };
    for (let i = 0; i < (hi ? 34 : 18); i++) { const big = i % 3 === 0, m = new T.Mesh(sg[big ? 1 : 0], solid); m.userData = { t: (i * 0.37) % 1, d: i % 2 ? 1 : -1, v: (big ? 5.5 : 8) / 27500, o: ((i * 57) % 180 - 90) * (big ? 0.6 : 1.4), sea: i % 5 === 4 ? [-9000 + i * 420, 12500 + (i * 733) % 5000] : null }; m.geometry.computeBoundingSphere(); scene.add(m); ships.push(m); }

    const bg = bGeo(), mat = C.buildMat(U, COMMON), live = new Map(); let RAD = hi ? (GP ? 9 : 7) : 4, queue = [], last = '';
    const mk = (cx, cz) => { const d = chunk(cx, cz, hi), n = d.length / 8; if (!n) return null; const g = new T.InstancedBufferGeometry(); g.setIndex(bg.i); g.setAttribute('position', bg.p); g.setAttribute('normal', bg.n); g.setAttribute('uv', bg.u); const A = new Float32Array(n * 4), B = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { A[i * 4 + k] = d[i * 8 + k]; B[i * 4 + k] = d[i * 8 + 4 + k]; } g.setAttribute('aA', new T.InstancedBufferAttribute(A, 4)); g.setAttribute('aB', new T.InstancedBufferAttribute(B, 4)); g.instanceCount = n; g.boundingSphere = new T.Sphere(new T.Vector3(500, 100, 500), 860); g.boundingBox = new T.Box3(new T.Vector3(0, 0, 0), new T.Vector3(1000, 400, 1000)); const m = new T.Mesh(g, mat); m.userData.c = [cx * 1000, cz * 1000]; m.userData.d = d; let top = 0; for (let i = 0; i < n; i++) top = Math.max(top, d[i * 8 + 1] + d[i * 8 + 5] + 5); m.userData.top = top; scene.add(m); C.count += n; return m; };
    // Çarpışma: pts dünya eksenlerinde, uçağın merkezine göre noktalar [x,y,z,...]
    const solids = (L, x, y, z, pts, R) => { for (const h of L) { const dx = x - h.x, dy = y - h.y, dz = z - h.z, r = h.r + R; if (dx * dx + dy * dy + dz * dz > r * r) continue; const e = h.i; for (let i = 0; i < pts.length; i += 3) { const a = x + pts[i], b = y + pts[i + 1], c = z + pts[i + 2], u = e[0] * a + e[4] * b + e[8] * c + e[12], v = e[1] * a + e[5] * b + e[9] * c + e[13], w = e[2] * a + e[6] * b + e[10] * c + e[14];
      if (h.t === 0) { if (Math.abs(u) < 0.5 + h.mx && Math.abs(v) < 0.5 + h.my && Math.abs(w) < 0.5 + h.mz) return true; continue; } if (v < 0 || v > 1 + h.my) continue; const q = Math.hypot(u, w) - h.mx; if (h.t === 1 ? q < 1 : h.t === 2 ? q < 1 - v : h.t === 3 ? q * Math.abs(q) + v * v < 1 : q < 1 && q > 0.62) return true; } } return false; };
    const boxes = K.hitBoxes;
    C.hit = (x, y, z, pts, R) => {
      if (y - R > 480) return null;
      for (const m of S) { const o = m.userData; if (Math.abs(x - o.x) < o.r + R && Math.abs(z - o.z) < o.r + R && solids(o.hits, x - o.x, y, z - o.z, pts, R)) return o.k || 'Binaya'; }
      const c0 = Math.floor((x - 45) / 1000), c1 = Math.floor((x + 45) / 1000), e0 = Math.floor((z - 45) / 1000), e1 = Math.floor((z + 45) / 1000);
      for (let i = c0; i <= c1; i++) for (let j = e0; j <= e1; j++) { const m = live.get(i + ',' + j); if (m && y - R < m.userData.top && boxes(m.userData.d, x - i * 1000, y, z - j * 1000, pts, R)) return 'Binaya'; }
      if (y - R < 45) for (const m of ships) { const w = m.userData.w; if (!w || Math.abs(x - w[0]) > 130 || Math.abs(z - w[1]) > 130) continue; const c = Math.cos(w[2]), s = Math.sin(w[2]), rot = (a, b) => [a * c - b * s, a * s + b * c], p = new Float32Array(pts.length); for (let i = 0; i < pts.length; i += 3) { const q = rot(pts[i], pts[i + 2]); p[i] = q[0]; p[i + 1] = pts[i + 1]; p[i + 2] = q[1]; } const o = rot(x - w[0], z - w[1]); if (solids(m.geometry.userData.hits, o[0], y, o[1], p, R)) return 'Gemiye'; }
      return null;
    };
    C.count = 0; C.live = live; C.slim = () => { if (RAD > (hi ? 5 : 3)) { RAD--; last = ''; } }; // yavaş ekran kartında bina yarıçapı küçülür
    C.update = (pos, time, all_) => {
      for (const m of S) { const o = m.userData; m.position.set(o.x - pos.x, -pos.y, o.z - pos.z); m.visible = Math.hypot(m.position.x, m.position.z) < 30000; }
      for (const m of ships) { const u = m.userData, d = u.d > 0 ? (u.t + time * u.v) % 1 : 1 - (u.t + time * u.v) % 1, [x, z, a] = pt(d); let X = x + Math.cos(a) * u.o, Z = z + Math.sin(a) * u.o, r = -a + (u.d < 0 ? Math.PI : 0); if (u.sea) { X = u.sea[0] + time * 5; Z = u.sea[1]; r = -Math.PI / 2; } u.w = [X, Z, r]; m.position.set(X - pos.x, -pos.y, Z - pos.z); m.rotation.y = r; m.visible = Math.hypot(m.position.x, m.position.z) < 14000; }
      const cx = Math.floor(pos.x / 1000), cz = Math.floor(pos.z / 1000), k = cx + ',' + cz;
      if (k !== last) { last = k; queue = []; for (let j = -RAD; j <= RAD; j++) for (let i = -RAD; i <= RAD; i++) { const q = i * i + j * j; if (q <= RAD * RAD && !live.has((cx + i) + ',' + (cz + j))) queue.push([q, cx + i, cz + j]); } queue.sort((a, b) => a[0] - b[0]); for (const [n, m] of live) { const [a, b] = n.split(',').map(Number); if ((a - cx) ** 2 + (b - cz) ** 2 > (RAD + 1.5) ** 2) { if (m) { C.count -= m.geometry.instanceCount; scene.remove(m); m.geometry.dispose(); } live.delete(n); } } }
      const t0 = performance.now(); while (queue.length && (all_ || performance.now() - t0 < 4)) { const [, a, b] = queue.shift(); live.set(a + ',' + b, mk(a, b)); }
      for (const m of live.values()) if (m) m.position.set(m.userData.c[0] - pos.x, -pos.y, m.userData.c[1] - pos.z);
    };
  };

  // İzleme uçuşu: Marmara'dan Boğaz'a, üçüncü köprüye, Levent ve Haliç üstünden geri
  C.route = [[-2500, 6900, 640], [150, 3300, 470], [2150, -200, 430, 'bay1'], [2800, -2500, 420, 'bay0'], [3600, -5600, 480], [4300, -10200, 520], [6700, -14500, 640], [9300, -18600, 820], [4800, -20500, 900], [600, -12500, 800], [-700, -4300, 720], [-1900, -900, 700], [-5200, 2400, 620, 'gear1'], [-6900, 5200, 560], [-4600, 6900, 520, 'gear0'], [-5200, 10800, 620]];
  C.start = { air: [-4300, 10300, 1000, 32], watch: [-4300, 10300, 700, 32] };
  C.credit = 'Kıyı, göller ve binalar: © OpenStreetMap katkıcıları (ODbL). Yükseklik: Copernicus DEM GLO-30, © DLR e.V. 2010–2014 ve © Airbus Defence and Space GmbH 2014–2018, AB ve ESA\'nın COPERNICUS programı kapsamında. Yerleşim yoğunluğu: İBB Açık Veri Portalı durak konumları. Bu verilerden türetilen harita dosyaları da ODbL 1.0 ile sunulur.';
})();
