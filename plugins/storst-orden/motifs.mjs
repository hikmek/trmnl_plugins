// Störst Orden: 30 Game Boy style pictures of motifs from Torgny Lindgren's
// books - each an own simple drawing of a motif (a bumblebee, a snake on a
// rock ...), never a portrait, a book cover or text from the books - with the
// book's title and year and a short fact in own words.
//
// Each draw(c) paints on a coarse 1-bit grid of GW x GH "Game Boy pixels"
// (fetch.mjs blows every one up to 3x3 screen pixels).

export const GW = 200;
export const GH = 210;

// --- drawing helpers on the coarse grid -----------------------------------
const set = (c, x, y, v = 1) => {
  x = Math.round(x);
  y = Math.round(y);
  if (x >= 0 && y >= 0 && x < GW && y < GH) c.px[y * GW + x] = v;
};
const rect = (c, x, y, w, h, v = 1) => {
  for (let yy = Math.round(y); yy < Math.round(y + h); yy++) for (let xx = Math.round(x); xx < Math.round(x + w); xx++) set(c, xx, yy, v);
};
const frameR = (c, x, y, w, h, t = 1) => {
  rect(c, x, y, w, t); rect(c, x, y + h - t, w, t); rect(c, x, y, t, h); rect(c, x + w - t, y, t, h);
};
const ell = (c, cx, cy, rx, ry, v = 1) => {
  for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) set(c, cx + x, cy + y, v);
};
const ring = (c, cx, cy, rx, ry, t = 1) => {
  ell(c, cx, cy, rx, ry, 1);
  if (rx > t && ry > t) ell(c, cx, cy, rx - t, ry - t, 0);
};
const line = (c, x0, y0, x1, y1, t = 1) => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let k = 0; k <= n; k++) rect(c, x0 + ((x1 - x0) * k) / n - (t - 1) / 2, y0 + ((y1 - y0) * k) / n - (t - 1) / 2, t, t);
};
const poly = (c, pts, v = 1) => {
  const ys = pts.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
    const xs = [];
    for (let k = 0; k < pts.length; k++) {
      const [a, b] = [pts[k], pts[(k + 1) % pts.length]];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) set(c, x, y, v);
  }
};
const dither = (c, x, y, w, h, every = 2) => {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if ((xx + yy) % every === 0) set(c, xx, yy);
};
const snow = (c, n = 70, seed = 7) => {
  let s = seed;
  for (let k = 0; k < n; k++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const x = s % GW;
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    set(c, x, s % 120);
  }
};
const ground = (c, y = 180) => {
  rect(c, 0, y, GW, 1);
  for (let x = 0; x < GW; x += 6) set(c, x + 3, y + 4);
};
const spruce = (c, x, y, h) => {
  for (let k = 0; k < h; k++) rect(c, x - Math.floor(k / 3), y + k, Math.floor(k / 3) * 2 + 1, 1);
  rect(c, x - 1, y + h, 3, 4);
};
const cottage = (c, x, y, w = 70, h = 44, snowy = false) => {
  rect(c, x, y, w, h);
  rect(c, x + 2, y + 2, w - 4, h - 4, 0);
  for (let yy = y + 6; yy < y + h; yy += 5) rect(c, x + 2, yy, w - 4, 1); // timber
  poly(c, [[x - 8, y + 1], [x + w / 2, y - 30], [x + w + 8, y + 1]]);
  if (snowy) poly(c, [[x - 5, y - 2], [x + w / 2, y - 26], [x + w + 5, y - 2]], 0);
  rect(c, x + 10, y + 12, 14, 12, 0); frameR(c, x + 10, y + 12, 14, 12); rect(c, x + 16, y + 12, 1, 12); rect(c, x + 10, y + 17, 14, 1);
  rect(c, x + w - 24, y + 14, 14, h - 14, 0); frameR(c, x + w - 24, y + 14, 14, h - 14); set(c, x + w - 13, y + h - 12);
  rect(c, x + w - 20, y - 26, 6, 14); // chimney
};
const book = (c, x, y, w, h, open = false) => {
  if (!open) {
    rect(c, x, y, w, h);
    rect(c, x + 3, y + 3, w - 6, h - 6, 0);
    frameR(c, x + 6, y + 8, w - 12, 12);
    rect(c, x + w - 3, y + 2, 2, h - 4, 0);
    for (let yy = y + 4; yy < y + h - 4; yy += 2) set(c, x + w - 2, yy);
    return;
  }
  poly(c, [[x, y + 6], [x + w / 2, y + 10], [x + w, y + 6], [x + w, y + h], [x + w / 2, y + h + 4], [x, y + h]]);
  poly(c, [[x + 3, y + 9], [x + w / 2 - 1, y + 13], [x + w / 2 - 1, y + h + 1], [x + 3, y + h - 3]], 0);
  poly(c, [[x + w / 2 + 1, y + 13], [x + w - 3, y + 9], [x + w - 3, y + h - 3], [x + w / 2 + 1, y + h + 1]], 0);
  for (let k = 0; k < 8; k++) {
    rect(c, x + 8, y + 16 + k * 5, w / 2 - 16, 1);
    rect(c, x + w / 2 + 8, y + 16 + k * 5, w / 2 - 16, 1);
  }
};
const bee = (c, cx, cy, s = 1) => {
  ell(c, cx, cy, 22 * s, 15 * s);
  for (let k = -2; k <= 2; k++) rect(c, cx + k * 8 * s - 2 * s, cy - 14 * s, 4 * s, 28 * s, k % 2 ? 0 : 1);
  ell(c, cx, cy, 22 * s, 15 * s, 1); // re-outline
  for (let k = -2; k <= 2; k += 2) rect(c, cx + k * 8 * s - 2 * s, cy - 13 * s, 4 * s, 26 * s, 0);
  ell(c, cx + 26 * s, cy, 9 * s, 9 * s);
  set(c, cx + 29 * s, cy - 3 * s, 0); set(c, cx + 30 * s, cy - 3 * s, 0);
  ring(c, cx - 4 * s, cy - 24 * s, 12 * s, 9 * s, 1);
  ring(c, cx + 10 * s, cy - 22 * s, 10 * s, 8 * s, 1);
  line(c, cx - 22 * s, cy, cx - 30 * s, cy + 2 * s, 2);
  line(c, cx + 30 * s, cy - 8 * s, cx + 36 * s, cy - 18 * s, 1);
  line(c, cx + 26 * s, cy - 8 * s, cx + 28 * s, cy - 20 * s, 1);
};
const jar = (c, x, y) => {
  rect(c, x + 6, y, 44, 8);
  rect(c, x, y + 10, 56, 60);
  rect(c, x + 3, y + 13, 50, 54, 0);
  dither(c, x + 3, y + 30, 50, 37);
  rect(c, x + 8, y + 18, 40, 10, 0); frameR(c, x + 8, y + 18, 40, 10);
  line(c, x + 60, y - 10, x + 36, y + 22, 2); // dipper
  ell(c, x + 34, y + 24, 4, 3);
};
const pan = (c, cx, cy) => {
  ell(c, cx, cy, 52, 20);
  ell(c, cx, cy - 3, 47, 15, 0);
  for (let k = 0; k < 9; k++) ell(c, cx - 36 + k * 9, cy - 4 + (k % 3) * 3, 4, 3);
  rect(c, cx + 50, cy - 3, 46, 6);
  for (let k = 0; k < 4; k++) { // steam
    for (let t = 0; t < 26; t++) set(c, cx - 20 + k * 14 + Math.round(Math.sin(t / 3) * 3), cy - 22 - t);
  }
};
const bottle = (c, x, y, h = 100) => {
  rect(c, x + 12, y, 10, 22);
  rect(c, x + 10, y - 4, 14, 5);
  poly(c, [[x + 12, y + 22], [x, y + 36], [x, y + h], [x + 34, y + h], [x + 34, y + 36], [x + 22, y + 22]]);
  rect(c, x + 3, y + 40, 28, h - 44, 0);
  frameR(c, x + 3, y + 50, 28, 26);
  rect(c, x + 8, y + 56, 18, 2); rect(c, x + 8, y + 62, 14, 2); rect(c, x + 8, y + 68, 18, 2);
  dither(c, x + 4, y + 80, 26, h - 85);
};
const crown = (c, x, y, w = 90) => {
  poly(c, [[x, y + 40], [x, y], [x + w * 0.25, y + 22], [x + w / 2, y - 6], [x + w * 0.75, y + 22], [x + w, y], [x + w, y + 40]]);
  rect(c, x + 4, y + 30, w - 8, 4, 0);
  for (let k = 0; k < 3; k++) ell(c, x + w * (0.25 + k * 0.25), y + 32, 4, 3, 0);
};
const harp = (c) => {
  // column (front), curved neck on top, slanted soundboard, strings between
  line(c, 50, 186, 50, 40, 6);
  const neckY = (x) => 40 + (x - 50) * 0.3 - Math.sin(((x - 50) / 110) * Math.PI) * 18;
  for (let x = 50; x <= 160; x++) rect(c, x, neckY(x) - 3, 1, 7);
  const boardY = (x) => 186 - (x - 56) * (186 - neckY(160) - 4) / (160 - 56);
  for (let x = 56; x <= 160; x++) rect(c, x, boardY(x) - 2, 1, 7);
  for (let x = 64; x < 156; x += 9) line(c, x, neckY(x) + 4, x, boardY(x) - 2, 1);
  rect(c, 40, 186, 30, 6);
};
const pictureFrame = (c, x, y, w, h, inner) => {
  rect(c, x, y, w, h);
  rect(c, x + 8, y + 8, w - 16, h - 16, 0);
  frameR(c, x + 10, y + 10, w - 20, h - 20);
  for (let k = 0; k < w; k += 6) { set(c, x + k, y + 3, 0); set(c, x + k, y + h - 4, 0); }
  for (let k = 0; k < h; k += 6) { set(c, x + 3, y + k, 0); set(c, x + w - 4, y + k, 0); }
  if (inner) inner(x + 12, y + 12, w - 24, h - 24);
};
const sun = (c, cx, cy, r) => {
  ring(c, cx, cy, r, r, 2);
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    line(c, cx + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4), cx + Math.cos(a) * (r + 12), cy + Math.sin(a) * (r + 12), 2);
  }
};
const questionMark = (c, x, y, s = 1) => {
  for (let t = 0; t <= 22; t++) {
    const a = Math.PI + (t / 22) * Math.PI * 1.4;
    rect(c, x + Math.cos(a) * 14 * s, y + Math.sin(a) * 14 * s, 5 * s, 5 * s);
  }
  rect(c, x + 2 * s, y + 10 * s, 5 * s, 14 * s);
  rect(c, x + 2 * s, y + 30 * s, 5 * s, 5 * s);
};

