// Draws one maze picture, Game Boy style, on a coarse 1-bit grid
// (PW x PH Game Boy pixels; fetch.mjs blows each one up to 2x2 screen pixels).
// Every picture is generated from a seed: an own interpretation of the TYPE of
// maze (hedge maze in the place's shape, church labyrinth, arcade maze, 3D
// corridor ...), not a copy of the real plan or game level.

import { createCanvas, drawText, textWidth, LINE_H } from "../weather-gb/pixeltext.mjs";

export const PW = 310;
export const PH = 316;

// --- tiny 1-bit canvas helpers -------------------------------------------
function canvas() {
  return { w: PW, h: PH, px: new Uint8Array(PW * PH) };
}
const set = (c, x, y, v = 1) => {
  x = Math.round(x);
  y = Math.round(y);
  if (x >= 0 && y >= 0 && x < c.w && y < c.h) c.px[y * c.w + x] = v;
};
const get = (c, x, y) => (x >= 0 && y >= 0 && x < c.w && y < c.h ? c.px[y * c.w + x] : 0);
function rect(c, x, y, w, h, v = 1) {
  for (let yy = Math.round(y); yy < Math.round(y + h); yy++) for (let xx = Math.round(x); xx < Math.round(x + w); xx++) set(c, xx, yy, v);
}
function outline(c, x, y, w, h, t = 1) {
  rect(c, x, y, w, t);
  rect(c, x, y + h - t, w, t);
  rect(c, x, y, t, h);
  rect(c, x + w - t, y, t, h);
}
function line(c, x0, y0, x1, y1, { dotted = false } = {}) {
  [x0, y0, x1, y1] = [x0, y0, x1, y1].map(Math.round);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, n = 0;
  for (;;) {
    if (!dotted || n++ % 2 === 0) set(c, x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
function disc(c, cx, cy, r, v = 1) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) set(c, cx + x, cy + y, v);
}
function ring(c, cx, cy, r, t = 1) {
  for (let y = -r - 1; y <= r + 1; y++)
    for (let x = -r - 1; x <= r + 1; x++) {
      const d = Math.sqrt(x * x + y * y);
      if (d <= r + 0.5 && d > r - t + 0.5) set(c, cx + x, cy + y);
    }
}
// draw a small sprite given as strings ("#" = pixel)
function sprite(c, rows, x, y, n = 1) {
  rows.forEach((row, yy) => [...row].forEach((ch, xx) => ch === "#" && rect(c, x + xx * n, y + yy * n, n, n)));
}
function text(c, x, y, s) {
  const w = textWidth(s);
  const t = createCanvas(w, LINE_H);
  drawText(t, 0, 0, s);
  for (let yy = 0; yy < LINE_H; yy++) for (let xx = 0; xx < w; xx++) if (t.px[yy * w + xx]) set(c, x + xx, y + yy);
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (r, xs) => {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
  return xs;
};

// --- perfect maze on a grid (recursive backtracker), optional cell mask ---
// returns { cols, rows, in(i,j), open: Set("i,j|i2,j2") }
function gridMaze(cols, rows, r, inMask = () => true, start) {
  const inside = (i, j) => i >= 0 && j >= 0 && i < cols && j < rows && inMask(i, j);
  const key = (a, b, c2, d) => (a < c2 || (a === c2 && b < d) ? `${a},${b}|${c2},${d}` : `${c2},${d}|${a},${b}`);
  const open = new Set();
  const seen = new Set();
  let s = start;
  if (!s) for (let j = 0; j < rows && !s; j++) for (let i = 0; i < cols && !s; i++) if (inside(i, j)) s = [i, j];
  const stack = [s];
  seen.add(`${s[0]},${s[1]}`);
  while (stack.length) {
    const [i, j] = stack[stack.length - 1];
    const nb = shuffle(r, [[1, 0], [-1, 0], [0, 1], [0, -1]])
      .map(([dx, dy]) => [i + dx, j + dy])
      .filter(([a, b]) => inside(a, b) && !seen.has(`${a},${b}`));
    if (!nb.length) {
      stack.pop();
      continue;
    }
    const [a, b] = nb[0];
    open.add(key(i, j, a, b));
    seen.add(`${a},${b}`);
    stack.push([a, b]);
  }
  return { cols, rows, in: (i, j) => inside(i, j) && seen.has(`${i},${j}`), isOpen: (a, b, c2, d) => open.has(key(a, b, c2, d)), open, key };
}

// --- styles ----------------------------------------------------------------

const MASKS = {
  rect: (x, y) => Math.abs(x) < 0.97 && Math.abs(y) < 0.97,
  trapezoid: (x, y) => Math.abs(y) < 0.8 && Math.abs(x) < 0.62 + 0.36 * ((y + 0.8) / 1.6),
  circle: (x, y) => x * x + y * y < 0.94,
  round: (x, y) => x ** 4 + y ** 4 < 0.82,
  star: (x, y) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    return r < 0.5 + 0.45 * Math.pow(Math.abs(Math.cos(4 * a)), 2.5);
  },
  pineapple: (x, y) => (x / 0.62) ** 2 + ((y - 0.2) / 0.76) ** 2 < 1 || (y < -0.5 && y > -0.97 && Math.abs(x) < 0.36 * ((y + 0.97) / 0.47) && Math.abs(Math.sin(x * 9)) < 0.75),
  blob: (x, y) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    return r < 0.78 + 0.13 * Math.sin(3 * a + 1) + 0.07 * Math.cos(5 * a);
  },
};

