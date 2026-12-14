// maze: one famous or infamous maze a day - from the real world, myth, film
// and computer games - in Game Boy pixel style for TRMNL X.
//
// 100 mazes (mazes.mjs) in a shuffled order, a new one every day at
// midnight (Stockholm time), then round again. Each picture is drawn by draw.mjs: an
// own pixel interpretation of the type of maze, not a copy of the real plan.
// Beside it: name, place or game, year and a short fact.
//
// No network needed. Output (GitHub Pages):
//   public/maze/data.json  <- TRMNL polls this (Polling URL)
//   public/maze/maze.png   <- the picture, ?v=<md5> in data.json

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { loadFont, hasGlyph, createCanvas, drawText, fillRect, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";
import { MAZES } from "./mazes.mjs";
import { drawMaze, PW, PH } from "./draw.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "maze");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/maze";
const TIMEZONE = "Europe/Stockholm";
const START = "2026-12-14"; // day 1 = the first maze in the list

// Sized for TRMNL X (1040x780 screen; plugin area about 990x700).
const W = 980;
const H = 680;
const HEADER_H = 36;
const PIC_X = 0, PIC_Y = HEADER_H + 8; // picture: PW x PH at 2x2 = 620 x 632
const TX = PW * 2 + 24; // text column
const TW = W - TX;

function textN(c, n, x, y, s, { bold = false, v = 1 } = {}) {
  const w = textWidth(s, bold);
  const t = createCanvas(w, LINE_H);
  drawText(t, 0, 0, s, { bold });
  for (let yy = 0; yy < LINE_H; yy++)
    for (let xx = 0; xx < w; xx++)
      if (t.px[yy * w + xx]) for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) setPixel(c, x + xx * n + dx, y + yy * n + dy, v);
  return w * n;
}
function dotted(c, x0, x1, y) {
  for (let x = x0; x < x1; x += 4) for (let d = 0; d < 4; d++) setPixel(c, x + (d & 1), y + (d >> 1));
}

// The mazes are shown in a shuffled order (a fixed shuffle, so it's stable
// from day to day): every maze once before any comes round again.
const SHUFFLE_SEED = 1690; // Hampton Court
function order() {
  let a = SHUFFLE_SEED;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const idx = MAZES.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(new Date(ms));
const dayNumber = (key) => Math.round((Date.parse(`${key}T12:00:00Z`) - Date.parse(`${START}T12:00:00Z`)) / 86400000);

// Letters the pixel font lacks (ř, è ...) fall back to the plain letter.
const forFont = (s) =>
  [...s].map((ch) => (hasGlyph(ch) ? ch : ch.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))).filter((ch) => [...ch].every(hasGlyph)).join("");

async function render(m0, nr, seed) {
  await loadFont();
  const m = { ...m0, name: forFont(m0.name), where: forFont(m0.where), when: forFont(m0.when), fact: forFont(m0.fact) };
  const c = createCanvas(W, H);

  // header
  fillRect(c, 0, 0, W, HEADER_H);
  textN(c, 2, 8, 2, "DAGENS LABYRINT", { bold: true, v: 0 });
  const right = `Nr ${nr} av ${MAZES.length}`;
  textN(c, 2, W - 8 - textWidth(right) * 2, 2, right, { v: 0 });

  // picture, framed
  const pic = drawMaze(m0, seed);
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < PW; x++)
      if (pic.px[y * PW + x]) for (let d = 0; d < 4; d++) setPixel(c, PIC_X + x * 2 + (d & 1), PIC_Y + y * 2 + (d >> 1));

  // text column
  let y = PIC_Y + 4;
  const lines = (s, n, max, bold = false) => {
    // wrap() measures regular glyphs; bold ones are 9/8 as wide
    for (const l of wrap(s, Math.floor((TW / n) * (bold ? 8 / 9 : 1)) - 2, max)) {
      textN(c, n, TX, y, l, { bold });
      y += LINE_H * n;
    }
  };
  lines(m.name, 2, 3, true);
  y += 10;
  lines(m.where, 2, 2);
  lines(m.when, 2, 1);
  y += 12;
  dotted(c, TX, W, y);
  y += 14;
  const factLines = Math.floor((H - 30 - y) / (LINE_H * 2));
  lines(m.fact, 2, factLines);
  textN(c, 1, TX, H - 18, "Bild: egen tolkning, inte exakt karta");
  return toPng(c);
}

async function main() {
  const nowMs = Date.now();
  const today = dayKey(nowMs);
  // MAZE_INDEX=0..29 shows a given maze (for testing)
  const ord = order();
  const day = ((dayNumber(today) % ord.length) + ord.length) % ord.length; // place in the shuffled order
  const n = process.env.MAZE_INDEX ? Number(process.env.MAZE_INDEX) : ord[day];
  const m = MAZES[n];
  const seed = 1000 + n * 7919; // same picture every time this maze comes round
  const png = await render(m, process.env.MAZE_INDEX ? n + 1 : day + 1, seed);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "maze.png"), png);
  const data = {
    plugin: "maze",
    date: today,
    number: (process.env.MAZE_INDEX ? n : day) + 1,
    total: MAZES.length,
    name: m.name,
    where: m.where,
    when: m.when,
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/maze.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  };
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify(data));
  console.log(`maze: day ${day + 1}/${MAZES.length} - ${m.name}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
