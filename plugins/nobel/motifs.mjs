// nobel: our own pixel pictures of what a prize was given for - about thirty
// motifs (a black hole, an atom, DNA, a virus, a dove ...), picked by words in
// the committee's motivation, with a default for each category. Each motif
// is drawn on a 72 x 72 grid; 1 = lit (white on the black panel).

export const G = 72;

function make() {
  const px = new Uint8Array(G * G);
  const set = (x, y, v = 1) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < G && y < G) px[y * G + x] = v; };
  const get = (x, y) => (x >= 0 && y >= 0 && x < G && y < G ? px[y * G + x] : 0);
  const dith = (q, x, y) => q >= 1 || (q > 0 && [[0.1, 0.6], [0.85, 0.35]][y & 1][x & 1] < q);
  const disc = (cx, cy, r, q = 1) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.5) set(cx + x, cy + y, dith(q, cx + x, cy + y) ? 1 : 0); };
  const ring = (cx, cy, r, w = 1) => { for (let y = -r - w; y <= r + w; y++) for (let x = -r - w; x <= r + w; x++) { const d = Math.hypot(x, y); if (d >= r - w / 2 && d <= r + w / 2) set(cx + x, cy + y); } };
  const ell = (cx, cy, rx, ry, rot = 0, w = 1) => {
    for (let k = 0; k < 720; k++) { const t = (k * Math.PI) / 360, x = Math.cos(t) * rx, y = Math.sin(t) * ry; for (let d = 0; d < w; d++) set(cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot) + d); }
  };
  const line = (x0, y0, x1, y1, w = 1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let k = 0; k <= n; k++) { const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n; for (let dy = 0; dy < w; dy++) for (let dx = 0; dx < w; dx++) set(x + dx - (w >> 1), y + dy - (w >> 1)); }
  };
  const rect = (x0, y0, x1, y1, q = 1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, dith(q, x, y) ? 1 : 0); };
  const box = (x0, y0, x1, y1) => { line(x0, y0, x1, y0); line(x0, y1, x1, y1); line(x0, y0, x0, y1); line(x1, y0, x1, y1); };
  let seed = 99;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const stars = (n) => { for (let i = 0; i < n; i++) set(rnd() * G, rnd() * G); };
  return { px, set, get, disc, ring, ell, line, rect, box, rnd, stars, dith };
}

