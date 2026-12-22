// nobel / ignobel: the look - in the spirit of the early-90s cinematic Amiga
// adventures drawn with flat polygons: an alien landscape in a few flat
// dithered tones, sharp rock spires, a giant ringed planet and two moons, all
// on a chunky pixel grid; black cinematic panels with thin bright frames and
// cut corners; plain angular pixel letters. Our own drawing - nothing taken
// from any game.
//
// Panels are laid out black with paper-coloured text (v: 0); finish() swaps
// the colours inside so they end up white with black text, and draws black
// frames with cut corners on top. The sky fades from dark to white.

import { setPixel } from "../weather-gb/pixeltext.mjs";

const W = 980, H = 680;
const PX = 5; // the backdrop is drawn in chunky 5 x 5 pixels
const fill = (c, x, y, w, h, v = 1) => {
  for (let yy = Math.max(0, y); yy < Math.min(H, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) setPixel(c, xx, yy, v);
};
// flat tones as ordered dither on the chunky grid: 0 black ... 4 white
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const toneLit = (tone, gx, gy) => (tone >= 4 ? true : tone <= 0 ? false : BAYER[gy & 3][gx & 3] < tone * 4);

// draw on the chunky grid: f(gx, gy) -> tone or null (leave as is)
function chunky(c, x0, y0, w, h, f) {
  const gw = Math.ceil(w / PX), gh = Math.ceil(h / PX);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const t = f(gx, gy, gw, gh);
    if (t === null || t === undefined) continue;
    fill(c, x0 + gx * PX, y0 + gy * PX, PX, PX, toneLit(t, gx, gy) ? 0 : 1);
  }
}

// the whole backdrop: sky, planet, moons, far mesas, spires, near ground
export function wall(c) {
  fill(c, 0, 0, W, H, 0); // plain white between the panels
}
export function wallLandscape(c) {
  const gwAll = Math.ceil(W / PX), ghAll = Math.ceil(H / PX);
  const pcx = gwAll * 0.72, pcy = ghAll * 0.34, pr = ghAll * 0.26;
  const ridge = (gx, base, amp, f1, f2) => base - amp * (0.55 * Math.abs(Math.sin(gx * f1)) + 0.45 * Math.abs(Math.sin(gx * f2 + 1.3)));
  chunky(c, 0, 0, W, H, (gx, gy) => {
    // ground layers from near to far
    if (gy > ghAll - 18 + Math.sin(gx * 0.09) * 3) return 1; // near ground
    // spires: thin sharp rock needles
    for (const [sx, sw, top] of [[gwAll * 0.12, 3, ghAll * 0.28], [gwAll * 0.18, 2, ghAll * 0.42], [gwAll * 0.86, 4, ghAll * 0.36], [gwAll * 0.93, 2, ghAll * 0.5], [gwAll * 0.42, 2, ghAll * 0.55]]) {
      const half = sw * ((gy - top) / (ghAll - top)) * 2 + 0.5;
      if (gy >= top && Math.abs(gx - sx) <= half) return 0;
    }
    if (gy > ridge(gx, ghAll - 22, 16, 0.045, 0.11)) return 1; // dark hills
    if (gy > ridge(gx, ghAll - 34, 22, 0.021, 0.063)) return 2; // far mesas
    // the giant planet with a ring, lit from the left
    const dx = gx - pcx, dy = gy - pcy, d = Math.hypot(dx, dy);
    const ringY = dy - dx * 0.28, inRing = Math.abs(ringY) < 2.2 && Math.abs(dx) < pr * 1.9 && Math.abs(dx) > pr * 0.2;
    if (inRing && !(d < pr && ringY < 0)) return 3;
    if (d < pr) return dx < -pr * 0.25 ? 4 : dx < pr * 0.2 ? 3 : 2;
    // two small moons
    if (Math.hypot(gx - gwAll * 0.2, gy - ghAll * 0.16) < 4) return 4;
    if (Math.hypot(gx - gwAll * 0.33, gy - ghAll * 0.1) < 2.2) return 3;
    // the sky: darker towards the top, with stars
    // the sky fades from dark at the top to white towards the horizon
    return Math.min(4, Math.floor((gy / (ghAll * 0.7)) * 5));
  });
}

