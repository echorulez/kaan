// KAAN simülatörü: uçuş modeli, kameralar, kumandalar ve arayüz.
window.K = window.K || {};
K.start = async function () {
  'use strict';
  const T = THREE, $ = i => document.getElementById(i), step = window.kaanStep || (async () => {});
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, D2R = Math.PI / 180;
  const sm = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const phone = Math.min(innerWidth, innerHeight) < 560 || /Android|iPhone|iPad/i.test(navigator.userAgent), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

  // ---------- Kayıtlı ayarlar ----------
  const KEY = 'kaan-sim-1'; let opt = { v: 0, liv: 'p1', cfg: null, int: 'aa', ext: 'none', sky: 'ilk', gfx: 'gpu', city: 'istanbul', inv: false, snd: false };
  try { Object.assign(opt, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* kayıt yoksa varsayılan */ }
  if (opt.v < 3) { opt.v = 3; if (opt.liv === 'thk2' && !opt.cfg) opt.liv = 'p1'; } // varsayılan boya yeniden boyasız P1; kişisel boya korunur
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(opt)); } catch (e) { /* özel pencere */ } };
  const base = id => JSON.parse(JSON.stringify(K.LIVERIES.find(l => l.id === id) || K.LIVERIES[0]));
  let cfg = opt.cfg && Array.isArray(opt.cfg.c) ? opt.cfg : base(opt.liv);

  // ---------- Sahne ----------
  await step(35, 'Sahne açılıyor');
  const GP = K.gpu, cv = $('view'), renderer = GP ? await GP.renderer(cv, phone) : new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  if (!GP && !renderer.capabilities.isWebGL2) throw new Error('WebGL2 yok');
  const draw = () => GP ? GP.render(scene, cam) : renderer.render(scene, cam);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = GP ? T.PCFShadowMap : T.PCFSoftShadowMap; renderer.toneMapping = T.ACESFilmicToneMapping;
  let pr = Math.min(devicePixelRatio || 1, phone ? 1.75 : 2); renderer.setPixelRatio(pr);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, 0.7, GP ? 120000 : 70000);
  await step(50, 'Arazi kuruluyor');
  if (K.city) { await step(52, 'İstanbul haritası indiriliyor'); await K.city.load(); await step(62, 'İstanbul kuruluyor'); }
  const W = K.buildWorld(scene, renderer, !phone);
  await step(72, 'Uçak boyanıyor');
  try { await Promise.race([document.fonts.load('600 20px "Barlow Semi Condensed"'), new Promise(r => setTimeout(r, 1500))]); } catch (e) { /* yedek yazı tipi */ }
  const maxT = GP ? GP.maxTex : renderer.capabilities.maxTextureSize, atlas = K.initAtlas(phone ? 90 : Math.min(150, Math.floor(maxT / 39)));
  K.paint(cfg, K.bodyW);
  await step(86, 'Uçak birleştiriliyor');
  const A = K.buildAircraft(atlas, !phone); scene.add(A.root);
  // Yerdeki gölge lekesi
  const shC = document.createElement('canvas'); shC.width = shC.height = 128; { const g = shC.getContext('2d'); g.filter = 'blur(4px)'; g.fillStyle = '#000'; const P = pts => { g.beginPath(); for (const m of [1, -1]) pts.forEach(([x, s], i) => { const a = 64 + m * x * 5.4, b = 6 + s * 5.4; i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.fill(); }; P([[0, 0], [0.8, 4], [2.1, 6], [2.3, 9.6], [6.7, 13.2], [6.7, 14.9], [2.5, 16], [4.9, 17.8], [4.9, 19.4], [0, 19]]); }
  const shM = new T.Mesh(new T.PlaneGeometry(23.7, 23.7).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(shC), color: '#000', transparent: true, depthWrite: false, polygonOffset: !GP, polygonOffsetFactor: -8, polygonOffsetUnits: -80 })); shM.renderOrder = -3; scene.add(shM);

  // ---------- Durum ----------
  const X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), tv = new T.Vector3(), tq = new T.Quaternion(), YUP = new T.Vector3(0, 1, 0);
  const S = { pos: new T.Vector3(), vel: new T.Vector3(), q: new T.Quaternion(), p: 0, r: 0, w: 0, alpha: 0, beta: 0, n: 1, eng: 0.5, thr: 0.6, ground: false, mach: 0, V: 200, bank: 0, pitch: 0, hdg: 0 };
  const C = { x: 0, y: 0, rud: 0 }, key = {}, sys = { gear: 0, gearT: 0, can: 0, canT: 0, bay: 0, bayT: 0 };
  let watch = true, time = 0, slow = false, auto = { i: 0, t: 0, alt: 3200, hdg: 0, done: false }, gs = 9.81;

  function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2800); }
  const att = (h, p, b) => { S.q.setFromAxisAngle(YUP, -h).multiply(tq.setFromAxisAngle(X.set(1, 0, 0), p)).multiply(tq.setFromAxisAngle(Z.set(0, 0, 1), -b)); };
  function place(kind) {
    S.p = S.r = S.w = 0; S.n = 1; S.ground = false; for (const t of W.trails) t.h.length = 0;
    const f = [Math.sin(K.HDG), -Math.cos(K.HDG)], P_ = (d, y) => S.pos.set(K.FX + f[0] * d, y, K.FZ + f[1] * d), CT = K.city;
    if (kind === 'rwy') { P_(170 - K.RL / 2, K.RWY + K.GEAR_H); S.vel.set(0, 0, 0); att(K.HDG, 0, 0); S.thr = 0; S.eng = 0.05; S.ground = true; gear(1, true); toast('Gazı sonuna kadar aç, 150 knotta kolu çek.'); }
    else if (kind === 'app') { P_(-7200, K.RWY + 372); S.vel.set(f[0] * 84, -4.3, f[1] * 84); att(K.HDG, 7 * D2R, 0); S.thr = S.eng = 0.36; gear(1, true); toast('Pist önünde. Hızı 150 ile 170 knot arasında tut.'); }
    else if (kind === 'high') { const a = CT ? 32 * D2R : K.HDG, x = CT ? -9000 : f[0] * -9000, z = CT ? 17000 : f[1] * -9000; S.pos.set(x, 11000, z); S.vel.set(Math.sin(a) * 272, 0, -Math.cos(a) * 272); att(a, 2.4 * D2R, 0); S.thr = S.eng = 1; toast('Tam gaz ver, düz uç: hız Mach 1,8\'e çıkar.'); }
    else if (CT) { const [x, z, y, h] = CT.start[kind === 'watch' ? 'watch' : 'air'], a = h * D2R; S.pos.set(x, y, z); S.vel.set(Math.sin(a) * 185, 0, -Math.cos(a) * 185); att(a, 2 * D2R, 0); S.thr = S.eng = 0.45; auto.w = 0; }
    else { const d = kind === 'watch' ? -5200 : -7000; S.pos.set(f[0] * d - 900, 2450, f[1] * d); S.vel.set(f[0] * 205, 0, f[1] * 205); att(K.HDG, 2 * D2R, 0); S.thr = 0.55; S.eng = 0.55; }
    view.init = false; setThr(S.thr);
  }
  function gear(v, now) { if (!v && S.ground) { toast('Yerdeyken tekerlek toplanmaz.'); return; } sys.gearT = v; if (now) { sys.gear = v; A.setGear(v); } if (v && S.V > 165 && !now) toast('Tekerlekler açılıyor. Bu hızda sürükleme çok artar.'); press('bGear', v); }
  function canopy(v) { sys.canT = v; if (v && !S.ground && S.V > 20) toast('Gerçekte kanopi uçuşta kilitlidir, burada serbest.'); press('bCan', v); }
  function bay(v) { sys.bayT = v; press('bBay', v); }
  const press = (id, v) => $(id).setAttribute('aria-pressed', v ? 'true' : 'false');

  // ---------- Uçuş modeli ----------
  const MASS = 22000, SW = 71.6;
  function axes() { X.set(1, 0, 0).applyQuaternion(S.q); Y.set(0, 1, 0).applyQuaternion(S.q); Z.set(0, 0, 1).applyQuaternion(S.q); }
  function physics(dt) {
    axes(); const h = S.pos.y, rho = 1.225 * Math.exp(-h / 9200), a = Math.sqrt(402 * Math.max(216.6, 288 - 0.0065 * h)), V = S.V = Math.max(0.01, S.vel.length()), qS = 0.5 * rho * V * V * SW, M = S.mach = V / a;
    const vx = S.vel.dot(X), vy = S.vel.dot(Y), vz = S.vel.dot(Z); S.alpha = V > 8 ? Math.atan2(-vy, -vz) : 0; S.beta = V > 8 ? Math.asin(clamp(vx / V, -1, 1)) : 0;
    S.bank = Math.atan2(-X.y, Y.y); S.pitch = Math.asin(clamp(-Z.y, -1, 1)); S.hdg = Math.atan2(-Z.x, Z.z);
    // Kumanda: kol g ve yatış hızı ister (elektronik uçuş kumandası gibi)
    let nC, pC, rud = C.rud; const cb = Math.cos(S.bank), cp = Math.cos(S.pitch), hold = cb > 0.4 ? cp / cb : cp * cb;
    if (watch) { const o = pilot(dt, V); nC = o.n; pC = o.p; rud = 0; S.thr = o.thr; }
    else { const y = C.y, x = C.x; nC = y >= 0 ? hold + y * Math.abs(y) ** 0.4 * (8.6 - hold) : hold + y * (hold + 3); pC = x * Math.abs(x) ** 0.6 * 215 * D2R * clamp(V / 170, 0.25, 1); if (Math.abs(x) < 0.04 && Math.abs(S.bank) < 9 * D2R && cb > 0) pC = -S.bank * 1.1; }
    const CLa = 3.2, CL0 = 0.02 + sys.gear * 0.26, aMax = (S.ground ? 13 : 28) * D2R, aC = clamp((nC * MASS * gs / Math.max(qS, 1) - CL0) / CLa, -9 * D2R, aMax);
    S.eng += clamp(S.thr - S.eng, -0.5 * dt, 0.42 * dt); const dry = clamp(S.eng / 0.82, 0, 1), ab = S.ab = clamp((S.eng - 0.82) / 0.18, 0, 1);
    const st = sm(24 * D2R, 40 * D2R, Math.abs(S.alpha)), CL = (CL0 + CLa * S.alpha) * (1 - st * 0.45), ext = A.extStores.length;
    const CD = 0.0157 + 0.13 * CL * CL + 0.0175 * sm(0.9, 1.12, M) + 0.09 * sm(1.81, 2.05, M) + sys.gear * 0.024 + sys.bay * 0.012 + sys.can * 0.045 + ext * 0.0016 + Math.abs(S.beta) * 0.12 + st * 0.4;
    const thrust = (dry ** 1.25 * 152600 + ab * 109400) * Math.pow(rho / 1.225, 0.75) * (1 + M * (0.07 + 0.235 * sm(0, 9000, h))) * (1 - 0.7 * sm(1.8, 1.86, M)), L = qS * CL; // yükseldikçe hava alığı basıncı artar, 1,8 Mach'ta sınırlayıcı
    if (M > 1.004 && !S.sonic) { S.sonic = 1; if (!watch) toast('Ses duvarı aşıldı'); } else if (M < 0.95) S.sonic = 0; if (M >= 1.795 && !S.top) { S.top = 1; toast('Mach 1,8: azami hız'); } else if (M < 1.6) S.top = 0; S.n = L / (MASS * gs);
    // Kuvvetler
    const ca = Math.cos(S.alpha), sa = Math.sin(S.alpha), F = tv.set(0, -MASS * gs, 0); F.addScaledVector(Y, L * ca).addScaledVector(Z, -L * sa).addScaledVector(Z, -thrust).addScaledVector(X, -S.beta * qS * 1.1); F.addScaledVector(S.vel, -qS * CD / V);
    S.vel.addScaledVector(F, dt / MASS);
    // Açısal hızlar
    const g_v = gs / Math.max(V, 35), qp = g_v * (S.n - cp * cb), wC = clamp(qp + 2.6 * (aC - S.alpha), -0.7, 1.15) * sm(12, 60, V), rC = g_v * cp * Math.sin(S.bank) * sm(12, 60, V) + S.beta * 2.2 + rud * 0.32;
    S.p += (pC - S.p) * Math.min(1, dt * 6.5); S.w += (wC - S.w) * Math.min(1, dt * 7); S.r += (rC - S.r) * Math.min(1, dt * 5);
    // Yer teması
    const gh = K.ground(S.pos.x, S.pos.z) + (Math.hypot(S.pos.x - K.FX, S.pos.z - K.FZ) < 2100 ? 0.12 : 0), rel = S.pos.y - gh - K.GEAR_H; S.agl = S.pos.y - gh;
    if (rel <= 0.02 && S.vel.y < 0.4) {
      const onR = Math.hypot(S.pos.x - K.FX, S.pos.z - K.FZ) < 2100;
      if (sys.gear < 0.95 || S.vel.y < -7.5 || Math.abs(S.bank) > 0.42 || (!onR && V > 25)) { crash(K.city && K.city.water(S.pos.x, S.pos.z)); return; }
      if (!S.ground && S.vel.y < -0.4) { toast(S.vel.y > -2.2 ? 'Yumuşak teker teması' : 'Teker teması'); for (const m of [1, -1]) for (let i = 0; i < 5; i++) W.puff(S.pos.x + X.x * m * 1.9, gh + 0.3, S.pos.z + X.z * m * 1.9, Math.random() * 6 - 3, 1, Math.random() * 6 - 3, 1, 7, 1.6, 0.35, 1.1); }
      S.ground = true; S.pos.y = gh + K.GEAR_H; S.vel.y = Math.max(0, S.vel.y);
    } else if (rel > 0.4) S.ground = false;
    if (S.ground) {
      S.p = -S.bank * 5; if (S.pitch < 0.001 && S.w < 0) S.w = 0; if (V < 48) S.w = Math.min(S.w, -S.pitch * 1.4); if (S.pitch < 0) S.w = -S.pitch * 4;
      const steer = clamp((watch ? 0 : C.x) + rud, -1, 1); S.r = steer * clamp(V * 0.05, 0, 0.4) * (1 - 0.7 * sm(30, 80, V)); const lat = S.vel.dot(X); S.vel.addScaledVector(X, -lat * Math.min(1, dt * 6));
      const fr = (S.thr < 0.04 ? 3.4 : 0.22) * dt; if (V < fr + 0.02 && S.thr < 0.08) S.vel.set(0, 0, 0); else S.vel.addScaledVector(S.vel, -fr / Math.max(V, 0.1));
    }
    const w = tq.set(S.w * dt / 2, -S.r * dt / 2, -S.p * dt / 2, 1); S.q.multiply(w).normalize(); S.pos.addScaledVector(S.vel, dt);
    if (S.pos.y > 17500) S.vel.y -= (S.pos.y - 17500) * 0.02 * dt;
    if (S.agl < 1.2 && !S.ground) { crash(K.city && K.city.water(S.pos.x, S.pos.z)); return; }
    if (S.agl < 520 || S.pos.y < 490) { for (let i = 0; i < HULL.length; i += 3) { tv.set(HULL[i], HULL[i + 1], HULL[i + 2]).applyQuaternion(S.q); hull[i] = tv.x; hull[i + 1] = tv.y; hull[i + 2] = tv.z; } const k = W.hit(S.pos.x, S.pos.y, S.pos.z, hull, 13); if (k) crash(0, k + ' çarptın.'); }
  }
  // Çarpışma noktaları: gövde boyunca, kanat ve kuyruk kenarlarında
  const HULL = []; for (let z = -11.4; z < 7; z += 1.2) HULL.push(0, 0, z); for (const m of [1, -1]) { for (let i = 1; i <= 6; i++) { const t = i / 6, x = m * (1 + 5.6 * t); HULL.push(x, 0, -2.6 + 4.3 * t, x, 0, 1 + 1.5 * t, x, 0, 4.4 - 1.1 * t); } HULL.push(m * 2, 1.2, 4, m * 2.6, 2.6, 5.5, m * 2.9, 3, 6.6, m * 3.4, 0, 6.6, m * 4.8, 0, 7.6); }
  const hull = new Float32Array(HULL.length);
  function crash(sea, why) {
    if (S.dead) return; S.dead = 1; for (let i = 0; i < 40; i++) W.puff(S.pos.x + Math.random() * 14 - 7, S.pos.y, S.pos.z + Math.random() * 14 - 7, Math.random() * 40 - 20, Math.random() * 26, Math.random() * 40 - 20, 4, 34, 3 + Math.random() * 2, 0.7, 0.35, 1);
    for (let i = 0; i < 26; i++) W.puff(S.pos.x + Math.random() * 10 - 5, S.pos.y + 4, S.pos.z + Math.random() * 10 - 5, Math.random() * 14 - 7, 6 + Math.random() * 16, Math.random() * 14 - 7, 6, 46, 5 + Math.random() * 3, 0.6, 0.08, 0.25);
    const old = [view.taz, view.tel, view.td, view.user]; view.user = 1; view.taz = view.az = 24; view.tel = view.el = 15; view.td = view.d = 105; A.root.visible = false; // patlama uzaktan görünsün S.vel.set(0, 0, 0);
    toast((why || (sea ? 'Uçak denize düştü.' : 'Uçak yere çarptı.')) + ' Havada yeniden başlıyorsun.'); setTimeout(() => { S.dead = 0; [view.taz, view.tel, view.td, view.user] = old; A.root.visible = true; gear(0, true); place('air'); }, 2600);
  }

  // İzleme kipindeki otomatik pilot: kısa bir gösteri akışı
  const SHOW = [
    { d: 9, b: 0, v: 190 }, { d: 13, b: 58, v: 200 }, { d: 7, b: 0, v: 215, on: () => bay(1) }, { d: 5, b: 0, v: 210, on: () => bay(0) }, { d: 9, b: 0, v: 290, c: 0.42 }, { d: 3.2, b: 0, v: 280, roll: 1 }, { d: 7, b: 0, v: 240, c: -0.12 },
    { d: 13, b: -76, v: 235 }, { d: 11, b: 0, v: 128, on: () => gear(1) }, { d: 12, b: 24, v: 122 }, { d: 7, b: 0, v: 190, on: () => gear(0) }, { d: 5, b: 45, v: 210 }, { d: 5, b: -45, v: 210 }
  ];
  function pilot(dt, V) {
    if (K.city) { // şehirde: Boğaz boyunca belirli noktaları izler
      const Rt = K.city.route, w = Rt[auto.w = (auto.w || 0) % Rt.length], dx = w[0] - S.pos.x, dz = w[1] - S.pos.z, d = Math.hypot(dx, dz), gam = Math.asin(clamp(S.vel.y / V, -1, 1));
      if (d < 1100 || (d < 2600 && dx * S.vel.x + dz * S.vel.z < 0)) { auto.w = (auto.w + 1) % Rt.length; const a = w[3]; if (a === 'bay1') bay(1); if (a === 'bay0') bay(0); if (a === 'gear1') gear(1); if (a === 'gear0') gear(0); }
      let g = 0; for (const t of [4, 9, 15, 22]) g = Math.max(g, K.ground(S.pos.x + S.vel.x * t, S.pos.z + S.vel.z * t)); const alt = Math.max(w[2], g + 300), gd = clamp((alt - S.pos.y) / 900, -0.14, 0.32), e = wrap(Math.atan2(dx, -dz) - S.hdg), b = clamp(e * 1.7, -1.08, 1.08), cb = Math.cos(S.bank);
      return { n: clamp(Math.cos(gam) / Math.max(cb, 0.25) + (gd - gam) * V / gs * 0.9, -0.5, 6), p: clamp(wrap(b - S.bank) * 1.4, -1.1, 1.1), thr: clamp(0.4 + ((sys.gearT ? 125 : 168) - V) * 0.022 + (gd > 0.2 ? 0.25 : 0), 0.05, 1) };
    }
    let s = SHOW[auto.i]; auto.t += dt; if (!auto.done) { auto.done = true; s.on && s.on(); }
    if (auto.t > s.d) { auto.i = (auto.i + 1) % SHOW.length; auto.t = 0; auto.done = false; s = SHOW[auto.i]; }
    const g1 = K.ground(S.pos.x + S.vel.x * 12, S.pos.z + S.vel.z * 12), g2 = K.ground(S.pos.x + S.vel.x * 25, S.pos.z + S.vel.z * 25), alt = Math.max(2500, g1 + 950, g2 + 900), gam = Math.asin(clamp(S.vel.y / V, -1, 1));
    let gd = clamp((alt - S.pos.y) / 1600, -0.16, 0.4); if (s.c && S.pos.y > alt - 300) gd = s.c; const b = s.b * D2R, cb = Math.cos(S.bank);
    if (s.roll && auto.t < 2.95) return { n: 1 * cb + 0.12, p: 128 * D2R * Math.min(1, auto.t * 2.5), thr: 0.8 };
    const n = clamp(Math.cos(gam) / Math.max(cb, 0.2) + (gd - gam) * V / gs * 0.9, -0.5, 7);
    return { n, p: clamp(wrap(b - S.bank) * 1.5, -75 * D2R, 75 * D2R), thr: clamp(0.4 + (s.v - V) * 0.022 + (gd > 0.3 ? 0.4 : 0), 0.05, 1) };
  }

  // ---------- Mühimmat ----------
  const shots = []; let fireQ = null;
  function countLeft() { const m = {}; for (const s of [...A.intStores, ...A.extStores]) m[s.userData.name] = (m[s.userData.name] || 0) + 1; const t = Object.entries(m).map(([k, v]) => `${v} ${k}`).join(', '); $('left').textContent = t ? 'Takılı: ' + t : 'Takılı mühimmat yok.'; return t; }
  function fire() {
    if (fireQ || S.dead) return; if (S.ground) { toast('Yerdeyken ateşleme kapalı.'); return; }
    const e = A.extStores[0], i = A.intStores.find(s => s.userData.powered) || A.intStores[0]; if (!e && !i) { toast('Mühimmat bitti. Silah sekmesinden yeniden yükle.'); return; }
    if (e) { launch(e, A.extStores); return; } const was = sys.bayT; if (!was) bay(1); fireQ = { s: i, close: !was };
  }
  function launch(s, arr) {
    arr.splice(arr.indexOf(s), 1); const k = A.sideStores.indexOf(s), side = k >= 0 ? Math.sign(s.userData.hx) : 0; if (k >= 0) A.sideStores.splice(k, 1);
    s.getWorldPosition(tv); const p = tv.clone().add(S.pos); s.parent.remove(s); s.visible = true; scene.add(s); s.quaternion.copy(S.q); axes(); const v = S.vel.clone().addScaledVector(Y, side ? -2.5 : -6).addScaledVector(X, side * 6);
    shots.push({ s, p, v, q: S.q.clone(), t: 0, d: 0 }); toast(s.userData.name + (s.userData.powered ? ' ateşlendi' : ' bırakıldı')); countLeft();
  }
  function shotsUp(dt) {
    if (fireQ && sys.bay > 0.97) { const f = fireQ; fireQ = null; if (f.s.parent) launch(f.s, A.intStores); if (f.close) setTimeout(() => bay(0), 1300); }
    for (let i = shots.length - 1; i >= 0; i--) {
      const o = shots[i], u = o.s.userData, V = o.v.length(); o.t += dt; const burn = u.powered && o.t > 0.45 && o.t < (u.aam ? 5 : 14); tv.copy(o.v).normalize();
      if (burn) o.v.addScaledVector(tv, (u.aam ? 210 : 9) * dt); if (!u.powered || o.t < 0.45) o.v.y -= gs * dt; else o.v.y *= 1 - dt * 0.35; o.v.addScaledVector(tv, -V * V * (u.aam ? 6e-5 : 2e-5) * dt); o.p.addScaledVector(o.v, dt);
      const lk = tq.setFromUnitVectors(Z.set(0, 0, -1), tv); if (o.t > 0.3) o.q.slerp(lk, Math.min(1, dt * 1.6)); o.s.quaternion.copy(o.q); o.s.position.copy(o.p).sub(S.pos);
      if (burn && u.aam) { const st = V * dt, m = Math.min(5, Math.max(1, Math.ceil(st / 9))); for (let k = 0; k < m; k++) W.puff(o.p.x - tv.x * (2 + st * k / m), o.p.y - tv.y * (2 + st * k / m), o.p.z - tv.z * (2 + st * k / m), o.v.x * 0.02, 0.3, o.v.z * 0.02, 0.6, 8, 2.6, 0.55, 1.25, 1); }
      const g = K.ground(o.p.x, o.p.z); const st_ = Math.min(4, Math.ceil(V * dt / 8)), one = []; for (let k = 0; k < st_; k++) one.push(-tv.x * V * dt * k / st_, -tv.y * V * dt * k / st_, -tv.z * V * dt * k / st_); const ob = o.p.y < g + 400 && o.t > 0.4 && W.hit(o.p.x, o.p.y, o.p.z, one, 16); if (o.p.y < g || ob || o.t > 22) { if (o.p.y < g || ob) for (let k = 0; k < 16; k++) W.puff(o.p.x, Math.max(g, o.p.y), o.p.z, Math.random() * 30 - 15, Math.random() * 40, Math.random() * 30 - 15, 5, 40, 4, 0.7, 0.55, 1); scene.remove(o.s); shots.splice(i, 1); }
    }
  }

  // ---------- Kameralar ----------
  const CAMS = { sinema: { n: 'Sinema' }, takip: { n: 'Takip', az: 0, el: 13, d: 27, rf: 0.55 }, yan: { n: 'Yandan', az: 82, el: 3, d: 25, rf: 0 }, on: { n: 'Önden', az: 152, el: 6, d: 24, rf: 0.1 }, alt: { n: 'Alttan', az: 128, el: -34, d: 25, rf: 0.5 }, ust: { n: 'Üstten', az: 12, el: 62, d: 30, rf: 0.4 }, gecis: { n: 'Yanından geçiş' } };
  const CINE = [[148, 7, 26], [96, 2, 24], [38, 16, 27], [122, -26, 23], [20, 44, 30], [172, 11, 21], [58, -9, 26]];
  const view = { m: 'sinema', az: 148, el: 7, d: 26, taz: 148, tel: 7, td: 26, f: new T.Vector3(0, 0, -1), u: new T.Vector3(0, 1, 0), init: false, ct: 0, ci: 0, by: null, rf: 0.2, user: 0 };
  function setCam(m) { view.m = m; const c = CAMS[m]; if (c.az != null) { view.taz = c.az; view.tel = c.el; view.td = c.d; view.rf = c.rf; while (view.taz - view.az > 180) view.az += 360; while (view.az - view.taz > 180) view.az -= 360; } view.by = null; view.ct = 0; view.user = 0; $('camN').textContent = c.n; for (const b of $('oCam').children) b.setAttribute('aria-pressed', b.dataset.v === m); }
  const R = new T.Vector3(), aim = new T.Vector3();
  function camera(dt) {
    const asp = cam.aspect; axes(); const f = tv.copy(Z).negate();
    if (!view.init) { view.f.copy(f); view.u.copy(YUP); view.az = view.taz; view.el = view.tel; view.d = view.td; view.init = true; view.by = null; }
    const k = 1 - Math.exp(-dt * 3.4); view.f.lerp(f, k).normalize(); aim.copy(YUP).lerp(Y, view.rf).normalize(); if (Math.abs(aim.dot(view.f)) > 0.97) aim.copy(view.u); view.u.lerp(aim, 1 - Math.exp(-dt * 2.6)); view.u.addScaledVector(view.f, -view.u.dot(view.f)).normalize();
    if (view.m === 'sinema' && !view.user) { view.ct += dt; if (view.ct > 8.5) { view.ct = 0; view.ci = (view.ci + 1) % CINE.length; const c = CINE[view.ci], s = view.ci % 2 ? 1 : -1; view.taz = view.az = c[0] * s; view.tel = view.el = c[1]; view.td = view.d = c[2]; } if (!calm) { view.taz += dt * 1.7; view.az += dt * 1.7; } view.rf = 0.18; }
    const e = 1 - Math.exp(-dt * 7); view.az += (view.taz - view.az) * e; view.el += (view.tel - view.el) * e; view.d += (view.td - view.d) * e;
    let fov = asp < 1 ? 56 : 42, ds = view.d * clamp(1.12 / asp, 1, 1.85) * (1 + (S.ab || 0) * 0.04);
    if (view.m === 'gecis') {
      if (!view.by || view.by.distanceTo(S.pos) > Math.max(420, S.V * 3)) { const sd = Math.random() > 0.5 ? 1 : -1; view.by = S.pos.clone().addScaledVector(S.vel, 1.9).addScaledVector(X, sd * (20 + Math.random() * 14)); view.by.y += Math.random() * 16 - 12; if (S.V < 30) view.by.copy(S.pos).addScaledVector(X, 30).addScaledVector(Z, -40); view.by.y = Math.max(view.by.y, K.ground(view.by.x, view.by.z) + 3); }
      cam.position.copy(view.by).sub(S.pos); cam.up.copy(YUP); const D = cam.position.length(); fov = clamp(2 * Math.atan(19 / D / Math.min(1, asp)) / D2R, 6, 62);
    } else {
      R.crossVectors(view.f, view.u); const a = view.az * D2R, l = clamp(view.el, -88, 88) * D2R; cam.position.copy(view.f).multiplyScalar(-Math.cos(a) * Math.cos(l)).addScaledVector(R, Math.sin(a) * Math.cos(l)).addScaledVector(view.u, Math.sin(l)).multiplyScalar(ds); cam.up.copy(view.u);
      const gy = K.ground(S.pos.x + cam.position.x, S.pos.z + cam.position.z) - S.pos.y + 0.6; if (cam.position.y < gy) cam.position.y = gy;
    }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; }
    const sh = !calm && !S.dead ? ((S.ab || 0) * 0.012 + Math.max(0, S.n - 5) * 0.006 + (S.ground ? Math.min(S.V, 60) * 0.0003 : 0)) : 0; cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh;
    cam.lookAt(view.m === 'gecis' ? aim.set(0, 0, 0) : aim.set(0, 0.35, 0).addScaledVector(view.f, view.m === 'takip' ? 5 : 0.6)); frame(); cam.updateMatrixWorld(true);
  }
  // Panel açıkken uçak boş kalan alana kayar
  function frame() { const w = innerWidth, h = innerHeight, op = document.body.classList.contains('open'), low = w <= 760; cam.setViewOffset(w, h, op && !low ? 190 : 0, op && low ? h * 0.255 : (low && !document.body.classList.contains('clean') ? h * 0.03 : 0), w, h); }
  function size() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  addEventListener('resize', size); size();

  { // sürükle: dön, çimdikle: yaklaş
    const pt = new Map(); let pd = 0;
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pt.set(e.pointerId, [e.clientX, e.clientY]); cv.style.cursor = 'grabbing'; });
    cv.addEventListener('pointermove', e => { const o = pt.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; pt.set(e.pointerId, [e.clientX, e.clientY]); if (view.m === 'gecis') return; view.user = 1; if (pt.size === 2) { const [a, b] = [...pt.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd) view.td = clamp(view.td * pd / d, 11, 160); pd = d; } else { view.taz -= dx * 0.32; view.tel = clamp(view.tel + dy * 0.28, -85, 85); } });
    const up = e => { pt.delete(e.pointerId); pd = 0; cv.style.cursor = ''; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); view.user = 1; view.td = clamp(view.td * Math.exp(e.deltaY * 0.0011), 11, 160); }, { passive: false });
  }

  // ---------- Kumandalar ----------
  function setWatch(v) { watch = v; $('bWatch').setAttribute('aria-pressed', v); $('bFly').setAttribute('aria-pressed', !v); document.body.classList.toggle('watch', v); if (v) { if (S.ground || S.V < 90 || S.agl < 250) { S.ground = false; gear(0, true); canopy(0); place('watch'); } auto.i = 0; auto.t = 0; auto.done = false; if (view.m !== 'sinema') setCam('sinema'); } else { if (view.m === 'sinema') setCam('takip'); setThr(S.thr); } }
  const stick = $('stick'), nub = stick.firstElementChild; let sid = null;
  const mv = e => { const r = stick.getBoundingClientRect(), m = r.width / 2, k = m - 22; let x = (e.clientX - r.left - m) / k, y = (e.clientY - r.top - m) / k; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } nub.style.transform = `translate(${x * k}px,${y * k}px)`; const dz = v => Math.abs(v) < 0.07 ? 0 : (v - Math.sign(v) * 0.07) / 0.93; C.x = dz(x); C.y = dz(y) * (opt.inv ? -1 : 1); };
  stick.addEventListener('pointerdown', e => { sid = e.pointerId; stick.setPointerCapture(sid); mv(e); }); stick.addEventListener('pointermove', e => { if (e.pointerId === sid) mv(e); });
  const rel = () => { sid = null; C.x = C.y = 0; nub.style.transform = ''; }; stick.addEventListener('pointerup', rel); stick.addEventListener('pointercancel', rel);
  const thr = $('thr'), tk = thr.querySelector('i'); function setThr(v) { S.thr = clamp(v, 0, 1); tk.style.bottom = `calc(13px + ${S.thr} * (100% - 26px))`; $('thrN').textContent = Math.round(S.thr * 100); thr.setAttribute('aria-valuenow', Math.round(S.thr * 100)); }
  { let id = null; const go = e => { const r = thr.getBoundingClientRect(); setThr(1 - (e.clientY - r.top - 13) / (r.height - 26)); }; thr.addEventListener('pointerdown', e => { id = e.pointerId; thr.setPointerCapture(id); go(e); }); thr.addEventListener('pointermove', e => { if (e.pointerId === id) go(e); }); thr.addEventListener('pointerup', () => { id = null; }); thr.addEventListener('keydown', e => { const d = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key]; if (d) { setThr(S.thr + d); e.preventDefault(); e.stopPropagation(); } }); }
  addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); if (e.target.tagName === 'BUTTON' && (k === ' ' || k === 'enter')) return;
    if (/^arrow|^[wasd ]$/.test(k)) { e.preventDefault(); if (watch && k !== ' ') setWatch(false); } if (e.repeat && !/^arrow|^[wasd]$/.test(k)) return; key[k] = true;
    if (k === 'g') gear(1 - sys.gearT); else if (k === 'k') canopy(1 - sys.canT); else if (k === 'b') bay(1 - sys.bayT); else if (k === ' ') fire(); else if (k === 'c') nextCam(); else if (k === 'o') setWatch(!watch); else if (k === 'h') clean(!document.body.classList.contains('clean')); else if (k === 'escape') panel(false);
  });
  addEventListener('keyup', e => { key[e.key.toLowerCase()] = false; }); addEventListener('blur', () => { for (const k in key) key[k] = false; });
  function keys(dt) { const ax = (a, b) => (key[a] ? 1 : 0) - (key[b] ? 1 : 0), go = (c, t) => c + clamp(t - c, -dt * 3.6, dt * 3.6); if (sid === null) { C.x = go(C.x, ax('arrowright', 'arrowleft')); C.y = go(C.y, ax('arrowdown', 'arrowup') * (opt.inv ? -1 : 1)); } C.rud = go(C.rud, ax('d', 'a')); const t = ax('w', 's'); if (t) setThr(S.thr + t * dt * 0.55); }
  const nextCam = () => { const k = Object.keys(CAMS); setCam(k[(k.indexOf(view.m) + 1) % k.length]); };

  // ---------- Arayüz ----------
  const on = (id, f) => $(id).addEventListener('click', f);
  on('bWatch', () => setWatch(true)); on('bFly', () => setWatch(false)); on('bGear', () => gear(1 - sys.gearT)); on('bCan', () => canopy(1 - sys.canT)); on('bBay', () => bay(1 - sys.bayT)); on('bFire', fire); on('bCam', nextCam);
  function panel(v, tab) { $('panel').hidden = !v; document.body.classList.toggle('open', v); if (tab) show(tab); if (!v) $('bPaint').focus({ preventScroll: true }); }
  function show(t) { for (const b of $('tabs').querySelectorAll('[role=tab]')) b.setAttribute('aria-selected', b.dataset.t === t); for (const s of $('body').children) s.hidden = s.dataset.s !== t; $('body').scrollTop = 0; }
  $('tabs').addEventListener('click', e => { if (e.target.dataset.t) show(e.target.dataset.t); }); on('bPaint', () => panel($('panel').hidden)); on('bClose', () => panel(false));
  function clean(v) { document.body.classList.toggle('clean', v); if (v) panel(false); $('ui').hidden = v; $('bShow').hidden = !v; } on('bHide', () => clean(true)); on('bShow', () => clean(false));
  const opts = (id, list, cur, f) => { $(id).innerHTML = list.map(([v, n]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${n}</button>`).join(''); $(id).addEventListener('click', e => { const v = e.target.dataset.v; if (!v) return; for (const b of $(id).children) b.setAttribute('aria-pressed', b === e.target); f(v); }); };
  opts('oCam', Object.entries(CAMS).map(([k, c]) => [k, c.n]), view.m, setCam);
  opts('oSky', Object.entries(K.SKIES).map(([k, c]) => [k, c.name]), opt.sky, v => { opt.sky = v; W.setSky(v); look(); save(); });
  const load = () => { fireQ = null; A.load(opt.int, opt.ext); A.setBay(sys.bay); countLeft(); };
  opts('oInt', [['aa', 'Hava-hava: 4 Gökdoğan, 2 Bozdoğan'], ['strike', 'Taarruz: 2 SOM-J, 2 Bozdoğan'], ['bomb', 'Bomba: 2 TEBER-82, 2 Gökdoğan, 2 Bozdoğan'], ['none', 'Boş']], opt.int, v => { opt.int = v; load(); save(); if (v !== 'none') bay(1); });
  opts('oExt', [['none', 'Yok, düşük iz'], ['aa', '4 Gökdoğan, 2 Bozdoğan'], ['som', '2 SOM-J, 2 Bozdoğan'], ['bomb', '4 TEBER-82, 2 Bozdoğan']], opt.ext, v => { opt.ext = v; load(); save(); });
  on('bReload', () => { load(); toast('Mühimmat yeniden yüklendi'); });
  const startAt = k => { S.ground = false; setWatch(false); gear(k === 'air' || k === 'high' ? 0 : 1, true); bay(0); canopy(0); setCam('takip'); place(k); if (innerWidth <= 760) panel(false); }; on('sAir', () => startAt('air')); on('sRwy', () => startAt('rwy')); on('sApp', () => startAt('app')); on('sHigh', () => startAt('high'));
  $('fSlow').onchange = e => { slow = e.target.checked; }; $('fInv').checked = opt.inv; $('fInv').onchange = e => { opt.inv = e.target.checked; save(); };

  // Başlangıç şehri: harita değiştiği için sayfa yeniden açılır
  opts('oCity', [['istanbul', 'İstanbul, Boğaz'], ['ankara', 'Ankara, Mürted']], K.city ? 'istanbul' : 'ankara', v => { if ((v === 'istanbul') === !!K.city) return; opt.city = v; save(); window.kaanEngine(GP ? 'gpu' : opt.gfx, v); });
  $('credit').textContent = K.city ? K.city.credit : 'Ankara arazisi gerçek harita değil, bölgeye benzetilmiş bir arazidir.';

  // Grafik motoru: seçim kaydedilir, uçuş kaldığı yerden yeni motorla açılır
  opts('oGfx', [['gpu', 'WebGPU'], ['gl', 'WebGL, klasik']], opt.gfx === 'gl' ? 'gl' : 'gpu', v => {
    if (v === opt.gfx && (v === 'gpu') === !!GP) return; opt.gfx = v; save();
    try { sessionStorage.setItem('kaan-an', JSON.stringify({ t: Date.now(), pos: S.pos.toArray(), vel: S.vel.toArray(), q: S.q.toArray(), thr: S.thr, eng: S.eng, watch, ground: S.ground, sys: [sys.gearT, sys.canT, sys.bayT], cam: view.m })); sessionStorage.removeItem('kaan-hata'); } catch (e) { /* olmazsa baştan başlar */ }
    window.kaanEngine(v);
  });
  $('gfxS').textContent = GP ? 'Şu an WebGPU çalışıyor: hacimli bulutlar, daha uzak görüş ve daha keskin gölgeler açık.' : 'Şu an klasik WebGL sürümü çalışıyor.' + (opt.gfx !== 'gl' ? ' ' + (window.KAAN_WHY || '') : '');

  // Her şeyi sıfırla: kayıtlar silinir, sayfa ilk açılıştaki hâliyle yeniden yüklenir
  const askReset = v => { $('bReset').hidden = v; $('rAsk').hidden = !v; $(v ? 'rNo' : 'bReset').focus({ preventScroll: true }); };
  on('bReset', () => askReset(true)); on('rNo', () => askReset(false));
  on('rYes', () => {
    try { localStorage.removeItem(KEY); } catch (e) { /* özel pencere */ }
    try { sessionStorage.removeItem('kaan-an'); sessionStorage.removeItem('kaan-hata'); sessionStorage.setItem('kaan-sifir', '1'); } catch (e) { /* kayıt yok */ }
    window.kaanEngine('gpu', 'istanbul');
  });

  // Boya sekmesi
  const NM = ['Ana renk', 'İkinci renk', 'Üçüncü renk', 'Dördüncü renk'], NP = ['Gövde', 'Kompozit', 'Astar', 'Koyu parça'], hex = v => /^#[0-9a-f]{6}$/i.test(v);
  { let h = ''; for (const g of [...new Set(K.LIVERIES.map(l => l.g))]) h += `<h2>${g}</h2><div class="livs">` + K.LIVERIES.filter(l => l.g === g).map(l => `<button type="button" data-id="${l.id}"><i style="background:linear-gradient(135deg,${l.c[0]} 0 38%,${l.c[1]} 38% 62%,${l.pat === 'proto' ? l.c[2] : l.pat === 'solid' || l.pat === 'two' ? l.c[1] : l.c[2]} 62% 78%,${l.u} 78%)"></i>${l.name}</button>`).join('') + '</div>'; $('livs').innerHTML = h; }
  $('fPat').innerHTML = `<option value="proto">Boyasız prototip</option>` + Object.entries(K.PATTERNS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join(''); $('fIns').innerHTML = K.INSIGNIA.map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
  let pTimer = 0; const look = () => { A.skin.roughness = lerp(0.74, 0.2, cfg.gloss ?? 0.35); A.doorMat.roughness = A.skin.roughness; A.skin.envMapIntensity = A.doorMat.envMapIntensity = W.envI; A.M.helmet.color.set('#8d959b'); };
  const repaint = () => { clearTimeout(pTimer); pTimer = setTimeout(() => { K.paint(cfg, K.bodyW); A.map.needsUpdate = true; look(); }, 60); };
  function form() {
    for (const b of $('livs').querySelectorAll('button')) b.setAttribute('aria-pressed', !opt.cfg && b.dataset.id === opt.liv);
    $('fPat').value = cfg.pat; $('fIns').value = cfg.ins || ''; $('fTxt').value = cfg.txt || ''; $('fScale').value = cfg.scale || 1; $('fWear').value = cfg.wear || 0; $('fGloss').value = cfg.gloss ?? 0.35; $('fLow').checked = !!cfg.low; $('fWrap').checked = !!cfg.wrap; $('fBare').checked = !!cfg.bare;
    const n = cfg.pat === 'proto' ? 4 : (K.PATTERNS[cfg.pat] || { n: 1 }).n, N = cfg.pat === 'proto' ? NP : NM; $('cols').innerHTML = [...Array(n).keys()].map(i => [`c${i}`, N[i], cfg.c[i]]).concat([['u', 'Alt yüzey', cfg.u], ['r', 'Radom', cfg.r], ['e', 'Kenarlar', cfg.e]]).map(([k, l, v]) => `<label>${l}<input type="color" id="col-${k}" data-k="${k}" value="${hex(v) ? v : '#888888'}"></label>`).join('');
  }
  const edit = f => { f(); opt.cfg = cfg; for (const b of $('livs').querySelectorAll('button')) b.setAttribute('aria-pressed', false); save(); repaint(); };
  $('livs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; opt.liv = b.dataset.id; opt.cfg = null; cfg = base(opt.liv); save(); form(); repaint(); });
  $('cols').addEventListener('input', e => { const k = e.target.dataset.k; edit(() => { if (k[0] === 'c') cfg.c[+k[1]] = e.target.value; else cfg[k] = e.target.value; }); });
  $('fPat').onchange = e => { edit(() => { cfg.pat = e.target.value; }); form(); }; $('fIns').onchange = e => edit(() => { cfg.ins = e.target.value; cfg.side = ''; }); $('fTxt').oninput = e => edit(() => { cfg.txt = e.target.value; });
  for (const [id, k] of [['fScale', 'scale'], ['fWear', 'wear'], ['fGloss', 'gloss']]) $(id).oninput = e => edit(() => { cfg[k] = +e.target.value; }); for (const [id, k] of [['fLow', 'low'], ['fWrap', 'wrap'], ['fBare', 'bare']]) $(id).onchange = e => edit(() => { cfg[k] = e.target.checked; });

  // ---------- Motor sesi ----------
  let au = null; function sound(v) {
    opt.snd = v; save(); $('fSnd').checked = v; if (!v) { if (au) au.g.gain.value = 0; return; }
    if (!au) { const c = new (window.AudioContext || window.webkitAudioContext)(), b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * 0.96 + (Math.random() * 2 - 1) * 0.28; d[i] = l; } const s = c.createBufferSource(); s.buffer = b; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; const g = c.createGain(); g.gain.value = 0; const o = c.createOscillator(), og = c.createGain(); o.type = 'sawtooth'; o.frequency.value = 900; og.gain.value = 0.004; o.connect(og).connect(g); s.connect(f).connect(g).connect(c.destination); s.start(); o.start(); au = { c, f, g, o }; } au.c.resume();
  }
  $('fSnd').onchange = e => { try { sound(e.target.checked); } catch (x) { e.target.checked = false; toast('Ses bu tarayıcıda açılamadı.'); } };

  // ---------- Döngü ----------
  let last = performance.now(), hudT = 0, slowF = 0, okF = 0;
  function advance(dt) {
    time += dt; keys(dt); const n = Math.max(1, Math.ceil(dt / 0.012)); if (!S.dead) for (let i = 0; i < n && !S.dead; i++) physics(dt / n);
    const mvv = (c, t, s) => c + clamp(t - c, -dt / s, dt / s); sys.gear = mvv(sys.gear, sys.gearT, 3.6); sys.can = mvv(sys.can, sys.canT, 2.6); sys.bay = mvv(sys.bay, sys.bayT, 0.95); A.setGear(sys.gear); A.setCanopy(sm(0, 1, sys.can)); A.setBay(sys.bay); A.setStrut(S.ground ? 0.0 : -0.17); shotsUp(dt);
    // Kumanda yüzeyleri
    const sp = S.vis || (S.vis = { a: 0, e: 0, r: 0 }), k = Math.min(1, dt * 12), qf = clamp(170 / Math.max(S.V, 60), 0.35, 1.3), ai = clamp((watch ? 0 : C.x * 0.35) + (S.p) * 0.12, -0.42, 0.42) * qf; sp.a += (ai - sp.a) * k; sp.e += (clamp(-(S.w * 0.35) - S.alpha * 0.25 - (watch ? 0 : C.y * 0.12), -0.4, 0.3) * qf - sp.e) * k; sp.r += (clamp(C.rud * 0.35 - S.r * 0.15, -0.4, 0.4) - sp.r) * k;
    const fl = sys.gear * 0.4, le = clamp(S.alpha * 0.9, 0, 0.45) + sys.gear * 0.12; for (const [i, m] of [[0, 1], [1, -1]]) { A.ail[i].turn(m * (fl * 0.5 - m * sp.a)); A.flap[i].turn(m * (fl - m * sp.a * 0.5)); A.lef[i].turn(-m * le); A.stab[i].turn(m * (sp.e - m * sp.a * 0.45)); A.rud[i].turn(sp.r * -1 + (S.ground && S.thr < 0.04 && S.V > 20 ? m * -0.35 : 0)); }
    for (const w of A.wheels) w.rotation.x = 0, w.children.length && (w.rotation.y -= S.ground ? S.V * dt / 0.42 : 0);
    // Motor
    const ab = S.ab || 0, fk = 0.93 + Math.random() * 0.14; A.setNozzle(lerp(S.eng < 0.2 ? 0.6 : 0.12, 1, ab)); A.abU.uT.value = time; A.abU.uP.value = ab * fk; for (const f of A.ab) f.visible = ab > 0.02; A.hot.opacity = clamp(S.eng * 0.07 + ab * 0.9, 0, 1) * fk; A.M.petal.emissiveIntensity = (S.eng * 0.05 + ab * 1.5) * fk; for (const g of A.abGlow) g.material.opacity = ab * (W.sky.night ? 0.6 : 0.18) * (GP ? 0.4 : 1) * fk;
    const nl = (W.sky.night ? 1 : W.sky.el < 20 ? 0.45 : 0.16) * (GP ? 0.55 : 1); for (const g of A.nav) g.material.opacity = nl; const bl = time % 1.25; A.strobe.forEach((g, i) => { g.material.opacity = Math.abs(bl - 0.1 - i * 0.6) < 0.045 ? 0.35 + nl * 0.65 : 0; });
    A.root.quaternion.copy(S.q); if (!S.dead) A.root.position.set(0, 0, 0);
    // Uç girdapları
    const vs = clamp((S.n - 3.2) / 4, 0, 1) * clamp(S.V / 160, 0, 1) * 0.55; A.tips.forEach((t, i) => { tv.copy(t).applyQuaternion(S.q).add(S.pos); W.trail(i, tv.x, tv.y, tv.z, S.dead ? 0 : vs); });
    // Yerdeki gölge
    const s = K.U.uSun.value, hh = (S.agl || 999); shM.visible = hh < 260 && !S.dead; if (shM.visible) { const sx = -s.x / Math.max(s.y, 0.12) * (hh - 1), sz = -s.z / Math.max(s.y, 0.12) * (hh - 1), kx = Math.min(1, 900 / Math.max(1, Math.hypot(sx, sz))); shM.position.set(sx * kx, K.ground(S.pos.x + sx * kx, S.pos.z + sz * kx) - S.pos.y + 0.16, sz * kx); shM.rotation.y = -S.hdg; shM.material.opacity = 0.5 * (1 - hh / 260) * (1 - W.sky.cov * 0.45); }
    camera(dt); W.update(S.pos, cam, dt, time);
    if (au && opt.snd) { au.g.gain.value = lerp(au.g.gain.value, S.dead ? 0 : 0.1 + S.eng * 0.32 + ab * 0.4, 0.1); au.f.frequency.value = 240 + S.eng * 900 + ab * 500; au.o.frequency.value = 500 + S.eng * 1500; }
    hudT -= dt; if (hudT <= 0) { hudT = 0.1; $('hV').textContent = Math.round(S.V * 1.94384); $('hM').textContent = S.mach.toFixed(2).replace('.', ','); $('hA').textContent = (Math.round(S.pos.y * 3.28084 / 10) * 10).toLocaleString('tr-TR'); $('hH').textContent = String(Math.round(((S.hdg / D2R) + 360) % 360) % 360).padStart(3, '0'); $('hG').textContent = (S.ground ? 1 : S.n).toFixed(1).replace('.', ','); if (watch) setThr(S.thr); if (!watch && !S.ground && S.agl < (K.city ? 110 : 160) && S.vel.y < -14 && !sys.gear) toast('Alçalıyorsun, burnu kaldır.'); }
  }
  function loop(t) {
    requestAnimationFrame(loop); let dt = (t - last) / 1000; last = t; if (dt > 0.25 || dt < 0) dt = 0.016; // ilk karede zaman geriye gidebilir if (document.hidden || K.stop) return;
    if (dt > 0.03) { slowF++; okF = 0; } else { okF++; if (okF > 30) slowF = 0; } if (slowF > 40 && pr > 0.8) { pr = Math.max(0.8, pr * 0.82); slowF = 0; if (GP) GP.scaleClouds(0.85); if (K.city) K.city.slim(); size(); }
    advance(dt * (slow ? 0.25 : 1)); draw();
  }

  // ---------- Başlat ----------
  await step(95, 'Motorlar çalışıyor');
  if (!K.SKIES[opt.sky]) opt.sky = 'ilk'; W.setSky(opt.sky); look(); form(); show('boya'); load(); opt.snd = false; $('ui').hidden = false; setCam('sinema'); place('watch'); S.V = S.vel.length(); S.agl = S.pos.y - K.ground(S.pos.x, S.pos.z); setWatch(true);
  try { // motor değişince uçuşa kaldığı yerden devam
    const a = JSON.parse(sessionStorage.getItem('kaan-an') || 'null'); sessionStorage.removeItem('kaan-an');
    if (a && Date.now() - a.t < 60000) { S.pos.fromArray(a.pos); S.vel.fromArray(a.vel); S.q.fromArray(a.q); S.V = S.vel.length(); S.agl = S.pos.y - K.ground(S.pos.x, S.pos.z); S.ground = false; gear(a.sys[0], true); S.ground = a.ground; if (!a.watch) setWatch(false); setThr(a.thr); S.eng = a.eng; if (a.sys[1]) canopy(1); if (a.sys[2]) bay(1); setCam(CAMS[a.cam] ? a.cam : 'sinema'); view.init = false; }
  } catch (e) { /* kayıt yok */ } view.taz = view.az = 148;
  K.dbg = { draw, S, C, sys, view, advance, setWatch, setCam, place, gear, bay, canopy, fire, W, A, renderer, scene, cam, load, opt, form, startAt, setThr, size, pick: id => { cfg = base(id); K.paint(cfg, K.bodyW); A.map.needsUpdate = true; look(); } };
  advance(0.016); draw(); last = performance.now(); requestAnimationFrame(loop);
  let zero = null; try { zero = sessionStorage.getItem('kaan-sifir'); sessionStorage.removeItem('kaan-sifir'); } catch (e) { /* kayıt yok */ }
  await step(100, 'Hazır'); $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 700); toast(!GP && opt.gfx !== 'gl' ? (window.KAAN_WHY || 'WebGPU açılamadı.') + ' Klasik WebGL sürümü çalışıyor.' : zero ? 'Her şey ilk ayarlara döndü.' : watch ? 'Otopilot uçuyor. Kumandayı almak için Uçur düğmesine bas.' : GP ? 'WebGPU çalışıyor' : 'Klasik WebGL çalışıyor');
};