function hedge(c, m, r) {
  const cs = m.cell ?? 8, wt = 2;
  const cols = Math.floor((PW - wt) / cs), rows = Math.floor((PH - wt) / cs);
  const ox = Math.floor((PW - cols * cs) / 2), oy = Math.floor((PH - cols * cs) / 2);
  const mask = MASKS[m.shape] ?? MASKS.rect;
  const nx = (i) => ((i + 0.5) / cols) * 2 - 1, ny = (j) => ((j + 0.5) / cols) * 2 - 1;
  const ci = Math.floor(cols / 2), cj = Math.floor(cols / 2);
  const g = gridMaze(cols, cols, r, (i, j) => mask(nx(i), ny(j)), [ci, cj]);
  // the centre: a clearing of 3x3 cells
  const centre = (i, j) => m.centre && Math.abs(i - ci) <= 1 && Math.abs(j - cj) <= 1;
  // entrance: the lowest cell of the centre column
  let ej = cols - 1;
  while (ej > 0 && !g.in(ci, ej)) ej--;
  for (let j = 0; j < cols; j++)
    for (let i = 0; i < cols; i++) {
      if (!g.in(i, j)) continue;
      const x = ox + i * cs, y = oy + j * cs;
      const wall = (a, b) => !g.in(a, b) || (!g.isOpen(i, j, a, b) && !(centre(i, j) && centre(a, b)));
      if (wall(i + 1, j)) rect(c, x + cs, y, wt, cs + wt);
      if (wall(i, j + 1) && !(i === ci && j === ej)) rect(c, x, y + cs, cs + wt, wt);
      if (!g.in(i - 1, j)) rect(c, x, y, wt, cs + wt);
      if (!g.in(i, j - 1)) rect(c, x, y, cs + wt, wt);
      if (m.look === "snow") for (let k = 0; k < 3; k++) if (r() < 0.5) set(c, x + 3 + Math.floor(r() * (cs - 4)), y + 3 + Math.floor(r() * (cs - 4)));
    }
  // entrance arrow
  const ax = ox + ci * cs + cs / 2 + 1, ay = oy + (ej + 1) * cs + 4;
  if (ay < PH - 4) sprite(c, ["..#..", ".###.", "#.#.#", "..#.."], ax - 2, Math.min(ay, PH - 5));
  // centre features
  const cx = ox + ci * cs + cs / 2 + 1, cy = oy + cj * cs + cs / 2 + 1;
  if (m.centre === "tower") {
    ring(c, cx, cy, 9, 2);
    disc(c, cx, cy, 3);
  } else if (m.centre === "statue") {
    sprite(c, ["..#..", ".###.", "..#..", ".###.", "#.#.#", "..#..", ".#.#.", ".#.#.", "#####"], cx - 2, cy - 5);
  } else if (m.centre === "mound") {
    for (let k = 0; k < 8; k++) rect(c, cx - k, cy - 4 + k, 2 * k + 1, 1);
  }
}