// the title band: the same sky, darker, behind the title letters
export function skyBand(c, h) {
  const gw = Math.ceil(W / PX), gh = Math.ceil(h / PX);
  chunky(c, 0, 0, W, h, (gx, gy) => {
    const md = Math.hypot(gx - gw * 0.9, gy - gh * 0.45);
    if (md < 5.5) return md > 4.5 ? 0 : gx < gw * 0.9 - 1 ? 4 : 2; // a moon with a dark rim
    return gy < 4 ? gy : 4; // a short fade from dark at the very top to white
  });
  fill(c, 0, h - 2, W, 2, 1); // a hard horizon line under the band
}
// the title letters: black with a white outline, so they read on the fade
export function titleText(c, s, n, x, y) {
  for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, 2], [-2, 2], [2, -2]]) gothText(c, s, n, x + dx, y + dy, 0);
  gothText(c, s, n, x, y, 1);
}

// plain angular pixel letters: 6 x 9 cells
const GLYPH = {
  N: ["##...#", "###..#", "####.#", "##.###", "##..##", "##...#", "##...#", "##...#", "##...#"],
  O: [".####.", "##..##", "##...#", "##...#", "##...#", "##...#", "##...#", "##..##", ".####."],
  B: ["#####.", "##..##", "##..##", "#####.", "##..##", "##...#", "##...#", "##..##", "#####."],
  E: ["######", "##....", "##....", "#####.", "##....", "##....", "##....", "##....", "######"],
  L: ["##....", "##....", "##....", "##....", "##....", "##....", "##....", "##....", "######"],
  P: ["#####.", "##..##", "##...#", "##..##", "#####.", "##....", "##....", "##....", "##...."],
  R: ["#####.", "##..##", "##...#", "##..##", "#####.", "##.##.", "##..#.", "##..##", "##...#"],
  I: ["##", "##", "##", "##", "##", "##", "##", "##", "##"],
  S: [".#####", "##....", "##....", ".####.", "....##", ".....#", ".....#", "....##", "#####."],
  T: ["######", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##.."],
  G: [".#####", "##....", "##....", "##....", "##.###", "##...#", "##...#", "##..##", ".####."],
  0: [".####.", "##..##", "##..##", "##.#.#", "###..#", "##...#", "##...#", "##..##", ".####."],
  1: ["..##..", ".###..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", ".####."],
  2: [".####.", "##..##", ".....#", "....##", "...##.", "..##..", ".##...", "##....", "######"],
  3: [".####.", "##..##", ".....#", "..###.", ".....#", ".....#", ".....#", "##..##", ".####."],
  4: ["...##.", "..###.", ".#.##.", "#..##.", "######", "...##.", "...##.", "...##.", "...##."],
  5: ["######", "##....", "##....", "#####.", "....##", ".....#", ".....#", "##..##", ".####."],
  6: [".####.", "##....", "##....", "#####.", "##..##", "##...#", "##...#", "##..##", ".####."],
  7: ["######", ".....#", "....##", "...##.", "..##..", "..##..", "..##..", "..##..", "..##.."],
  8: [".####.", "##..##", "##..##", ".####.", "##..##", "##...#", "##...#", "##..##", ".####."],
  9: [".####.", "##..##", "##...#", "##..##", ".#####", ".....#", ".....#", "....##", ".####."],
};
export const gothWidth = (s, n) => [...s].reduce((w, ch) => w + (ch === " " ? 4 : (GLYPH[ch]?.[0].length ?? 6) + 1) * n, -n);
export function gothText(c, s, n, x, y, v = 0) {
  for (const ch of s) {
    if (ch === " ") { x += 4 * n; continue; }
    const g = GLYPH[ch];
    if (!g) { x += 7 * n; continue; }
    g.forEach((row, r) => [...row].forEach((p, k) => p === "#" && fill(c, x + k * n, y + r * n, n, n, v)));
    x += (g[0].length + 1) * n;
  }
}

// panels: black, framed in finish()
const PANELS = new WeakMap();
export function panel(c, x, y, w, h) {
  fill(c, x, y, w, h, 1);
  if (!PANELS.has(c)) PANELS.set(c, []);
  PANELS.get(c).push([x, y, w, h]);
}
export function finish(c) {
  // the panels become white with black text: swap the colours inside
  for (const [x, y, w, h] of PANELS.get(c) ?? [])
    for (let yy = Math.max(0, y); yy < Math.min(H, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) {
      const i = yy * c.w + xx;
      c.px[i] = c.px[i] ? 0 : 1;
    }
  for (const [x, y, w, h] of PANELS.get(c) ?? []) {
    const cut = 10;
    // a thin bright frame with cut corners, and a second dashed line inside
    const seg = (x0, y0, x1, y1, dash = 0) => {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let k = 0; k <= n; k++) if (!dash || Math.floor(k / dash) % 2 === 0) { const px = Math.round(x0 + ((x1 - x0) * k) / n), py = Math.round(y0 + ((y1 - y0) * k) / n); setPixel(c, px, py, 1); if (!dash) setPixel(c, px + (y0 === y1 ? 0 : 1), py + (y0 === y1 ? 1 : 0), 1); }
    };
    const pts = [[x + cut, y], [x + w - 1 - cut, y], [x + w - 1, y + cut], [x + w - 1, y + h - 1 - cut], [x + w - 1 - cut, y + h - 1], [x + cut, y + h - 1], [x, y + h - 1 - cut], [x, y + cut]];
    for (let i = 0; i < pts.length; i++) seg(...pts[i], ...pts[(i + 1) % pts.length]);
    // knock the cut corners out to white
    for (let k = 0; k < cut; k++) for (let j = 0; j < cut - k; j++) {
      for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w - 1, y, -1, 1], [x, y + h - 1, 1, -1], [x + w - 1, y + h - 1, -1, -1]]) setPixel(c, cx + sx * j, cy + sy * k, 0);
    }
    for (let i = 0; i < pts.length; i++) seg(...pts[i], ...pts[(i + 1) % pts.length]);
    seg(x + cut + 4, y + 4, x + w - cut - 5, y + 4, 6);
    seg(x + cut + 4, y + h - 5, x + w - cut - 5, y + h - 5, 6);
  }
  PANELS.delete(c);
}

