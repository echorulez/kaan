// KAAN simülatörü: WebGPU motoru.
// Sahne, uçak ve uçuş kodu ortaktır; burada yalnız çizici, gölgelendiriciler (TSL),
// hacimli bulutlar ve ışık parlaması var. Klasik WebGL sürümü world.js içinde olduğu gibi durur.
window.K = window.K || {};
(function () {
  'use strict';
  const T = THREE, S = window.KAAN_TSL, {
    Fn, float, int, vec2, vec3, vec4, ivec2, mat2, uniform, texture, texture3D, textureLoad, attribute, varying, uv, Loop, If, Break, Discard,
    max, min, mix, exp, pow, dot, normalize, length, smoothstep, step, clamp, floor, fract, sin, cos, abs, sqrt, fwidth, select, saturate,
    positionLocal, positionGeometry, positionWorld, normalWorld, normalView, positionView, cameraViewMatrix, cameraProjectionMatrix, modelViewMatrix, modelWorldMatrix, modelNormalMatrix, screenUV, screenCoordinate, pass
  } = S;
  const G = K.gpu = { on: true }, P = 40000;
  const Y0 = 2900, Y1 = 4700; // bulut katmanı, deniz seviyesinden metre
  G.uniform = v => uniform(v);

  // ---------- Çizici ----------
  let R = null, pipe = null, scenePass = null, cScene = null, cRT = null, hist = [], hi_ = 0, rMesh = null, cMesh = null, cScale = 0.5, phone = false, U = null;
  G.renderer = async function (canvas, isPhone) {
    phone = isPhone; cScale = phone ? 0.34 : 0.5;
    R = new T.WebGPURenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', reversedDepthBuffer: true });
    R.onDeviceLost = i => { if (i && i.reason !== 'destroyed') window.kaanFallback('Ekran kartı WebGPU bağlantısını kesti.'); };
    await R.init(); if (!R.backend.isWebGPUBackend) throw new Error('WebGPU açılamadı');
    const t0 = performance.now(); // ilk saniyelerde gölgelendirici hatası çıkarsa klasik sürüme dön
    R.backend.device.addEventListener('uncapturederror', e => { console.warn(e.error.message); if (performance.now() - t0 < 15000) window.kaanFallback('WebGPU bu ekran kartında hata verdi.'); });
    G.maxTex = R.backend.device.limits.maxTextureDimension2D; return R;
  };

  // ---------- Ortak ışık fonksiyonları ----------
  let skyBase, fogMix, uN;
  function common(u) {
    U = u; uN = U.uN.value;
    skyBase = Fn(([d]) => {
      const y = max(d.y, 0), c = mix(U.uHor, U.uMid, float(1).sub(exp(y.mul(-7)))).toVar(); c.assign(mix(c, U.uZen, float(1).sub(exp(y.mul(-2.1)))));
      const s = max(dot(d, U.uSun), 0), h = normalize(vec3(U.uSun.x, 0, U.uSun.z)), a = max(dot(normalize(vec3(d.x, 0.0001, d.z)), h), 0);
      c.addAssign(U.uGlow.mul(pow(s, 6).mul(0.16).add(pow(s, 60).mul(0.35))).mul(U.uNight.mul(-0.6).add(1)));
      return mix(c, U.uGlow, pow(a, 4).mul(exp(y.mul(-9))).mul(0.22).mul(U.uNight.mul(-0.7).add(1)));
    });
    fogMix = Fn(([c, rel]) => { const D = length(rel), d = rel.div(D), f = float(1).sub(exp(pow(D.mul(U.uHaze), 1.45).negate())); return mix(c, skyBase(normalize(vec3(d.x, max(d.y, 0.012), d.z))), f); });
  }
  const n2 = p => texture(uN, p), n0 = p => texture(uN, p).level(0);
  const mat = (o, frag) => { const m = new T.NodeMaterial(); Object.assign(m, o); m.lights = false; m.fog = false; m.fragmentNode = frag; return m; };

  // Bulut örtüsü: gökte de yerdeki gölgede de aynı alan kullanılır
  const weather = xz => { const a = n0(xz.div(P)).r, b = n0(xz.div(P / 2).add(0.37)).g; return saturate(a.mul(0.55).add(b.mul(0.45)).sub(U.uCu.mul(-0.42).add(0.72)).div(0.2)); };

  // ---------- Gökyüzü ----------
  G.sky = function (u) {
    if (!skyBase) common(u);
    const cl = p => n2(p.mul(0.045).add(U.uTime.mul(0.00008))).r.mul(0.62).add(n2(p.yx.mul(vec2(0.16, 0.05)).add(0.3)).g.mul(0.26)).add(n2(p.mul(0.31)).b.mul(0.12));
    const frag = Fn(() => {
      const d = normalize(positionLocal), up = max(d.y, 0.002), c = skyBase(d).toVar();
      const q0 = d.xz.div(up.add(0.09)).mul(1.1).add(U.uOff.xz.mul(0.00003)), q = vec2(q0.x.mul(0.94).add(q0.y.mul(0.34)).mul(0.42), q0.x.mul(-0.34).add(q0.y.mul(0.94)));
      const n = cl(q.mul(2.1)), sh = cl(q.mul(2.1).add(normalize(U.uSun.xz.add(1e-4)).mul(0.16))), th = mix(0.72, 0.33, U.uCov), a = smoothstep(th, th.add(0.26), n), lit = clamp(n.sub(sh).mul(2.2).add(0.62), 0, 1);
      const dark = mix(U.uZen, U.uMid, 0.55).mul(0.86), br = mix(U.uMid, vec3(max(U.uHor.r, U.uMid.r)), 0.5).mul(1.12).add(U.uGlow.mul(pow(max(dot(d, U.uSun), 0), 5)).mul(0.5));
      const cc = mix(mix(dark, br, lit), mix(U.uHor, U.uGlow, 0.45).mul(1.06), exp(up.mul(-8)).mul(0.75));
      c.assign(mix(c, cc, a.mul(smoothstep(0, 0.07, d.y)).mul(0.85)));
      const s = dot(d, U.uSun), cov = smoothstep(0.55, 0.95, U.uCov).mul(-0.55).add(1);
      c.addAssign(U.uSunC.mul(smoothstep(0.99982, 0.99994, s).mul(5).add(pow(max(s, 0), 900).mul(0.7))).mul(cov).mul(step(0, d.y.add(0.02))));
      const g = d.mul(190), h = fract(sin(dot(floor(g), vec3(12.99, 78.2, 37.7))).mul(43758.5));
      c.addAssign(vec3(0.8, 0.88, 1).mul(step(0.9972, h).mul(smoothstep(0.45, 0, length(fract(g).sub(0.5)))).mul(1.1).mul(smoothstep(0.02, 0.2, d.y)).mul(U.uNight)));
      return vec4(mix(c, U.uGnd.mul(U.uAmb.mul(0.6).add(U.uSunC.mul(max(U.uSun.y, 0)).mul(0.35))), smoothstep(-0.1, -0.42, d.y)), 1);
    })();
    return mat({ side: T.BackSide, depthWrite: false, depthTest: false }, frag);
  };

  // ---------- Arazi ----------
  G.terrain = function (u, hT, nT, uPy, HN, CS) {
    const aO = attribute('aO', 'vec4'), g = positionGeometry.xz, id = ivec2(aO.zw.mul(64).add(g).add(0.5).mod(HN)), hh = textureLoad(hT, id).r.sub(positionGeometry.y), l = g.mul(CS / 64);
    const rel = vec3(aO.x.add(l.x), hh.sub(uPy), aO.y.add(l.y)), vR = varying(rel), vW = varying(aO.zw.mul(CS).add(l)), vH = varying(hh);
    const h2 = p0 => { const p = fract(p0.mul(vec2(0.1031, 0.103))), q = p.add(dot(p, p.yx.add(33.33))); return fract(q.x.add(q.y).mul(q.x)); };
    const pal = h => { const st = [[0.93, [0.42, 0.36, 0.25]], [0.84, [0.12, 0.165, 0.06]], [0.72, [0.195, 0.16, 0.1]], [0.58, [0.085, 0.135, 0.045]], [0.4, [0.345, 0.275, 0.17]], [0.2, [0.255, 0.19, 0.112]]]; let r = vec3(0.15, 0.105, 0.066); for (const [k, c] of st.slice().reverse()) r = mix(r, vec3(...c), step(k, h)); return r; };
    const fields = w => {
      const reg = n2(w.div(21000)).r, a = select(reg.lessThan(0.42), float(0.35), select(reg.lessThan(0.56), float(1.1), float(-0.5))), c = cos(a), s = sin(a);
      const j = n2(w.div(5200)).rg.sub(0.5).mul(240), qy = w.x.mul(s).add(w.y.mul(c)).add(j.y), row = floor(qy.div(210)), wd = h2(vec2(row, 3)).mul(330).add(150), qx = w.x.mul(c).sub(w.y.mul(s)).add(j.x).add(h2(vec2(row, 9)).mul(900));
      const fx = fract(qx.div(wd)).mul(wd), fy = fract(qy.div(210)).mul(210), h = h2(vec2(floor(qx.div(wd)), row).add(11)), e = min(min(fx, wd.sub(fx)), min(fy, float(210).sub(fy))), fw = max(fwidth(w.x), fwidth(w.y)).mul(1.2);
      let col = pal(h); col = col.mul(sin(select(h.greaterThan(0.5), fx, fy).mul(1.1)).mul(0.05).mul(smoothstep(1.2, 0.3, fw)).add(1)); col = mix(col.mul(0.62), col, smoothstep(1.5, fw.mul(2).add(4), e.add(fw.mul(1.5))));
      const avg = mix(vec3(0.215, 0.175, 0.105), vec3(0.135, 0.14, 0.07), smoothstep(0.35, 0.7, n2(w.div(9000)).g)); return mix(mix(col, avg, 0.38), avg, smoothstep(60, 240, fw));
    };
    const frag = Fn(() => {
      const D = length(vR), nb = normalize(texture(nT, vW.div(P).add(0.5 / HN)).xyz.mul(2).sub(1)), vP = vW.add(vec2(vH.mul(0.3), vH.mul(-0.22)));
      const t1 = n2(vP.div(1700)), t2 = n2(vP.div(230)), t3 = n2(vW.div(31)), t4 = n2(vW.div(7)), near = smoothstep(2600, 200, D), slope = float(1).sub(nb.y);
      const n = normalize(nb.add(vec3(t2.r.sub(0.5), 0, t2.g.sub(0.5)).mul(0.34).mul(smoothstep(16000, 1500, D))).add(vec3(t3.r.sub(0.5), 0, t3.g.sub(0.5)).mul(0.3).mul(near)));
      const f = fields(vW).mul(t1.g.mul(0.56).add(0.72)), steppe = mix(mix(vec3(0.205, 0.155, 0.095), vec3(0.3, 0.245, 0.155), t1.r), vec3(0.1, 0.105, 0.058), smoothstep(0.55, 0.75, t2.b.mul(0.45).add(t1.b.mul(0.55))).mul(0.8));
      const rk = mix(vec3(0.17, 0.145, 0.12), vec3(0.31, 0.27, 0.225), t2.g.mul(0.6).add(t1.g.mul(0.4))), hilly = smoothstep(0.018, 0.075, slope.add(t1.r.sub(0.5).mul(0.03)));
      const c = mix(mix(f, steppe, hilly), rk, smoothstep(0.1, 0.26, slope.add(t2.r.sub(0.5).mul(0.08)))).toVar();
      const wood = smoothstep(0.57, 0.63, n2(vW.div(6200).add(0.4)).g.add(t2.b.sub(0.5).mul(0.08))).mul(smoothstep(1500, 1150, vH)).mul(hilly); c.assign(mix(c, vec3(0.04, 0.055, 0.028).mul(t2.b.mul(0.7).add(0.7)).mul(t3.g.mul(0.9).add(0.55)), wood.mul(0.88)));
      const sn = smoothstep(1330, 1620, vH.add(t1.r.sub(0.5).mul(380)).add(t2.g.sub(0.5).mul(160))).mul(smoothstep(0.42, 0.16, slope)); c.assign(mix(c, vec3(0.8, 0.83, 0.88), sn));
      c.mulAssign(t3.r.sub(0.5).mul(0.5).mul(near).add(1).add(t2.b.sub(0.5).mul(0.22)).add(t4.r.sub(0.5).mul(0.45).mul(smoothstep(500, 40, D))));
      const air = float(1).sub(smoothstep(1500, 2100, length(vW.sub(step(P / 2, vW).mul(P))))); c.assign(mix(c, mix(vec3(0.3, 0.245, 0.13), vec3(0.23, 0.21, 0.1), t2.g).mul(t3.g.mul(0.4).add(0.85)), air.mul(0.8)));
      const cs = weather(vW.add(U.uSun.xz.div(max(U.uSun.y, 0.16)).mul(float(Y0 + 350).sub(vH)))), shd = float(1).sub(smoothstep(0.1, 0.75, cs).mul(0.62)), dl = max(dot(n, U.uSun), 0);
      const L = U.uSunC.mul(dl).mul(shd).mul(smoothstep(0.6, 0.95, U.uCov).mul(-0.3).add(1)).add(U.uAmb.mul(n.y.mul(0.45).add(0.55)));
      return vec4(fogMix(c.mul(L).mul(0.78), vR), 1);
    })();
    const m = mat({}, frag); m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(rel, 1)); return m;
  };

  // ---------- İstanbul: arazi ve deniz ----------
  G.terrainCity = function (u, X, uPy, CS) {
    const C = K.city, aO = attribute('aO', 'vec4'), g = positionGeometry.xz, q = aO.zw.mul(64).add(g), aq = abs(q), inn = step(max(aq.x, aq.y), 511.5);
    const hi_ = textureLoad(X.uH, ivec2(q.add(0.5).mod(1024))).r, p = q.mul(CS / 64 / 120000 * 512), f = floor(p), tt = p.sub(f), oh = (a, b) => textureLoad(X.uO, ivec2(f.add(vec2(a, b)).add(0.5).mod(512))).r;
    const ho = mix(mix(oh(0, 0), oh(1, 0), tt.x), mix(oh(0, 1), oh(1, 1), tt.x), tt.y).mul(step(max(abs(p.x), abs(p.y)), 254)), hh = mix(ho, hi_, inn).sub(positionGeometry.y), l = g.mul(CS / 64), rel = vec3(aO.x.add(l.x), hh.sub(uPy), aO.y.add(l.y));
    const vR = varying(rel), vW = varying(aO.zw.mul(CS).add(l)), h2 = p0 => { const p = fract(p0.mul(vec2(0.1031, 0.103))), q = p.add(dot(p, p.yx.add(33.33))); return fract(q.x.add(q.y).mul(q.x)); };
    const frag = Fn(() => {
      const D = length(vR), V = vR.div(D), mx = max(abs(vW.x), abs(vW.y)), in_ = float(1).sub(step(19850, mx)), far = step(59400, mx), m = texture(X.uM, vW.div(P).add(0.5 / 2048)).rgb, e = texture(X.uE, vW.div(120000).add(0.5 / 512)).rgb;
      const sd = mix(mix(e.b.sub(0.5).mul(2400), m.r.sub(0.5).mul(240), in_), 999, far).toVar(), ur = mix(e.r, m.g, in_).mul(float(1).sub(far)), fo = mix(e.g, m.b, in_);
      const nb = normalize(mix(texture(X.uNo, vW.div(120000).add(0.5 / 512)).xyz, texture(X.uNr, vW.div(P).add(0.5 / 1024)).xyz, in_).mul(2).sub(1)), t1 = n2(vW.div(1700)), t2 = n2(vW.div(230)), t3 = n2(vW.div(31)), t4 = n2(vW.div(7)), near = smoothstep(2600, 200, D), fw = max(fwidth(vW.x), fwidth(vW.y));
      const n = normalize(nb.add(vec3(t2.r.sub(0.5), 0, t2.g.sub(0.5)).mul(0.3).mul(smoothstep(16000, 1500, D)).mul(ur.mul(-0.7).add(1))));
      const c = mix(vec3(0.12, 0.135, 0.058), vec3(0.235, 0.205, 0.12), t1.r.mul(0.7).add(t2.g.mul(0.3))).toVar(); c.assign(mix(c, vec3(0.03, 0.052, 0.022).mul(t2.b.mul(0.8).add(0.65)).mul(t3.g.mul(0.8).add(0.6)), fo.mul(smoothstep(0.3, 0.42, t1.b.mul(0.6).add(t2.b.mul(0.4)).add(fo.mul(0.25))))));
      const qq = vW.div(19), fq = fract(qq), h = h2(floor(qq).add(7)), rf = mix(mix(mix(vec3(0.3, 0.12, 0.07), vec3(0.33, 0.32, 0.3), step(0.45, h)), vec3(0.23, 0.225, 0.22), step(0.75, h)), vec3(0.42, 0.4, 0.36), step(0.9, h)), ed = min(min(fq.x, float(1).sub(fq.x)), min(fq.y, float(1).sub(fq.y)));
      const b0 = mix(mix(vec3(0.105, 0.103, 0.1), rf, smoothstep(0.08, 0.16, ed)), vec3(0.235, 0.158, 0.118).mul(t2.b.mul(1.1).add(0.45)), smoothstep(5, 16, fw)), blk = mix(mix(vec3(0.15, 0.143, 0.132), vec3(0.1, 0.11, 0.065), smoothstep(0.55, 0.7, t2.g)), b0, smoothstep(3200, 6200, D));
      c.assign(mix(c, blk.mul(t1.g.mul(0.4).add(0.8)), smoothstep(0.16, 0.42, ur.add(t2.r.sub(0.5).mul(0.25))))); c.assign(mix(c, vec3(0.3, 0.27, 0.21), smoothstep(-26, -6, sd).mul(0.7))); c.mulAssign(t3.r.sub(0.5).mul(0.35).mul(near).add(1).add(t4.r.sub(0.5).mul(0.35).mul(smoothstep(500, 40, D))));
      const air = float(1).sub(smoothstep(1500, 1750, length(vW.sub(vec2(C.fx, C.fz))))); c.assign(mix(c, vec3(0.15, 0.165, 0.075).mul(t2.g.mul(0.5).add(0.8)), air.mul(0.85).mul(step(sd, -20))));
      const shd = float(1).sub(smoothstep(0.1, 0.75, weather(vW.add(U.uSun.xz.div(max(U.uSun.y, 0.16)).mul(Y0 + 350)))).mul(0.62)), L = U.uSunC.mul(max(dot(n, U.uSun), 0)).mul(shd).mul(smoothstep(0.6, 0.95, U.uCov).mul(-0.3).add(1)).add(U.uAmb.mul(n.y.mul(0.45).add(0.55)));
      const lq = vW.div(26), land = c.mul(L).mul(0.82).add(vec3(1, 0.62, 0.28).mul(U.uNight).mul(ur).mul(step(0.8, h2(floor(lq))).mul(step(length(fract(lq).sub(0.5)), 0.2)).mul(0.9).add(0.05)));
      const w1 = n2(vW.div(170).add(vec2(0.006, 0.004).mul(U.uTime))), w2 = n2(vW.div(47).add(vec2(-0.012, 0.009).mul(U.uTime))), w3 = n2(vW.div(900).add(U.uTime.mul(0.0011))), w4 = n2(vW.div(13).add(vec2(0.03, -0.022).mul(U.uTime)));
      const wv = (a, b) => a.sub(0.5).mul(b), nw2 = near.mul(0.08), nw4 = smoothstep(700, 60, D).mul(0.09), wn = normalize(vec3(wv(w1.b, 0.1).add(wv(w2.g, nw2)).add(wv(w3.r, 0.05)).add(wv(w4.r, nw4)), 1, wv(w1.a, 0.1).add(wv(w2.a, nw2)).add(wv(w3.g, 0.05)).add(wv(w4.g, nw4))));
      const r0 = V.sub(wn.mul(dot(V, wn).mul(2))), r = normalize(vec3(r0.x, abs(r0.y).add(0.01), r0.z)), fr = pow(float(1).sub(max(dot(V.negate(), wn), 0)), 5).mul(0.98).add(0.02), deep = mix(vec3(0.01, 0.052, 0.066), vec3(0.026, 0.11, 0.108), smoothstep(260, 20, sd).mul(0.8)).mul(U.uSunC.mul(max(U.uSun.y, 0.08)).mul(shd.mul(0.6).add(0.4)).mul(0.9).add(U.uAmb.mul(0.9)));
      const sea = mix(deep, skyBase(r).mul(0.92), clamp(fr, 0, 0.75)).add(U.uSunC.mul(pow(max(dot(r, U.uSun), 0), 240)).mul(3).mul(shd)).add(U.uSunC.mul(0.2).add(U.uAmb.mul(0.5)).mul(0.5).mul(smoothstep(9, 2, sd)).mul(smoothstep(0.45, 0.7, t3.g)).mul(near));
      return vec4(fogMix(mix(land, sea, smoothstep(fw.negate().sub(1.5), fw.add(1.5), sd)), vR), 1);
    })();
    const m = mat({}, frag); m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(rel, 1)); return m;
  };
  G.houses = function () {
    const A = attribute('aA', 'vec4'), B = attribute('aB', 'vec4'), p = positionGeometry, nn = attribute('normal', 'vec3'), tall = step(34, B.y), y = select(p.y.lessThan(1.5), p.y.mul(B.y), B.y.add(mix(min(B.x, B.z).mul(0.24), 0.4, tall))), c = cos(A.w), s = sin(A.w), q = p.xz.mul(B.xz);
    const lp = vec3(q.x.mul(c).add(q.y.mul(s)), y, q.x.mul(s).negate().add(q.y.mul(c))).add(A.xyz), vR = varying(modelWorldMatrix.mul(vec4(lp, 1)).xyz), vN = varying(vec3(nn.x.mul(c).add(nn.z.mul(s)), nn.y, nn.x.mul(s).negate().add(nn.z.mul(c))));
    const vQ = varying(vec4(uv().x.mul(mix(B.x, B.z, step(0.5, abs(nn.x)).mul(step(abs(nn.y), 0.5)))), select(uv().y.greaterThan(1.5), float(-1), uv().y.mul(B.y)), B.w, B.y)), vT = varying(tall);
    const frag = Fn(() => {
      const sd = vQ.z, t = fract(sd.mul(7.13)), pick = (l, d) => { let o = vec3(...d); for (const [k, v] of l.slice().reverse()) o = mix(vec3(...v), o, step(k, t)); return o; }, wall = pick([[0.35, [0.6, 0.565, 0.5]], [0.6, [0.52, 0.47, 0.4]], [0.75, [0.6, 0.5, 0.38]], [0.88, [0.47, 0.49, 0.5]]], [0.55, 0.36, 0.28]).mul(fract(sd.mul(3.7)).mul(0.3).add(0.46));
      const glass = step(70, vQ.w), n = normalize(vN), V = normalize(vR), f0 = vec2(vQ.x.div(3.4), vQ.y.div(3.15)), f = fract(f0), id = floor(f0), fw = max(fwidth(f0.x), fwidth(f0.y));
      const win = mix(smoothstep(0.2, 0.26, f.x).mul(smoothstep(0.8, 0.74, f.x)).mul(smoothstep(0.28, 0.34, f.y)).mul(smoothstep(0.84, 0.78, f.y)), 0.33, smoothstep(0.25, 0.7, fw)), roof = step(vQ.y, -0.5);
      const rc = mix(mix(vec3(0.33, 0.125, 0.07), vec3(0.4, 0.19, 0.12), fract(sd.mul(5.3))), vec3(0.3, 0.295, 0.285), max(vT, step(0.62, fract(sd.mul(9.1))))), r0 = V.sub(n.mul(dot(V, n).mul(2))), gl = skyBase(normalize(vec3(r0.x, abs(r0.y).add(0.02), r0.z))).mul(0.5), L = U.uSunC.mul(max(dot(n, U.uSun), 0)).add(U.uAmb.mul(n.y.mul(0.38).add(0.62)));
      const c = mix(wall.mul(L).mul(0.8), mix(vec3(0.05, 0.06, 0.07).mul(L), gl, 0.45), win.mul(0.85)).toVar(); c.assign(mix(c, mix(vec3(0.1, 0.13, 0.16).mul(L), gl, 0.62).mul(step(0.12, f.y).mul(0.14).add(0.86)), glass)); c.assign(mix(c, rc.mul(L).mul(0.6), roof)); c.mulAssign(mix(0.72, 1, smoothstep(0, 9, max(vQ.y, roof.mul(9)))));
      const h = fract(sin(dot(id.add(floor(sd.mul(97))), vec2(12.9, 78.2))).mul(43758)); c.addAssign(vec3(1, 0.7, 0.36).mul(U.uNight).mul(float(1).sub(roof)).mul(mix(step(0.6, h).mul(mix(win, 0.5, glass)), 0.10, smoothstep(0.3, 1.1, fw))).mul(1.1));
      return vec4(fogMix(c, vR), 1);
    })();
    const m = mat({}, frag); m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(modelWorldMatrix).mul(vec4(lp, 1)); return m;
  };

  // ---------- Meydan ve yerleşimler ----------
  G.object = function (u, map, inst) {
    const frag = Fn(() => {
      const base = attribute('aC', 'vec3'), a = varying(inst ? mix(base, attribute('aI', 'vec3'), step(0.98, base.r)) : base), t = map ? texture(map, uv()) : null, c = (map ? t.rgb : a).toVar(), n = normalize(normalWorld);
      const lit = U.uSunC.mul(max(dot(n, U.uSun), 0)).add(U.uAmb.mul(n.y.mul(0.4).add(0.6))), o = c.mul(lit).mul(0.8).toVar();
      if (inst) { const q = uv().mul(vec2(7, 5)), w = floor(q), f = fract(q), h = fract(sin(dot(w.add(floor(a.xy.mul(91))), vec2(12.9, 78.2))).mul(43758)); o.addAssign(vec3(1, 0.72, 0.38).mul(step(0.62, h).mul(step(0.25, f.x)).mul(step(f.x, 0.75)).mul(step(0.3, f.y)).mul(step(f.y, 0.8)).mul(1.4)).mul(U.uNight).mul(step(abs(n.y), 0.4)).mul(step(0.3, a.r))); }
      return vec4(fogMix(o, positionWorld), 1);
    })();
    return mat({}, frag);
  };

  // ---------- Duman, kanat ucu izi, art yakıcı ----------
  G.puffs = function (u, tex) {
    const aP = attribute('aP', 'vec4'), aQ = attribute('aQ', 'vec4'), a = aQ.x.mul(6.28), q = positionGeometry.xy.mul(aP.w), off = vec2(q.x.mul(cos(a)).sub(q.y.mul(sin(a))), q.x.mul(sin(a)).add(q.y.mul(cos(a)))), v = cameraViewMatrix.mul(vec4(aP.xyz, 1)), vQ = varying(aQ);
    const frag = Fn(() => { const al = texture(tex, uv()).a.mul(vQ.y); Discard(al.lessThan(0.004)); return vec4(U.uSunC.mul(0.3).add(U.uAmb.mul(0.6)).mul(vQ.z).add(vec3(1, 0.5, 0.16).mul(vQ.w).mul(7)), al); })();
    const m = mat({ transparent: true, depthWrite: false }, frag); m.vertexNode = cameraProjectionMatrix.mul(vec4(v.xy.add(off), v.z, 1)); return m;
  };
  G.trail = () => mat({ transparent: true, depthWrite: false, side: T.DoubleSide }, vec4(U.uSunC.mul(0.32).add(U.uAmb.mul(0.7)), varying(attribute('aA', 'float'))));
  G.burner = function (ab) { // art yakıcı alevi, aircraft.js içindeki GLSL sürümüyle aynı hesap
    const uT = ab.uT, uP = ab.uP, mv = modelViewMatrix, t3 = mv.element(3).xyz, vP = varying(positionGeometry), vC = varying(vec3(dot(mv.element(0).xyz, t3), dot(mv.element(1).xyz, t3), dot(mv.element(2).xyz, t3)).negate());
    const em = Fn(([p, L]) => {
      const r = length(p.xy), z = p.z, q = saturate(float(1).sub(z.div(L))).toVar(), n = sin(z.mul(5).sub(uT.mul(83)).add(sin(r.mul(8).add(uT.mul(29))))).mul(sin(p.x.mul(9).add(uT.mul(41)).add(z.mul(2.3)))).mul(sin(p.y.mul(10).sub(uT.mul(47)).add(z.mul(1.7))));
      const c = z.div(0.92).add(0.12), f = fract(c).sub(0.5), R_ = sin(c.mul(6.283).sub(0.8)).mul(0.05).mul(exp(z.mul(-0.3))).add(0.5).add(z.mul(0.01)).mul(n.mul(0.1).mul(smoothstep(0.6, 4.5, z)).add(1)).toVar();
      const e = smoothstep(R_.mul(0.3), R_, r).oneMinus().toVar(), rim = smoothstep(R_.mul(0.92), R_.mul(1.1), r).oneMinus().mul(smoothstep(R_.mul(0.55), R_.mul(0.95), r)), d = smoothstep(0, 0.75, float(1).sub(abs(f).mul(2.15).add(r.div(R_.mul(0.6))))).toVar();
      return vec3(1, 0.36, 0.085).mul(e.mul(exp(z.mul(-0.27))).mul(1.25)).add(vec3(0.62, 0.3, 0.7).mul(e.mul(smoothstep(0.5, 3.5, z)).mul(0.17))).add(vec3(0.34, 0.36, 1).mul(rim.mul(0.12))).add(vec3(1, 0.74, 0.4).mul(d.mul(d).mul(exp(z.mul(-0.2))).mul(4.4))).mul(q.mul(sqrt(q)));
    });
    const N = phone ? 16 : 26, frag = Fn(() => {
      const d = normalize(vP.sub(vC)).toVar(), a = max(dot(d.xy, d.xy), 1e-5), b = dot(vP.xy, d.xy), t0 = b.negate().add(sqrt(max(b.mul(b).sub(a.mul(dot(vP.xy, vP.xy).sub(0.64))), 0))).div(a), t1 = min(t0, select(d.z.greaterThan(0), float(9.5).sub(vP.z).div(max(d.z, 1e-4)), vP.z.negate().div(min(d.z, -1e-4))));
      const L = mix(3.2, 8.6, uP).toVar(), dt = t1.div(N).toVar(), j = fract(float(52.98).mul(fract(dot(screenCoordinate.xy, vec2(0.0671, 0.00584))))).toVar(), s = vec3(0).toVar();
      Loop({ start: int(0), end: int(N), type: 'int', condition: '<' }, ({ i }) => { s.addAssign(em(vP.add(d.mul(dt.mul(float(i).add(j)))), L)); });
      s.mulAssign(dt.mul(uP).mul(1.25)); s.divAssign(dot(s, vec3(0.3, 0.4, 0.3)).mul(0.28).add(1)); return vec4(s.mul(1.35), float(1).sub(exp(dot(s, vec3(0.5, 0.4, 0.1)).mul(-1.5))));
    })();
    return mat({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }, frag);
  };

  // ---------- Hacimli bulutlar ----------
  function noise3D(N) {
    const out = new Uint8Array(N * N * N * 4), rnd = (x, y, z, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
    const worley = (n, s) => { const px = new Float32Array(n * n * n * 3); for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { px[i++] = rnd(x, y, z, s); px[i++] = rnd(x, y, z, s + 1); px[i++] = rnd(x, y, z, s + 2); } const o = new Float32Array(N * N * N), k = n / N; for (let z = 0, q = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, q++) { const fx = x * k, fy = y * k, fz = z * k, ix = fx | 0, iy = fy | 0, iz = fz | 0; let m = 9; for (let c = -1; c < 2; c++) { const cz = iz + c, wz = (cz + n) % n * n * n; for (let b = -1; b < 2; b++) { const cy = iy + b, wy = (cy + n) % n * n; for (let a = -1; a < 2; a++) { const cx = ix + a, i = (wz + wy + (cx + n) % n) * 3, dx = cx + px[i] - fx, dy = cy + px[i + 1] - fy, dz = cz + px[i + 2] - fz, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; } } } o[q] = 1 - Math.min(1, Math.sqrt(m)); } return o; };
    const value = (n, s) => { const o = new Float32Array(N * N * N), k = n / N, f = t => t * t * (3 - 2 * t); for (let z = 0, q = 0; z < N; z++) { const z0 = Math.floor(z * k), tz = f(z * k - z0); for (let y = 0; y < N; y++) { const y0 = Math.floor(y * k), ty = f(y * k - y0); for (let x = 0; x < N; x++, q++) { const x0 = Math.floor(x * k), tx = f(x * k - x0), r = (a, b, c) => rnd((x0 + a) % n, (y0 + b) % n, (z0 + c) % n, s), L = (a, b, t) => a + (b - a) * t; o[q] = L(L(L(r(0, 0, 0), r(1, 0, 0), tx), L(r(0, 1, 0), r(1, 1, 0), tx), ty), L(L(r(0, 0, 1), r(1, 0, 1), tx), L(r(0, 1, 1), r(1, 1, 1), tx), ty), tz); } } } return o; };
    const w1 = worley(4, 11), w2 = worley(8, 21), w3 = worley(16, 31), v1 = value(4, 41), v2 = value(8, 51), c8 = v => Math.max(0, Math.min(255, v * 255));
    for (let i = 0; i < w1.length; i++) { const w = w1[i] * 0.6 + w2[i] * 0.28 + w3[i] * 0.12, v = v1[i] * 0.65 + v2[i] * 0.35; out[i * 4] = c8((w * 0.72 + v * 0.5 - 0.3) * 1.5); out[i * 4 + 1] = c8(w2[i] * 0.6 + w3[i] * 0.4); out[i * 4 + 2] = c8(w3[i]); out[i * 4 + 3] = 255; }
    const t = new T.Data3DTexture(out, N, N, N); t.format = T.RGBAFormat; t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t;
  }
  G.clouds = function (scene) {
    const t3 = noise3D(phone ? 48 : 64), steps = phone ? 36 : 72, uF = G.uF = uniform(0), uVP = G.uVP = uniform(new T.Matrix4()), uMv = G.uMv = uniform(new T.Vector3()), uKeep = G.uKeep = uniform(0), uTx = G.uTx = uniform(new T.Vector2(1, 1)), N3 = p => texture3D(t3, p).level(0);
    const dens = (p, fine, far) => { // p: dünya konumu
      const h = p.y.sub(Y0).div(Y1 - Y0), w = weather(p.xz), prof = smoothstep(0, 0.1, h).mul(saturate(w.mul(1.15).sub(h).div(0.38))), base = N3(vec3(p.x, p.y.mul(1.25), p.z).div(4000)), c = prof.mul(saturate(w.mul(1.6)));
      const d = saturate(base.r.sub(float(1).sub(c)).div(max(c, 0.05))).mul(saturate(h.mul(0.9).add(0.45))); if (!fine) return d;
      const e = N3(p.div(800).add(vec3(U.uTime.mul(0.004), 0, 0))).g; return saturate(d.sub(e.mul(0.34).mul(far).mul(float(1).sub(d))).div(float(1).sub(far.mul(0.28))));
    };
    const enter = (d, oy) => { const s = select(abs(d.y).lessThan(1e-4), float(1e-4), d.y), a = float(Y0).sub(oy).div(s), b = float(Y1).sub(oy).div(s); return [max(min(a, b), 0), max(a, b)]; };
    const march = Fn(() => {
      const d = normalize(positionLocal).toVar(), o = U.uOff, [ta, tb] = enter(d, o.y), t0 = ta.toVar(), t1 = min(tb, ta.add(15000)).toVar(), T_ = float(1).toVar(), L = vec3(0).toVar(), tw = float(0).toVar(), aw = float(0).toVar();
      If(tb.greaterThan(0).and(ta.lessThan(60000)), () => {
        const jit = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))).add(uF.mul(0.61803))), mu = dot(d, U.uSun), hg = g => float((1 - g * g) * 0.0796).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5)), ph = hg(0.72).mul(0.55).add(hg(-0.18).mul(0.6)).add(0.035).toVar(), pv = t0.toVar();
        Loop({ start: int(0), end: int(steps), type: 'int', condition: '<' }, ({ i }) => {
          const x = float(i).add(jit).div(steps), t = t0.add(t1.sub(t0).mul(pow(x, 1.6))), dt = max(t.sub(pv), 1).toVar(); pv.assign(t);
          const p = d.mul(t).add(o).toVar(), r = dens(p, true, smoothstep(26000, 7000, t)).toVar();
          If(r.greaterThan(0.01), () => {
            const od = dens(p.add(U.uSun.mul(70)), false).mul(90).add(dens(p.add(U.uSun.mul(230)), false).mul(200)).toVar(); if (!phone) od.addAssign(dens(p.add(U.uSun.mul(600)), false).mul(460));
            const h = saturate(p.y.sub(Y0).div(Y1 - Y0)), ext = r.mul(0.02), k = od.mul(0.02), sun = U.uSunC.mul(ph.mul(exp(k.negate())).add(exp(k.mul(-0.22)).mul(0.055))).mul(float(1).sub(exp(r.mul(-7)).mul(0.22))).mul(3.0);
            const amb = mix(U.uAmb.mul(0.52), U.uAmb.mul(0.66).add(U.uMid.mul(0.3)), h), a = float(1).sub(exp(ext.mul(dt).negate())).toVar(); L.addAssign(sun.add(amb).mul(a).mul(T_)); tw.addAssign(t.mul(a).mul(T_)); aw.addAssign(a.mul(T_)); T_.mulAssign(float(1).sub(a));
          });
          If(T_.lessThan(0.015), () => { Break(); });
        });
      });
      const al = float(1).sub(T_).toVar(), D = tw.div(max(aw, 1e-4)), f = float(1).sub(exp(pow(D.mul(U.uHaze), 1.45).negate())), hz = skyBase(normalize(vec3(d.x, max(d.y, 0.012), d.z))), fade = float(1).sub(smoothstep(32000, 58000, D));
      return vec4(mix(L, hz.mul(al), f).mul(fade), al.mul(fade));
    });
    const geo = new T.SphereGeometry(100, 32, 20);
    const pre = m => { m.blending = T.CustomBlending; m.blendSrc = T.OneFactor; m.blendDst = T.OneMinusSrcAlphaFactor; m.blendEquation = T.AddEquation; return m; };
    cScene = new T.Scene(); cMesh = new T.Mesh(geo, mat({ side: T.BackSide, depthTest: false, depthWrite: false }, march())); cMesh.frustumCulled = false; cScene.add(cMesh);
    cRT = new T.RenderTarget(8, 8, { type: T.HalfFloatType, depthBuffer: false }); cRT.texture.minFilter = cRT.texture.magFilter = T.LinearFilter;
    // Zamanda biriktirme: önceki karenin bulutu, yeni bakış açısına taşınıp ortalanır
    const mk = () => { const x = new T.RenderTarget(8, 8, { type: T.HalfFloatType, depthBuffer: false }); x.texture.minFilter = x.texture.magFilter = T.LinearFilter; return x; }; hist = [mk(), mk()];
    const hNode = G.hNode = texture(hist[0].texture), cur = p => texture(cRT.texture, p).level(0);
    const resolve = Fn(() => {
      const d0 = normalize(positionLocal), [en] = enter(d0, U.uOff.y), c = cur(screenUV).toVar(), lo = c.toVar(), up = c.toVar(), sum = c.toVar();
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const k = cur(screenUV.add(vec2(x, y).mul(uTx))); lo.assign(min(lo, k)); up.assign(max(up, k)); sum.addAssign(k); }
      const q = uVP.mul(vec4(d0.mul(en.add(700)).add(uMv), 1)), h = vec2(q.x.div(q.w).mul(0.5).add(0.5), q.y.div(q.w).mul(-0.5).add(0.5)), ok = step(0, h.x).mul(step(h.x, 1)).mul(step(0, h.y)).mul(step(h.y, 1)).mul(step(0, q.w)).mul(uKeep);
      const av = sum.div(9), w = up.sub(lo).mul(0.75).add(0.02), df = hNode.sample(h).level(0).sub(av).toVar(), e = abs(df).div(w), k = max(max(e.x, e.y), max(e.z, e.w)), old = av.add(df.div(max(k, 1))); return mix(mix(av, c, 0.2), old, ok.mul(0.93));
    })();
    rMesh = new T.Mesh(geo, mat({ side: T.BackSide, depthTest: false, depthWrite: false }, resolve)); rMesh.frustumCulled = false; G.rScene = new T.Scene(); G.rScene.add(rMesh);
    // Sahneye bindirme: bulutun başladığı uzaklık derinlik olarak yazılır, dağ ve uçak doğru örter
    const d = normalize(positionLocal), [e] = enter(d, U.uOff.y), zv = max(e, 140).mul(normalize(positionView).z), cp = cameraProjectionMatrix.mul(vec4(0, 0, zv, 1));
    const over = pre(mat({ side: T.BackSide, transparent: true, depthWrite: false }, G.outNode = texture(hist[1].texture, screenUV))); over.depthNode = cp.z.div(cp.w);
    const m = new T.Mesh(geo, over); m.frustumCulled = false; m.renderOrder = -1; scene.add(m); G.over = m;
  };

  // ---------- Kare ----------
  G.pipeline = function (scene, cam) {
    scenePass = pass(scene, cam, { samples: 4 }); const c = scenePass.getTextureNode(), out = window.KAAN_BLOOM ? c.add(window.KAAN_BLOOM(c, phone ? 0.22 : 0.3, 0.55, 1.7)) : c;
    pipe = new T.RenderPipeline(R, out);
  };
  const sz = new T.Vector2(), prev = new T.Vector3(), vp = new T.Matrix4(), HL = 80000; let fr = 0, seen = false;
  G.reset = () => { seen = false; };
  G.scaleClouds = k => { cScale = Math.max(0.22, cScale * k); };
  G.render = function (scene, cam) {
    if (!pipe) G.pipeline(scene, cam);
    if (cRT && U.uCu.value > 0.02) {
      R.getDrawingBufferSize(sz); const w = Math.max(8, Math.round(sz.x * cScale)), h = Math.max(8, Math.round(sz.y * cScale)); if (cRT.width !== w || cRT.height !== h) cRT.setSize(w, h);
const a = hist[hi_], b = hist[1 - hi_], fresh = a.width !== w || a.height !== h; if (fresh) { a.setSize(w, h); b.setSize(w, h); G.uTx.value.set(1 / w, 1 / h); }
      for (const m of [cMesh, rMesh, G.over]) m.position.copy(cam.position);
      const o = U.uOff.value, wr = v => v > HL / 2 ? v - HL : v < -HL / 2 ? v + HL : v; G.uF.value = fr++ % 64; G.uMv.value.set(wr(o.x - prev.x), o.y - prev.y, wr(o.z - prev.z)).add(cam.position); G.uKeep.value = seen && !fresh && Math.hypot(o.x - prev.x, o.z - prev.z) < 1500 ? 1 : 0; G.hNode.value = a.texture;
      R.setRenderTarget(cRT); R.render(cScene, cam); R.setRenderTarget(b); R.render(G.rScene, cam); R.setRenderTarget(null);
      G.outNode.value = b.texture; hi_ = 1 - hi_; seen = true; prev.copy(o); vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); G.uVP.value.copy(vp);
    }
    pipe.render();
  };
})();