// Unicursal concentric labyrinth (one path, no choices) in the given shape.
function rings(c, m) {
  const n = m.rings ?? 7;
  const cx = PW / 2, cy = PH / 2 - 4;
  const R = 148;
  const centreR = n > 9 ? 26 : 34;
  const step = (R - centreR) / n;
  const wt = Math.max(2, Math.round(step * 0.35));
  const metric = {
    circle: (x, y) => Math.hypot(x, y),
    square: (x, y) => Math.max(Math.abs(x), Math.abs(y)),
    octagon: (x, y) => Math.max(Math.abs(x), Math.abs(y), (Math.abs(x) + Math.abs(y)) / 1.25),
    bastion: (x, y) => Math.pow(Math.abs(x) ** 3 + Math.abs(y) ** 3, 1 / 3) - 10 * Math.max(0, Math.cos(4 * Math.atan2(y, x) + Math.PI)),
  }[m.shape] ?? ((x, y) => Math.hypot(x, y));
  const gap = step * 0.9;
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < PW; x++) {
      const dx = x - cx, dy = y - cy;
      const d = metric(dx, dy);
      if (d > R + wt) continue;
      // ring walls k = 0 (around the centre) .. n (outside)
      const k = Math.round((d - centreR) / step);
      const onWall = k >= 0 && k <= n && Math.abs(d - (centreR + k * step)) < wt / 2;
      // barrier: a straight wall from the centre ring to the outside, pointing down
      const onBarrier = dy > 0 && Math.abs(dx) < wt / 2 && d > centreR && d < R;
      if (onWall) {
        // gaps next to the barrier, alternating sides: outside wall on the left
        // (the way in), then right, left ... - so the path snakes in, one way only
        const side = (n - k) % 2 === 0 ? -1 : 1;
        const inGap = dy > 0 && dx * side > wt / 2 && dx * side < wt / 2 + gap;
        if (!inGap) set(c, x, y);
      } else if (onBarrier) set(c, x, y);
    }
  // a rosette in the middle
  for (let a = 0; a < 6; a++) ring(c, cx + Math.cos((a * Math.PI) / 3) * 9, cy + Math.sin((a * Math.PI) / 3) * 9, 5, 1);
  disc(c, cx, cy, 3);
  // way in
  const ex = cx - wt / 2 - gap / 2;
  sprite(c, ["..#..", ".###.", "#.#.#", "..#.."], ex - 2, Math.min(PH - 6, cy + metric(0, 1) * 0 + R + wt + 2));
}

// Symmetric arcade-style maze with outlined walls and dots (no characters).
function arcade(c, r) {
  const BW = 19, BH = 21, bs = 15;
  const ox = Math.floor((PW - BW * bs) / 2), oy = Math.floor((PH - BH * bs) / 2);
  const wall = Array.from({ length: BH }, () => Array(BW).fill(1));
  const half = gridMaze(5, 10, r);
  const cellXY = (i, j) => [1 + i * 2, 1 + j * 2];
  for (let j = 0; j < 10; j++)
    for (let i = 0; i < 5; i++) {
      const [x, y] = cellXY(i, j);
      wall[y][x] = 0;
      if (i < 4 && half.isOpen(i, j, i + 1, j)) wall[y][x + 1] = 0;
      if (j < 9 && half.isOpen(i, j, i, j + 1)) wall[y + 1][x] = 0;
    }
  // extra openings for loops (arcade mazes have no dead ends to speak of)
  for (let y = 1; y < BH - 1; y++)
    for (let x = 1; x < 10; x++)
      if (wall[y][x] && ((x % 2 === 0) !== (y % 2 === 0)) && r() < 0.28) wall[y][x] = 0;
  wall[BH - 1].fill(1);
  for (let y = 0; y < BH; y++) for (let x = 10; x < BW; x++) wall[y][x] = wall[y][BW - 1 - x];
  // join the two halves through the middle column
  for (let y = 1; y < BH - 1; y += 2) if (r() < 0.6) wall[y][9] = 0;
  // ghost-house-like box in the middle is left out; draw
  const W = (x, y) => (x < 0 || y < 0 || x >= BW || y >= BH ? 1 : wall[y][x]);
  for (let y = 0; y < BH; y++)
    for (let x = 0; x < BW; x++) {
      const X = ox + x * bs, Y = oy + y * bs;
      if (W(x, y)) {
        // outline the wall where it meets a corridor
        if (!W(x, y - 1)) rect(c, X, Y + 3, bs, 2);
        if (!W(x, y + 1)) rect(c, X, Y + bs - 5, bs, 2);
        if (!W(x - 1, y)) rect(c, X + 3, Y, 2, bs);
        if (!W(x + 1, y)) rect(c, X + bs - 5, Y, 2, bs);
      } else {
        const big = (x === 1 || x === BW - 2) && (y === 1 || y === BH - 2);
        if (big) disc(c, X + bs / 2, Y + bs / 2, 3);
        else rect(c, X + bs / 2 - 1, Y + bs / 2 - 1, 2, 2);
      }
    }
  outline(c, ox, oy, BW * bs, BH * bs, 2);
}

