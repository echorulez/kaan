// KAAN simülatörü: uçak modeli.
// Ölçüler P1'in üstten ve yandan görüntülerinden çıkarıldı. s: burundan geriye metre.
window.K = window.K || {};
(function () {
  'use strict';
  const T = THREE, CG = 11.6;
  K.CG = CG; K.GEAR_H = 2.06;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  const lin = tb => s => { let i = 1; while (i < tb.length - 1 && s > tb[i][0]) i++; const a = tb[i - 1], b = tb[i]; return lerp(a[1], b[1], clamp((s - a[0]) / (b[0] - a[0]), 0, 1)); };
  // Yumuşak eğri (monoton kübik)
  const cub = tb => {
    const n = tb.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((tb[i + 1][1] - tb[i][1]) / (tb[i + 1][0] - tb[i][0]));
    for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
    return s => {
      s = clamp(s, tb[0][0], tb[n - 1][0]); let i = 0; while (i < n - 2 && s > tb[i + 1][0]) i++;
      const h = tb[i + 1][0] - tb[i][0], t = (s - tb[i][0]) / h, t2 = t * t, t3 = t2 * t;
      return tb[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + tb[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
    };
  };
  const seq = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

  // ---------- Gövde ölçüleri ----------
  const SI = 4.62; // burnun kanada açılmaya başladığı kesit
  const Wnose = cub([[0, 0.015], [0.25, 0.15], [0.7, 0.345], [1.2, 0.52], [1.72, 0.665], [3, 0.84], [SI, 0.96]]);
  const Wbody = lin([[SI, 0.96], [5.8, 2.0], [9.6, 2.32], [13, 2.36], [15.5, 2.22], [17.05, 1.95]]);
  const W = s => s < SI ? Wnose(s) : Wbody(s);
  const Wc = s => W(s) - 0.21 * sm(SI, 5.8, s) * (1 - sm(10.8, 13.2, s)); // kaporta yanı, keskin kenarın altında içeriden başlar
  K.bodyW = s => clamp(W(s), 0.02, 2.4);
  const yC = cub([[0, -0.1], [1.72, 0.03], [3, 0.1], [4.5, 0.2], [5.7, -0.04], [9.6, 0], [17.05, 0]]); // yan keskin kenar
  const yT = cub([[0, -0.085], [0.25, 0.02], [0.8, 0.19], [1.72, 0.37], [2.4, 0.47], [2.98, 0.72], [3.54, 1.03], [3.88, 1.21], [4.14, 1.33], [4.47, 1.41], [4.72, 1.42], [5.02, 1.4], [5.41, 1.345], [6.22, 1.265], [8, 1.08], [10, 0.92], [13, 0.8], [15, 0.7], [17.05, 0.55]]);
  const yB = cub([[0, -0.115], [0.25, -0.23], [0.8, -0.4], [1.72, -0.61], [3, -0.88], [4.5, -1.04], [6.4, -1.08], [11.6, -1.08], [13.5, -1.04], [15.4, -0.88], [17.05, -0.62]]);
  const wbF = cub([[0, 0.006], [0.8, 0.17], [1.72, 0.3], [3, 0.34], [4.5, 0.36], [8, 0.36]]);
  const wbA = cub([[4.9, 1.58], [5.85, 1.58], [9.6, 1.67], [12, 1.73], [13.4, 1.82], [15.5, 1.72], [17.05, 1.6]]);

  const SH = 18.05; // yatay kuyruk menteşe çizgisi (dış uç)
  function topY(x, s) {
    const w = W(s), t = clamp(Math.abs(x) / w, 0, 1), c = yC(s), h = yT(s) - c;
    const e = Math.pow(1 - t * t, 0.72), sh = Math.min(0.68, h * 0.72), hy = q => Math.sqrt(1 + q * q / 0.36) - 1;
    // Kokpit bölgesi: kanopi ile gövde aynı kesitin parçası. Tepesi yuvarlak, yanları düze yakın inen ters V
    const cock = h * Math.max(0, 1 - hy(x) / hy(Math.min(w, 0.96))), wide = sh * Math.pow(Math.cos(t * Math.PI / 2), 1.25), q = sm(SI, 5.1, s), dl = cock - wide;
    const v = lerp(cock, 0.5 * (cock + wide + Math.sqrt(dl * dl + 0.02 * q * (1 - Math.pow(t, 6)))), s > SI ? Math.max(q, sm(0.88, 1, t)) : 0);
    // Kanopi arkası: dar sırt ve kanada içbükey inen omuzlar
    const b = wide + (h - sh) * Math.exp(-Math.pow(x / 0.5, 2));
    let y = lerp(lerp(e * h, v, sm(1.8, 3.0, s)), b, sm(5.3, 7.4, s));
    const m = sm(11, 16.2, s);
    if (m > 0) {
      const ax = Math.abs(x), g = 0.6 * Math.exp(-Math.pow(Math.abs(ax - 1.08) / 0.66, 4)) + 0.3 * Math.exp(-Math.pow(ax / 0.5, 2));
      y = lerp(y, g * (1 - Math.pow(t, 10)), m);
    }
    return c + y;
  }
  // Kanopi: üstten altıgen, gövde kesitiyle aynı yüzeyde. Köşeler [yarı genişlik, s]: cam, dış çerçeve, kokpit ağzı
  const GL = [[0, 2.99], [0.55, 3.44], [0.65, 4.95], [0, 5.47]], FO = [[0, 2.76], [0.69, 3.34], [0.75, 5.03], [0, 5.64]], IN = [[0, 3.16], [0.45, 3.5], [0.55, 4.87], [0, 5.3]];
  const canW = lin(GL.map(q => [q[1], q[0]])), canI = lin(IN.map(q => [q[1], q[0]]));
  const bodyTop = (x, s) => {
    let y = topY(x, s);
    if (s > 3.08 && s < 5.38) { const w = canI(s) + 0.05, a = Math.abs(x); if (a < w) y = lerp(y, 0.0, sm(0, 0.07, w - a)); }
    return y;
  };

  // ---------- Geometri kurucu ----------
  class B {
    constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
    // Parametrik yüzey: normaller sayısal türevden, yön "out" ipucundan
    grid(fn, us, vs, uvf, out, skip) {
      const b0 = this.p.length / 3, nu = us.length, nv = vs.length, e = 1e-3, A = new T.Vector3(), C = new T.Vector3(), N = new T.Vector3(), O = new T.Vector3();
      const u0 = us[0], u1 = us[nu - 1], v0 = vs[0], v1 = vs[nv - 1];
      let flip = 0;
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const u = us[i], v = vs[j], q = fn(u, v), ua = Math.max(u0, u - e), ub = Math.min(u1, u + e), va = Math.max(v0, v - e), vb = Math.min(v1, v + e);
        const a = fn(ua, v), b = fn(ub, v), c = fn(u, va), d = fn(u, vb);
        A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); C.set(d[0] - c[0], d[1] - c[1], d[2] - c[2]); N.crossVectors(A, C);
        const o = out(q[0], q[1], q[2]); O.set(o[0], o[1], o[2]);
        if (N.lengthSq() < 1e-16) N.copy(O);
        const dt = N.dot(O); if (dt < 0) N.negate(); flip += Math.sign(dt); N.normalize();
        this.p.push(q[0], q[1], q[2] - CG); this.n.push(N.x, N.y, N.z);
        const w = uvf(q[0], q[1], q[2], i, j); this.u.push(w[0], w[1]);
      }
      for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
        if (skip && skip((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)) continue;
        const a = b0 + i * nv + j, b = a + nv;
        flip > 0 ? this.i.push(a, b, a + 1, b, b + 1, a + 1) : this.i.push(a, a + 1, b, b, a + 1, b + 1);
      }
      return this;
    }
    quad(a, b, c, d, uvf, out) { // köşeler [x,y,s]
      const f = (u, v) => [0, 1, 2].map(k => lerp(lerp(a[k], b[k], u), lerp(d[k], c[k], u), v));
      return this.grid(f, [0, 1], [0, 1], uvf, out);
    }
    geo() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
      g.setIndex(this.i); return g;
    }
  }
  const uTop = (x, y, s) => K.uvTop(s, x), uBot = (x, y, s) => K.uvBot(s, x), uSide = (x, y, s) => K.uvSide(s, y, x > 0), uEdge = () => K.uvEdge(), uPlain = () => K.uvPlain();
  const UP = () => [0, 1, 0], DN = () => [0, -1, 0];

  // Kanat, kuyruk ve kumanda yüzeyleri için kapalı ince levha.
  // a: açıklık, s: veter yönü; map ile gövdeye yerleşir
  function slab(b, as, fr, re, half, map, uT, uB, nT, nc) {
    const cs = seq(0, 1, nc || 8), f = sg => (a, c) => { const s = lerp(fr(a), re(a), c); return map(a, sg * half(a, s), s); };
    const wr = uf => (x, y, s, i, j) => uf(as[i], lerp(fr(as[i]), re(as[i]), cs[j]));
    const up = nT(1), dn = nT(-1);
    b.grid(f(1), as, cs, wr(uT), () => up); b.grid(f(-1), as, cs, wr(uB), () => dn);
    const side = (P, n, uf, hint) => { const t = seq(0, 1, n); b.grid((u, v) => { const q = P(u); return map(q[0], (1 - 2 * v) * half(q[0], q[1]), q[1]); }, t, [0, 1], (x, y, s, i) => { const q = P(t[i]); return uf(q[0], q[1]); }, () => hint); };
    const a0 = as[0], a1 = as[as.length - 1], o = map(0, 0, 0), ax = map(1, 0, 0), as_ = map(0, 0, 1);
    const da = [ax[0] - o[0], ax[1] - o[1], ax[2] - o[2]], ds = [as_[0] - o[0], as_[1] - o[1], as_[2] - o[2]], ng = v => v.map(k => -k);
    side(t => { const a = lerp(a0, a1, t); return [a, fr(a)]; }, as.length - 1, uT, ng(ds));
    side(t => { const a = lerp(a0, a1, t); return [a, re(a)]; }, as.length - 1, uT, ds);
    side(t => [a0, lerp(fr(a0), re(a0), t)], 6, uT, ng(da)); side(t => [a1, lerp(fr(a1), re(a1), t)], 6, uT, da);
  }

  // Menteşeli parça: p0-p1 ekseni etrafında döner (gövde koordinatı)
  function hinged(geo, mat, p0, p1) {
    const g = new T.Group(), v0 = new T.Vector3(p0[0], p0[1], p0[2] - CG), ax = new T.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
    geo.translate(-v0.x, -v0.y, -v0.z); g.position.copy(v0);
    const m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); g.userData.ax = ax;
    g.turn = a => g.quaternion.setFromAxisAngle(ax, a); return g;
  }

  // ---------- Mühimmat ----------
  function store(kind, M) {
    const g = new T.Group(), D = {
      gokdogan: { n: 'Gökdoğan', L: 3.65, r: 0.089, body: '#d9dcdc', nose: 0.55, cone: '#b9bdbe', bands: [['#c9a21b', 0.22], ['#6b4a2c', 0.62]], fins: [[0.55, 0.42, 0.16], [0.93, 0.26, 0.17]] },
      bozdogan: { n: 'Bozdoğan', L: 3.3, r: 0.08, body: '#cfd3d4', nose: 0.16, cone: '#20242a', bands: [['#c9a21b', 0.26], ['#6b4a2c', 0.6]], fins: [[0.7, 0.75, 0.09], [0.94, 0.24, 0.17]] },
      som: { n: 'SOM-J', L: 3.9, r: 0.24, body: '#7d868a', nose: 0.6, cone: '#5b6367', flat: 0.78, bands: [['#c9a21b', 0.2]], fins: [[0.93, 0.36, 0.3]], wing: 1 },
      teber: { n: 'TEBER-82', L: 2.75, r: 0.137, body: '#5d6653', nose: 0.7, cone: '#c9cdcc', bands: [['#c9a21b', 0.3]], fins: [[0.4, 0.5, 0.1], [0.92, 0.34, 0.2]] }
    }[kind];
    const mk = c => M.store[c] || (M.store[c] = new T.MeshStandardMaterial({ color: c, roughness: 0.42, metalness: 0.15 }));
    const pr = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pr.push(new T.Vector2(Math.max(0.002, D.r * Math.sqrt(1 - Math.pow(1 - t, 1.8))), -D.nose * t)); }
    const cone = new T.Mesh(new T.LatheGeometry(pr.slice().reverse(), 18), mk(D.cone)); cone.rotation.x = -Math.PI / 2;
    const tube = (r0, r1, l, z, c, open) => { const m = new T.Mesh(new T.CylinderGeometry(r0, r1, l, 18, 1, !!open), typeof c === 'string' ? mk(c) : c); m.rotation.x = -Math.PI / 2; m.position.z = z; return m; };
    const hold = new T.Group(), L = D.L, z0 = -L / 2; cone.position.z = z0; hold.add(cone);
    hold.add(tube(D.r, D.r, L - D.nose - 0.12, z0 + D.nose + (L - D.nose - 0.12) / 2, D.body), tube(D.r, D.r * 0.82, 0.12, L / 2 - 0.06, D.body));
    const noz = new T.Mesh(new T.CircleGeometry(D.r * 0.66, 16), M.black); noz.position.z = L / 2 + 0.002; hold.add(noz);
    for (const [c, t] of D.bands) hold.add(tube(D.r * 1.012, D.r * 1.012, 0.05, z0 + L * t, c, true));
    for (const [t, ch, sp] of D.fins) for (let i = 0; i < 4; i++) {
      const s = new T.Shape(); s.moveTo(0, -ch / 2); s.lineTo(sp, 0); s.lineTo(sp, ch / 2); s.lineTo(0, ch / 2);
      const m = new T.Mesh(new T.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false }), mk(D.body)), h = new T.Group();
      m.rotation.x = Math.PI / 2; m.position.set(D.r * 0.92, 0.006, z0 + L * t); h.add(m); h.rotation.z = Math.PI / 4 + i * Math.PI / 2; hold.add(h);
    }
    if (D.flat) hold.scale.y = D.flat;
    g.add(hold); g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.userData = { kind, name: D.n, r: D.r, L, aam: kind === 'gokdogan' || kind === 'bozdogan', powered: kind !== 'teber' };
    return g;
  }
  K.store = store;

  // ---------- Uçak ----------
  // F110 lülesinin dokuları: 0 dış yapraklar, 1 iç yüzey, 2 iç ışıma, 3 art yakıcı halkası
  function nozTex(kind) {
    const W_ = [1536, 1536, 8, 512][kind], H_ = [512, 512, 256, 512][kind], c = document.createElement('canvas'); c.width = W_; c.height = H_; const g = c.getContext('2d');
    let sd = 7 + kind * 31; const r = () => { sd = Math.imul(sd, 1103515245) + 12345 | 0; return ((sd >>> 8) & 0xffff) / 65536; }, N = 12, w = W_ / N;
    if (kind === 0) { // v: 0 gövde tarafı, 1 lüle ağzı. Isıdan morarmış parlak çelik
      g.fillStyle = '#2b2b31'; g.fillRect(0, 0, W_, H_);
      for (let i = 0; i < N; i++) { const x = i * w, t = g.createLinearGradient(x, 0, x + w, 0), h = ['#33353f', '#3a3338', '#2c313c', '#3b342f'][Math.floor(r() * 4)]; t.addColorStop(0, '#1d1d22'); t.addColorStop(0.2, h); t.addColorStop(0.6, '#3a3a43'); t.addColorStop(1, '#222228'); g.fillStyle = t; g.fillRect(x, 0, w, H_); }
      const z = g.createLinearGradient(0, H_ * 0.25, 0, H_); z.addColorStop(0, 'rgba(18,18,22,.55)'); z.addColorStop(0.25, 'rgba(70,76,104,.30)'); z.addColorStop(0.6, 'rgba(96,74,62,.28)'); z.addColorStop(0.88, 'rgba(58,60,92,.35)'); z.addColorStop(1, 'rgba(150,120,90,.5)'); g.fillStyle = z; g.fillRect(0, 0, W_, H_);
      for (let i = 0; i < 700; i++) { g.fillStyle = r() < 0.5 ? `rgba(10,10,12,${r() * 0.16})` : `rgba(170,160,160,${r() * 0.07})`; g.fillRect(r() * W_, H_ * (0.25 + r() * 0.5), 1 + r() * 5, H_ * (0.05 + r() * 0.3)); }
      for (let i = 0; i < N; i++) { const x = i * w; g.fillStyle = '#0d0d10'; g.fillRect(x, H_ * 0.24, w * 0.035, H_); g.fillStyle = 'rgba(205,200,205,.28)'; g.fillRect(x + w * 0.04, H_ * 0.24, 2, H_); g.fillStyle = 'rgba(10,10,12,.6)'; g.fillRect(x + w * 0.2, H_ * 0.24, 2, H_ * 0.7); g.fillRect(x, H_ * 0.53, w, 2.5); g.fillRect(x + w * 0.04, H_ * 0.9, w, 2); for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + w * (0.27 + k * 0.13), H_ * 0.56, 2.2, 0, 7); g.fill(); } }
      g.fillStyle = '#17171a'; g.fillRect(0, 0, W_, H_ * 0.24); for (let i = 0; i < N * 10; i++) { const x = i * W_ / (N * 10); g.fillStyle = i % 10 < 2 ? '#0c0c0e' : i % 2 ? '#4a4642' : '#262527'; g.fillRect(x, H_ * 0.03, W_ / (N * 10) * 0.8, H_ * 0.19); } g.fillStyle = '#5a554e'; g.fillRect(0, H_ * 0.225, W_, 3);
    } else if (kind === 1) { // v: 0 lüle ağzı, 1 motorun içi. Seramik kaplama ve is çizgileri
      g.fillStyle = '#b7a183'; g.fillRect(0, 0, W_, H_);
      for (let i = 0; i < 2 * N; i++) { const x = i * w / 2; g.fillStyle = i % 2 ? 'rgba(236,222,196,.40)' : 'rgba(92,72,52,.28)'; g.fillRect(x, 0, w / 2, H_); g.fillStyle = 'rgba(28,20,14,.85)'; g.fillRect(x, 0, 5, H_ * 0.62); g.fillStyle = 'rgba(255,244,220,.35)'; g.fillRect(x + 6, 0, 3, H_ * 0.55); }
      for (let i = 0; i < 900; i++) { const y = H_ * r() * 0.55, d = r() < 0.62; g.fillStyle = d ? `rgba(40,28,20,${0.1 + r() * 0.35})` : `rgba(240,226,200,${r() * 0.3})`; g.fillRect(r() * W_, y, 2 + r() * 10, 12 + r() * 120); }
      for (const y of [0.012, 0.16, 0.33]) { g.fillStyle = 'rgba(30,22,16,.55)'; g.fillRect(0, H_ * y, W_, 3); }
      const z = g.createLinearGradient(0, 0, 0, H_); z.addColorStop(0, 'rgba(40,30,22,.55)'); z.addColorStop(0.05, 'rgba(40,30,22,.0)'); z.addColorStop(0.3, 'rgba(30,22,16,.12)'); z.addColorStop(0.44, 'rgba(18,13,10,.75)'); z.addColorStop(0.6, 'rgba(26,24,22,.82)'); z.addColorStop(1, 'rgba(12,12,12,.94)'); g.fillStyle = z; g.fillRect(0, 0, W_, H_);
      g.fillStyle = 'rgba(0,0,0,.5)'; for (let j = 0; j < 9; j++) for (let i = 0; i < 90; i++) { g.beginPath(); g.arc((i + (j & 1) * 0.5) * W_ / 90, H_ * (0.6 + j * 0.043), 2, 0, 7); g.fill(); }
    } else if (kind === 2) { const z = g.createLinearGradient(0, 0, 0, H_); z.addColorStop(0, '#2a2420'); z.addColorStop(0.3, '#7a6a5a'); z.addColorStop(0.5, '#e6d2b4'); z.addColorStop(1, '#ffffff'); g.fillStyle = z; g.fillRect(0, 0, W_, H_);
    } else { // motorun içine bakınca: alev tutucu halkalar, kanatçıklar, orta koni
      g.translate(256, 256); g.fillStyle = '#0b0b0c'; g.fillRect(-256, -256, 512, 512); for (let i = 0; i < 40; i++) { g.save(); g.rotate(i * Math.PI / 20); g.fillStyle = '#2b2826'; g.fillRect(-4, 74, 8, 178); g.fillStyle = '#4b443c'; g.fillRect(-4, 74, 2, 178); g.restore(); }
      for (const [q, l] of [[214, 13], [150, 12]]) { g.strokeStyle = '#6e6254'; g.lineWidth = l; g.beginPath(); g.arc(0, 0, q, 0, 7); g.stroke(); g.strokeStyle = '#1a1613'; g.lineWidth = 4; g.stroke(); } for (let i = 0; i < 16; i++) { g.save(); g.rotate(i * Math.PI / 8 + 0.1); g.fillStyle = '#7a6d5c'; g.fillRect(-4, 146, 8, 104); g.restore(); }
      const z = g.createRadialGradient(-18, -20, 4, 0, 0, 76); z.addColorStop(0, '#7b7064'); z.addColorStop(0.5, '#3c3631'); z.addColorStop(1, '#141211'); g.fillStyle = z; g.beginPath(); g.arc(0, 0, 76, 0, 7); g.fill();
    }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; t.anisotropy = 8; t.flipY = false; return t;
  }


  // Jant yüzleri: 0 ana teker (iki sıra kafes delikli), 1 burun tekeri
  function rimTex(kind) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), D = '#17181a'; g.translate(128, 128);
    const ring = (r, col) => { g.fillStyle = col; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
    ring(128, '#8d8e8a'); ring(118, '#d6d6d0');
    if (kind === 0) {
      for (const [r0, r1, w0, w1, o] of [[86, 110, 11, 14, 0], [54, 80, 7, 10, 0.5]]) for (let i = 0; i < 20; i++) { g.save(); g.rotate((i + o) * Math.PI / 10); g.fillStyle = D; g.beginPath(); g.moveTo(-w0 / 2, -r0); g.lineTo(w0 / 2, -r0); g.lineTo(w1 / 2, -r1); g.lineTo(-w1 / 2, -r1); g.fill(); g.restore(); }
      ring(46, '#a9aaa6'); ring(40, '#ecece6'); g.fillStyle = '#8b8c88'; for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(Math.cos(i * Math.PI / 4) * 31, Math.sin(i * Math.PI / 4) * 31, 3, 0, 7); g.fill(); }
    } else {
      g.fillStyle = D; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(Math.cos(i * Math.PI / 4.5) * 86, Math.sin(i * Math.PI / 4.5) * 86, 11, 0, 7); g.fill(); }
      ring(52, '#9a9b97'); ring(44, '#6d6e6b'); ring(26, '#c9cac5');
    }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  K.buildAircraft = function (atlas, hi) {
    const root = new T.Group(), A = { root }, N = hi ? 1 : 0.7;
    const map = new T.CanvasTexture(atlas.color); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8; A.map = map;
    const bump = new T.CanvasTexture(atlas.bump); bump.anisotropy = 4;
    const skin = new T.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 0.75, roughness: 0.5, metalness: 0.08, envMapIntensity: 1 }); A.skin = skin;
    const M = A.M = {
      black: new T.MeshStandardMaterial({ color: '#0b0c0e', roughness: 0.9 }),
      duct: new T.MeshStandardMaterial({ color: '#3a3d42', roughness: 0.8, side: T.DoubleSide }),
      bay: new T.MeshStandardMaterial({ color: '#d5d8d2', roughness: 0.6, side: T.DoubleSide }),
      rib: new T.MeshStandardMaterial({ color: '#8f948f', roughness: 0.6 }),
      strut: new T.MeshStandardMaterial({ color: '#d8dad8', roughness: 0.35, metalness: 0.35 }),
      chrome: new T.MeshStandardMaterial({ color: '#e6e8ea', roughness: 0.12, metalness: 0.95 }),
      tyre: new T.MeshStandardMaterial({ color: '#17181a', roughness: 0.92 }),
      steel: new T.MeshStandardMaterial({ map: nozTex(0), roughness: 0.27, metalness: 0.78 }),
      petal: new T.MeshStandardMaterial({ map: nozTex(1), roughness: 0.72, metalness: 0.12, side: T.DoubleSide, emissive: '#ff5a18', emissiveMap: nozTex(2), emissiveIntensity: 0 }),
      turb: new T.MeshStandardMaterial({ map: nozTex(3), roughness: 0.6, metalness: 0.4 }),
      glass: new T.MeshPhysicalMaterial({ color: '#171c22', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.42, envMapIntensity: 1.7, clearcoat: 1, clearcoatRoughness: 0.03, side: T.DoubleSide, depthWrite: false }),
      seat: new T.MeshStandardMaterial({ color: '#24272b', roughness: 0.85 }),
      suit: new T.MeshStandardMaterial({ color: '#4c5a3f', roughness: 0.9 }),
      helmet: new T.MeshStandardMaterial({ color: '#8d959b', roughness: 0.35 }),
      visor: new T.MeshStandardMaterial({ color: '#0a0b0d', roughness: 0.08, metalness: 0.4 }),
      hinge: new T.MeshStandardMaterial({ color: '#4b4e52', roughness: 0.55, metalness: 0.35 }),
      gun: new T.MeshStandardMaterial({ color: '#6b6e6e', roughness: 0.5, metalness: 0.45 }),
      brake: new T.MeshStandardMaterial({ color: '#3a3937', roughness: 0.6, metalness: 0.4 }),
      rimM: new T.MeshStandardMaterial({ map: rimTex(0), roughness: 0.45, metalness: 0.15 }),
      rimN: new T.MeshStandardMaterial({ map: rimTex(1), roughness: 0.45, metalness: 0.15 }),
      store: {}
    };
    const add = (g, m, p) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; (p || root).add(o); return o; };

    // --- Gövde kabuğu
    const b = new B(), S = [];
    for (const q of [[0, 1.72, 14], [1.72, 2.7, 8], [2.7, SI, 32], [SI, 5.8, 16], [5.8, 11, 22], [11, 17.05, 30]]) for (const v of seq(q[0], q[1], Math.round(q[2] * N))) if (!S.length || v > S[S.length - 1] + 1e-6) S.push(v);
    b.grid((s, t) => { const x = t * W(s); return [x, bodyTop(x, s), s]; }, S, seq(-1, 1, Math.round(60 * N)), (x, y, s) => s > 3.08 && s < 5.38 && y < topY(x, s) - 0.012 ? K.uvDark() : K.uvTop(s, x), UP);
    // Ön alt gövde: yuvarlatılmış köşeli yarım kesit
    const low = (s, v) => { // v: 0 sağ kenar, 1 sol kenar. Keskin yan kenardan dar tabana inen düz yüzeyler
      const m = v < 0.5 ? 1 : -1, q = Math.min(v, 1 - v), w = s < SI ? Wnose(s) : 0.96, bw = wbF(s), y0 = yC(Math.min(s, 4.75)), y1 = yB(s) + (s > 5.37 ? 0.02 : 0), px = lerp(w, bw, 0.8), py = lerp(y0, y1, 0.8), ex = bw * 0.6;
      if (q <= 0.3) return [m * lerp(w, px, q / 0.3), lerp(y0, py, q / 0.3), s];
      if (q <= 0.42) { const t = (q - 0.3) / 0.12, a = (1 - t) * (1 - t), b_ = 2 * t * (1 - t), c = t * t; return [m * (a * px + b_ * bw + c * ex), a * py + b_ * y1 + c * y1, s]; }
      return [m * lerp(ex, 0, (q - 0.42) / 0.08), y1, s];
    };
    const Sf = S.filter(s => s <= 4.7).concat([4.95, 5.15, 5.36, 5.42]), nl = Math.round(12 * N);
    const outL = (x, y, s) => [x, y - 0.0 - 0.3, -0.2];
    b.grid(low, Sf, seq(0, 0.3, nl), uSide, outL); b.grid(low, Sf, seq(0.7, 1, nl), uSide, outL); b.grid(low, Sf, seq(0.3, 0.7, nl), uBot, outL);
    // Burun gövdesi ile hava alıkları arasındaki boşluğun arkası kapalı (karşıdan bakınca gövdenin içi görünmesin)
    { const d = new B(), y0 = yC(4.72) + 0.03, y1 = yB(5.4) - 0.003; d.quad([-0.95, y0, 4.74], [0.95, y0, 4.74], [0.72, y1, 5.4], [-0.72, y1, 5.4], uPlain, () => [0, 0, -1]); add(d.geo(), M.duct); }
    // Kaporta yanları ve alt yüzey
    const bs0 = 6.85, bs1 = 11.25, bx0 = 0.05, bx1 = 0.99, sb0 = 7.2, sb1 = 10.4, vb0 = 0.27, vb1 = 0.81;
    const Sc = [...seq(0, 1, 3).map(t => 5.8 + t * 0.6), 6.85, sb0, ...seq(sb0, sb1, 8).slice(1), 11.25, ...seq(11.25, 17.05, 14).slice(1)];
    for (const m of [1, -1]) {
      const cow = (s, v) => { const ss = s + 0.35 * v * (1 - sm(5.8, 7.2, s)); return [m * lerp(Wc(ss), wbA(ss), v), lerp(yC(ss), yB(ss) + 0.3 * sm(13.5, 16.6, ss) * Math.pow(wbA(ss) / 1.7, 8), v), ss]; }; // alt kenar, alt yüzeyin arkaya doğru yükselen kenarını izler
      b.grid(cow, Sc, [0, 0.13, vb0, 0.45, 0.63, vb1, 0.9, 1], uSide, () => [m, -0.35, 0], (s, v) => s > sb0 && s < sb1 && v > vb0 && v < vb1);
      // Keskin kenarın alt yüzü
      b.grid((s, v) => [m * lerp(W(s), s < 5.8 ? lerp(0.975, Wc(5.8), clamp((s - 4.68) / 1.12, 0, 1)) : Wc(s), v), yC(s) - 0.006 * v, s], [SI, 4.9, 5.2, 5.5, 5.8, 6.4, 7.2, 8, 9, 9.7, 10.8, 11.6, 12.4, 13.2], [0, 1], uBot, DN);
      const bx = [0, bx0, 0.5, bx1], outr = [bx1, 1.2, 1.4, 1.62];
      const front = x => x < 0.72 ? 5.38 : 5.38 + (x - 0.72) / 0.9 * 0.77;
      const Sb = [0, 0.35, 0.7, 1].map(t => t).concat([]);
      const flat = (k, xs) => b.grid((u, x) => { // u<1: ön kenardan 6.4'e
        const s = u < 1 ? lerp(front(x), 6.4, u) : 6.4 + (u - 1) * 10.65, wx = x <= bx1 ? x : bx1 + (x - bx1) / (1.62 - bx1) * (wbA(s) - bx1);
        const nb = sm(13.5, 16.6, s), y = yB(s) + nb * 0.18 * Math.exp(-Math.pow(wx / 0.45, 2)) + nb * 0.3 * Math.pow(wx / 1.7, 8);
        return [m * wx, y, s];
      }, k, xs, uBot, DN, (u, x) => { const s = 6.4 + (u - 1) * 10.65; return u > 1 && s > bs0 && s < bs1 && x > bx0 && x < bx1; });
      const U = [0, 0.35, 0.7, 1, ...[bs0, 7.9, 9, 10.1, bs1, ...seq(bs1, 17.05, 14).slice(1)].map(s => 1 + (s - 6.4) / 10.65)];
      flat(U, bx); flat(U, outr);
      // Hava alığı dudağı: açıklığın dört kenarı
      const c = [[0.975, yC(4.68) - 0.01, 4.68], [Wc(5.8), yC(5.8) - 0.01, 5.8], [1.58, yB(6.15), 6.15], [0.64, yB(5.36), 5.36]], ctr = [1.35, -0.55, 5.2];
      const inn = c.map((p, i) => { const q = p.map((v, k) => lerp(v, ctr[k], 0.09)); q[2] = p[2] + 0.02; return q; });
      const mm = p => [p[0] * m, p[1], p[2]];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; b.quad(mm(c[i]), mm(c[j]), mm(inn[j]), mm(inn[i]), uEdge, () => [0, 0, -1]); }
      // Kanal
      const d = new B(), back = [[0.55, 0.14, 7.1], [1.2, 0.14, 7.1], [1.15, -0.38, 7.1], [0.6, -0.38, 7.1]];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, mid = (p, q, t) => p.map((v, k) => lerp(v, q[k], k === 2 ? t : t * t * (3 - 2 * t))); d.grid((u, v) => mm(mid(inn[i], back[i], u).map((q, k) => lerp(q, mid(inn[j], back[j], u)[k], v))), seq(0, 1, 6), [0, 1], uPlain, (x, y) => [m * 1.3 - x, -0.5 - y, 0]); }
      add(d.geo(), M.duct);
      { // iç duvarın ağız tarafı: sarı astar, sonra beyaz
        const at = (i, u) => { const k = u * u * (3 - 2 * u); return inn[i].map((v, q) => lerp(v, back[i][q], q === 2 ? u : k)); };
        const wl = (u, v) => { const p = at(3, u), q = at(0, u); return [m * (lerp(p[0], q[0], v) + 0.008), lerp(p[1], q[1], v), lerp(p[2], q[2], v)]; };
        b.grid(wl, [0, 1 / 6], [0, 1], uEdge, () => [m, 0, 0]); b.grid(wl, [1 / 6, 1 / 3, 1 / 2], [0, 1], uPlain, () => [m, 0, 0]);
      }
      const fan = add(new T.PlaneGeometry(0.66, 0.54), M.black); fan.position.set(m * 0.88, -0.12, 7.09 - CG); fan.rotation.y = Math.PI;
      // Motorun yanından yatay kuyruğa uzanan raf: üstü düz, altı kanat dibinden yuvarlanarak gelir, menteşe çizgisinde biter
      const xo = lin([[13.6, 2.3], [14.9, 2.84], [SH, 2.87]]), xi = lin([[13.6, 1.6], [16.8, 1.64], [17.05, 1.76], [SH, 1.92]]), kd = cub([[13.6, 0.03], [14.6, 0.34], [15.5, 0.48], [16.8, 0.49], [SH, 0.32]]);
      const sk = (x, s) => s + 0.27 * clamp(2.87 - x, 0, 1) * sm(16.6, SH, s), sS = [13.6, 14.1, 14.6, 15.1, 15.6, 16.2, 16.8, 17.05, 17.4, 17.75, SH];
      const under = (s, v, k) => { const a = (1 - v) * (1 - v), b_ = 2 * v * (1 - v), c = v * v, d = kd(s) * (k == null ? 1 : k); return [a * xo(s) + b_ * 2.55 + c * xi(s), -(b_ * d * 1.25 + c * d * 0.92)]; };
      b.grid((s, v) => { const x = lerp(xi(s), xo(s), v); return [m * x, 0.028 - 0.02 * v, sk(x, s)]; }, sS, [0, 0.33, 0.66, 1], uTop, UP);
      b.grid((s, v) => { const q = under(s, v); return [m * q[0], q[1], sk(q[0], s)]; }, sS, seq(0, 1, 10), uBot, (x, y) => [x - m * 1.9, y + 0.05, 0]);
      b.grid((s, v) => [m * xi(s), lerp(0.028, -kd(s) * 0.92, v), sk(xi(s), s)], sS.filter(s => s >= 16.8), [0, 1], uBot, () => [-m, 0, 0]);
      // Menteşe takozu ve altındaki koyu kuyruk ucu
      const hb = new B(), E = 18.92, tp = [2.3, -0.1];
      hb.grid((u, v) => { const q = v < 0.001 ? [xi(SH), 0.02] : under(SH, 1 - v), k = Math.pow(1 - u, 0.8); return [m * lerp(tp[0], q[0], k), lerp(tp[1], Math.min(q[1], -0.035), k), lerp(sk(q[0], SH) - 0.004, E, u)]; }, seq(0, 1, 5), seq(0, 1, 10), uPlain, (x, y) => [x - m * tp[0], y - 0.1, 0.1]);
      hb.quad([m * 1.94, 0.022, sk(1.94, SH) - 0.01], [m * 2.87, 0.012, SH - 0.01], [m * 2.87, 0.008, SH + 0.15], [m * 1.94, 0.012, sk(1.94, SH) + 0.15], uPlain, UP);
      hb.quad([m * 1.92, 0.028, sk(1.92, SH)], [m * 2.87, 0.008, SH], [m * 2.87, -0.06, SH], [m * 1.92, -0.3, sk(1.92, SH)], uPlain, () => [0, 0, 1]);
      add(hb.geo(), M.hinge);
    }
    // İki lüle arasındaki kuyruk uzantısı (P1'in taksi testi fotoğraflarından): gövde sırtının devamı olan,
    // arkaya doğru daralan düz yüzeyli üst kutu, altında daha önce biten köşeli bölme, beşgen uç
    {
      const hw = cub([[16, 0.43], [17.05, 0.43], [17.3, 0.405], [17.65, 0.325], [18.05, 0.262], [18.4, 0.222], [18.8, 0.19]]), yt = cub([[16, 0.26], [17.05, 0.315], [17.6, 0.285], [18.8, 0.18]]), yu = lin([[16, -0.13], [17.05, -0.13], [18.8, -0.035]]), yl = cub([[16, -0.38], [17.05, -0.43], [17.6, -0.4], [18.2, -0.315]]);
      const E0 = 18.8, E1 = 19.03, C1 = 18.2, C2 = 18.46, ch = 0.045, su = [16, 16.6, 17.05, ...seq(17.05, E0, 14).slice(1)], sl = [16, 16.6, 17.05, ...seq(17.05, C1, 9).slice(1)], hl = s => hw(s) - 0.022, cl = 0.075, yP = yl(C1) + cl, vP = cl / (yu(C2) - yl(C1)), sP = lerp(C1, C2, vP);
      const strip = (ss, p, q, uf, n) => b.grid((s, v) => { const a = p(s), c = q(s); return [lerp(a[0], c[0], v), lerp(a[1], c[1], v), s]; }, ss, [0, 1], uf, () => n);
      strip(su, s => [-hw(s) + ch, yt(s)], s => [hw(s) - ch, yt(s)], uTop, [0, 1, 0]);
      strip(su, s => [-hw(s), yu(s)], s => [hw(s), yu(s)], uBot, [0, -1, 0]);
      strip(sl, s => [-hl(s) + cl, yl(s)], s => [hl(s) - cl, yl(s)], uBot, [0, -1, 0]);
      for (const m of [1, -1]) {
        strip(su, s => [m * (hw(s) - ch), yt(s)], s => [m * hw(s), yt(s) - ch], uTop, [m, 1, 0]);
        strip(su, s => [m * hw(s), yt(s) - ch], s => [m * hw(s), yu(s)], uSide, [m, 0, 0]);
        strip(sl, s => [m * hl(s), yu(s)], s => [m * hl(s), yl(s) + cl], uSide, [m, 0, 0]);
        strip(sl, s => [m * hl(s), yl(s) + cl], s => [m * (hl(s) - cl), yl(s)], uBot, [m, -1, 0]);
        // Alt bölmenin yan yüzü eğik arka kapağa kadar sürer
        b.quad([m * hl(C1), yu(C1), C1], [m * hl(C2), yu(C2), C2], [m * hl(sP), yP, sP], [m * hl(C1), yP, C1], uSide, () => [m, 0, 0]);
        b.quad([m * hl(C1), yP, C1], [m * hl(sP), yP, sP], [m * (hl(C1) - cl), yl(C1), C1], [m * (hl(C1) - cl), yl(C1), C1], uBot, () => [m, -1, 0]);
        // Uç: yanları ortada düşey bir kenarda buluşur
        b.quad([m * hw(E0), yt(E0) - ch, E0], [0, 0.115, E1], [0, 0.015, E1], [m * hw(E0), yu(E0), E0], (x, y, s) => K.uvSide(s, y, m > 0), () => [m, 0, 0.8]);
        b.quad([0, yt(E0), E0], [m * (hw(E0) - ch), yt(E0), E0], [m * hw(E0), yt(E0) - ch, E0], [0, 0.115, E1], uTop, () => [0, 1, 0.3]);
        b.quad([0, yu(E0), E0], [m * hw(E0), yu(E0), E0], [0, 0.015, E1], [0, 0.015, E1], uBot, () => [0, -1, 0.2]);
      }
      const back = v => [lerp(yl(C1), yu(C2), v), lerp(C1, C2, v)];
      b.grid((u, v) => { const [y, s] = back(v), w = lerp(hl(C1) - cl, hl(C2), Math.min(1, v / vP)); return [u * w, y, s]; }, [-1, 0, 1], [0, vP, 1], uBot, () => [0, -0.6, 1]);
    }
    add(b.geo(), skin);
    const bulk = new T.Shape(); { const L = 26; for (let i = 0; i <= L; i++) { const x = lerp(-1.95, 1.95, i / L); i ? bulk.lineTo(x, topY(x, 17.04)) : bulk.moveTo(x, 0); } for (let i = L; i >= 0; i--) { const x = lerp(-1.6, 1.6, i / L), a = Math.abs(x); bulk.lineTo(x, yB(17.05) + 0.18 * Math.exp(-Math.pow(a / 0.45, 2)) + 0.3 * Math.pow(a / 1.7, 8)); } }
    for (const m of [1, -1]) { const h = new T.Path(); h.absarc(m * 1.08, 0, 0.5, 0, Math.PI * 2); bulk.holes.push(h); }
    const bk = add(new T.ShapeGeometry(bulk, 24), M.black); bk.position.z = 17.03 - CG;

    // --- Kanatlar
    const wF = lin([[2.0, 9.33], [2.32, 9.6], [6.7, 13.2]]), wR = lin([[2.0, 16.13], [2.9, 15.9], [6.7, 14.9]]);
    const wH = (a, s) => { const f = wF(a), r = wR(a), c = clamp((s - f) / (r - f), 0, 1), t = (r - f) * lerp(0.047, 0.036, clamp((a - 2) / 4.7, 0, 1)) / 2; return Math.max(0.012, t * 3.05 * Math.pow(c, 0.62) * Math.pow(1 - c, 0.9)); };
    const dih = a => -0.025 * (a - 2.2);
    const xs = [2.0, 2.2, 2.33, 2.34, 2.55, 2.76, 2.77, ...seq(3.05, 6.3, 10), 6.63, 6.64, 6.7], hinge = lin([[2.0, 15.26], [2.9, 15.04], [6.7, 14.07]]), lef = a => wF(a) + lin([[2, 0.6], [6.7, 0.46]])(a);
    A.flap = []; A.ail = []; A.lef = []; A.stab = []; A.rud = [];
    for (const m of [1, -1]) {
      const mp = (a, y, s) => [m * a, dih(a) + y, s], uT = (a, s) => K.uvTop(s, m * a), uB = (a, s) => K.uvBot(s, m * a), nT = k => [0, k, 0];
      const w = new B(); slab(w, xs, a => a < 2.335 || a > 6.635 ? wF(a) : lef(a) + 0.015, a => a < 2.765 || a > 6.635 ? wR(a) : hinge(a) - 0.015, wH, mp, uT, uB, nT, 10);
      add(w.geo(), skin);
      const part = (a0, a1, f, r, p0, p1, n) => { const q = new B(); slab(q, seq(a0, a1, n || 6), f, r, wH, mp, uT, uB, nT, 5); const g = hinged(q.geo(), skin, mp(a0, 0, p0), mp(a1, 0, p1)); root.add(g); return g; };
      A.lef.push(part(2.35, 6.62, wF, lef, lef(2.35), lef(6.62), 10));
      A.flap.push(part(2.78, 4.72, hinge, wR, hinge(2.78), hinge(4.72))); A.ail.push(part(4.76, 6.62, hinge, wR, hinge(4.76), hinge(6.62)));
      // Kanat altı tahrik kaportaları
      const act = new B(); for (const a of [3.3, 4.55, 5.75]) act.grid((s, v) => { const t = (s - (hinge(a) - 0.75)) / 1.25, r = 0.085 * Math.sqrt(Math.max(0.001, Math.sin(Math.PI * clamp(t, 0.001, 0.999)))), q = v * Math.PI; return [m * a + Math.cos(q) * r * 0.8, dih(a) - 0.02 - Math.sin(q) * r * 1.6, s]; }, seq(hinge(a) - 0.75, hinge(a) + 0.5, 8), seq(0, 1, 8), uBot, (x, y) => [x - m * a, y - dih(a), 0]);
      add(act.geo(), skin);
      // Yatay kuyruk (tamamı hareketli)
      // Dış bölümü rafın yanından öne uzanır, iç bölümü menteşe çizgisinin arkasından başlar
      const sF = lin([[2.12, 15.62], [4.93, 17.77]]), sR = lin([[2.04, 19.5], [2.63, 20.07], [4.93, 19.45]]), sN = a => a < 2.893 ? SH + 0.17 + 0.27 * (2.87 - Math.min(a, 2.87)) : sF(a);
      const sH = (a, s) => { const f = sF(a), r = sR(a), c = clamp((s - f) / (r - f), 0, 1); return Math.max(0.01, (r - f) * 0.019 * 3 * Math.pow(c, 0.6) * Math.pow(1 - c, 0.85)); };
      const q = new B(); slab(q, [1.98, 2.05, 2.34, 2.63, 2.885, 2.9, 3.2, 3.6, 4, 4.45, 4.93], sN, sR, sH, (a, y, s) => [m * a, -0.02 + y, s], uT, uB, nT, 10);
      const st = hinged(q.geo(), skin, [m * 2.0, -0.02, 18.12], [m * 3.0, -0.02, 18.12]); root.add(st); A.stab.push(st);
      // Dikey kuyruk, 24,5 derece dışa yatık
      const cant = 24.5 * Math.PI / 180, cs = Math.cos(cant), sn = Math.sin(cant), rx = 1.24, ry = 0.2, H = 2.98;
      const fF = lin([[0, 13.6], [H, 15.7]]), fR = lin([[0, 17.12], [0.6, 16.74], [H, 17.53]]), rh = lin([[0, 15.64], [H, 16.8]]);
      const fH = (a, s) => { const f = fF(a), r = fR(a), c = clamp((s - f) / (r - f), 0, 1); return Math.max(0.01, (r - f) * lerp(0.021, 0.018, a / H) * 3 * Math.pow(c, 0.6) * Math.pow(1 - c, 0.85)); };
      const root_ = s => 0.36 * sm(15.5, 16.1, s) + 0.02 * sm(16.8, 17.1, s); // kök, motorun içine girmeden gövde yüzeyinde biter
      const fm = (a, y, s) => { a = Math.max(a, root_(s)); return [m * (rx + a * sn + y * cs), ry + a * cs - y * sn, s]; }, uo = (a, s) => K.uvFin(s, a, m > 0), ui = (a, s) => K.uvFin(s, a, m < 0), nf = k => [m * k * cs, -k * sn, 0];
      const fx = new B(); slab(fx, [0.02, 0.2, 0.4, 0.6, 0.62, 1.1, 1.6, 2.1, 2.55, H], fF, a => a < 0.61 ? fR(a) : rh(a) - 0.012, fH, fm, uo, ui, nf, 9); add(fx.geo(), skin);
      const rd = new B(); slab(rd, seq(0.64, H - 0.02, 8), rh, fR, fH, fm, uo, ui, nf, 5);
      const rg = hinged(rd.geo(), skin, fm(0.64, 0, rh(0.64)), fm(H, 0, rh(H))); root.add(rg); A.rud.push(rg);
    }

    // --- Lüleler: F110-GE-129. Geniş, parlak koyu dış yapraklar, kaburgalı halka, içte is çizgili seramik yüzey
    A.noz = []; A.ab = [];
    const NP = 12, TT = [0, 0.035, 0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95, 0.985]; // bir yapraktaki açı noktaları
    const nozGeo = (rows, rad, uvv) => { const p = [], u = [], id = [], n = NP * TT.length + 1; rows.forEach((q, k) => { for (let j = 0; j < n; j++) { const i = Math.floor(j / TT.length), t = j === n - 1 ? 0 : TT[j % TT.length], f = (i + t) / NP, a = f * Math.PI * 2, [r, z] = rad(q, t, i, k); p.push(Math.cos(a) * r, Math.sin(a) * r, z - CG); u.push(f, uvv(q[0])); } }); for (let k = 0; k < rows.length - 1; k++) for (let j = 0; j < n - 1; j++) { const a = k * n + j; id.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); g.setIndex(id); g.userData = { p: p.slice(), n }; return g; };
    const nrm = g => { g.computeVertexNormals(); const N = g.attributes.normal, n = g.userData.n; for (let k = 0; k < N.count / n; k++) { const a = k * n, b = a + n - 1, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); } N.needsUpdate = true; };
    const seam = t => t < 0.04 || t > 0.98;
    const nzO = nozGeo([[16.96, 0.56], [16.98, 0.628], [17.0, 0.636], [17.22, 0.636], [17.25, 0.614], [17.4, 0.614], [17.6, 0.607], [17.8, 0.592], [18.0, 0.566], [18.12, 0.542], [18.16, 0.528]], (q, t) => q[0] < 17.3 ? [q[1], q[0]] : [q[1] * (seam(t) ? 0.972 : 1 - 0.012 * Math.pow(Math.abs(t - 0.5) * 2, 4)), q[0] - (q[0] > 18.05 ? (seam(t) ? 0.055 : 0.03 * Math.pow(Math.abs(t - 0.5) * 2, 6)) : 0)], s => (s - 16.96) / 1.2);
    const nzI = nozGeo([[18.16, 0.528], [18.16, 0.522], [18.12, 0.508], [17.95, 0.476], [17.78, 0.443], [17.6, 0.405], [17.5, 0.405], [17.36, 0.44], [17.2, 0.47], [16.9, 0.474], [16.3, 0.474]], (q, t, i, k) => { const e = !k ? (seam(t) ? 0.972 : 1 - 0.012 * Math.pow(Math.abs(t - 0.5) * 2, 4)) : (t > 0.45 && t < 0.98) ? 1 : 0.968; return q[0] < 17.3 ? [q[1], q[0]] : [q[1] * e, q[0] - (q[0] > 18.05 ? (seam(t) ? 0.055 : 0.03 * Math.pow(Math.abs(t - 0.5) * 2, 6)) : 0)]; }, s => (18.16 - s) / 1.86);
    const hotT = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.translate(128, 128); const z = g.createRadialGradient(0, 0, 0, 0, 0, 128); z.addColorStop(0, '#8a5a34'); z.addColorStop(0.3, '#c98a50'); z.addColorStop(0.55, '#fff0cc'); z.addColorStop(0.85, '#ffd49a'); z.addColorStop(1, '#9a5a2a'); g.fillStyle = z; g.beginPath(); g.arc(0, 0, 128, 0, 7); g.fill(); g.globalAlpha = 0.45; g.strokeStyle = '#5a3216'; for (const q of [107, 75]) { g.lineWidth = 6; g.beginPath(); g.arc(0, 0, q, 0, 7); g.stroke(); } for (let i = 0; i < 16; i++) { g.save(); g.rotate(i * Math.PI / 8 + 0.1); g.fillStyle = '#5a3216'; g.fillRect(-2, 73, 4, 52); g.restore(); } const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })();
    const hot = A.hot = new T.MeshBasicMaterial({ map: hotT, color: new T.Color(2.2, 1.35, 0.75), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
    let nzLast = -1;
    A.setNozzle = v => { if (Math.abs(v - nzLast) < 0.01) return; nzLast = v; const ex = lerp(0.8, 1.05, v), th = lerp(0.84, 1.13, v); // ağız ve boğaz ayrı ayrı açılır
      for (const g of [nzO, nzI]) { const P = g.attributes.position, q = g.userData.p; for (let i = 0; i < P.count; i++) { const z = q[i * 3 + 2] + CG, k = g === nzO ? lerp(1, ex, Math.pow(clamp((z - 17.25) / 0.9, 0, 1), 1.2)) : z < 17.55 ? lerp(1, th, clamp((z - 17.2) / 0.35, 0, 1)) : lerp(th, ex, (z - 17.55) / 0.6); P.setXY(i, q[i * 3] * k, q[i * 3 + 1] * k); } P.needsUpdate = true; nrm(g); } };
    // Art yakıcı alevi: eksen çevresinde hacim olarak hesaplanır (şok elmasları, turuncu çekirdek, mor-mavi kılıf)
    const uv_ = v => K.gpu ? K.gpu.uniform(v) : { value: v }; A.abU = { uT: uv_(0), uP: uv_(0) };
    const abM = K.gpu ? K.gpu.burner(A.abU) : new T.ShaderMaterial({
      uniforms: A.abU, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec3 vP,vC;void main(){vP=position;vC=-(transpose(mat3(modelViewMatrix))*modelViewMatrix[3].xyz);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 vP,vC;uniform float uT,uP;
        vec3 em(vec3 p,float L){float r=length(p.xy),z=p.z,q=clamp(1.-z/L,0.,1.);if(q<=0.)return vec3(0.);
          float n=sin(z*5.-uT*83.+sin(r*8.+uT*29.))*sin(p.x*9.+uT*41.+z*2.3)*sin(p.y*10.-uT*47.+z*1.7),cl=.92,c=z/cl+.12,f=fract(c)-.5;
          float R=(.50+.05*sin(6.283*c-.8)*exp(-z*.3)+z*.010)*(1.+.10*n*smoothstep(.6,4.5,z));
          float e=smoothstep(R,R*.30,r),rim=smoothstep(R*1.10,R*.92,r)*smoothstep(R*.55,R*.95,r),fade=q*sqrt(q),d=smoothstep(0.,.75,1.-(abs(f)*2.15+r/(R*.60)));
          return (vec3(1.,.36,.085)*e*exp(-z*.27)*1.25+vec3(.62,.30,.70)*e*smoothstep(.5,3.5,z)*.17+vec3(.34,.36,1.)*rim*.12+vec3(1.,.74,.40)*d*d*exp(-z*.20)*4.4)*fade;}
        void main(){vec3 d=normalize(vP-vC);float a=max(dot(d.xy,d.xy),1e-5),b=dot(vP.xy,d.xy),t1=(-b+sqrt(max(b*b-a*(dot(vP.xy,vP.xy)-.64),0.)))/a;t1=min(t1,d.z>0.?(9.5-vP.z)/d.z:-vP.z/min(d.z,-1e-4));
          float L=mix(3.2,8.6,uP),dt=t1/26.,j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));vec3 s=vec3(0.);for(int i=0;i<26;i++)s+=em(vP+d*dt*(float(i)+j),L);
          s*=dt*1.25*uP;s/=1.+dot(s,vec3(.3,.4,.3))*.28;gl_FragColor=vec4(s,1.-exp(-dot(s,vec3(.5,.4,.1))*1.5));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const thD = new T.CircleGeometry(0.475, 36), plG = new T.CylinderGeometry(0.8, 0.8, 9.5, 24, 1).rotateX(Math.PI / 2).translate(0, 0, 4.75);
    for (const m of [1, -1]) {
      const g = new T.Group(); g.position.set(m * 1.08, 0, 0); root.add(g);
      add(nzO, M.steel, g); add(nzI, M.petal, g);
      const thr = add(thD, M.turb, g); thr.position.z = 16.34 - CG; const gl = new T.Mesh(thD, hot); gl.position.z = 16.4 - CG; g.add(gl);
      const fl = new T.Mesh(plG, abM); fl.position.z = 18.13 - CG; fl.frustumCulled = false; fl.renderOrder = 5; g.add(fl); A.ab.push(fl);
    }

    // --- Kokpit, pilot, kanopi
    const ck = new T.Group(); root.add(ck);
    const box = (w, h, l, x, y, s, m, rx) => { const o = add(new T.BoxGeometry(w, h, l), m, ck); o.position.set(x, y, s - CG); if (rx) o.rotation.x = rx; return o; };
    box(0.72, 0.34, 0.36, 0, 0.5, 3.5, M.seat, -0.25); box(0.34, 0.3, 0.05, 0, 0.56, 3.66, M.visor, -0.2);
    box(0.5, 0.9, 0.16, 0, 0.55, 4.72, M.seat, 0.28); box(0.44, 0.24, 0.2, 0, 1.0, 4.84, M.seat, 0.2); box(0.5, 0.14, 0.56, 0, 0.16, 4.42, M.seat);
    const tor = add(new T.CapsuleGeometry(0.19, 0.3, 4, 12), M.suit, ck); tor.position.set(0, 0.55, 4.5 - CG); tor.scale.set(1.15, 1, 0.8); tor.rotation.x = 0.2;
    for (const m of [1, -1]) { const ar = add(new T.CapsuleGeometry(0.07, 0.42, 3, 8), M.suit, ck); ar.position.set(m * 0.27, 0.46, 4.22 - CG); ar.rotation.x = 1.15; }
    const he = add(new T.SphereGeometry(0.165, 20, 14), M.helmet, ck); he.position.set(0, 0.96, 4.43 - CG); he.scale.z = 1.12;
    const vi = add(new T.SphereGeometry(0.168, 20, 10, 0, Math.PI, 0.9, 0.95), M.visor, ck); vi.position.copy(he.position); vi.scale.z = 1.14; vi.rotation.y = Math.PI; A.head = [he, vi];
    const hud = add(new T.PlaneGeometry(0.3, 0.24), new T.MeshPhysicalMaterial({ color: '#7fd08a', transparent: true, opacity: 0.16, roughness: 0.05, side: T.DoubleSide, depthWrite: false }), ck); hud.position.set(0, 0.84, 3.56 - CG); hud.rotation.x = -0.5; hud.castShadow = false;

    const can = new B(), cs2 = [...seq(2.99, 3.44, 6), ...seq(3.44, 4.95, 18).slice(1), ...seq(4.95, 5.47, 7).slice(1)], cy = (s, t) => { const x = t * canW(s); return [x, topY(x, s) + 0.015, s]; };
    can.grid(cy, cs2, seq(-1, 1, 28), uPlain, (x, y) => [x, 0.8, 0]);
    const piv = new T.Group(), pv = [0, 0.62, 2.86]; // menteşe önde: arka kenar yukarı kalkar
     piv.position.set(pv[0], pv[1], pv[2] - CG); root.add(piv);
    const cg_ = can.geo(); cg_.translate(-pv[0], -pv[1], -(pv[2] - CG));
    const gm = new T.Mesh(cg_, M.glass); gm.renderOrder = 3; piv.add(gm);
    // Çerçeve şeritleri: hareketli çerçeve ve gövdedeki eşik
    const edge = (A_, u) => { const i = Math.min(2, Math.floor(u)), f = u - i; return [lerp(A_[i][0], A_[i + 1][0], f), lerp(A_[i][1], A_[i + 1][1], f)]; }, eu = [...seq(0, 1, 8), ...seq(1, 2, 16).slice(1), ...seq(2, 3, 9).slice(1)];
    const ribbon = (P, Q, lift, bd, uf) => { for (const m of [1, -1]) bd.grid((u, v) => { const a = edge(P, u), c = edge(Q, u), x = lerp(a[0], c[0], v), s = lerp(a[1], c[1], v); return [m * x, topY(x, s) + lift, s]; }, eu, seq(0, 1, 5), uf || uEdge, UP); };
    const mid = GL.map((q, i) => [lerp(q[0], FO[i][0], 0.5), lerp(q[1], FO[i][1], 0.5)]), rim = GL.map((q, i) => [lerp(q[0], IN[i][0], 0.12), lerp(q[1], IN[i][1], 0.12)]);
    const fr = new B(); ribbon(GL, mid, 0.02, fr); ribbon(rim, GL, 0.012, fr, () => K.uvDark());
    // Camın içindeki kalın yay: üstü önde, ayakları biraz geride
    const bow = (r, o) => fr.grid((a, t) => { const s = 3.98 + a + 0.13 * t * t, x = t * canW(s) * r; return [x, topY(x, s) + o, s]; }, [0, 0.065], seq(-0.99, 0.99, 28), () => K.uvDark(), (x, y) => [x, o > 0 ? 0.8 : -0.8, 0]); bow(1, 0.015); bow(0.99, -0.02);
    const fg = fr.geo(); fg.translate(-pv[0], -pv[1], -(pv[2] - CG)); add(fg, A.doorMat || (A.doorMat = Object.assign(skin.clone(), { side: T.DoubleSide })), piv);
    const sill = new B(); ribbon(GL, FO, 0.01, sill); ribbon(IN, GL, 0.009, sill, () => K.uvDark()); add(sill.geo(), skin);
    const wall = new B(); for (const m of [1, -1]) wall.grid((u, v) => { const q = edge(IN, u); return [m * q[0], topY(q[0], q[1]) + 0.008 - v * 0.55, q[1]]; }, eu, [0, 1], uPlain, () => [-m, 0.01, 0]);
    add(wall.geo(), Object.assign(M.seat.clone(), { side: T.DoubleSide }));
    A.setCanopy = v => { piv.rotation.x = -v * 0.78; };

    // --- Algılayıcılar, burun probu, ışıklar
    // KARAT 100 (kanopi önünde) ve TOYGUN 100 (burun altında): koyu çerçeveli, düz yüzeyli camlar
    const lens = (c, m, r) => new T.MeshPhysicalMaterial({ color: c, vertexColors: true, metalness: m, roughness: r, envMapIntensity: 1.8, iridescence: 0.22, iridescenceIOR: 1.5, iridescenceThicknessRange: [220, 520] });
    const facet = (bot, top, frame, glass, inset) => { // bot, top: aynı sayıda köşe [x, y, s]
      const n = bot.length, P = [], Q = {}, ctr = [0, 1, 2].map(k => bot.concat(top).reduce((a, p) => a + p[k], 0) / (2 * n)), A_ = new T.Vector3(), B_ = new T.Vector3(), N_ = new T.Vector3();
      const poly_ = (pts, key, ins) => { A_.set(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]); const l = pts.length - 1; B_.set(pts[l][0] - pts[0][0], pts[l][1] - pts[0][1], pts[l][2] - pts[0][2]); N_.crossVectors(A_, B_).normalize(); const c = [0, 1, 2].map(k => pts.reduce((a, p) => a + p[k], 0) / pts.length); let fl = false; if (N_.x * (c[0] - ctr[0]) + N_.y * (c[1] - ctr[1]) + N_.z * (c[2] - ctr[2]) < 0) { N_.negate(); fl = true; }
        const put = (arr, f, o) => { const v = pts.map(p => [0, 1, 2].map(k => lerp(p[k], c[k], f) + [N_.x, N_.y, N_.z][k] * o)); for (let i = 1; i < v.length - 1; i++) for (const q of fl ? [v[0], v[i + 1], v[i]] : [v[0], v[i], v[i + 1]]) { const l0 = Math.min(...v.map(p => p[2])), l1 = Math.max(...v.map(p => p[2])), h0 = Math.min(...v.map(p => p[1])), h1 = Math.max(...v.map(p => p[1])), t = clamp((q[2] - l0) / (l1 - l0 + 1e-6) * 0.55 + (q[1] - h0) / (h1 - h0 + 1e-6) * 0.45, 0, 1); arr.push(q[0], q[1], q[2] - CG, N_.x, N_.y, N_.z, f ? lerp(1.05, 0.34, t) : 1, f ? lerp(1.05, 0.62, t) : 1, f ? lerp(0.9, 0.7, t) : 1); } };
        put(P, 0, 0); if (key != null) put(Q[key] || (Q[key] = []), ins, 0.004); };
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; poly_([bot[i], bot[j], top[j], top[i]], glass[i], inset); } poly_(top, glass[n], inset * 0.9);
      const mk = (a, m) => { const g = new T.BufferGeometry(), p = [], q = [], c = []; for (let i = 0; i < a.length; i += 9) { p.push(a[i], a[i + 1], a[i + 2]); q.push(a[i + 3], a[i + 4], a[i + 5]); c.push(a[i + 6], a[i + 7], a[i + 8]); } g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(q, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); return add(g, m); };
      mk(P, frame); for (const k in Q) mk(Q[k], LENS[k]);
    };
    const LENS = { amber: lens('#a5754a', 0.55, 0.16), pale: lens('#93a3a3', 0.6, 0.12), gold: lens('#a8923a', 0.8, 0.09), teal: lens('#174a44', 0.8, 0.07), rust: lens('#a0552a', 0.8, 0.09), dark: lens('#141b26', 0.85, 0.07) }, FRM = new T.MeshStandardMaterial({ color: '#17150f', roughness: 0.45, metalness: 0.3 });
    A.lens = LENS;
    { const o = [[0.075, 2.12, 0.055, 2.27], [0.245, 2.5, 0.15, 2.48], [0.13, 2.72, 0.085, 2.62]], mir = (f) => [...o.map(q => f(q, 1)), ...o.slice().reverse().map(q => f(q, -1))], b_ = mir((q, m) => [q[0] * m, topY(q[0], q[1]) - 0.015, q[1]]), t_ = mir((q, m) => [q[2] * m, topY(0, 2.36) + 0.085, q[3]]);
      facet(b_, t_, FRM, ['amber', 'pale', 'pale', 'pale', 'amber', 'amber'], 0.09); }
    { const o = [[0.05, 1.98, 0.045, 2.24], [0.30, 2.42, 0.17, 2.47], [0.27, 2.74, 0.15, 2.66], [0.06, 3.02, 0.05, 2.84]], yb = (x, s) => lerp(yB(s), yC(s), Math.max(0, (x - wbF(s)) / (W(s) - wbF(s)))), mir = (f) => [...o.map(q => f(q, 1)), ...o.slice().reverse().map(q => f(q, -1))], b_ = mir((q, m) => [q[0] * m, yb(q[0], q[1]) + 0.05, q[1]]), t_ = mir((q, m) => [q[2] * m, yB(2.55) - 0.17, q[3]]);
      facet(b_, t_, FRM, ['gold', 'teal', 'rust', 'dark', 'rust', 'teal', 'gold', 'dark'], 0.08); }
    const prb = A.probe = new T.Group(); root.add(prb);
    { const t1 = add(new T.CylinderGeometry(0.012, 0.03, 1.5, 10), M.chrome, prb); t1.rotation.x = -Math.PI / 2; t1.position.set(0, -0.1, -0.72 - CG); for (const [x, y] of [[0.06, 0], [0, 0.06]]) { const v = add(new T.BoxGeometry(x ? 0.12 : 0.006, y ? 0.12 : 0.006, 0.09), M.chrome, prb); v.position.set(x, -0.1 + y, -1.05 - CG); } }
    const dot = (c, x, y, s, r) => { const o = new T.Mesh(new T.SphereGeometry(r || 0.035, 10, 8), new T.MeshBasicMaterial({ color: c })); o.position.set(x, y, s - CG); root.add(o); return o; };
    dot('#ff2a20', -6.7, dih(6.7), 13.5); dot('#28ff6a', 6.7, dih(6.7), 13.5); dot('#ffffff', 0, 0.065, 19.03, 0.028);
    const gs = document.createElement('canvas'); gs.width = gs.height = 64; { const c = gs.getContext('2d'), r = c.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, 64, 64); }
    const gt = new T.CanvasTexture(gs); A.glowTex = gt;
    const glow = (c, x, y, s, k) => { const o = new T.Sprite(new T.SpriteMaterial({ map: gt, color: c, blending: T.AdditiveBlending, depthWrite: false, transparent: true })); o.position.set(x, y, s - CG); o.scale.setScalar(k); root.add(o); return o; };
    A.nav = [glow('#ff3a28', -6.75, dih(6.7), 13.5, 0.9), glow('#30ff70', 6.75, dih(6.7), 13.5, 0.9), glow('#ffffff', 0, 0.065, 19.08, 0.5)]; A.strobe = [glow('#ffffff', 0, 0.98, 10.2, 1.6), glow('#ffffff', 0, -1.2, 5.6, 1.6)];
    A.abGlow = [glow('#ff8a45', 1.08, 0, 18.3, 2.6), glow('#ff8a45', -1.08, 0, 18.3, 2.6)];

    // --- İniş takımı
    const wheel = (r, w, face, out) => { // out: jantın göründüğü dış yan (0: iki yan)
      const g = new T.Group(), p = []; for (const [k, y] of [[0.57, -0.34], [0.6, -0.44], [0.82, -0.5], [0.95, -0.42], [1, -0.22], [1, 0.22], [0.95, 0.42], [0.82, 0.5], [0.6, 0.44], [0.57, 0.34]]) p.push(new T.Vector2(r * k, w * y));
      add(new T.LatheGeometry(p, 36), M.tyre, g); add(new T.CylinderGeometry(r * 0.575, r * 0.575, w * 0.5, 24, 1, true), M.brake, g);
      for (const e of [1, -1]) { const o = add(new T.CircleGeometry(r * 0.6, 32), !out || e === -out ? face : M.brake, g); o.rotation.x = -e * Math.PI / 2; o.position.y = e * w * 0.3; o.castShadow = false; }
      add(new T.CylinderGeometry(r * 0.16, r * 0.2, w * 0.8, 16), out ? M.gun : M.strut, g);
      g.rotation.z = Math.PI / 2; const s = new T.Group(); s.add(g); s.spin = g; return s;
    };
    const blk = (w, h, l, x, y, z, m, p, rx, rz) => { const o = add(new T.BoxGeometry(w, h, l), m, p); o.position.set(x, y, z); o.rotation.set(rx || 0, 0, rz || 0); return o; };
    const cyl = (r, l, x, y, z, m, p, rx, rz) => { const o = add(new T.CylinderGeometry(r, r, l, 14), m, p); o.position.set(x, y, z); o.rotation.set(rx || 0, 0, rz || 0); return o; };
    A.wheels = []; const legs = [];
    { // burun: tek teker, öne toplanır
      const g = new T.Group(); g.position.set(0, -0.62, 6.03 - CG); root.add(g);
      cyl(0.085, 0.5, 0, -0.27, 0, M.gun, g); cyl(0.1, 0.08, 0, -0.55, 0, M.brake, g); for (const m of [1, -1]) { cyl(0.032, 0.3, m * 0.12, -0.5, 0.03, M.gun, g); cyl(0.016, 0.24, m * 0.13, -0.56, -0.06, M.chrome, g, 0.3); }
      cyl(0.022, 0.34, 0, -0.62, 0.02, M.brake, g, 0, Math.PI / 2); blk(0.36, 0.17, 0.26, 0, -0.52, 0.36, M.brake, g, 0.12);
      const sl = new T.Group(); g.add(sl); cyl(0.05, 0.5, 0, -0.55, 0, M.chrome, sl);
      cyl(0.068, 0.1, 0, -0.76, 0, M.strut, sl); blk(0.27, 0.07, 0.12, 0, -0.81, 0, M.strut, sl); for (const m of [1, -1]) { blk(0.035, 0.36, 0.095, m * 0.125, -0.97, 0.0, M.strut, sl); cyl(0.05, 0.05, m * 0.135, -1.145, 0, M.gun, sl, 0, Math.PI / 2); }
      blk(0.05, 0.03, 0.26, 0, -0.68, 0.15, M.strut, sl, 0.45); blk(0.05, 0.03, 0.22, 0, -0.56, 0.17, M.strut, g, -0.6);
      const w = wheel(0.285, 0.17, M.rimN, 0); w.position.y = -1.145; sl.add(w); A.wheels.push(w.children[0]); cyl(0.035, 0.75, 0, -0.27, -0.27, M.gun, g, -0.75);
      const li = add(new T.CylinderGeometry(0.07, 0.07, 0.05, 14), M.chrome, g); li.position.set(0, -0.45, -0.1); li.rotation.x = Math.PI / 2; const lg = new T.Sprite(new T.SpriteMaterial({ map: gt, color: '#fff3da', blending: T.AdditiveBlending, depthWrite: false })); lg.position.set(0, -0.45, -0.2); lg.scale.setScalar(1.3); g.add(lg);
      legs.push({ g, sl, a: -1.78, w: null, light: lg });
    }
    for (const m of [1, -1]) { // ana takım: P1'de daha dışarıda
      const g = new T.Group(); g.position.set(m * 1.45, -0.62, 12.12 - CG); root.add(g);
      const inn = new T.Group(); inn.rotation.z = m * 0.2; g.add(inn);
      cyl(0.12, 0.62, 0, -0.28, 0, M.gun, inn); cyl(0.14, 0.07, 0, -0.56, 0, M.brake, inn); cyl(0.045, 0.5, -m * 0.13, -0.42, 0.06, M.gun, inn); cyl(0.03, 0.46, -m * 0.12, -0.46, -0.1, M.brake, inn); cyl(0.018, 0.5, m * 0.13, -0.45, 0.07, M.chrome, inn); blk(0.16, 0.12, 0.2, -m * 0.06, -0.5, 0, M.brake, inn);
      const sl = new T.Group(); inn.add(sl); cyl(0.08, 0.5, 0, -0.66, 0, M.chrome, sl); cyl(0.1, 0.22, 0, -0.93, 0, M.gun, sl); blk(0.15, 0.17, 0.2, 0, -1.02, 0, M.gun, sl); cyl(0.055, 0.36, m * 0.12, -1.01, 0, M.gun, sl, 0, Math.PI / 2);
      cyl(0.2, 0.13, m * 0.15, -1.01, 0, M.brake, sl, 0, Math.PI / 2); for (let i = 0; i < 6; i++) cyl(0.035, 0.09, m * 0.08, -1.01 + Math.sin(i * 1.047) * 0.13, Math.cos(i * 1.047) * 0.13, M.gun, sl, 0, Math.PI / 2);
      for (const [x, z, r] of [[-0.09, -0.12, 0.1], [-0.12, 0.1, 0.085]]) { const o = add(new T.TorusGeometry(r, 0.01, 6, 16, 4), M.tyre, sl); o.position.set(m * x, -0.98, z); o.rotation.y = 1.2; }
      blk(0.06, 0.035, 0.3, 0, -0.82, 0.17, M.gun, sl, 0.55); blk(0.06, 0.035, 0.26, 0, -0.67, 0.18, M.gun, inn, -0.55);
      const w = wheel(0.45, 0.29, M.rimM, m); w.position.set(m * 0.3, -1.01, 0); w.rotation.z = -m * 0.2; sl.add(w); A.wheels.push(w.children[0]); cyl(0.045, 0.85, 0, -0.27, -0.3, M.gun, inn, -0.72);
      legs.push({ g, sl, a: -1.66, w });
    }
    // Yuva ağızları ve kapaklar: kapak gövde yüzeyinden yarım santim dışarıda durur
    const wells = [], drs = [];
    const door = (pt, u, v, h0, h1, open, shut) => { const q = new B(); q.grid(pt, u, v, uBot, DN); const o = hinged(q.geo(), A.doorMat || (A.doorMat = Object.assign(skin.clone(), { side: T.DoubleSide })), h0, h1); root.add(o); drs.push([o, open, shut]); };
    { const z0n = 4.0, z1n = 6.3, hw = 0.25;
      const q = new B(); q.grid((s, x) => [x, yB(s) - 0.004, s], seq(z0n, z1n, 8), seq(-hw, hw, 2), uPlain, DN); wells.push(add(q.geo(), M.black));
      // Burun: soldaki uzun kapak açık kalır, sağdaki yalnız dikme geçerken açılır. Ön kenarları testere dişli
      for (const m of [1, -1]) door((s, x) => [m * x, yB(s) - 0.009, s + 0.09 * (1 - Math.abs(x / hw * 2 - 1)) * (1 - sm(z0n, z0n + 0.4, s))], seq(z0n, z1n, 10), [0.002, hw / 2, hw], [m * hw, yB(z0n), z0n], [m * hw, yB(z1n), z1n], m * 1.55, m > 0 ? 0 : 1);
      // Ana takım: yan yüzü ve altta içe kırılan dudağı tek parça olan köşeli kapak, yan yüzün üstünden menteşeli
      for (const n of [1, -1]) {
        const f0 = lin([[0, 11.55], [0.3, 11.4], [0.78, 11.55], [0.8, 11.72], [1, 11.86]]), z1 = 12.52, tooth = t => 0.045 * Math.abs(((t * 6) % 1) * 2 - 1), ts = seq(0, 0.78, 13), tl = [0.78, 0.8, 0.86, 0.93, 1];
        const pr = o => (u, t) => { const s = lerp(f0(t), z1 + tooth(t), u); if (t <= 0.78) { const v = lerp(0.36, 1, t / 0.78); return [n * (lerp(Wc(s), wbA(s), v) + o), lerp(yC(s), yB(s), v), s]; } return [n * lerp(wbA(s) + o, wbA(s) - 0.3, (t - 0.78) / 0.22), yB(s) - o, s]; };
        const us = seq(0, 1, 4), sd = () => [n, -0.3, 0], p = new B();
        p.grid(pr(0.004), us, ts, uPlain, sd); p.grid(pr(0.004), us, tl, uPlain, DN); p.quad([n * 1.27, yB(11.9) - 0.004, 11.86], [n * 1.56, yB(11.9) - 0.004, 11.86], [n * 1.56, yB(12.5) - 0.004, 12.5], [n * 1.27, yB(12.5) - 0.004, 12.5], uPlain, DN); wells.push(add(p.geo(), M.black));
        const q2 = new B(); q2.grid(pr(0.009), us, ts, uSide, sd); q2.grid(pr(0.009), us, tl, uBot, DN);
        const h = s => [n * lerp(Wc(s), wbA(s), 0.36), lerp(yC(s), yB(s), 0.36), s], o = hinged(q2.geo(), A.doorMat, h(11.5), h(z1)); root.add(o); drs.push([o, n * 0.64, 0]);
      }
    }
    A.setGear = v => { // önce kapaklar, sonra dikmeler
      const d = sm(0, 0.35, v), l = sm(0.25, 1, v), e = 1 - sm(0.88, 1, v);
      for (const w of wells) w.visible = v > 0.01;
      for (const [o, a, k] of drs) o.turn(a * d * (k ? e : 1));
      for (const L of legs) { L.g.visible = v > 0.12; L.g.rotation.x = L.a * (1 - l) * -1; if (L.w) L.w.rotation.y = (1 - l) * 0.0; if (L.light) L.light.visible = l > 0.9; }
    };
    A.setStrut = c => { for (const L of legs) L.sl.position.y = c - 0.01; };

    // --- Silah yuvaları
    const bay = new B(), yb = -1.08, yc = -0.42;
    for (const m of [1, -1]) {
      const X = x => m * x, P = (x, y, s) => [X(x), y, s];
      bay.quad(P(bx0, yc, bs0), P(bx1, yc, bs0), P(bx1, yc, bs1), P(bx0, yc, bs1), uPlain, DN);
      bay.quad(P(bx0, yb, bs0), P(bx0, yc, bs0), P(bx0, yc, bs1), P(bx0, yb, bs1), uPlain, () => [m, 0, 0]); bay.quad(P(bx1, yb, bs0), P(bx1, yc, bs0), P(bx1, yc, bs1), P(bx1, yb, bs1), uPlain, () => [-m, 0, 0]);
      bay.quad(P(bx0, yb, bs0), P(bx1, yb, bs0), P(bx1, yc, bs0), P(bx0, yc, bs0), uPlain, () => [0, 0, 1]); bay.quad(P(bx0, yb, bs1), P(bx1, yb, bs1), P(bx1, yc, bs1), P(bx0, yc, bs1), uPlain, () => [0, 0, -1]);
      const cw = (s, v, d) => P(lerp(Wc(s), wbA(s), v) - (d || 0), lerp(yC(s), yB(s), v) + (d || 0) * 0.12, s), dp = 0.5;
      bay.quad(cw(sb0, vb0, dp), cw(sb1, vb0, dp), cw(sb1, vb1, dp), cw(sb0, vb1, dp), uPlain, () => [m, 0, 0]);
      for (const v of [vb0, vb1]) bay.quad(cw(sb0, v), cw(sb1, v), cw(sb1, v, dp), cw(sb0, v, dp), uPlain, () => [0, v === vb0 ? -1 : 1, 0]);
      for (const s of [sb0, sb1]) bay.quad(cw(s, vb0), cw(s, vb1), cw(s, vb1, dp), cw(s, vb0, dp), uPlain, () => [0, 0, s === sb0 ? 1 : -1]);
    }
    const bm = add(bay.geo(), M.bay);
    const ribs = new T.InstancedMesh(new T.BoxGeometry(0.92, 0.07, 0.045), M.rib, 22), o4 = new T.Object3D(); { let k = 0; for (const m of [1, -1]) for (let i = 0; i < 11; i++) { o4.position.set(m * 0.52, yc - 0.035, bs0 + 0.2 + i * 0.4 - CG); o4.updateMatrix(); ribs.setMatrixAt(k++, o4.matrix); } } ribs.receiveShadow = true; root.add(ribs);
    for (const m of [1, -1]) for (const [x, r] of [[0.14, 0.022], [0.2, 0.015], [0.9, 0.02]]) { const o = add(new T.CylinderGeometry(r, r, 4.3, 8), x === 0.2 ? M.strut : M.rib); o.rotation.x = Math.PI / 2; o.position.set(m * x, yc - 0.1, 9.05 - CG); }
    const mainD = [], sideD = [];
    for (const m of [1, -1]) {
      const mk = (x0, x1, hx, a) => { const q = new B(); slab(q, seq(x0, x1, 2), () => bs0, () => bs1, () => 0.014, (x, y, s) => [m * x, yB(s) + 0.014 + y, s], (x, s) => K.uvPlain(), (x, s) => K.uvBot(s, m * x), k => [0, k, 0], 8); const o = hinged(q.geo(), skin, [m * hx, yb, bs0], [m * hx, yb, bs1]); root.add(o); mainD.push([o, a]); };
      mk(bx0 + 0.004, 0.518, bx0, -m * 1.6); mk(0.522, bx1 - 0.004, bx1, m * 1.75);
      const q = new B(), sf = (v, y, s) => [m * (lerp(Wc(s), wbA(s), v) + y), lerp(yC(s), yB(s), v), s];
      slab(q, seq(vb0 + 0.004, vb1 - 0.004, 3), () => sb0 + 0.004, () => sb1 - 0.004, () => 0.012, (v, y, s) => sf(v, y - 0.012, s), (v, s) => { const p = sf(v, 0, s); return K.uvSide(s, p[1], m > 0); }, () => K.uvPlain(), k => [m * k, 0, 0], 8);
      const h = v => sf(vb0, 0, v), o = hinged(q.geo(), skin, h(sb0), h(sb1)); root.add(o); sideD.push([o, m * 1.9]);
    }
    A.setBay = v => { const d = sm(0, 1, v); for (const [o, a] of mainD) o.turn(a * d); for (const [o, a] of sideD) o.turn(a * d); bm.visible = ribs.visible = v > 0.004; for (const s of A.sideStores || []) if (s.parent) { s.position.x = s.userData.hx + Math.sign(s.userData.hx) * 0.5 * sm(0.55, 1, v); } for (const s of A.intStores || []) s.visible = v > 0.01; };

    // --- Yükler
    const hold = new T.Group(); root.add(hold); A.intStores = []; A.sideStores = []; A.extStores = [];
    const pyl = []; for (const m of [1, -1]) for (const a of [3.25, 4.45, 5.6]) { const q = new B(); const s0 = wF(a) + 0.7, s1 = hinge(a) + 0.1; slab(q, seq(0, 0.3, 2), h => s0 + h * 0.9, h => s1 - h * 0.6, (h, s) => 0.055 * Math.sqrt(Math.max(0.02, Math.sin(Math.PI * clamp((s - s0) / (s1 - s0), 0.02, 0.98)))), (h, y, s) => [m * a + y, dih(a) - 0.04 - h, s], uPlain, uPlain, k => [k, 0, 0], 8); const o = add(q.geo(), skin); o.visible = false; pyl.push({ o, m, a, s: (s0 + s1) / 2 }); }
    A.load = (int, ext) => {
      for (const s of [...A.intStores, ...A.extStores]) s.parent && s.parent.remove(s);
      A.intStores = []; A.sideStores = []; A.extStores = [];
      const I = (k, x, y, s, side) => { const o = store(k, M); o.position.set(x, y, s - CG); o.userData.hx = x; hold.add(o); A.intStores.push(o); if (side) A.sideStores.push(o); };
      if (int !== 'none') for (const m of [1, -1]) I('bozdogan', m * 1.6, -0.56, 8.8, true);
      if (int === 'aa') for (const m of [1, -1]) { I('gokdogan', m * 0.3, -0.72, 8.9); I('gokdogan', m * 0.74, -0.72, 9.2); }
      if (int === 'strike') for (const m of [1, -1]) I('som', m * 0.52, -0.78, 9.05);
      if (int === 'bomb') for (const m of [1, -1]) { I('teber', m * 0.52, -0.72, 8.25); I('gokdogan', m * 0.8, -0.62, 9.25); }
      const set = { none: [], aa: ['gokdogan', 'gokdogan', 'bozdogan'], som: ['som', null, 'bozdogan'], bomb: ['teber', 'teber', 'bozdogan'] }[ext] || [];
      pyl.forEach((p, i) => { const k = set[i % 3]; p.o.visible = !!k; if (!k) return; const o = store(k, M); o.position.set(p.m * p.a, dih(p.a) - 0.34 - o.userData.r * (k === 'som' ? 0.8 : 1), p.s - CG - 0.1); hold.add(o); A.extStores.push(o); });
    };
    A.hold = hold; A.tips = [new T.Vector3(6.72, dih(6.7), 14.6 - CG), new T.Vector3(-6.72, dih(6.7), 14.6 - CG)];
    A.setGear(0); A.setCanopy(0); A.load('aa', 'none'); A.setBay(0); A.setNozzle(0);
    return A;
  };
})();
