// KAAN simülatörü: boya, desen, amblem ve panel çizgileri.
// Uçağın bütün dış yüzeyi tek bir tuvale (atlas) metre ölçüsünde çizilir.
window.K = window.K || {};
(function () {
  'use strict';

  // ---------- Atlas yerleşimi (birim: metre) ----------
  // s: burundan geriye mesafe, x: sağ kanat yönü, y: yukarı, h: kuyruk boyunca yükseklik
  const AW = 20.5, AH = 38.6;
  const uv = (px, py) => [px / AW, 1 - py / AH];
  K.uvTop = (s, x) => uv(s, 7 - x);
  K.uvBot = (s, x) => uv(s, 21 + x);
  K.uvSide = (s, y, right) => right ? uv(AW - s, 28 + 1.7 - y) : uv(s, 31.6 + 1.7 - y);
  K.uvFin = (s, h, nosR) => nosR ? uv(5.6 - (s - 13.4), 35.2 + 3.3 - h) : uv(6 + (s - 13.4), 35.2 + 3.3 - h);
  K.uvEdge = () => uv(13, 36.5);    // hava alığı dudağı ve kanopi çerçevesi rengi
  K.uvPlain = () => uv(16, 36.5);   // pilon rengi

  K.uvDark = () => uv(18.7, 36.5);  // kokpit içi

  // ---------- Desenler için gürültü ----------
  const hash = (x, y, k) => {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(k | 0, 974711);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const vnoise = (x, y, k) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = hash(xi, yi, k), b = hash(xi + 1, yi, k), c = hash(xi, yi + 1, k), d = hash(xi + 1, yi + 1, k);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const fb = (x, y, k) => vnoise(x, y, k) * 0.68 + vnoise(x * 2.3 + 7, y * 2.3, k + 5) * 0.32;

  const LINES = [];
  for (let i = 0; i < 15; i++) {
    const a = hash(i, 3, 11) * Math.PI, o = (i / 14 * 2 - 1) * 8.5 + hash(i, 9, 4) * 2;
    LINES.push([Math.cos(a), Math.sin(a), o]);
  }

  // Her desen (s, l) noktasında renk sırası verir; l, gövdeyi saran yanal mesafe
  const PATTERNS = {
    solid: { name: 'Düz', n: 1, f: () => 0 },
    two: { name: 'İki ton dalga', n: 2, f: (s, l, z) => fb(s * 0.21 * z + 3, l * 0.3 * z + 20, 2) > 0.47 ? 1 : 0 },
    three: {
      name: 'Üç ton leke', n: 3, f: (s, l, z) => {
        const a = fb(s * 0.36 * z, l * 0.42 * z + 9, 3), b = fb(s * 0.36 * z + 40, l * 0.42 * z, 8);
        return a > 0.56 ? 1 : b > 0.56 ? 2 : 0;
      }
    },
    splinter: {
      name: 'Keskin parça', n: 4, f: (s, l, z) => {
        let c = 0;
        for (let i = 0; i < LINES.length; i++) {
          const L = LINES[i];
          if ((s - 10) * L[0] * z + l * L[1] * z > L[2]) c = c * 2 + 1; else c = c * 2;
        }
        return Math.floor(hash(c, 7, 5) * 4);
      }
    },
    digital: {
      name: 'Dijital piksel', n: 4, f: (s, l, z) => {
        const q = 0.26 / Math.sqrt(z), S = Math.floor(s / q) * q, L = Math.floor(l / q) * q;
        const a = fb(S * 0.42 * z, L * 0.5 * z + 9, 3), b = fb(S * 0.42 * z + 40, L * 0.5 * z, 8);
        const j = hash(S / q, L / q, 1) * 0.09;
        return a + j > 0.62 ? 1 : b + j > 0.62 ? 2 : a - j < 0.33 ? 3 : 0;
      }
    },
    dash: {
      name: 'Çizgi geçişi', n: 2, f: (s, l) => {
        const c = Math.floor((l + 20) / 0.13), r = hash(c, 5, 2), e = 8.8 + r * 2.1;
        if (s < 7.6) return 1;
        if (s > e + 0.5) return 0;
        const g = (s + r * 3) % 0.95, w = 0.95 * (1 - (s - 7.6) / 3.4);
        return g < w && ((l + 20) / 0.13) % 1 < 0.72 ? 1 : 0;
      }
    },
    band: {
      name: 'Gösteri kuşağı', n: 3, f: (s, l) => {
        const d = s - Math.abs(l) * 0.82;
        return d > 9.4 && d < 10.2 ? 2 : d >= 10.2 && d < 11.4 ? 1 : d > 12 && d < 12.35 ? 1 : 0;
      }
    }
  };
  K.PATTERNS = PATTERNS;

  // ---------- Ülkeler ve hazır boyalar ----------
  // c: dört üst yüzey rengi, u: alt yüzey, r: radom, e: kenar (alık dudağı, kanopi çerçevesi)
  K.LIVERIES = [
    { id: 'p1', g: 'Orijinal', name: 'P1, boyasız beyaz', pat: 'proto', c: ['#e6e5dd', '#c9c5b7', '#cbc64c', '#474a4e'], u: '#d9d8cf', r: '#3c414f', e: '#c9c44a', ins: 'tr', bare: true, txt: 'TUS-A001', wear: 0.35, gloss: 0.45, fin: 1 },
    { id: 'thk', g: 'Türkiye', name: 'THK, iki ton gri', pat: 'two', c: ['#7d868d', '#596269', '#7d868d', '#596269'], u: '#98a1a7', r: '#6a7379', e: '#5c656b', ins: 'tr', txt: '26-001', wear: 0.25, gloss: 0.3, side: 'TÜRK HAVA KUVVETLERİ' },
    { id: 'thk2', g: 'Türkiye', name: 'THK, koyu düşük iz', pat: 'digital', c: ['#50585e', '#3f474d', '#626c73', '#33393e'], u: '#5d666c', r: '#3b4247', e: '#4a5258', ins: 'tr', low: true, bare: true, txt: '26-002', wear: 0.25, gloss: 0.32 },
    { id: 'thk3', g: 'Türkiye', name: 'Tören, kırmızı beyaz', pat: 'band', c: ['#c4121f', '#f3f1ec', '#f3f1ec', '#8f0c16'], u: '#f0eee8', r: '#f3f1ec', e: '#f3f1ec', ins: 'tr', txt: '1923', wear: 0.05, gloss: 0.75 },
    { id: 'az', g: 'Ülkeler', name: 'Azerbaycan', pat: 'digital', c: ['#8a979f', '#66757e', '#a5b0b5', '#4d5b64'], u: '#a7b2b8', r: '#6d7a82', e: '#66757e', ins: 'az', txt: '01', wear: 0.2, gloss: 0.3 },
    { id: 'pk', g: 'Ülkeler', name: 'Pakistan', pat: 'two', c: ['#8d979b', '#6b767b', '#8d979b', '#6b767b'], u: '#a7b0b3', r: '#737d81', e: '#6b767b', ins: 'pk', txt: '26-101', wear: 0.25, gloss: 0.3 },
    { id: 'id', g: 'Ülkeler', name: 'Endonezya', pat: 'three', c: ['#6f8795', '#4a6272', '#93a6ae', '#4a6272'], u: '#a5b5bc', r: '#5e7584', e: '#4a6272', ins: 'id', txt: 'TS-4801', wear: 0.2, gloss: 0.3 },
    { id: 'sa', g: 'Ülkeler', name: 'Suudi Arabistan', pat: 'three', c: ['#bfa982', '#94785a', '#a3936f', '#94785a'], u: '#a9b7bf', r: '#8d8063', e: '#94785a', ins: 'sa', txt: '1001', wear: 0.35, gloss: 0.2 },
    { id: 'ae', g: 'Ülkeler', name: 'BAE', pat: 'two', c: ['#99a1a2', '#7c8789', '#99a1a2', '#7c8789'], u: '#b1b8b8', r: '#838d8e', e: '#7c8789', ins: 'ae', txt: '3001', wear: 0.2, gloss: 0.3 },
    { id: 'eg', g: 'Ülkeler', name: 'Mısır', pat: 'three', c: ['#c3a676', '#8a6b48', '#6f7552', '#8a6b48'], u: '#a8b5bb', r: '#6b6252', e: '#8a6b48', ins: 'eg', txt: '9701', wear: 0.35, gloss: 0.2 },
    { id: 'ua', g: 'Ülkeler', name: 'Ukrayna', pat: 'digital', c: ['#9fb0bb', '#71838f', '#c3ccd1', '#566773'], u: '#b3c0c8', r: '#7f909b', e: '#71838f', ins: 'ua', txt: '24', wear: 0.25, gloss: 0.3 },
    { id: 'my', g: 'Ülkeler', name: 'Malezya', pat: 'solid', c: ['#5f6a72', '#515b62', '#5f6a72', '#515b62'], u: '#717c84', r: '#545e65', e: '#515b62', ins: 'my', txt: 'M52-01', wear: 0.2, gloss: 0.3 },
    { id: 'es', g: 'Ülkeler', name: 'İspanya', pat: 'solid', c: ['#8b969d', '#7a858c', '#8b969d', '#7a858c'], u: '#939ea5', r: '#7a858c', e: '#6e797f', ins: 'es', txt: '11-01', wear: 0.15, gloss: 0.35 },
    { id: 'pl', g: 'Ülkeler', name: 'Polonya', pat: 'two', c: ['#8c959a', '#626b71', '#8c959a', '#626b71'], u: '#a3abaf', r: '#6b747a', e: '#626b71', ins: 'pl', txt: '4101', wear: 0.2, gloss: 0.3 },
    { id: 'kr', g: 'Ülkeler', name: 'Güney Kore', pat: 'two', c: ['#7f898f', '#566068', '#7f898f', '#566068'], u: '#939da2', r: '#5f6970', e: '#566068', ins: 'kr', txt: '26-201', wear: 0.2, gloss: 0.3 },
    { id: 'jp', g: 'Ülkeler', name: 'Japonya', pat: 'two', c: ['#3e6d99', '#24496f', '#3e6d99', '#24496f'], u: '#5d87ab', r: '#2c3e50', e: '#24496f', ins: 'jp', txt: '601', wear: 0.15, gloss: 0.35 },
    { id: 'se', g: 'Ülkeler', name: 'İsveç', pat: 'splinter', c: ['#54653f', '#23291f', '#8a7250', '#2f4530'], u: '#8b979c', r: '#33382f', e: '#23291f', ins: 'se', txt: '260', wear: 0.25, gloss: 0.2 },
    { id: 'gb', g: 'Ülkeler', name: 'İngiltere', pat: 'solid', c: ['#87939b', '#77838b', '#87939b', '#77838b'], u: '#87939b', r: '#77838b', e: '#6b767d', ins: 'gb', txt: 'ZK026', wear: 0.2, gloss: 0.3 },
    { id: 'fr', g: 'Ülkeler', name: 'Fransa', pat: 'two', c: ['#5a6d7e', '#465665', '#5a6d7e', '#465665'], u: '#8696a1', r: '#46525c', e: '#465665', ins: 'fr', txt: '133', wear: 0.2, gloss: 0.3 },
    { id: 'us', g: 'Ülkeler', name: 'ABD', pat: 'splinter', c: ['#6b747b', '#3f474d', '#909aa0', '#55616b'], u: '#939da3', r: '#4a5258', e: '#3f474d', ins: 'us', txt: 'AF 26', wear: 0.2, gloss: 0.3 }
  ];
  K.INSIGNIA = [['tr', 'Türkiye'], ['az', 'Azerbaycan'], ['pk', 'Pakistan'], ['id', 'Endonezya'], ['sa', 'Suudi Arabistan'], ['ae', 'BAE'], ['eg', 'Mısır'], ['ua', 'Ukrayna'], ['my', 'Malezya'], ['es', 'İspanya'], ['pl', 'Polonya'], ['kr', 'Güney Kore'], ['jp', 'Japonya'], ['se', 'İsveç'], ['gb', 'İngiltere'], ['fr', 'Fransa'], ['us', 'ABD'], ['', 'Amblemsiz']];

  // ---------- Amblem çizimleri (yarıçapı 1 olan birim alanda) ----------
  const disc = (g, r, c, x, y) => { g.fillStyle = c; g.beginPath(); g.arc(x || 0, y || 0, r, 0, 7); g.fill(); };
  const star = (g, n, R, r, c, x, y, a) => {
    g.fillStyle = c; g.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const q = (a || 0) - Math.PI / 2 + i * Math.PI / n, d = i % 2 ? r : R;
      g.lineTo((x || 0) + Math.cos(q) * d, (y || 0) + Math.sin(q) * d);
    }
    g.fill();
  };
  const crescent = (g, x, y, r, c, hole, off) => { disc(g, r, c, x, y); disc(g, r * 0.8, hole, x + r * (off || 0.25), y); };
  const RED = '#d0101e', WHT = '#f4f2ec';
  const ROUND = {
    tr: (g, k) => { disc(g, 1, k(RED)); disc(g, 0.7, k(WHT)); disc(g, 0.4, k(RED)); },
    az: (g, k) => { disc(g, 1, k('#1c8fc4')); disc(g, 0.78, k('#d81f3a')); disc(g, 0.55, k('#3f9c35')); crescent(g, -0.08, 0, 0.32, k(WHT), k('#3f9c35')); star(g, 8, 0.15, 0.08, k(WHT), 0.2, 0); },
    pk: (g, k) => { disc(g, 1, k('#0d4d2b')); disc(g, 0.52, k(WHT)); },
    id: (g, k) => { g.fillStyle = k(RED); g.fillRect(-1, -0.66, 2, 0.66); g.fillStyle = k(WHT); g.fillRect(-1, 0, 2, 0.66); },
    sa: (g, k) => { disc(g, 1, k('#0b6b3a')); disc(g, 0.72, k(WHT)); disc(g, 0.46, k('#0b6b3a')); },
    ae: (g, k) => { FLAG.ae(g, k, 2, 1.2); },
    eg: (g, k) => { disc(g, 1, k('#c8102e')); disc(g, 0.68, k(WHT)); disc(g, 0.36, k('#15171a')); },
    ua: (g, k) => { disc(g, 1, k('#f2cf1d')); disc(g, 0.68, k('#1f62b5')); },
    my: (g, k) => { disc(g, 1, k('#1b2f7a')); star(g, 14, 0.86, 0.42, k('#f1c40f')); },
    es: (g, k) => { disc(g, 1, k('#c60b1e')); disc(g, 0.68, k('#f5c400')); disc(g, 0.36, k('#c60b1e')); },
    pl: (g, k) => { g.fillStyle = k(WHT); g.fillRect(-0.9, -0.9, 1.8, 1.8); g.fillStyle = k('#d4213d'); g.fillRect(-0.78, -0.78, 1.56, 1.56); g.fillStyle = k(WHT); g.fillRect(-0.78, -0.78, 0.78, 0.78); g.fillRect(0, 0, 0.78, 0.78); g.fillStyle = k('#d4213d'); g.fillRect(-0.9, -0.9, 0.9, 0.12); g.fillRect(-0.9, -0.9, 0.12, 0.9); g.fillRect(0, 0.78, 0.9, 0.12); g.fillRect(0.78, 0, 0.12, 0.9); },
    kr: (g, k) => {
      g.fillStyle = k('#14285a'); g.fillRect(-1.75, -0.36, 3.5, 0.72); g.fillStyle = k(WHT); g.fillRect(-1.65, -0.26, 3.3, 0.52); g.fillStyle = k(RED); g.fillRect(-1.65, -0.09, 3.3, 0.18);
      disc(g, 0.86, k('#14285a')); disc(g, 0.76, k('#c9283e')); g.fillStyle = k('#1f4e9c'); g.beginPath(); g.arc(0, 0, 0.76, 0, Math.PI); g.arc(-0.38, 0, 0.38, Math.PI, 0, true); g.fill(); disc(g, 0.38, k('#c9283e'), -0.38, 0); disc(g, 0.38, k('#1f4e9c'), 0.38, 0);
    },
    jp: (g, k, low) => { if (!low) disc(g, 1, k(WHT)); disc(g, 0.86, k('#bc0f2c')); },
    se: (g, k) => {
      disc(g, 1, k('#f2c500')); disc(g, 0.86, k('#15539b')); g.fillStyle = k('#f2c500');
      for (const [x, y] of [[-0.36, -0.28], [0.36, -0.28], [0, 0.34]]) { g.beginPath(); g.moveTo(x - 0.24, y + 0.17); g.lineTo(x - 0.28, y - 0.17); g.lineTo(x - 0.12, y); g.lineTo(x, y - 0.24); g.lineTo(x + 0.12, y); g.lineTo(x + 0.28, y - 0.17); g.lineTo(x + 0.24, y + 0.17); g.fill(); }
    },
    gb: (g, k) => { disc(g, 1, k('#1d2f6f')); disc(g, 0.66, k(WHT)); disc(g, 0.34, k('#c8102e')); },
    fr: (g, k) => { disc(g, 1, k('#d2232e')); disc(g, 0.68, k(WHT)); disc(g, 0.36, k('#1f3a93')); },
    us: (g, k) => { g.fillStyle = k('#14284f'); g.fillRect(-1.85, -0.4, 3.7, 0.8); g.fillStyle = k(WHT); g.fillRect(-1.72, -0.28, 3.44, 0.56); g.fillStyle = k('#b81f35'); g.fillRect(-1.72, -0.1, 3.44, 0.2); disc(g, 1, k('#14284f')); star(g, 5, 0.9, 0.35, k(WHT)); }
  };
  const bars = (g, k, w, h, cols, vert) => cols.forEach((c, i) => { g.fillStyle = k(c); const n = cols.length; vert ? g.fillRect(-w / 2 + i * w / n, -h / 2, w / n + 0.004, h) : g.fillRect(-w / 2, -h / 2 + i * h / n, w, h / n + 0.004); });
  const FLAG = {
    tr: (g, k, w, h) => { bars(g, k, w, h, ['#e30a17']); crescent(g, -w * 0.13, 0, h * 0.25, k('#ffffff'), k('#e30a17'), 0.25); star(g, 5, h * 0.125, h * 0.05, k('#ffffff'), w * 0.09, 0, -Math.PI / 2 + Math.PI); },
    az: (g, k, w, h) => { bars(g, k, w, h, ['#0098c3', '#e00034', '#00ae65']); crescent(g, -w * 0.03, 0, h * 0.14, k('#fff'), k('#e00034')); star(g, 8, h * 0.075, h * 0.04, k('#fff'), w * 0.07, 0); },
    pk: (g, k, w, h) => { bars(g, k, w, h, ['#01411c']); g.fillStyle = k('#fff'); g.fillRect(-w / 2, -h / 2, w / 4, h); crescent(g, w * 0.12, 0, h * 0.27, k('#fff'), k('#01411c'), 0.28); star(g, 5, h * 0.1, h * 0.04, k('#fff'), w * 0.2, -h * 0.1); },
    id: (g, k, w, h) => bars(g, k, w, h, ['#d0101e', '#f7f7f7']),
    ae: (g, k, w, h) => { bars(g, k, w, h, ['#00732f', '#f7f7f7', '#111']); g.fillStyle = k('#d0101e'); g.fillRect(-w / 2, -h / 2, w * 0.26, h); },
    eg: (g, k, w, h) => bars(g, k, w, h, ['#c8102e', '#f7f7f7', '#111']),
    ua: (g, k, w, h) => bars(g, k, w, h, ['#1f62b5', '#f2cf1d']),
    es: (g, k, w, h) => { bars(g, k, w, h, ['#c60b1e', '#f5c400', '#f5c400', '#c60b1e']); },
    pl: (g, k, w, h) => bars(g, k, w, h, ['#f7f7f7', '#d4213d']),
    jp: (g, k, w, h) => { bars(g, k, w, h, ['#f7f7f7']); disc(g, h * 0.3, k('#bc0f2c')); },
    se: (g, k, w, h) => { bars(g, k, w, h, ['#15539b']); g.fillStyle = k('#f2c500'); g.fillRect(-w * 0.2, -h / 2, w * 0.13, h); g.fillRect(-w / 2, -h * 0.1, w, h * 0.2); },
    gb: (g, k, w, h) => bars(g, k, w, h, ['#c8102e', '#f7f7f7', '#1d2f6f'], true),
    fr: (g, k, w, h) => bars(g, k, w, h, ['#1f3a93', '#f7f7f7', '#d2232e'], true)
  };

  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a, b, t) => { a = rgb(a); b = rgb(b); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const lum = h => { const c = rgb(h.length === 4 ? '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h); return (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255; };
  K.mix = mix;

  // ---------- Atlas boyama ----------
  let cv, g, bcv, bg, ppm = 0;
  K.initAtlas = function (p) {
    ppm = p;
    cv = document.createElement('canvas'); cv.width = Math.round(AW * p); cv.height = Math.round(AH * p);
    g = cv.getContext('2d');
    const bp = Math.min(p, 100);
    bcv = document.createElement('canvas'); bcv.width = Math.round(AW * bp); bcv.height = Math.round(AH * bp);
    bg = bcv.getContext('2d'); bg.ppm = bp; g.ppm = p;
    bg.fillStyle = '#fff'; bg.fillRect(0, 0, bcv.width, bcv.height);
    structure(bg, '#000', '#777', 1.5);
    return { color: cv, bump: bcv };
  };

  // Bölge dönüşümü: içerideki çizim (s, yanal) metre koordinatında yapılır
  const REG = {
    top: [c => c.setTransform(c.ppm, 0, 0, -c.ppm, 0, 7 * c.ppm), 0, 0, 20.5, 14],
    bot: [c => c.setTransform(c.ppm, 0, 0, c.ppm, 0, 21 * c.ppm), 0, 14, 20.5, 14],
    sR: [c => c.setTransform(-c.ppm, 0, 0, -c.ppm, AW * c.ppm, 29.7 * c.ppm), 0, 28, 20.5, 3.6],
    sL: [c => c.setTransform(c.ppm, 0, 0, -c.ppm, 0, 33.3 * c.ppm), 0, 31.6, 20.5, 3.6],
    fR: [c => c.setTransform(-c.ppm, 0, 0, -c.ppm, 19 * c.ppm, 38.5 * c.ppm), 0, 35.2, 5.6, 3.4],
    fL: [c => c.setTransform(c.ppm, 0, 0, -c.ppm, -7.4 * c.ppm, 38.5 * c.ppm), 6, 35.2, 5.6, 3.4]
  };
  function region(c, id, fn) {
    const r = REG[id], p = c.ppm;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(r[1] * p, r[2] * p, r[3] * p, r[4] * p); c.clip();
    r[0](c); fn(c, id); c.restore();
  }
  // Aynalanmayan çıkartma (yazı, amblem)
  function decal(c, id, s, l, size, rot, fn) {
    region(c, id, () => {
      const m = c.getTransform(), p = m.transformPoint(new DOMPoint(s, l));
      c.setTransform(c.ppm * size, 0, 0, c.ppm * size, p.x, p.y); c.rotate(rot || 0); fn(c);
    });
  }
  const poly = (c, pts, close) => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); if (close) c.closePath(); };
  const both = (c, pts, fn) => { for (const m of [1, -1]) { poly(c, pts.map(p => [p[0], p[1] * m])); fn(); } };

  // Testere dişli panel kenarı
  function saw(c, s, a, b, n, d) {
    c.beginPath(); c.moveTo(s, a);
    for (let i = 0; i < n; i++) { const w = (b - a) / n; c.lineTo(s + d, a + (i + 0.5) * w); c.lineTo(s, a + (i + 1) * w); }
    c.stroke();
  }

  // Panel çizgileri ve perçinler: hem renk hem kabartma haritasında kullanılır
  function structure(c, ink, soft, w) {
    const L = (pts) => { poly(c, pts); c.stroke(); };
    const main = () => { c.strokeStyle = ink; c.lineWidth = 0.013 * w; c.setLineDash([]); };
    const riv = () => { c.strokeStyle = soft; c.lineWidth = 0.014 * w; c.setLineDash([0.014, 0.06]); };
    region(c, 'top', () => {
      main();
      saw(c, 1.72, -0.7, 0.7, 7, 0.1);
      for (const s of [7.1, 10.0, 12.9]) saw(c, s, -2.3, 2.3, 12, 0.13);
      for (const s of [6.1, 8.5, 11.4, 14.2, 15.4, 16.5]) L([[s, -2.3], [s, 2.3]]);
      for (const x of [0.62, 1.32]) for (const m of [1, -1]) L([[6.1, x * m], [16.6, x * m]]);
      for (const m of [1, -1]) {
        L([[5.6, 1.9 * m], [9.7, 2.2 * m]]); L([[9.7, 2.3 * m], [16, 2.3 * m]]);
        // Kanat: hücum ve firar kenarı parçaları, kirişler
        L([[10.15, 2.32 * m], [13.6, 6.5 * m]]); L([[15.02, 2.8 * m], [14.12, 6.4 * m]]);
        L([[14.35, 4.55 * m], [15.4, 4.6 * m]]); L([[11.9, 2.4 * m], [13.5, 5.2 * m]]);
        L([[13.2, 2.35 * m], [13.9, 5.5 * m]]); L([[11.4, 3.7 * m], [14.5, 3.6 * m]]); L([[12.8, 5.3 * m], [14.2, 5.25 * m]]);
        L([[17.0, 2.9 * m], [19.6, 3.1 * m]]); L([[17.4, 2.2 * m], [18.4, 4.8 * m]]); L([[17.9, 3.9 * m], [19.4, 4.0 * m]]);
        c.strokeRect(6.7, 0.8 * m - 0.22, 0.6, 0.44); c.strokeRect(9.0, 1.7 * m - 0.2, 0.7, 0.4); c.strokeRect(11.9, 0.95 * m - 0.2, 0.55, 0.4); c.strokeRect(12.2, 3.0 * m - 0.17, 0.4, 0.34);
      }
      for (const s of [17.42, 18.12]) L([[s, -0.45], [s, 0.45]]); c.strokeRect(17.55, -0.13, 0.44, 0.26);
      riv();
      for (const s of [17.38, 17.47, 18.07, 18.17, 18.74]) L([[s, -0.4], [s, 0.4]]); for (const m of [1, -1]) L([[17.1, 0.35 * m], [17.45, 0.33 * m], [18.05, 0.18 * m], [18.76, 0.12 * m]]);
      for (const s of [6.18, 7.3, 8.58, 9.3, 10.3, 11.48, 12.2, 13.1, 14.28, 15.48]) L([[s, -2.2], [s, 2.2]]);
      for (const m of [1, -1]) { for (const x of [0.7, 1.4, 1.95]) L([[6.2, x * m], [16.4, x * m]]); L([[10.35, 2.4 * m], [13.7, 6.4 * m]]); L([[14.88, 2.7 * m], [13.98, 6.4 * m]]); L([[12.1, 2.4 * m], [13.65, 5.2 * m]]); L([[11.4, 3.78 * m], [14.5, 3.68 * m]]); L([[12.8, 5.38 * m], [14.2, 5.33 * m]]); L([[17.2, 2.4 * m], [18.2, 4.7 * m]]); }
    });
    region(c, 'bot', () => {
      main();
      saw(c, 1.72, -0.6, 0.6, 6, 0.1);
      for (const s of [5.95, 6.5, 11.7, 13.5]) saw(c, s, -1.8, 1.8, 10, 0.12);
      for (const s of [14.6, 15.7]) L([[s, -1.8], [s, 1.8]]);
      // Silah yuvası kapakları
      for (const m of [1, -1]) {
        c.strokeRect(6.85, m > 0 ? 0.05 : -0.99, 4.4, 0.94); L([[6.85, 0.52 * m], [11.25, 0.52 * m]]);
        L([[12, 1.0 * m], [16.6, 0.95 * m]]); L([[10.15, 2.32 * m], [13.6, 6.5 * m]]); L([[15.02, 2.8 * m], [14.12, 6.4 * m]]);
        L([[14.35, 4.55 * m], [15.4, 4.6 * m]]); L([[13.2, 2.35 * m], [13.9, 5.5 * m]]); L([[11.4, 3.7 * m], [14.5, 3.6 * m]]);
        L([[17.0, 2.9 * m], [19.6, 3.1 * m]]); L([[17.4, 2.2 * m], [18.4, 4.8 * m]]);
        c.strokeRect(13.0, 1.4 * m - 0.2, 0.5, 0.4); c.strokeRect(14.9, 0.4 * m - 0.15, 0.5, 0.3);
      }
      for (const s of [17.42, 18.0]) L([[s, -0.45], [s, 0.45]]);
      riv();
      for (const s of [17.47, 17.95, 18.7]) L([[s, -0.4], [s, 0.4]]);
      for (const s of [6.2, 12.0, 13.8, 14.7, 15.8, 16.3]) L([[s, -1.7], [s, 1.7]]);
      for (const m of [1, -1]) { L([[6, 1.12 * m], [16.5, 1.1 * m]]); L([[10.35, 2.4 * m], [13.7, 6.4 * m]]); L([[14.88, 2.7 * m], [13.98, 6.4 * m]]); }
    });
    for (const id of ['sR', 'sL']) region(c, id, () => {
      main();
      saw(c, 1.72, -0.8, 0.1, 5, 0.09);
      for (const s of [3.1, 4.35]) L([[s, 0.2], [s, -1.2]]);
      for (const s of [6.3, 11.6, 13.4, 15.2, 16.3]) L([[s, 0.1], [s, -1.2]]);
      L([[5.8, -0.18], [17, -0.12]]); c.strokeRect(7.2, -0.93, 3.2, 0.62); c.strokeRect(3.3, -0.72, 0.8, 0.42);
      for (const s of [17.42, 18.12]) L([[s, 0.35], [s, -0.45]]);
      riv();
      for (const s of [17.47, 18.07, 18.17, 18.74]) L([[s, 0.25], [s, -0.4]]); L([[17.2, 0.2], [18.76, 0.09]]); L([[17.2, -0.33], [18.15, -0.25]]);
      for (const s of [2.2, 3.18, 3.75, 4.42, 6.0, 6.38, 11.0, 11.68, 12.5, 13.48, 14.3, 15.28]) L([[s, 0.1], [s, -1.15]]);
      L([[1.9, -0.1], [4.5, 0.0]]); L([[5.85, -0.1], [17, -0.05]]); L([[5.9, -1.02], [16.5, -0.95]]);
    });
    for (const id of ['fR', 'fL']) region(c, id, () => {
      main();
      L([[14.0, 0.61], [16.8, 0.61]]); L([[15.9, 0.64], [16.8, 2.98]]); L([[16.55, 2.78], [17.5, 2.78]]); L([[16.45, 0.64], [17.2, 2.78]]);
      L([[15.0, 0.02], [15.0, 0.6]]); L([[14.95, 1.62], [16.0, 1.62]]);
      riv();
      L([[14.1, 0.68], [15.6, 0.68]]); L([[13.9, 0.54], [16.8, 0.54]]); L([[15.5, 0.68], [16.4, 2.98]]); L([[14.9, 1.55], [16.0, 1.55]]); L([[14.25, 0.68], [15.75, 2.9]]); L([[14.8, 0.68], [15.35, 1.55]]); L([[15.15, 0.68], [15.6, 1.55]]);
      for (const h of [1.05, 1.4, 1.75, 2.1, 2.45]) L([[16.62 + (h - 1.05) * 0.35, h], [15.68 + h * 0.39 + 0.36, h - 0.06]]);
    });
    c.setLineDash([]);
  }

  const tmp = document.createElement('canvas');
  function camo(id, cfg, W) {
    const P = PATTERNS[cfg.pat] || PATTERNS.solid, cols = cfg.c.map(rgb), und = rgb(cfg.u), z = cfg.scale || 1;
    const r = REG[id], q = P === PATTERNS.two || P === PATTERNS.three || P === PATTERNS.solid ? 26 : 40, w = Math.round(r[3] * q), h = Math.round(r[4] * q);
    tmp.width = w; tmp.height = h;
    const c = tmp.getContext('2d'), im = c.createImageData(w, h), d = im.data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const px = (i + 0.5) / q, py = (j + 0.5) / q; let s, l;
      if (id === 'top') { s = px; l = 7 - py; }
      else if (id === 'bot') { s = px; l = py - 7; }
      else if (id === 'sR') { s = AW - px; l = W(s) - (1.7 - py); }
      else if (id === 'sL') { s = px; l = -(W(s) - (1.7 - py)); }
      else if (id === 'fR') { s = 19 - px; l = 9 + 3.3 - py; }
      else { s = px + 13.4; l = -(9 + 3.3 - py); }
      const k = id === 'bot' && !cfg.wrap ? und : cols[P.f(s, l, z) % 4], o = (j * w + i) * 4;
      d[o] = k[0]; d[o + 1] = k[1]; d[o + 2] = k[2]; d[o + 3] = 255;
    }
    c.putImageData(im, 0, 0);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = P !== PATTERNS.digital;
    g.drawImage(tmp, r[1] * ppm, r[2] * ppm, r[3] * ppm, r[4] * ppm); g.restore();
  }

  function radome(cfg) {
    g.fillStyle = cfg.r;
    const zig = (a, b, n) => { g.beginPath(); g.moveTo(-0.1, a); g.lineTo(1.72, a); for (let i = 0; i < n; i++) { const w = (b - a) / n; g.lineTo(1.84, a + (i + 0.5) * w); g.lineTo(1.72, a + (i + 1) * w); } g.lineTo(-0.1, b); g.fill(); };
    region(g, 'top', () => zig(-0.8, 0.8, 8)); region(g, 'bot', () => zig(-0.8, 0.8, 8));
    region(g, 'sR', () => zig(-1, 0.6, 8)); region(g, 'sL', () => zig(-1, 0.6, 8));
  }

  // Boyasız P1: kompozit paneller, astar kenarlar, siyah kuyruk uçları
  function proto(cfg) {
    const [base, comp, prim, blk] = cfg.c;
    g.fillStyle = base; g.fillRect(0, 0, cv.width, cv.height);
    region(g, 'bot', () => { g.fillStyle = cfg.u; g.fillRect(0, -7, 20.5, 14); });
    const wing = [[10.3, 2.35], [13.55, 6.3], [14.1, 6.4], [15.0, 2.8], [15.0, 2.35]];
    for (const id of ['top', 'bot']) region(g, id, () => {
      g.fillStyle = comp; both(g, wing, () => g.fill());
      g.strokeStyle = blk; g.lineWidth = 0.06; both(g, [[10.2, 2.45], [13.45, 6.35]], () => g.stroke());
      g.setLineDash([0.5, 0.1]); both(g, [[15.05, 2.9], [14.13, 6.5]], () => g.stroke()); g.setLineDash([]);
      g.strokeStyle = prim; g.lineWidth = 0.07; both(g, [[9.65, 2.2], [9.95, 2.62]], () => g.stroke());
    });
    region(g, 'top', () => {
      // Panel tonları: birbirine yakın beyazlar
      for (let i = 0; i < 46; i++) { const s = 6 + hash(i, 1, 3) * 10, x = hash(i, 2, 3) * 4 - 2; g.fillStyle = hash(i, 3, 3) > 0.5 ? 'rgba(255,255,255,.22)' : 'rgba(190,186,168,.22)'; g.fillRect(s, x, 0.5 + hash(i, 4, 3) * 1.1, 0.3 + hash(i, 5, 3) * 0.6); }
      g.fillStyle = comp; both(g, [[6.6, 1.25], [6.6, 1.95], [7.3, 1.98], [7.3, 1.25]], () => g.fill()); both(g, [[13.4, 0.9], [13.4, 1.25], [13.75, 1.25], [13.75, 0.9]], () => g.fill());
      g.fillStyle = prim; g.fillRect(14.25, -0.42, 0.75, 0.84); g.fillRect(15.83, -0.47, 1.5, 0.94);
      g.strokeStyle = '#f2f1ea'; g.lineWidth = 0.05; poly(g, [[16.3, -0.36], [15.93, -0.36], [15.93, 0.36], [16.3, 0.36]]); g.stroke();
      both(g, [[16.75, 0.4], [16.6, 0.7], [16.75, 0.95], [16.6, 1.2], [16.75, 1.45], [16.6, 1.75], [17.1, 1.8], [17.1, 0.4]], () => g.fill());
      g.fillStyle = blk; g.beginPath(); g.ellipse(14.6, 0.18, 0.1, 0.08, 0, 0, 7); g.ellipse(14.6, -0.18, 0.1, 0.08, 0, 0, 7); g.fill();
    });
    region(g, 'bot', () => { g.fillStyle = '#8d9196'; g.fillRect(17.0, -0.45, 1.8, 0.9); g.fillStyle = '#7f7c74'; both(g, [[15.75, 0.45], [15.6, 1.1], [15.75, 1.8], [16.62, 1.8], [16.62, 0.45]], () => g.fill()); g.fillStyle = prim; both(g, [[16.6, 0.3], [16.6, 1.74], [17.1, 1.74], [17.1, 0.3]], () => g.fill()); });
    for (const id of ['sR', 'sL']) region(g, id, () => {
      g.fillStyle = mix(base, '#b9b8b0', 0.45); g.fillRect(1.8, -1.3, 15.3, 1.5);
      g.fillStyle = prim; poly(g, [[5.7, 0.2], [5.88, 0.2], [6.24, -1.3], [5.7, -1.3]]); g.fill(); poly(g, [[4.52, 0.3], [4.9, 0.3], [5.62, -1.3], [5.24, -1.3]]); g.fill(); g.fillRect(16.65, -1.2, 0.5, 0.8); g.fillStyle = '#7f7c74'; g.fillRect(15.75, -1.2, 0.9, 0.62);
      g.fillStyle = '#8d9196'; g.fillRect(17.0, -0.6, 1.8, 0.62); g.fillStyle = base; g.fillRect(17.0, 0.02, 1.8, 0.4); // kuyruk uzantısı: beyaz üst, gri alt
      g.strokeStyle = prim; g.lineWidth = 0.05; poly(g, [[5.6, 0.02], [9.6, -0.02]]); g.stroke();
    });
    for (const id of ['fR', 'fL']) region(g, id, () => {
      // Dümen önünde siyah ve sarı şerit, uçta siyah anten kapağı, ön kenarda sarı takoz, dipte koyu parça
      const hl = h => 15.64 + h * 0.39, le = h => 13.6 + h * 0.705, P = (c, p) => { g.fillStyle = c; poly(g, p); g.fill(); };
      const strip = (a, b, c) => P(c, [[hl(0.61) + a, 0.61], [hl(3.05) + a, 3.05], [hl(3.05) + b, 3.05], [hl(0.61) + b, 0.61]]);
      strip(-0.31, -0.19, prim); strip(-0.19, 0, blk);
      P('#4a4d50', [[le(2.48) - 0.2, 2.48], [hl(2.48) - 0.31, 2.48], [hl(3.15) - 0.31, 3.15], [le(3.15) - 0.2, 3.15]]);
      P(prim, [[le(2.36) - 0.2, 2.36], [le(2.36) + 0.4, 2.36], [le(2.48) + 0.4, 2.48], [le(2.48) - 0.2, 2.48]]);
      g.strokeStyle = prim; g.lineWidth = 0.045; poly(g, [[14.25, 0.61], [15.7, 0.61]]); g.stroke(); poly(g, [[le(0.6), 0.6], [le(1.35), 1.35]]); g.stroke();
      P('#5c5a50', [[le(0.2) - 0.1, 0.2], [le(0.2) + 0.24, 0.2], [le(0.56) + 0.14, 0.56], [le(0.56) - 0.1, 0.56]]);
      P('#8f9285', [[15.32, 1.72], [15.39, 1.7], [15.62, 2.28], [15.55, 2.3]]);
    });
  }

  function sensors(cfg) {
    const D = '#1b1e24';
    region(g, 'top', () => {
      g.fillStyle = D;
      both(g, [[5.9, 1.38], [5.9, 1.65], [6.18, 1.68], [6.18, 1.4]], () => g.fill());
      both(g, [[5.88, 0.99], [5.88, 1.13], [6.2, 1.16], [6.2, 1.02]], () => g.fill());
      for (const m of [1, -1]) for (const x of [0.42, 0.82]) { g.beginPath(); g.arc(6.47, x * m, 0.075, 0, 7); g.fill(); }
      g.beginPath(); g.arc(6.95, 0, 0.13, 0, 7); g.fill(); g.beginPath(); g.arc(11.1, -0.3, 0.12, 0, 7); g.fill();
      g.strokeStyle = 'rgba(20,22,26,.55)'; g.lineWidth = 0.03; g.strokeRect(9.2, -0.28, 1.3, 0.56);
    });
    for (const id of ['sR', 'sL']) region(g, id, () => {
      g.fillStyle = D; g.fillRect(1.98, -0.23, 0.13, 0.08); g.fillRect(1.98, -0.48, 0.13, 0.08); g.fillRect(6.5, -0.66, 0.34, 0.13);
      g.strokeStyle = 'rgba(20,22,26,.5)'; g.lineWidth = 0.02; g.strokeRect(6.44, -0.71, 0.46, 0.23);
    });
  }

  function markings(cfg) {
    const under = cfg.low, k = under ? c => mix(cfg.c[0], lum(c) > 0.5 ? '#c4ccd0' : '#262b2f', 0.36) : c => c;
    const ro = ROUND[cfg.ins];
    if (ro && cfg.pat !== 'proto') { // bare: kanatta amblem yok, gövdedeki kalır
      const dr = c => ro(c, k, under);
      if (!cfg.bare) for (const x of [4.75, -4.75]) { decal(g, 'top', 13.1, x, 0.46, 0, dr); decal(g, 'bot', 13.1, x, 0.46, 0, dr); }
      for (const id of ['sR', 'sL']) decal(g, id, 14.0, -0.5, 0.33, 0, dr);
    }
    const fl = FLAG[cfg.ins];
    for (const id of ['fR', 'fL']) {
      const pr = cfg.pat === 'proto', fs = pr ? 15.88 : 15.55, fh = pr ? 2.16 : 1.95, dark = lum(cfg.c[0]) > 0.35 ? '#1d2024' : '#d8dde0';
      if (fl) decal(g, id, fs, fh, 1, 0, c => fl(c, k, pr ? 0.44 : 0.62, pr ? 0.29 : 0.41));
      else if (ro) decal(g, id, fs, fh, 0.24, 0, c => ro(c, k, under));
      if (pr) decal(g, id, 15.79, 1.88, 1, 0, c => { // üretici yazısı ve kanat işareti
        c.fillStyle = '#1d2024'; c.font = '700 0.07px "Barlow Semi Condensed", sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillText('TÜRK HAVACILIK', 0.1, -0.03, 0.36); c.font = '500 0.055px "Barlow Semi Condensed", sans-serif'; c.fillText('UZAY SANAYİİ', 0.1, 0.045, 0.3);
        poly(c, [[0.12, -0.05], [0.26, -0.1], [0.2, 0.07], [0.18, -0.03]], true); c.fill();
      });
      const t = (cfg.txt || '').slice(0, 10);
      decal(g, id, pr ? 15.3 : 15.1, pr ? 1.07 : 0.92, 1, 0, c => { c.fillStyle = under ? k(dark) : dark; c.font = pr ? '500 0.22px "Barlow Semi Condensed", Arial, sans-serif' : '600 0.28px "Barlow Semi Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 0, 0, 1.05); });
    }
    if (cfg.side) for (const id of ['sR', 'sL']) decal(g, id, 8.8, -0.2, 1, 0, c => { c.fillStyle = '#23282c'; c.font = '600 0.17px "Barlow Semi Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(cfg.side, 0, 0); });
    for (const id of ['sR', 'sL']) { // küçük kurtarma işaretleri
      decal(g, id, 3.3, 0.06, 0.09, 0, c => { c.fillStyle = under ? k(RED) : RED; poly(c, [[-1, -0.7], [1, -0.7], [0, 0.9]], true); c.fill(); });
    }
  }

  function weather(cfg) {
    const a = cfg.wear || 0; if (!a) return;
    g.save(); g.setTransform(ppm, 0, 0, ppm, 0, 0); g.globalCompositeOperation = 'multiply';
    for (let i = 0; i < 520 * a + 60; i++) {
      const s = hash(i, 1, 21) * 20, y = hash(i, 2, 21) * 35, w = 0.4 + hash(i, 3, 21) * 1.8, right = y > 28 && y < 31.6;
      const gr = g.createLinearGradient(right ? s + w : s, 0, right ? s : s + w, 0), o = a * 0.2 * hash(i, 4, 21);
      gr.addColorStop(0, `rgba(70,62,50,${o})`); gr.addColorStop(1, 'rgba(70,62,50,0)');
      g.fillStyle = gr; g.fillRect(s, y, w, 0.015 + hash(i, 5, 21) * 0.05);
    }
    for (let i = 0; i < 150; i++) {
      const x = hash(i, 6, 21) * 20, y = hash(i, 7, 21) * 35, r = 0.4 + hash(i, 8, 21) * 1.3, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(96,92,84,${a * 0.13})`); gr.addColorStop(1, 'rgba(96,92,84,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Lüle çevresinde is
    for (const y of [7, 21]) { const gr = g.createLinearGradient(15.2, 0, 17.1, 0); gr.addColorStop(0, 'rgba(60,54,46,0)'); gr.addColorStop(1, `rgba(60,54,46,${a * 0.5})`); g.fillStyle = gr; g.fillRect(15.2, y - 1.8, 1.9, 3.6); }
    g.restore();
  }

  K.paint = function (cfg, W) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (cfg.pat === 'proto') proto(cfg);
    else for (const id in REG) camo(id, cfg, W);
    radome(cfg);
    if (cfg.pat !== 'proto') for (const id of ['top', 'bot']) region(g, id, () => { // kenar kaplamaları
      g.fillStyle = cfg.e; g.globalAlpha = 0.5;
      both(g, [[9.5, 2.3], [13.2, 6.72], [13.42, 6.72], [9.9, 2.3]], () => g.fill()); g.globalAlpha = 1;
    });
    // Kuyruk uzantısının beşgen ucu
    for (const [id, a, h] of [['top', -0.3, 0.6], ['bot', -0.3, 0.6], ['sR', -0.1, 0.4], ['sL', -0.1, 0.4]]) region(g, id, () => { g.fillStyle = cfg.pat === 'proto' ? '#6b7078' : cfg.r; g.fillRect(18.8, a, 0.3, h); });
    structure(g, 'rgba(24,26,30,.5)', 'rgba(24,26,30,.28)', 1);
    sensors(cfg); weather(cfg); markings(cfg);
    g.setTransform(ppm, 0, 0, ppm, 0, 0);
    g.fillStyle = cfg.e; g.fillRect(12, 35.4, 2, 2); g.fillStyle = cfg.pat === 'proto' ? '#b9b8b1' : cfg.u; g.fillRect(15, 35.4, 2, 2); g.fillStyle = '#24272b'; g.fillRect(17.7, 35.4, 2, 2);
  };
})();