// Block maze: filled blocks (Adventure / Entombed / temple).
function blockMaze(c, r, { cols, rows, bs, mirror = false, loops = 0, dither = false, pillars = false, player = true }) {
  const BW = cols * 2 + 1, BH = rows * 2 + 1;
  const g = gridMaze(mirror ? Math.ceil(cols / 2) : cols, rows, r);
  const wall = Array.from({ length: BH }, () => Array(BW).fill(1));
  const gc = mirror ? Math.ceil(cols / 2) : cols;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < gc; i++) {
      const x = 1 + i * 2, y = 1 + j * 2;
      wall[y][x] = 0;
      if (i < gc - 1 && g.isOpen(i, j, i + 1, j)) wall[y][x + 1] = 0;
      if (j < rows - 1 && g.isOpen(i, j, i, j + 1)) wall[y + 1][x] = 0;
    }
  for (let y = 1; y < BH - 1; y++) for (let x = 1; x < BW - 1; x++) if (wall[y][x] && (x % 2 === 0) !== (y % 2 === 0) && r() < loops) wall[y][x] = 0;
  if (mirror) for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) if (x > BW / 2) wall[y][x] = wall[y][BW - 1 - x];
  wall[0][1] = 0; // way in at the top
  wall[BH - 1][BW - 2] = 0; // way out at the bottom
  const ox = Math.floor((PW - BW * bs) / 2), oy = Math.floor((PH - BH * bs) / 2);
  for (let y = 0; y < BH; y++)
    for (let x = 0; x < BW; x++) {
      if (!wall[y][x]) continue;
      const X = ox + x * bs, Y = oy + y * bs;
      if (dither) {
        outline(c, X, Y, bs, bs, 1);
        for (let yy = 2; yy < bs - 2; yy += 2) for (let xx = 2 + (yy % 4 ? 1 : 0); xx < bs - 2; xx += 2) set(c, X + xx, Y + yy);
      } else rect(c, X, Y, bs, bs);
    }
  if (pillars) for (let y = 2; y < BH - 1; y += 4) for (let x = 2; x < BW - 1; x += 4) if (!wall[y][x]) disc(c, ox + x * bs + bs / 2, oy + y * bs + bs / 2, Math.floor(bs / 3));
  if (player) rect(c, ox + bs + 2, oy + bs + 2, bs - 4, bs - 4);
}