const M = {
  blackhole(d) {
    d.stars(60);
    for (let r = 30; r >= 10; r--) d.ell(36, 36, r, r * 0.32, -0.25, 1); // the glowing disc
    for (let y = -30; y <= 30; y++) for (let x = -34; x <= 34; x++) { const q = 1 - Math.hypot(x, y * 3.1) / 34; if (q > 0 && !d.dith(q * 1.4, 36 + x, 36 + y)) d.set(36 + x, 36 + y, 0); }
    d.disc(36, 36, 11, 0); d.ring(36, 36, 12); d.ell(36, 30, 16, 6, 0, 1); // lensed light over the top
  },
  cosmos(d) {
    d.stars(90);
    for (let k = 0; k < 900; k++) { const a = k * 0.045, r = 2 + a * 2.2; for (const s of [0, Math.PI]) d.set(36 + Math.cos(a + s) * r, 36 + Math.sin(a + s) * r * 0.6); }
    d.disc(36, 36, 4);
  },
  atom(d) {
    for (const rot of [0, Math.PI / 3, -Math.PI / 3]) d.ell(36, 36, 30, 10, rot, 2);
    d.disc(36, 36, 7, 1); for (const [x, y] of [[33, 34], [38, 36], [35, 39], [39, 33]]) d.disc(x, y, 2, 0.5);
    for (const [x, y] of [[66, 36], [21, 62], [21, 10]]) d.disc(x, y, 3);
  },
  electron(d) {
    for (let k = 0; k < 6; k++) d.ring(36, 36, 6 + k * 5, 1);
    d.disc(36, 36, 4);
    d.disc(36 + 26 * Math.cos(0.8), 36 + 26 * Math.sin(0.8), 3); d.disc(36 - 16, 36 - 2, 3);
    for (let k = 0; k < 30; k++) d.set(10 + k * 2, 66 - Math.round(4 * Math.sin(k * 0.8))); // a wave below
  },
  light(d) {
    // a prism splitting a beam
    d.line(4, 40, 28, 40, 2);
    const tri = [[36, 14], [18, 56], [54, 56]];
    for (let i = 0; i < 3; i++) d.line(...tri[i], ...tri[(i + 1) % 3], 2);
    for (let y = 20; y < 56; y++) for (let x = 20; x < 54; x++) if ((x + y) % 4 === 0) { const a = (y - 14) / 42; if (x > 36 - 18 * a && x < 36 + 18 * a) d.set(x, y); }
    for (let k = 0; k < 6; k++) d.line(46, 38 + k, 70, 20 + k * 7, 1);
  },
  laser(d) {
    d.rect(4, 30, 30, 44, 0.5); d.box(4, 30, 30, 44); d.rect(30, 34, 34, 40);
    d.line(34, 37, 70, 37, 2);
    for (let k = 0; k < 8; k++) { d.set(40 + k * 4, 33); d.set(42 + k * 4, 41); }
    d.disc(66, 37, 4, 0.5); d.ring(66, 37, 7);
  },
  crystal(d) {
    // a lattice of atoms in perspective
    for (let z = 0; z < 3; z++) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const px = 12 + x * 14 + z * 6, py = 14 + y * 14 - z * 6;
      if (x < 3) d.line(px, py, px + 14, py); if (y < 3) d.line(px, py, px, py + 14); if (z < 2) d.line(px, py, px + 6, py - 6);
      d.disc(px, py, z === 0 ? 3 : 2, z === 0 ? 1 : 0.6);
    }
  },
  xray(d) {
    // a hand in x-ray: bones in a glowing outline
    for (let y = 30; y < 70; y++) for (let x = 18; x < 54; x++) if (Math.hypot((x - 36) / 18, (y - 52) / 18) < 1 && (x + y) % 3 === 0) d.set(x, y);
    for (const [x, top] of [[22, 22], [29, 12], [36, 8], [43, 12], [50, 30]]) { d.line(x, top, x, top + 14, 2); d.disc(x, top + 15, 2); d.line(x, top + 17, 36 + (x - 36) * 0.5, 54, 2); }
    d.line(32, 56, 32, 70, 3); d.line(40, 56, 40, 70, 3);
  },
  circuit(d) {
    d.rect(22, 22, 50, 50, 0.25); d.box(22, 22, 50, 50); d.box(26, 26, 46, 46);
    for (let k = 0; k < 6; k++) { const o = 25 + k * 5; d.line(o, 10, o, 22); d.line(o, 50, o, 62); d.line(10, o, 22, o); d.line(50, o, 62, o); d.disc(o, 9, 1); d.disc(o, 63, 1); d.disc(9, o, 1); d.disc(63, o, 1); }
    d.line(30, 36, 42, 36, 2); d.line(36, 30, 36, 42, 2);
  },
  particles(d) {
    // tracks spiralling out of a collision, as in a bubble chamber
    d.disc(36, 40, 3);
    for (let i = 0; i < 9; i++) { const a0 = (i * Math.PI * 2) / 9, dir = i % 2 ? 1 : -1; for (let k = 0; k < 160; k++) { const r = k * 0.22, a = a0 + dir * k * 0.012 * (i % 3 + 1); d.set(36 + Math.cos(a) * r, 40 + Math.sin(a) * r); } }
    for (let k = 0; k < 60; k++) { const a = k * 0.25; d.set(60 + Math.cos(a) * a * 0.6, 14 + Math.sin(a) * a * 0.6); }
  },
  magnet(d) {
    for (let y = 18; y < 64; y++) for (let x = 0; x < 2; x++) { d.line(18 + x * 28, y, 26 + x * 28, y); }
    for (let x = 18; x <= 54; x++) for (let r = 0; r < 8; r++) { const a = ((x - 18) / 36) * Math.PI; d.set(36 - Math.cos(a) * (18 - r), 18 - Math.sin(a) * (14 - r * 0.6)); }
    d.rect(18, 54, 26, 64, 0.5); d.rect(46, 54, 54, 64, 0.5);
    for (let k = 1; k <= 3; k++) d.ell(36, 62, 10 + k * 7, 5 + k * 3, 0, 1);
  },
  dna(d) {
    for (let y = 2; y < 70; y++) {
      const a = y * 0.18, x1 = 36 + Math.sin(a) * 18, x2 = 36 - Math.sin(a) * 18;
      d.disc(x1, y, 1, 1); d.set(x2, y); d.set(x2 + 1, y);
      if (y % 5 === 0) for (let x = Math.min(x1, x2) + 2; x < Math.max(x1, x2) - 1; x++) if (x % 2 === 0) d.set(x, y);
    }
  },
  scissors(d) {
    // gene scissors: a pair of scissors cutting a strand of DNA
    for (let x = 0; x < 72; x++) { const a = x * 0.25; d.set(x, 20 + Math.sin(a) * 5); d.set(x, 20 - Math.sin(a) * 5); if (x % 4 === 0) d.line(x, 20 - Math.abs(Math.sin(a) * 4), x, 20 + Math.abs(Math.sin(a) * 4)); }
    for (let y = 14; y < 27; y++) d.set(36, y, 0);
    d.line(36, 28, 20, 62, 3); d.line(36, 28, 52, 62, 3);
    d.ring(18, 64, 6, 2); d.ring(54, 64, 6, 2); d.disc(36, 30, 2, 0);
  },
  virus(d) {
    d.disc(36, 36, 18, 0.5); d.ring(36, 36, 18, 2);
    for (let k = 0; k < 14; k++) { const a = (k * Math.PI * 2) / 14; d.line(36 + Math.cos(a) * 19, 36 + Math.sin(a) * 19, 36 + Math.cos(a) * 28, 36 + Math.sin(a) * 28, 2); d.disc(36 + Math.cos(a) * 30, 36 + Math.sin(a) * 30, 3); }
    for (const [x, y] of [[30, 30], [42, 34], [34, 44], [40, 42]]) d.disc(x, y, 2, 0);
  },
  cell(d) {
    d.ell(36, 36, 32, 26, 0, 2);
    for (let y = -24; y <= 24; y++) for (let x = -30; x <= 30; x++) if ((x * x) / 900 + (y * y) / 576 < 1 && (x + y) % 5 === 0 && (x * 3 + y) % 2 === 0) d.set(36 + x, 36 + y);
    d.disc(40, 34, 10, 0); d.ring(40, 34, 10, 1); d.disc(42, 32, 3); // the nucleus
    for (const [x, y, r] of [[20, 26, 4], [18, 46, 3], [56, 50, 4], [28, 54, 3]]) d.ell(x, y, r * 2, r, 0.4, 1);
  },
  microscope(d) {
    d.rect(14, 62, 58, 68); d.line(24, 62, 24, 40, 4); d.line(24, 40, 36, 28, 4);
    d.line(34, 34, 48, 6, 5); d.rect(30, 42, 52, 44); d.line(36, 34, 40, 42, 3);
    d.disc(44, 50, 3, 0.5); d.line(40, 52, 50, 52, 1);
  },
  heart(d) {
    const rows = new Map();
    for (let k = 0; k < 2000; k++) { const t = (k / 2000) * Math.PI * 2; const x = 16 * Math.sin(t) ** 3, y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)); const X = Math.round(36 + x * 1.7), Y = Math.round(30 + y * 1.7); const r = rows.get(Y) ?? [99, -1]; rows.set(Y, [Math.min(r[0], X), Math.max(r[1], X)]); d.set(X, Y); d.set(X, Y + 1); }
    for (const [y, [a, b]] of rows) for (let x = a + 2; x < b - 1; x++) if ((x + y) % 2 === 0 && x < 36 + (b - a) / 6) d.set(x, y);
    for (let x = 0; x < 72; x++) { const y = x > 26 && x < 31 ? 66 - (x - 26) * 4 : x >= 31 && x < 36 ? 50 + (x - 31) * 4 : 66; d.set(x, y); d.set(x, y + 1); }
  },

  brain(d) {
    d.ell(36, 32, 30, 22, 0, 2);
    for (let k = 0; k < 9; k++) { const a = -Math.PI + (k * Math.PI) / 8; for (let t = 0; t < 14; t++) d.set(36 + Math.cos(a) * (8 + t) + Math.sin(t * 0.8) * 2, 32 + Math.sin(a) * (6 + t * 0.8)); }
    d.line(36, 12, 36, 52, 1); d.line(36, 54, 40, 68, 3);
    for (const [x, y] of [[16, 20], [56, 22], [20, 44], [54, 44]]) d.disc(x, y, 2);
  },
  molecule(d) {
    const ns = [[36, 36, 7], [16, 20, 5], [58, 18, 5], [14, 54, 5], [56, 56, 6], [36, 8, 4], [36, 66, 4]];
    for (const [x, y] of ns.slice(1)) d.line(36, 36, x, y, 3);
    d.line(16, 20, 36, 8, 2); d.line(56, 56, 36, 66, 2);
    ns.forEach(([x, y, r], i) => { d.disc(x, y, r, i % 2 ? 0.5 : 1); d.ring(x, y, r); });
  },
  protein(d) {
    // a ribbon: coiled helices joined by loops, as protein structures are drawn
    const path = [[8, 60], [20, 40], [14, 18], [36, 10], [52, 22], [44, 40], [60, 52], [64, 66]];
    for (let i = 0; i < path.length - 1; i++) {
      const [x0, y0] = path[i], [x1, y1] = path[i + 1], len = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
      for (let k = 0; k <= len * 3; k++) {
        const t = k / (len * 3), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
        if (i % 2 === 0) { const w = Math.sin(t * len * 0.9) * 5; d.disc(x + nx * w, y + ny * w, 1); }
        else d.set(x, y);
      }
    }
    d.disc(8, 60, 2); d.disc(64, 66, 2);
  },

  battery(d) {
    d.rect(14, 18, 54, 62, 0.25); d.box(14, 18, 54, 62); d.rect(28, 12, 40, 18);
    for (let k = 0; k < 4; k++) d.rect(20, 52 - k * 9, 48, 57 - k * 9);
    d.line(58, 26, 64, 34, 2); d.line(64, 34, 58, 38, 2); d.line(58, 38, 66, 48, 2); // a spark
  },
  book(d) {
    // an open book and a quill
    for (let x = 0; x < 30; x++) { const sag = Math.round(Math.sin((x / 30) * Math.PI) * 3); d.line(6 + x, 30 + sag, 6 + x, 64 + sag / 2); d.line(66 - x, 30 + sag, 66 - x, 64 + sag / 2); }
    for (let y = 34; y < 60; y += 4) { for (let x = 10; x < 32; x += 1) d.set(x, y + Math.round(Math.sin(((x - 6) / 30) * Math.PI) * 3), 0); for (let x = 40; x < 62; x += 1) d.set(x, y + Math.round(Math.sin(((66 - x) / 30) * Math.PI) * 3), 0); }
    d.line(36, 30, 36, 66, 1);
    d.line(44, 26, 64, 2, 2); for (let k = 0; k < 14; k++) d.line(48 + k, 22 - k * 1.2, 54 + k, 18 - k * 1.2, 1);
  },
  masks(d) {
    for (const [cx, sad] of [[24, false], [48, true]]) {
      d.disc(cx, 34, 15, 1); d.disc(cx - 6, 30, 3, 0); d.disc(cx + 6, 30, 3, 0);
      for (let x = -7; x <= 7; x++) d.set(cx + x, 42 + (sad ? -1 : 1) * Math.round(4 - (x * x) / 12), 0);
    }
    d.line(10, 56, 62, 56, 1); d.line(24, 50, 24, 68, 1);
  },
  lyre(d) {
    for (let y = 10; y < 60; y++) { const s = Math.sin(((y - 10) / 50) * Math.PI); d.set(20 - s * 8, y); d.set(21 - s * 8, y); d.set(52 + s * 8, y); d.set(51 + s * 8, y); }
    d.line(18, 14, 54, 14, 3); d.rect(20, 58, 52, 64);
    for (let x = 26; x <= 46; x += 5) d.line(x, 16, x, 58, 1);
  },
  dove(d) {
    // body
    for (let y = -10; y <= 10; y++) for (let x = -22; x <= 18; x++) if ((x * x) / 484 + (y * y) / 100 < 1) d.set(34 + x, 44 + y);
    d.disc(54, 36, 6); d.set(56, 34, 0); d.line(60, 37, 68, 39, 2); // head, eye, beak
    for (let k = 0; k < 5; k++) d.line(12, 44 + k, 0, 38 + k * 4, 1); // tail
    // the raised wing: feathers fanning up and back
    for (let k = 0; k < 7; k++) { const tx = 14 + k * 5, ty = 2 + k * 2; d.line(28 + k * 2, 40, tx, ty, 2); }
    for (let x = 14; x < 46; x++) d.set(x, 2 + (x - 14) * 0.45);
    // an olive twig in the beak
    d.line(66, 40, 58, 56, 1); for (const [x, y] of [[63, 46], [61, 51], [59, 55]]) { d.ell(x + 3, y, 3, 1.5, 0.5, 1); }
  },

  handshake(d) {
    d.rect(2, 30, 22, 44, 0.5); d.rect(50, 30, 70, 44, 0.5);
    for (let k = 0; k < 4; k++) { d.disc(26 + k * 6, 36 + (k % 2), 4); d.ring(26 + k * 6, 36 + (k % 2), 4); }
    d.line(22, 30, 46, 30, 2); d.line(26, 44, 50, 44, 2);
    d.line(36, 14, 36, 22, 1); d.line(28, 18, 31, 22, 1); d.line(44, 18, 41, 22, 1);
  },
  wheat(d) {
    for (const [x0, lean] of [[24, -0.25], [36, 0], [48, 0.25]]) {
      d.line(x0, 70, x0 + lean * 40, 30, 1);
      for (let k = 0; k < 7; k++) { const x = x0 + lean * (40 - k * 4), y = 30 - k * 4; d.ell(x - 3, y, 3, 1.5, 0.6, 1); d.ell(x + 3, y, 3, 1.5, -0.6, 1); }
    }
    d.rect(14, 60, 58, 70, 0.5);
  },
  rifle(d) {
    // a broken rifle: disarmament
    d.line(4, 50, 30, 36, 3); d.line(42, 30, 68, 16, 3); d.rect(2, 50, 12, 58, 0.5);
    for (let k = 0; k < 6; k++) { d.set(33 + k, 34 - k % 2); d.set(36 + k, 32 + k % 2); }
    d.ring(36, 60, 7, 1); d.line(31, 55, 41, 65, 1);
  },
  torch(d) {
    d.line(36, 36, 36, 70, 5); d.rect(26, 30, 46, 36); d.rect(30, 26, 42, 30, 0.5);
    for (let y = 2; y < 26; y++) { const t = (y - 2) / 24, w = Math.sin(t * Math.PI * 0.95) * 10 * (0.4 + t * 0.6); const sway = Math.sin(y * 0.35) * 2 * (1 - t); for (let x = -w; x <= w; x++) { const inner = Math.abs(x) < w * 0.45; if (!inner || (x + y) % 2 === 0) d.set(36 + x + sway, y); } }
  },

  redcross(d) {
    d.ring(36, 36, 28, 2);
    d.rect(28, 14, 44, 58); d.rect(14, 28, 58, 44);
  },
  tents(d) {
    for (const [x, s] of [[18, 14], [44, 18]]) { for (let y = 0; y < s * 1.6; y++) { d.set(x - y * 0.6, 40 + y); d.set(x + y * 0.6, 40 + y); } d.line(x - s, 40 + s * 1.6, x + s, 40 + s * 1.6, 1); d.line(x, 40, x, 40 + s * 1.6, 1); }
    d.stars(12); d.disc(60, 12, 4);
  },
  chart(d) {
    d.line(8, 64, 66, 64, 2); d.line(8, 6, 8, 64, 2);
    const ys = [52, 44, 48, 34, 38, 22, 26, 12];
    for (let i = 0; i < ys.length; i++) { const x = 12 + i * 7; d.rect(x, ys[i] + 6, x + 4, 62, 0.5); if (i) d.line(x - 5, ys[i - 1], x + 2, ys[i], 2); }
  },
  gavel(d) {
    d.line(12, 60, 46, 26, 3); d.rect(36, 10, 60, 26); d.rect(40, 8, 56, 28, 0.5); d.box(36, 10, 60, 26);
    d.rect(8, 62, 40, 68, 0.5); d.box(8, 62, 40, 68);
  },
  bank(d) {
    for (let y = 0; y < 14; y++) d.line(36 - y * 2.2, 6 + y, 36 + y * 2.2, 6 + y, 1);
    for (let x = 12; x <= 60; x += 8) d.rect(x, 24, x + 3, 56, 0.6);
    d.rect(6, 20, 66, 23); d.rect(4, 58, 68, 64);
    d.disc(36, 13, 3, 0);
  },
  chess(d) {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) d.rect(4 + x * 8, 44 + y * 7, 11 + x * 8, 50 + y * 7, 0.5);
    // a pawn and a king
    d.disc(24, 22, 5); d.rect(21, 27, 27, 36); d.rect(17, 36, 31, 40);
    d.line(48, 4, 48, 12, 2); d.line(44, 8, 52, 8, 2); d.disc(48, 18, 6); d.rect(43, 24, 53, 36); d.rect(39, 36, 57, 40);
  },
  factory(d) {
    d.rect(4, 40, 68, 66, 0.5); d.box(4, 40, 68, 66);
    for (let k = 0; k < 3; k++) { for (let y = 0; y < 10; y++) d.line(4 + k * 21, 40 - y, 4 + k * 21 + y * 2, 40 - y + y, 1); }
    d.rect(52, 10, 60, 40); for (let k = 0; k < 4; k++) d.disc(58 + k * 3, 6 - k, 3, 0.5);
    for (let x = 10; x < 64; x += 10) d.rect(x, 50, x + 5, 56, 0);
  },
};

