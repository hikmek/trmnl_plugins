// glassbilen: the shooter-style pieces (stone wall, heavy metal letters,
// riveted panels), shared in spirit with nobel - copied here so the plugins
// stay independent.
import { setPixel } from "../weather-gb/pixeltext.mjs";

const W = 980, H = 680;
function fill(c, x, y, w, h, v = 1) {
  for (let yy = Math.max(0, y); yy < Math.min(H, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) setPixel(c, xx, yy, v);
}
// a rough stone wall: dithered blocks with mortar lines (paper = light)
export function stone(c, x0, y0, w, h) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const noise = new Map();
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const by = Math.floor((y - y0) / 24), bx = Math.floor((x - x0 + (by % 2) * 30) / 60);
      const k = `${bx},${by}`;
      if (!noise.has(k)) noise.set(k, 0.25 + rnd() * 0.35);
      const mortar = (y - y0) % 24 === 0 || (x - x0 + (by % 2) * 30) % 60 === 0;
      const grit = ((x * 7919 + y * 104729) % 97) / 97;
      setPixel(c, x, y, mortar ? 1 : grit < noise.get(k) ? 1 : 0);
    }
}


// Heavy bevelled title letters: 6 x 9 cells, lit at the top, darker in
// steps towards the bottom, with a dithered drop shadow
const BIG = {
  N: ["##..##", "###.##", "###.##", "####.#", "##.###", "##.###", "##..##", "##..##", "##..##"],
  O: [".####.", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."],
  B: ["#####.", "##..##", "##..##", "#####.", "##..##", "##..##", "##..##", "##..##", "#####."],
  E: ["######", "##....", "##....", "#####.", "##....", "##....", "##....", "##....", "######"],
  L: ["##....", "##....", "##....", "##....", "##....", "##....", "##....", "##....", "######"],
  P: ["#####.", "##..##", "##..##", "##..##", "#####.", "##....", "##....", "##....", "##...."],
  R: ["#####.", "##..##", "##..##", "##..##", "#####.", "##.##.", "##..##", "##..##", "##..##"],
  G: [".####.", "##..##", "##....", "##....", "##.###", "##..##", "##..##", "##..##", ".####."],
  I: ["######", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "######"],
  S: [".#####", "##....", "##....", ".####.", "....##", "....##", "....##", "....##", "#####."],
  T: ["######", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##.."],
  K: ["##..##", "##.##.", "####..", "###...", "####..", "##.##.", "##..##", "##..##", "##..##"],
  M: ["##..##", "######", "######", "##.#.#", "##...#", "##...#", "##...#", "##...#", "##...#"],
  A: ["..##..", ".####.", "##..##", "##..##", "######", "##..##", "##..##", "##..##", "##..##"],
  J: ["....##", "....##", "....##", "....##", "....##", "....##", "##..##", "##..##", ".####."],
  D: ["#####.", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "#####."],
  "?": [".####.", "##..##", "....##", "...##.", "..##..", "..##..", "......", "..##..", "..##.."],
  "!": ["..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "......", "..##..", "..##.."],
  0: [".####.", "##..##", "##.###", "######", "###.##", "##..##", "##..##", "##..##", ".####."],
  1: ["..##..", ".###..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "######"],
  2: [".####.", "##..##", "....##", "...##.", "..##..", ".##...", "##....", "##....", "######"],
  3: ["#####.", "....##", "....##", ".####.", "....##", "....##", "....##", "....##", "#####."],
  4: ["##..##", "##..##", "##..##", "##..##", "######", "....##", "....##", "....##", "....##"],
  5: ["######", "##....", "##....", "#####.", "....##", "....##", "....##", "##..##", ".####."],
  6: [".####.", "##....", "##....", "#####.", "##..##", "##..##", "##..##", "##..##", ".####."],
  7: ["######", "....##", "...##.", "..##..", "..##..", "..##..", "..##..", "..##..", "..##.."],
  8: [".####.", "##..##", "##..##", ".####.", "##..##", "##..##", "##..##", "##..##", ".####."],
  9: [".####.", "##..##", "##..##", "##..##", ".#####", "....##", "....##", "....##", ".####."],
};
export const bigWidth = (s, n) => [...s].reduce((w, ch) => w + (ch === " " ? 4 : 7) * n, -n);
export function bigText(c, s, n, x, y) {
  const glyphs = [];
  let gx = x;
  for (const ch of s) {
    if (ch === " ") { gx += 4 * n; continue; }
    glyphs.push([BIG[ch], gx]);
    gx += 7 * n;
  }
  // shadow first, one cell down and right, as a sparse dither
  for (const [g, x0] of glyphs)
    g.forEach((row, r) => [...row].forEach((p, k) => {
      if (p !== "#") return;
      for (let yy = 0; yy < n; yy++) for (let xx = 0; xx < n; xx++) {
        const px = x0 + (k + 1) * n + xx, py = y + (r + 1) * n + yy;
        if ((px + py) % 2 === 0) setPixel(c, px, py, 0);
      }
    }));
  for (const [g, x0] of glyphs)
    g.forEach((row, r) => [...row].forEach((p, k) => {
      if (p !== "#") return;
      for (let yy = 0; yy < n; yy++) for (let xx = 0; xx < n; xx++) {
        const px = x0 + k * n + xx, py = y + r * n + yy;
        // solid metal letters; the last row of each stroke gets a dark
        // seam so the letters read as raised plates
        const seam = r === 8 && yy === n - 1;
        setPixel(c, px, py, seam && (px % 2) ? 1 : 0);
      }
      // a bright top edge on each cell row 0
      if (r === 0) for (let xx = 0; xx < n; xx++) setPixel(c, x0 + k * n + xx, y, 0);
    }));
}


// a riveted metal panel: black face, a light bevel, rivets in the corners
export function panel(c, x, y, w, h) {
  fill(c, x, y, w, h, 1);
  fill(c, x, y, w, 2, 0); fill(c, x, y, 2, h, 0); // light top and left edge
  for (let k = x + 2; k < x + w; k += 2) setPixel(c, k, y + h - 1, 0); // dotted bottom edge
  for (let k = y + 2; k < y + h; k += 2) setPixel(c, x + w - 1, k, 0);
  for (let k = x + 6; k < x + w - 6; k += 3) { setPixel(c, k, y + 5, 0); setPixel(c, k, y + h - 6, 0); } // inner line
  for (const [rx, ry] of [[x + 6, y + 6], [x + w - 11, y + 6], [x + 6, y + h - 11], [x + w - 11, y + h - 11]]) {
    fill(c, rx, ry, 5, 5, 0); setPixel(c, rx + 2, ry + 2, 1); setPixel(c, rx + 3, ry + 3, 1);
  }
}