function berzerk(c, r) {
  const X0 = 14, Y0 = 30, W = PW - 28, H = PH - 60;
  const t = 4;
  const doorW = 40;
  // outer walls with an exit in the middle of each side (one closed, as when you came in)
  const closed = Math.floor(r() * 4);
  const sides = [
    () => { rect(c, X0, Y0, (W - doorW) / 2, t); rect(c, X0 + (W + doorW) / 2, Y0, (W - doorW) / 2, t); },
    () => { rect(c, X0 + W - t, Y0, t, (H - doorW) / 2); rect(c, X0 + W - t, Y0 + (H + doorW) / 2, t, (H - doorW) / 2); },
    () => { rect(c, X0, Y0 + H - t, (W - doorW) / 2, t); rect(c, X0 + (W + doorW) / 2, Y0 + H - t, (W - doorW) / 2, t); },
    () => { rect(c, X0, Y0, t, (H - doorW) / 2); rect(c, X0, Y0 + (H + doorW) / 2, t, (H - doorW) / 2); },
  ];
  sides.forEach((f, k) => f());
  if (closed === 0) rect(c, X0, Y0, W, t);
  if (closed === 1) rect(c, X0 + W - t, Y0, t, H);
  if (closed === 2) rect(c, X0, Y0 + H - t, W, t);
  if (closed === 3) rect(c, X0, Y0, t, H);
  // inner wall stubs from a 4x2 grid of posts
  const px = [1, 2, 3, 4].map((k) => X0 + (W * k) / 5), py = [1, 2].map((k) => Y0 + (H * k) / 3);
  for (const x of px)
    for (const y of py) {
      const d = Math.floor(r() * 4);
      if (d === 0) rect(c, x - t / 2, y - H / 3, t, H / 3 + t / 2);
      if (d === 1) rect(c, x - t / 2, y, t, H / 3);
      if (d === 2) rect(c, x - W / 5, y - t / 2, W / 5 + t / 2, t);
      if (d === 3) rect(c, x, y - t / 2, W / 5, t);
    }
  // own little robots and the player
  const robot = [".###.", "#.#.#", "#####", ".#.#.", "##.##", ".#.#.", "##.##"];
  for (let k = 0; k < 4; k++) sprite(c, robot, X0 + 30 + Math.floor(r() * (W - 70)), Y0 + 20 + Math.floor(r() * (H - 50)), 2);
  sprite(c, ["..#..", ".###.", "..#..", ".###.", "#.#.#", ".#.#.", ".#.#."], X0 + 12, Y0 + H / 2 - 7, 2);
  text(c, X0, 6, "SCORE 004250");
}

function rogue(c, r) {
  const COLS = 38, ROWS = 19;
  const map = Array.from({ length: ROWS }, () => Array(COLS).fill(" "));
  const rooms = [];
  for (let gy = 0; gy < 2; gy++)
    for (let gx = 0; gx < 3; gx++) {
      if (r() < 0.12 && rooms.length > 2) continue;
      const cw = Math.floor(COLS / 3), ch = Math.floor(ROWS / 2);
      const w = 5 + Math.floor(r() * (cw - 7)), h = 3 + Math.floor(r() * (ch - 5));
      const x = gx * cw + 1 + Math.floor(r() * (cw - w - 2)), y = gy * ch + 1 + Math.floor(r() * (ch - h - 2));
      rooms.push({ x, y, w, h, gx, gy });
      for (let yy = y; yy < y + h; yy++)
        for (let xx = x; xx < x + w; xx++)
          map[yy][xx] = yy === y || yy === y + h - 1 ? "-" : xx === x || xx === x + w - 1 ? "|" : ".";
    }
  const mid = (rm) => [rm.x + Math.floor(rm.w / 2), rm.y + Math.floor(rm.h / 2)];
  const dig = (x, y) => {
    if (map[y][x] === " ") map[y][x] = "#";
    else if (map[y][x] === "-" || map[y][x] === "|") map[y][x] = "+";
  };
  for (let k = 1; k < rooms.length; k++) {
    const [x0, y0] = mid(rooms[k - 1]), [x1, y1] = mid(rooms[k]);
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) dig(x, y0);
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) dig(x1, y);
  }
  for (const rm of rooms) for (let yy = rm.y + 1; yy < rm.y + rm.h - 1; yy++) for (let xx = rm.x + 1; xx < rm.x + rm.w - 1; xx++) map[yy][xx] = ".";
  const put = (ch) => {
    const rm = rooms[Math.floor(r() * rooms.length)];
    map[rm.y + 1 + Math.floor(r() * (rm.h - 2))][rm.x + 1 + Math.floor(r() * (rm.w - 2))] = ch;
  };
  ["@", ">", "$", "$", "%", "!", "D"].forEach(put);
  map.forEach((row, y) => text(c, 3, 2 + y * 16, row.join("")));
}