// which motif: words in the motivation first, then the category's default
const RULES = [
  [/svart[a]? hål|black hole/i, "blackhole"],
  [/galax|galaxy|kosmisk|cosmic|universum|universe|stjärn|stellar|star|planet|astro|bakgrundsstrålning|gravitationsvåg/i, "cosmos"],
  [/genomredig|genetisk sax|crispr|genome editing/i, "scissors"],
  [/röntgen|x-ray|rontgen|strålar,? som/i, "xray"],
  [/kristall|crystal/i, "crystal"],
  [/laser|maser/i, "laser"],
  [/ljus|light|optisk|optic|spektr|spectr|foto|photo/i, "light"],
  [/transistor|halvledar|semiconductor|integrerad|integrated|radio|telegraf|wireless|elektronik|electronic|dator|computer|informations/i, "circuit"],
  [/partikel|particle|kvark|quark|neutrino|meson|boson|bubbelkammare|bubble chamber|lepton/i, "particles"],
  [/magnet|supraled|supercond/i, "magnet"],
  [/elektron|electron|kvant|quantum|spin/i, "electron"],
  [/atom|kärn|nuclear|nucle|radioaktiv|radioactiv|isotop|fission|grundämne|element/i, "atom"],
  [/litiumjon|lithium|batteri|battery|elektrokem/i, "battery"],
  [/\bdna\b|\bgen\b|\bgener|genetisk|genomet|\bgene|genome|arvsmassa|ärftlig|heredit|\brna\b|kromosom|chromosom/i, "dna"],
  [/virus|hepatit|hiv|bakteri|bacteri|infektion|infection|tuberkulos|tubercul|malaria|parasit|vaccin|immun/i, "virus"],
  [/hjärna|hjärn|brain|nerv|nerve|neuro|syn[ e]|vision|sinne/i, "brain"],
  [/hjärt|heart|blod|blood|kärl|insulin|diabet|hormon|vitamin/i, "heart"],
  [/protein|enzym|enzyme|antikropp|antibod|aminosyr/i, "protein"],
  [/cell|mikroskop|microscop/i, "cell"],
  [/molekyl|molecul|polymer|syntes|synthes|katalys|catal|reaktion|reaction|bindning|kemisk|chemical|organisk/i, "molecule"],
  [/drama|teater|theat|scen/i, "masks"],
  [/poe|dikt|lyrik|lyric|vers/i, "lyre"],
  [/hunger|livsmedel|food|mat[ ,.]/i, "wheat"],
  [/flykting|refugee/i, "tents"],
  [/nedrustning|disarm|kärnvapen|nuclear weapons|vapen|weapon|landmin/i, "rifle"],
  [/röda korset|red cross|sjukvård|läkare|medicinsk hjälp|humanitär/i, "redcross"],
  [/rättighet|rights|demokrati|democra|frihet|freedom|yttrandefrihet|rättvis|justice/i, "torch"],
  [/förhandl|negotiat|avtal|treaty|fredsprocess|försoning|reconcil|samarbete|cooperation/i, "handshake"],
  [/auktion|auction/i, "gavel"],
  [/spelteori|game theory|spel/i, "chess"],
  [/arbetsmarknad|labour|labor|arbete|lön|wage/i, "factory"],
  [/bank|kredit|credit|finans|financ|penning|monetär|monetary|fattigdom|poverty/i, "bank"],
];
const DEFAULTS = { Physics: "atom", Chemistry: "molecule", "Physiology or Medicine": "microscope", Literature: "book", Peace: "dove", "Economic Sciences": "chart" };
// motifs that only make sense in some categories
const ALLOWED = {
  Literature: ["masks", "lyre", "book"],
  Peace: ["wheat", "tents", "rifle", "redcross", "torch", "handshake", "dove"],
  "Economic Sciences": ["gavel", "chess", "factory", "bank", "chart"],
};

export function motifFor(category, text = "") {
  const allowed = ALLOWED[category];
  for (const [re, name] of RULES) if (re.test(text) && (!allowed || allowed.includes(name))) {
    if (!allowed && ["masks", "lyre", "wheat", "tents", "rifle", "redcross", "torch", "handshake", "gavel", "chess", "factory", "bank"].includes(name)) continue;
    return name;
  }
  return DEFAULTS[category] ?? "atom";
}

export function drawMotif(name) {
  const d = make();
  (M[name] ?? M.atom)(d);
  return d.px;
}
export const MOTIF_NAMES = Object.keys(M);