// --- the 30 motifs ----------------------------------------------------------
export const MOTIFS = [
  { book: "Plåtsax, hjärtats instrument", year: "1965", kind: "Dikter",
    fact: "Hans debut: en diktsamling. Först sjutton år senare kom det stora genombrottet.",
    draw: (c) => {
      // tin snips + a heart
      line(c, 40, 170, 110, 70, 7); line(c, 60, 180, 110, 75, 7);
      ring(c, 34, 178, 14, 14, 4); ring(c, 64, 188, 14, 12, 4);
      poly(c, [[108, 72], [150, 30], [154, 36], [114, 80]]);
      ell(c, 140, 130, 18, 16); ell(c, 166, 130, 18, 16); poly(c, [[123, 136], [183, 136], [153, 172]]);
    } },
  { book: "Ormens väg på hälleberget", year: "1982", kind: "Roman",
    fact: "Genombrottet. Ett torp i 1800-talets Västerbotten, berättat med drag av västerbottnisk dialekt.",
    draw: (c) => {
      // a snake on a rock slab
      poly(c, [[0, 150], [30, 120], [110, 108], [190, 125], [200, 150], [200, 210], [0, 210]]);
      poly(c, [[6, 152], [32, 126], [110, 115], [186, 130], [194, 152], [194, 204], [6, 204]], 0);
      for (let k = 0; k < 6; k++) line(c, 20 + k * 30, 170 + (k % 2) * 10, 40 + k * 30, 160 + (k % 3) * 8, 1);
      for (let t = 0; t < 150; t++) {
        const x = 25 + t, y = 132 - Math.sin(t / 14) * 12 - t * 0.05;
        ell(c, x, y, 5, 5);
        if (t % 6 === 0) set(c, x, y, 0);
      }
      ell(c, 178, 122, 9, 7); set(c, 181, 119, 0); line(c, 186, 123, 196, 121, 1); line(c, 196, 121, 199, 118, 1); line(c, 196, 121, 199, 124, 1);
    } },
  { book: "Ormens väg på hälleberget", year: "1982", kind: "Roman",
    fact: "Bo Widerberg gjorde film av romanen 1986.",
    draw: (c) => {
      // film reel + film strip
      for (const [cx, cy] of [[60, 70], [140, 70]]) {
        ring(c, cx, cy, 36, 36, 4);
        for (let k = 0; k < 5; k++) { const a = (k * 2 * Math.PI) / 5; ell(c, cx + Math.cos(a) * 18, cy + Math.sin(a) * 18, 8, 8); }
        ell(c, cx, cy, 4, 4);
      }
      rect(c, 60, 112, 80, 60);
      rect(c, 0, 150, GW, 46);
      for (let x = 4; x < GW; x += 12) { rect(c, x, 153, 6, 6, 0); rect(c, x, 187, 6, 6, 0); }
      for (let x = 8; x < GW; x += 48) rect(c, x, 162, 40, 22, 0);
    } },
  { book: "Ormens väg på hälleberget", year: "1982", kind: "Roman",
    fact: "Berättelsen utspelar sig på ett fattigt torp i Kyllmyrliden.",
    draw: (c) => {
      snow(c, 60, 3); ground(c, 176);
      cottage(c, 64, 132, 72, 44, true);
      spruce(c, 24, 100, 70); spruce(c, 176, 110, 62); spruce(c, 44, 130, 42);
    } },
  { book: "Merabs skönhet", year: "1983", kind: "Noveller",
    fact: "En samling noveller, året efter genombrottet.",
    draw: (c) => {
      // a flower in a jug
      for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; ell(c, 100 + Math.cos(a) * 22, 60 + Math.sin(a) * 22, 12, 12); }
      ell(c, 100, 60, 12, 12, 0); ring(c, 100, 60, 12, 12, 2); dither(c, 92, 52, 16, 16);
      line(c, 100, 84, 100, 150, 3);
      ell(c, 84, 116, 14, 6); ell(c, 116, 128, 14, 6);
      poly(c, [[70, 150], [130, 150], [140, 200], [60, 200]]);
      poly(c, [[74, 154], [126, 154], [134, 196], [66, 196]], 0);
      for (let y = 160; y < 196; y += 6) rect(c, 70, y, 60, 1);
    } },
  { book: "Övriga frågor", year: "1983", kind: "",
    fact: "En titel som låter som sista punkten på dagordningen vid ett möte.",
    draw: (c) => {
      questionMark(c, 50, 70, 2); questionMark(c, 130, 90, 1); questionMark(c, 160, 40, 1);
      rect(c, 20, 170, 160, 2); for (let k = 0; k < 4; k++) rect(c, 20, 180 + k * 7, 100 + (k % 2) * 40, 2);
    } },
  { book: "Bat Seba", year: "1984", kind: "Roman",
    fact: "Bibelns berättelse om kung David och Batseba, berättad på nytt. Fick Prix Femina étranger i Frankrike 1986.",
    draw: (c) => {
      crown(c, 55, 70, 90);
      for (let k = 0; k < 10; k++) set(c, 30 + k * 16, 40 + (k % 3) * 6);
      rect(c, 40, 140, 120, 6); dither(c, 40, 146, 120, 40, 3);
    } },
  { book: "Bat Seba", year: "1984", kind: "Roman",
    fact: "Kung David var enligt Bibeln också musiker - han spelade harpa.",
    draw: (c) => { harp(c); ground(c, 194); } },
  { book: "Legender", year: "1986", kind: "",
    fact: "Lindgren var en mästare på skrönan - berättelser där det otroliga berättas som om det vore sant.",
    draw: (c) => {
      // an unrolled scroll
      rect(c, 40, 40, 120, 130); rect(c, 44, 44, 112, 122, 0);
      ell(c, 40, 40, 10, 10); ell(c, 160, 40, 10, 10); ell(c, 40, 170, 10, 10); ell(c, 160, 170, 10, 10);
      for (let k = 0; k < 10; k++) rect(c, 56, 60 + k * 10, 70 + ((k * 37) % 20), 2);
    } },
  { book: "Ljuset", year: "1987", kind: "Roman",
    fact: "En av romanerna som tog hans berättande ut i världen - den finns på många språk.",
    draw: (c) => {
      // a lantern in the dark
      dither(c, 0, 0, GW, GH, 2);
      ell(c, 100, 105, 60, 60, 0);
      rect(c, 82, 60, 36, 6); rect(c, 78, 150, 44, 6);
      frameR(c, 80, 66, 40, 84, 3); line(c, 100, 66, 100, 150, 1);
      ell(c, 100, 112, 6, 12); ell(c, 100, 116, 3, 6, 0);
      ring(c, 100, 50, 10, 10, 3);
    } },
  { book: "Till sanningens lov", year: "1991", kind: "Roman",
    fact: "Berättaren Theodor Marklund är inramare - han ramar in tavlor.",
    draw: (c) => {
      pictureFrame(c, 30, 30, 140, 150, (x, y, w, h) => {
        ring(c, x + w * 0.7, y + h * 0.3, 12, 12, 2);
        poly(c, [[x, y + h], [x + w * 0.35, y + h * 0.45], [x + w * 0.6, y + h * 0.7], [x + w * 0.8, y + h * 0.5], [x + w, y + h]]);
      });
    } },
  { book: "Till sanningens lov", year: "1991", kind: "Roman",
    fact: "En roman om konst och sanning - och om vem som bestämmer vad en tavla är värd.",
    draw: (c) => {
      // tools of a framer: saw, hammer, nails, corner of a frame
      rect(c, 20, 60, 110, 22); for (let x = 22; x < 130; x += 6) poly(c, [[x, 82], [x + 3, 88], [x + 6, 82]]);
      rect(c, 130, 56, 30, 30); rect(c, 136, 62, 18, 18, 0);
      rect(c, 40, 120, 70, 10); rect(c, 100, 108, 18, 34);
      for (let k = 0; k < 5; k++) { rect(c, 130 + k * 12, 120, 3, 22); rect(c, 127 + k * 12, 118, 9, 3); }
      rect(c, 20, 160, 160, 10); rect(c, 20, 160, 10, 40);
    } },
  { book: "Hummelhonung", year: "1995", kind: "Roman",
    fact: "Fick Augustpriset 1995. Första delen av en löst sammanhållen trilogi med Pölsan och Dorés bibel.",
    draw: (c) => { bee(c, 90, 100, 1.6); for (let k = 0; k < 6; k++) set(c, 20 + k * 30, 170 + (k % 2) * 8); } },
  { book: "Hummelhonung", year: "1995", kind: "Roman",
    fact: "Titeln betyder humlehonung - det sötaste och mest sällsynta av allt.",
    draw: (c) => { jar(c, 70, 90); bee(c, 54, 46, 0.7); ground(c, 162); } },
  { book: "Hummelhonung", year: "1995", kind: "Roman",
    fact: "Två bröder i ett ensligt hus långt upp i norr - och en kvinna som kommer på besök.",
    draw: (c) => {
      snow(c, 80, 11);
      ground(c, 176); cottage(c, 30, 134, 60, 42, true); cottage(c, 118, 140, 54, 36, true);
      spruce(c, 104, 120, 50);
    } },
  { book: "I Brokiga Blads vatten", year: "1999", kind: "",
    fact: "Lindgren skrev ofta om vatten, myr och skog - landskapet han växte upp i.",
    draw: (c) => {
      // still water with reeds
      for (let y = 120; y < 200; y += 6) for (let x = 0; x < GW; x += 14) rect(c, x + (y % 12 ? 7 : 0), y, 8, 1);
      for (let k = 0; k < 9; k++) { line(c, 20 + k * 20, 130, 16 + k * 20, 70 + (k % 3) * 10, 2); ell(c, 16 + k * 20, 70 + (k % 3) * 10, 3, 8); }
      sun(c, 160, 40, 12);
    } },
  { book: "Pölsan", year: "2002", kind: "Roman",
    fact: "Fick Sveriges Radios romanpris 2003. Pölsa är en gammal husmanskost - och här nästan helig.",
    draw: (c) => { pan(c, 80, 130); } },
  { book: "Pölsan", year: "2002", kind: "Roman",
    fact: "En roman med humor och värme om mat, sjukdom och kärlek i Västerbotten.",
    draw: (c) => {
      // plate, fork, knife, potatoes and beetroot
      ring(c, 100, 110, 60, 60, 3); ring(c, 100, 110, 46, 46, 1);
      for (let k = 0; k < 7; k++) ell(c, 80 + (k % 4) * 12, 96 + Math.floor(k / 4) * 12, 5, 4);
      ell(c, 120, 126, 10, 8); dither(c, 112, 120, 16, 12);
      rect(c, 20, 60, 4, 100); for (let k = 0; k < 4; k++) rect(c, 16 + k * 3, 50, 2, 16); rect(c, 15, 64, 12, 4);
      rect(c, 176, 60, 6, 100); poly(c, [[176, 60], [186, 66], [186, 110], [176, 110]]);
    } },
  { book: "Dorés bibel", year: "2005", kind: "Roman",
    fact: "Tredje delen i trilogin efter Hummelhonung och Pölsan. Gustave Dorés bibelbilder spelar huvudrollen.",
    draw: (c) => { book(c, 30, 60, 140, 100, true); line(c, 100, 40, 100, 66, 1); for (let k = 0; k < 7; k++) { const a = Math.PI + (k * Math.PI) / 6; line(c, 100 + Math.cos(a) * 20, 54 + Math.sin(a) * 20, 100 + Math.cos(a) * 34, 54 + Math.sin(a) * 34, 1); } } },
  { book: "Dorés bibel", year: "2005", kind: "Roman",
    fact: "Doré var en fransk konstnär som gjorde berömda gravyrer till Bibeln på 1800-talet.",
    draw: (c) => {
      // an engraving-like scene: hatched sky, mountain, a small figure
      for (let y = 20; y < 110; y += 3) rect(c, 20, y, 160, 1);
      ell(c, 140, 50, 16, 16, 0); ring(c, 140, 50, 16, 16, 1);
      poly(c, [[20, 170], [80, 90], [120, 130], [150, 110], [180, 170]]);
      for (let y = 100; y < 170; y += 4) for (let x = 20; x < 180; x += 3) if ((x + y) % 7 === 0) set(c, x, y, 0);
      rect(c, 96, 150, 4, 14, 0); ell(c, 98, 147, 3, 3, 0);
      frameR(c, 16, 16, 168, 160, 2);
    } },
  { book: "Norrlands akvavit", year: "2007", kind: "Roman",
    fact: "Även här är Bibeln ständigt närvarande - Lindgren lånade gärna bibliska berättelser och vände på dem.",
    draw: (c) => { bottle(c, 60, 60, 120); rect(c, 120, 140, 30, 40); rect(c, 123, 143, 24, 34, 0); dither(c, 123, 160, 24, 17); ground(c, 181); } },
  { book: "Berättelserna", year: "2003", kind: "Samlingsvolym",
    fact: "En samling av hans berättelser - perfekt för den som vill börja läsa Lindgren.",
    draw: (c) => {
      book(c, 40, 160, 120, 22); book(c, 50, 138, 100, 22); book(c, 34, 116, 130, 22); book(c, 56, 94, 92, 22);
      ell(c, 150, 66, 10, 10); rect(c, 146, 76, 8, 18);
    } },
  { book: "Minnen", year: "2010", kind: "Självbiografi",
    fact: "Hans minnesbok inleds med ett motto av Augustinus, som liknar minnet vid en stor mage.",
    draw: (c) => {
      // pocket watch on a chain
      ring(c, 100, 110, 52, 52, 5); ring(c, 100, 110, 44, 44, 1);
      for (let k = 0; k < 12; k++) { const a = (k * Math.PI) / 6; rect(c, 98 + Math.cos(a) * 38, 108 + Math.sin(a) * 38, 4, 4); }
      line(c, 100, 110, 100, 80, 3); line(c, 100, 110, 122, 120, 2);
      rect(c, 92, 50, 16, 10);
      for (let k = 0; k < 8; k++) ring(c, 104 + k * 9, 44 - k * 4, 4, 3, 1);
    } },
  { book: "Minnen", year: "2010", kind: "Självbiografi",
    fact: "Han föddes 1938 i Raggsjö i Norsjö, Västerbotten - där börjar minnena.",
    draw: (c) => {
      // a village sign and a road into the forest
      line(c, 60, 90, 60, 180, 4); rect(c, 30, 70, 90, 26); rect(c, 33, 73, 84, 20, 0);
      for (let k = 0; k < 7; k++) rect(c, 40 + k * 11, 80, 7, 6);
      poly(c, [[110, 180], [130, 120], [140, 120], [200, 180]]);
      poly(c, [[118, 178], [132, 124], [138, 124], [190, 178]], 0);
      spruce(c, 160, 70, 50); spruce(c, 186, 90, 40); spruce(c, 20, 110, 40);
      ground(c, 180);
    } },
  { book: "Klingsor", year: "2014", kind: "Roman",
    fact: "Hans sista roman, om en målare. Den kom tre år före hans död.",
    draw: (c) => {
      // easel with a canvas
      line(c, 60, 190, 100, 40, 4); line(c, 140, 190, 100, 40, 4); line(c, 100, 60, 100, 190, 3);
      rect(c, 50, 60, 100, 76); rect(c, 54, 64, 92, 68, 0);
      poly(c, [[56, 130], [86, 92], [104, 112], [124, 90], [144, 130]]);
      ring(c, 120, 78, 8, 8, 1);
      rect(c, 46, 136, 108, 5);
    } },
  { book: "Klingsor", year: "2014", kind: "Roman",
    fact: "Lindgren skrev ofta om konstnärer och om vad det betyder att skapa något.",
    draw: (c) => {
      // palette and brushes
      ell(c, 100, 110, 70, 50); ell(c, 70, 128, 12, 10, 0);
      for (let k = 0; k < 5; k++) { ell(c, 60 + k * 22, 90 + (k % 2) * 8, 8, 7, 0); ring(c, 60 + k * 22, 90 + (k % 2) * 8, 8, 7, 1); if (k % 2) dither(c, 54 + k * 22, 84 + (k % 2) * 8, 12, 12); }
      line(c, 130, 150, 190, 60, 3); ell(c, 190, 58, 4, 8);
      line(c, 150, 160, 196, 100, 2);
    } },
  { book: "Dikter från Vimmerby", year: "1970", kind: "Dikter",
    fact: "Lindgren var lärare innan han blev författare på heltid - bland annat i Vimmerby i Småland.",
    draw: (c) => {
      // small-town street with a church
      ground(c, 180);
      rect(c, 80, 60, 40, 120); rect(c, 84, 64, 32, 112, 0); poly(c, [[76, 62], [100, 10], [124, 62]]);
      rect(c, 92, 80, 16, 20, 0); frameR(c, 92, 80, 16, 20); line(c, 100, 2, 100, 12, 2); rect(c, 96, 5, 9, 2);
      rect(c, 10, 120, 56, 60); rect(c, 14, 124, 48, 56, 0); poly(c, [[6, 122], [38, 96], [70, 122]]);
      rect(c, 134, 130, 56, 50); rect(c, 138, 134, 48, 46, 0); poly(c, [[130, 132], [162, 108], [194, 132]]);
      for (const x of [20, 40, 144, 166]) { frameR(c, x, 140, 12, 12); }
    } },
  { book: "Brännvinsfursten", year: "1979", kind: "Roman",
    fact: "En tidig roman, tre år före genombrottet med Ormens väg på hälleberget.",
    draw: (c) => { bottle(c, 46, 70, 110); crown(c, 100, 100, 70); ground(c, 181); } },
  { book: "Hur skulle det vara om man vore Olof Palme?", year: "1971", kind: "",
    fact: "En av hans allra första böcker - redan titeln är en fråga med glimten i ögat.",
    draw: (c) => {
      // a speech bubble with a question mark, and a chair
      ell(c, 100, 70, 70, 46); ell(c, 100, 70, 66, 42, 0); poly(c, [[70, 106], [60, 140], [96, 112]]);
      questionMark(c, 92, 52, 1.6);
      rect(c, 70, 150, 60, 6); rect(c, 74, 156, 5, 36); rect(c, 122, 156, 5, 36); rect(c, 122, 120, 5, 32);
    } },
  { book: "Hallen", year: "1975", kind: "",
    fact: "En tidig bok från 1970-talet, året efter att han slutat som lärare för att skriva.",
    draw: (c) => {
      // a long hall: pillars in perspective
      for (let k = 0; k < 5; k++) {
        const s = 1 / (1 + k * 0.5), x0 = 100 - 90 * s, x1 = 100 + 90 * s, top = 105 - 80 * s, bot = 105 + 80 * s;
        rect(c, x0, top, 8 * s + 2, bot - top); rect(c, x1 - 8 * s - 2, top, 8 * s + 2, bot - top);
        rect(c, x0, top, x1 - x0, 2);
      }
      for (let y = 140; y < 200; y += 8) rect(c, 0, y, GW, 1);
      ell(c, 100, 105, 6, 10);
    } },
];