// First-person corridor (pseudo 3D) from a tiny maze.
function corridor(c, m, r) {
  const cx = PW / 2, cy = PH / 2;
  const frames = [0, 1, 2, 3, 4].map((d) => {
    const s = 1 / (1 + d * 0.85);
    return { x0: cx - 150 * s, x1: cx + 150 * s, y0: cy - 150 * s, y1: cy + 150 * s };
  });
  const depth = 2 + Math.floor(r() * 3); // end wall at this frame
  const L = [], R = [];
  for (let d = 0; d < depth; d++) {
    L.push(r() < 0.4);
    R.push(r() < 0.4);
  }
  const fillWall = (pts) => {
    if (m.look === "wire") return;
    // fill a quad (pts in order) with a pattern
    const ys = pts.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const xs = [];
      for (let k = 0; k < pts.length; k++) {
        const [a, b] = [pts[k], pts[(k + 1) % pts.length]];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) {
          if (m.look === "brick") {
            const row = Math.floor(y / 6);
            if (y % 6 === 0 || (x + (row % 2) * 8) % 16 === 0) set(c, x, y);
          } else if ((x + y) % 2 === 0) set(c, x, y);
        }
    }
  };
  for (let d = 0; d < depth; d++) {
    const a = frames[d], b = frames[d + 1];
    // left side
    if (L[d]) {
      line(c, b.x0, b.y0, b.x0, b.y1);
      line(c, a.x0, b.y0, b.x0, b.y0);
      line(c, a.x0, b.y1, b.x0, b.y1);
    } else {
      fillWall([[a.x0, a.y0], [b.x0, b.y0], [b.x0, b.y1], [a.x0, a.y1]]);
      line(c, a.x0, a.y0, b.x0, b.y0);
      line(c, a.x0, a.y1, b.x0, b.y1);
    }
    if (R[d]) {
      line(c, b.x1, b.y0, b.x1, b.y1);
      line(c, a.x1, b.y0, b.x1, b.y0);
      line(c, a.x1, b.y1, b.x1, b.y1);
    } else {
      fillWall([[a.x1, a.y0], [b.x1, b.y0], [b.x1, b.y1], [a.x1, a.y1]]);
      line(c, a.x1, a.y0, b.x1, b.y0);
      line(c, a.x1, a.y1, b.x1, b.y1);
    }
    line(c, a.x0, a.y0, a.x0, a.y1);
    line(c, a.x1, a.y0, a.x1, a.y1);
  }
  const e = frames[depth];
  fillWall([[e.x0, e.y0], [e.x1, e.y0], [e.x1, e.y1], [e.x0, e.y1]]);
  outline(c, e.x0, e.y0, e.x1 - e.x0 + 1, e.y1 - e.y0 + 1, 1);
  // floor dots
  for (let y = Math.ceil(e.y1) + 3; y < PH; y += 6) for (let x = 0; x < PW; x += 12) set(c, x + (y % 12 ? 6 : 0), y);
  const f = frames[Math.min(1, depth - 1) + 1];
  const mx = cx, my = (f.y0 + f.y1) / 2;
  if (m.look === "wire") {
    // a flying eye
    ring(c, mx, my, 22, 2);
    disc(c, mx + 6, my, 8);
    disc(c, mx + 8, my - 2, 2, 0);
  } else if (m.look === "monster") {
    // an own monster, head-on, jaws open
    sprite(c, [
      "...##########...",
      "..############..",
      ".###..####..###.",
      ".##.##.##.##.##.",
      ".###..####..###.",
      "################",
      "#.#.#.#.#.#.#.##",
      "#..............#",
      "#..............#",
      "##.#.#.#.#.#.#.#",
      ".##############.",
      "..##.......##...",
      "..##.......##...",
    ], mx - 32, my - 30, 4);
    text(c, 8, PH - 20, "RUN, HE IS BEHIND YOU");
  }
}

