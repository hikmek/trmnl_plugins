// glassbilen: the cute Japanese ice cream pieces (kawaii pixel style) -
// round "stitched" panels, puffy letters, our own smiling van with a soft
// serve on the roof, little ice cream friends, hearts and sparkles, and
// アイス ("aisu", ice cream) in katakana. All original drawings.
import { createCanvas, drawText, setPixel, textWidth, LINE_H } from "../weather-gb/pixeltext.mjs";

const W = 980, H = 680;
export function fill(c, x, y, w, h, v = 1) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  for (let yy = Math.max(0, y); yy < Math.min(c.h ?? H, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(c.w, x + w); xx++) setPixel(c, xx, yy, v);
}
const get = (c, x, y) => (x < 0 || y < 0 || x >= c.w || y >= (c.h ?? H) ? 0 : c.px[y * c.w + x]);

// ---------------------------------------------------------------------------
// Low-resolution drawing: a small grid of 0 white, 1 ink, 2 light (dithered)
// that is blown up by `s` - chunky, round pixel art.

export function grid(w, h) { return { w, h, a: new Uint8Array(w * h) }; }
const put = (g, x, y, v) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < g.w && y < g.h) g.a[y * g.w + x] = v; };
export function ellipse(g, cx, cy, rx, ry, v) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
    if (((x - cx) / (rx + 0.35)) ** 2 + ((y - cy) / (ry + 0.35)) ** 2 <= 1) put(g, x, y, v);
}
export function rrect(g, x0, y0, w, h, r, v) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const dx = x < x0 + r ? x0 + r - x - 0.5 : x >= x0 + w - r ? x - (x0 + w - r) + 0.5 : 0;
    const dy = y < y0 + r ? y0 + r - y - 0.5 : y >= y0 + h - r ? y - (y0 + h - r) + 0.5 : 0;
    if (dx * dx + dy * dy <= r * r + 0.5) put(g, x, y, v);
  }
}
const rect = (g, x0, y0, w, h, v) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(g, x, y, v); };
// fill a shape, then give it a 1-cell ink outline: draw with `body`, outline added by `outline()`
function outline(g) {
  const src = g.a.slice();
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    if (src[y * g.w + x] !== 3) continue;
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const xx = x + dx, yy = y + dy; return xx < 0 || yy < 0 || xx >= g.w || yy >= g.h || src[yy * g.w + xx] === 0; });
    g.a[y * g.w + x] = edge ? 1 : 0;
  }
}
// draw the grid at x0,y0, each cell s x s pixels; 2 is a light dither
export function blitGrid(c, g, x0, y0, s) {
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const v = g.a[y * g.w + x];
    if (v === 1) fill(c, x0 + x * s, y0 + y * s, s, s, 1);
    else if (v === 2) for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) { const px = x0 + x * s + xx, py = y0 + y * s + yy; if ((px + py) % 4 === 0 || (px % 4 === 2 && py % 4 === 0)) setPixel(c, px, py, 1); }
    else if (v === 4) fill(c, x0 + x * s, y0 + y * s, s, s, 0);
  }
}

// a cute face: eyes with a shine, rosy cheeks, a small "w" mouth (or sad)
function face(g, cx, cy, { sad = false, wide = 5, big = false } = {}) {
  for (const sx of [-1, 1]) {
    const ex = cx + sx * wide;
    if (sad) { put(g, ex - 1, cy, 1); put(g, ex, cy + 1, 1); put(g, ex + 1, cy, 1); } // closed, teary eye
    else if (big) { rect(g, ex - 1, cy - 1, 2, 3, 1); put(g, ex - 1, cy - 1, 4); }
    else rect(g, ex, cy - 1, 1, 2, 1);
    rect(g, ex + sx * (big ? 2 : 1) - (big ? 1 : 0), cy + (big ? 2 : 1), big ? 3 : 1, 1, 2); // blush
  }
  if (sad) { put(g, cx - 1, cy + (big ? 3 : 2), 1); put(g, cx, cy + (big ? 2 : 1), 1); put(g, cx + 1, cy + (big ? 3 : 2), 1); }
  else if (big) { put(g, cx - 2, cy + 2, 1); put(g, cx - 1, cy + 3, 1); put(g, cx, cy + 2, 1); put(g, cx + 1, cy + 3, 1); put(g, cx + 2, cy + 2, 1); }
  else { put(g, cx - 1, cy + 1, 1); put(g, cx, cy + 2, 1); put(g, cx + 1, cy + 1, 1); }
}