// a small alien landscape inside a picture box, with a motif in front of it
// (lit pixels of a G x G bitmap, drawn at scale s, with a black outline so it
// stands out against the scene)
export function scene(c, x0, y0, w, h, motif, G, s) {
  const P = 4, gw = Math.ceil(w / P), gh = Math.ceil(h / P);
  const ridge = (gx, base, amp, f1, f2) => base - amp * (0.55 * Math.abs(Math.sin(gx * f1)) + 0.45 * Math.abs(Math.sin(gx * f2 + 1.3)));
  const tone = (gx, gy) => {
    if (gy > gh - 6 + Math.sin(gx * 0.3) * 1.5) return 0;
    for (const [sx, sw, top] of [[gw * 0.08, 1.5, gh * 0.35], [gw * 0.93, 2, gh * 0.28]]) {
      const half = sw * ((gy - top) / (gh - top)) * 2 + 0.4;
      if (gy >= top && Math.abs(gx - sx) <= half) return 0;
    }
    if (gy > ridge(gx, gh - 8, 6, 0.21, 0.5)) return 1;
    if (gy > ridge(gx, gh - 14, 8, 0.11, 0.27)) return 2;
    if (Math.hypot(gx - gw * 0.84, gy - gh * 0.16) < gh * 0.08) return 4;
    if (((gx * 73 + gy * 151) % 53) === 0) return 4;
    return 0;
  };
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const t = tone(gx, gy);
    fill(c, x0 + gx * P, y0 + gy * P, Math.min(P, x0 + w - (x0 + gx * P)), Math.min(P, y0 + h - (y0 + gy * P)), toneLit(t, gx, gy) ? 0 : 1);
  }
  const mx = x0 + Math.round((w - G * s) / 2), my = y0 + Math.round((h - G * s) / 2);
  const lit = (x, y) => x >= 0 && y >= 0 && x < G && y < G && motif[y * G + x];
  for (let y = -1; y <= G; y++) for (let x = -1; x <= G; x++) {
    if (lit(x, y)) continue;
    if (lit(x - 1, y) || lit(x + 1, y) || lit(x, y - 1) || lit(x, y + 1)) fill(c, mx + x * s, my + y * s, s, s, 1);
  }
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) if (lit(x, y)) fill(c, mx + x * s, my + y * s, s, s, 0);
}