function theseus(c, r) {
  const n = 5, cs = 52, wt = 4;
  const ox = Math.floor((PW - n * cs) / 2), oy = Math.floor((PH - n * cs) / 2);
  const g = gridMaze(n, n, r);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ox + i * cs, y = oy + j * cs;
      if (i === n - 1 || !g.isOpen(i, j, i + 1, j)) rect(c, x + cs, y, wt, cs + wt);
      if (j === n - 1 || !g.isOpen(i, j, i, j + 1)) rect(c, x, y + cs, cs + wt, wt);
      if (i === 0) rect(c, x, y, wt, cs + wt);
      if (j === 0) rect(c, x, y, cs + wt, wt);
      for (let k = 6; k < cs; k += 13) for (let l = 6; l < cs; l += 13) set(c, x + k, y + l); // floor grid
    }
  // the mouse, and the goal
  sprite(c, ["...##.....", "..####....", ".#.####...", "#######...", ".######..#", "..######.#", "...#..#.#."], ox + 12, oy + 18, 3);
  const gx = ox + (n - 1) * cs + cs / 2, gy = oy + (n - 1) * cs + cs / 2;
  ring(c, gx, gy, 12, 2);
  disc(c, gx, gy, 4);
}

function woods(c, r) {
  const n = 5, ts = 26;
  const B = n * 2 + 1;
  const ox = Math.floor((PW - B * ts) / 2), oy = Math.floor((PH - B * ts) / 2);
  const g = gridMaze(n, n, r);
  const open = Array.from({ length: B }, () => Array(B).fill(false));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      open[1 + j * 2][1 + i * 2] = true;
      if (i < n - 1 && g.isOpen(i, j, i + 1, j)) open[1 + j * 2][2 + i * 2] = true;
      if (j < n - 1 && g.isOpen(i, j, i, j + 1)) open[2 + j * 2][1 + i * 2] = true;
    }
  // four ways out - only one is right
  const mid = 1 + 2 * Math.floor(n / 2);
  open[0][mid] = open[B - 1][mid] = open[mid][0] = open[mid][B - 1] = true;
  const tree = ["....##....", "...####...", "..######..", "...####...", ".########.", "..######..", "##########", "....##....", "....##...."];
  for (let y = 0; y < B; y++)
    for (let x = 0; x < B; x++) {
      if (!open[y][x]) sprite(c, tree, ox + x * ts + 3, oy + y * ts + 3, 2);
      else if (r() < 0.12) set(c, ox + x * ts + 12, oy + y * ts + 14);
    }
  const arrows = { up: ["..#..", ".###.", "#####"], down: ["#####", ".###.", "..#.."], left: ["..#", ".##", "###", ".##", "..#"], right: ["#..", "##.", "###", "##.", "#.."] };
  sprite(c, arrows.up, ox + mid * ts + 8, oy + 8, 2);
  sprite(c, arrows.down, ox + mid * ts + 8, oy + (B - 1) * ts + 12, 2);
  sprite(c, arrows.left, ox + 8, oy + mid * ts + 8, 2);
  sprite(c, arrows.right, ox + (B - 1) * ts + 12, oy + mid * ts + 8, 2);
}

export function drawMaze(m, seed) {
  const c = canvas();
  const r = rng(seed);
  switch (m.style) {
    case "hedge": hedge(c, m, r); break;
    case "rings": rings(c, m); break;
    case "arcade": arcade(c, r); break;
    case "entombed": blockMaze(c, r, { cols: 10, rows: 10, bs: 14, mirror: true, loops: 0.05 }); break;
    case "blocks":
      if (m.look === "temple") blockMaze(c, r, { cols: 9, rows: 9, bs: 16, loops: 0.18, dither: true, pillars: true, player: false });
      else blockMaze(c, r, { cols: 7, rows: 7, bs: 20, loops: 0.06 });
      break;
    case "berzerk": berzerk(c, r); break;
    case "rogue": rogue(c, r); break;
    case "corridor": corridor(c, m, r); break;
    case "theseus": theseus(c, r); break;
    case "woods": woods(c, r); break;
    default: hedge(c, { shape: "rect" }, r);
  }
  return c;
}