// our own van: round, smiling, a soft serve with a face on the roof
export function vanGrid({ sad = false, snow = false } = {}) {
  const g = grid(60, 44);
  // the soft serve on the roof: three swirls, a tip, a cone below
  for (let k = 0; k < 6; k++) put(g, 27 + Math.floor(k / 2), 12 + k % 2 + Math.floor(k / 2), 3);
  rect(g, 25, 11, 10, 3, 3); // cone top
  for (let y = 0; y < 4; y++) rect(g, 26 + Math.floor(y / 2), 14 + y, 8 - Math.floor(y / 2) * 2, 1, 3);
  ellipse(g, 30, 9, 7, 2.4, 3); ellipse(g, 30, 6, 5.2, 2.2, 3); ellipse(g, 30, 3.4, 3.4, 1.8, 3); put(g, 31, 1, 3); put(g, 32, 1, 3);
  // the body, the cab and the wheels
  rrect(g, 3, 16, 50, 20, 6, 3);
  rrect(g, 42, 19, 15, 17, 5, 3);
  ellipse(g, 15, 37, 4.5, 4.5, 3); ellipse(g, 45, 37, 4.5, 4.5, 3);
  outline(g);
  // swirl lines and the cone's waffle
  for (const [y, x0, x1] of [[9, 24, 36], [6, 26, 34]]) for (let x = x0; x <= x1; x++) if (x % 2 === 0) put(g, x, y + 1, 2);
  for (let x = 26; x <= 33; x += 2) put(g, x, 12, 1);
  face(g, 30, 6, { sad, wide: 2 });
  // an awning with scallops over the serving window
  for (let x = 6; x <= 38; x++) { put(g, x, 17, 1); if (Math.floor((x - 6) / 4) % 2 === 0) { put(g, x, 18, 2); put(g, x, 19, 2); } }
  for (let x = 6; x <= 38; x += 4) { put(g, x + 1, 20, 1); put(g, x + 2, 20, 1); }
  // the big face on the side
  face(g, 22, 25, { sad, wide: 6, big: true });
  // windscreen and headlight
  rrect(g, 46, 21, 8, 6, 2, 1); rrect(g, 47, 22, 6, 4, 1, 2); put(g, 47, 22, 4);
  rect(g, 55, 30, 2, 2, 1);
  // a soft stripe along the bottom
  for (let x = 5; x <= 51; x++) { put(g, x, 31, 1); put(g, x, 32, 2); put(g, x, 33, 2); }
  // wheels: hub with a shine
  for (const wx of [15, 45]) { ellipse(g, wx, 37, 3, 3, 1); rect(g, wx - 1, 36, 2, 2, 0); put(g, wx - 2, 35, 4); }
  if (snow) for (let k = 0; k < 12; k++) put(g, (k * 23) % 58 + 1, (k * 7) % 14, 1);
  return g;
}

// small ice cream friends for decoration (and the stop on the map)
export function friendGrid(kind, { sad = false } = {}) {
  if (kind === "cone") {
    const g = grid(15, 20);
    ellipse(g, 7, 5, 5.5, 4.5, 3); ellipse(g, 7, 2, 3, 2, 3);
    for (let y = 0; y < 10; y++) rect(g, 2 + Math.floor(y / 2), 9 + y, 11 - Math.floor(y / 2) * 2, 1, 3);
    outline(g);
    for (let y = 11; y < 18; y += 2) for (let x = 3; x < 12; x += 2) if (g.a[y * 15 + x] === 0) put(g, x + ((y / 2) % 2), y, 2);
    rect(g, 1, 9, 13, 1, 1);
    face(g, 7, 5, { sad, wide: 2 });
    return g;
  }
  if (kind === "popsicle") {
    const g = grid(13, 22);
    rrect(g, 1, 0, 11, 16, 5, 3); rect(g, 5, 15, 3, 6, 3);
    outline(g);
    ellipse(g, 10, 1, 1.6, 1.6, 0); put(g, 11, 3, 0); // a bite out of the corner
    rect(g, 3, 2, 1, 3, 2);
    face(g, 6, 8, { sad, wide: 2 });
    return g;
  }
  // a scoop in a cup
  const g = grid(17, 16);
  ellipse(g, 8, 5, 6, 4.5, 3); ellipse(g, 4, 2, 1.6, 1.6, 3);
  rrect(g, 2, 8, 13, 7, 2, 3);
  outline(g);
  rect(g, 1, 8, 15, 1, 1);
  for (let x = 3; x < 14; x += 3) rect(g, x, 10, 1, 4, 2);
  face(g, 8, 4, { sad, wide: 3 });
  put(g, 4, 1, 1); put(g, 5, 0, 1); // a cherry stalk
  return g;
}

// ---------------------------------------------------------------------------
// Frames, puffy letters, katakana, little shapes

// a round panel with a thick ink line and a stitched line inside
export function cutePanel(c, x, y, w, h, r = 16) {
  const inside = (xx, yy, rr, ins) => {
    const ax = xx - x, ay = yy - y, R = rr - ins;
    const dx = ax < rr ? rr - ax : ax > w - 1 - rr ? ax - (w - 1 - rr) : 0;
    const dy = ay < rr ? rr - ay : ay > h - 1 - rr ? ay - (h - 1 - rr) : 0;
    return ax >= ins && ay >= ins && ax <= w - 1 - ins && ay <= h - 1 - ins && dx * dx + dy * dy <= R * R;
  };
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    if (!inside(xx, yy, r, 0)) continue;
    const border = !inside(xx, yy, r, 3);
    const stitch = !border && !inside(xx, yy, r, 7) && inside(xx, yy, r, 6) && Math.floor((xx + yy) / 4) % 2 === 0;
    setPixel(c, xx, yy, border || stitch ? 1 : 0);
  }
}
// sparse polka dots for the background between the panels
export function polka(c) {
  for (let y = 4; y < H; y += 18) for (let x = (Math.floor(y / 18) % 2) * 9 + 4; x < W; x += 18) { fill(c, x, y, 3, 3); }
}

// text scaled up n times, as puffy white letters with a thick ink outline
export function puffy(c, x0, y0, text, n, { bold = true, line = 3 } = {}) {
  const w = textWidth(text, bold);
  const t = createCanvas(w, LINE_H);
  drawText(t, 0, 0, text, { bold });
  const W2 = w * n + line * 2 + 2, H2 = LINE_H * n + line * 2 + 2;
  const m = new Uint8Array(W2 * H2);
  for (let yy = 0; yy < LINE_H; yy++) for (let xx = 0; xx < w; xx++) if (t.px[yy * w + xx]) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) m[(line + yy * n + a) * W2 + line + xx * n + b] = 1;
  for (let yy = 0; yy < H2; yy++) for (let xx = 0; xx < W2; xx++) {
    const px = x0 - line + xx, py = y0 - line + yy;
    if (m[yy * W2 + xx]) { setPixel(c, px, py, 0); continue; }
    let near = false;
    for (let dy = -line; dy <= line && !near; dy++) for (let dx = -line; dx <= line; dx++) {
      if (dx * dx + dy * dy > line * line + 1) continue;
      const qx = xx + dx, qy = yy + dy;
      if (qx >= 0 && qy >= 0 && qx < W2 && qy < H2 && m[qy * W2 + qx]) { near = true; break; }
    }
    if (near) setPixel(c, px, py, 1);
  }
  return w * n;
}
export const puffyWidth = (text, n, bold = true) => textWidth(text, bold) * n;

// アイス - "aisu", ice cream, in our own 7 x 7 katakana
const KANA = {
  ア: ["########", "......#.", "...#.#..", "...##...", "...#....", "...#....", "..#.....", ".#......"],
  イ: ["......#.", ".....#..", "....#...", "..###...", ".#..#...", "....#...", "....#...", "....#..."],
  ス: [".######.", "......#.", ".....#..", "....#...", "...#.#..", "..#...#.", ".#.....#", "#......."],
};
export function kana(c, x0, y0, text, s, v = 1) {
  [...text].forEach((ch, i) => (KANA[ch] ?? []).forEach((row, r) => [...row].forEach((p, k) => { if (p === "#") fill(c, x0 + i * 10 * s + k * s, y0 + r * s, s, s, v); })));
  return [...text].length * 10 * s - 2 * s;
}

export function heart(c, x, y, s, v = 1) {
  const rows = [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."];
  rows.forEach((row, r) => [...row].forEach((p, k) => { if (p === "#") fill(c, x + k * s, y + r * s, s, s, v); }));
}
export function sparkle(c, x, y, r = 4, v = 1) {
  for (let k = -r; k <= r; k++) { setPixel(c, x + k, y, v); setPixel(c, x, y + k, v); }
  fill(c, x - 1, y - 1, 3, 3, v);
  for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) if (r > 4) setPixel(c, x + dx, y + dy, v);
}
export function tinyStar(c, x, y, v = 1) {
  const rows = ["..#..", "..#..", "#####", ".###.", ".#.#."];
  rows.forEach((row, r) => [...row].forEach((p, k) => { if (p === "#") fill(c, x + k * 2, y + r * 2, 2, 2, v); }));
}
