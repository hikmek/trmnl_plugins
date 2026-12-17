// isshow: this year's Christmas card - "Lilla Gråboli on Ice", the family's
// own ice show on the frozen lake. The lake is pixelated from the user's own
// photo (scene.mjs, no people in it) and turned into a night scene with pine
// trees, stars, falling snow and spotlights; the family skates on it as five
// small Game Boy figures drawn from their clothes (skaters.mjs). One picture,
// the card's text beside it.
//
// No network needed. Output (GitHub Pages):
//   public/isshow/data.json  <- TRMNL polls this (Polling URL)
//   public/isshow/show.png   <- the picture, ?v=<md5> in data.json

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { loadFont, hasGlyph, createCanvas, drawText, fillRect, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";
import { GW, GH, SCENE } from "./scene.mjs";
import { SKATERS, POSES, stamp } from "./skaters.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "isshow");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/isshow";
const TIMEZONE = "Europe/Stockholm";

// Sized for TRMNL X (plugin area about 990x700): the picture as big as the
// height allows (6x6 blocks, 600x630), the text small in a column beside it.
const W = 980, H = 680;
const PX = 6; // screen pixels per Game Boy pixel in the picture
const PIC_Y = Math.floor((H - GH * PX) / 2);
const TX = GW * PX + 28, TW = W - TX;

function textN(c, n, x, y, s, { bold = false, v = 1 } = {}) {
  const w = textWidth(s, bold);
  const t = createCanvas(w, LINE_H);
  drawText(t, 0, 0, s, { bold });
  for (let yy = 0; yy < LINE_H; yy++)
    for (let xx = 0; xx < w; xx++)
      if (t.px[yy * w + xx]) for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) setPixel(c, x + xx * n + dx, y + yy * n + dy, v);
  return w * n;
}
const forFont = (s) =>
  [...s].map((ch) => (hasGlyph(ch) ? ch : ch.normalize("NFD").replace(/[̀-ͯ]/g, ""))).filter((ch) => [...ch].every(hasGlyph)).join("");


const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(new Date(ms));

function drawScene() {
  const px = new Uint8Array(GW * GH);
  SCENE.forEach((h, y) => {
    const bits = BigInt("0x" + h).toString(2).padStart(GW, "0");
    for (let x = 0; x < GW; x++) px[y * GW + x] = bits[x] === "1" ? 1 : 0;
  });
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < GW && y < GH) px[y * GW + x] = v; };
  // fixed pseudo-random numbers, so the scene is the same every day
  let seed = 4711;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  // pines along the far shore: tall on the left, low in the middle, as in the photo
  for (let x = -2; x < GW + 2; x += 3 + Math.floor(rnd() * 3)) {
    const tall = x < 35 ? 13 + rnd() * 6 : x < 72 ? 4 + rnd() * 4 : 8 + rnd() * 5;
    const h = Math.round(tall), base = 47;
    for (let k = 0; k <= h; k++) {
      const hw = Math.floor((k + 1) / 2.4) + (k % 3 === 2 ? 1 : 0);
      for (let dx = -hw; dx <= hw; dx++) set(x + dx, base - h + k, 1);
      // snow on the branch tips, so the trees show against the night
      if (k % 2 === 0) { set(x - hw - 1, base - h + k, 0); set(x + hw + 1, base - h + k, 0); }
    }
    set(x, base - h - 1, 0);
  }
  // stars and a moon in the sky (paper on the dark night)
  for (let k = 0; k < 9; k++) {
    const x = 4 + Math.floor(rnd() * 92), y = 14 + Math.floor(rnd() * 14);
    if (x > 80 && y < 22) continue;
    set(x, y, 0); set(x - 1, y, 0); set(x + 1, y, 0); set(x, y - 1, 0); set(x, y + 1, 0);
    for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) set(x + dx, y + dy, 1);
  }
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) {
    const inMoon = x * x + y * y <= 25, bite = (x - 3) * (x - 3) + (y + 1) * (y + 1) <= 18;
    if (inMoon) set(89 + x, 15 + y, bite ? 1 : 0);
  }

  // a dark band where the show's name is lit up
  for (let y = 2; y <= 10; y++) for (let x = 0; x < GW; x++) set(x, y, 1);
  // falling snow
  for (let k = 0; k < 28; k++) {
    const x = Math.floor(rnd() * GW), y = 12 + Math.floor(rnd() * 34);
    if (px[y * GW + x] === 1) set(x, y, 0);
  }
  // everyone in a row on the ice, as in the photo, in a pool of light
  const places = SKATERS.map((_, i) => [i, [12, 31, 50, 69, 88][i], [82, 84, 80, 83, 85][i]]);
  const [tx, ty] = [50, 84];
  const [rx, ry] = [47, 5];
  for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++)
    if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) set(tx + x, ty - 1 + y, 0);
  // the skaters, back row first
  for (const [i, x, y] of places) stamp(px, GW, GH, SKATERS[i], POSES[i], x, y);
  return px;
}

async function render() {
  await loadFont();
  const c = createCanvas(W, H);
  const px = drawScene();
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++)
      if (px[y * GW + x]) fillRect(c, x * PX, PIC_Y + y * PX, PX, PX);
  // the show's name in lights over the lake
  const show = forFont("LILLA GRÅBOLI ON ICE");
  const sw = textWidth(show, true) * 2;
  textN(c, 2, Math.round((GW * PX - sw) / 2), PIC_Y + 22, show, { bold: true, v: 0 });

  // the text column, laid out like solsystem: black bar, big title, rows
  let y = PIC_Y;
  const dotted = () => { for (let x = TX; x < W; x += 4) fillRect(c, x, y, 2, 1); };
  fillRect(c, TX, y, TW, 20);
  textN(c, 1, TX + 4, y + 2, forFont("LILLA GRÅBOLI ON ICE"), { bold: true, v: 0 });
  textN(c, 1, W - 4 - textWidth("Nr 13/13"), y + 2, "Nr 13/13", { v: 0 });
  y += 28;
  textN(c, 2, TX, y, forFont("ÅRETS JULKORT"), { bold: true });
  y += 36;
  textN(c, 1, TX, y, "2026 - från isen i Lilla Gråboli");
  y += LINE_H + 8;
  dotted();
  y += 10;
  textN(c, 1, TX, y, "Fakta:", { bold: true });
  y += LINE_H + 6;
  for (const [k, v] of [["Julkort", "2026"], ["Nr", "13/13"], ["Plats", "Lilla Gråboli"], ["Ort", "Lerum, Sweden"], ["P(jul)", "= 100%"]]) {
    textN(c, 1, TX, y, forFont(k), { bold: true });
    textN(c, 1, TX + 96, y, forFont(v));
    y += LINE_H + 4;
  }
  y += 4;
  dotted();
  return toPng(c);
}

async function main() {
  const nowMs = Date.now();
  const png = await render();
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "show.png"), png);
  const data = {
    plugin: "isshow",
    date: dayKey(nowMs),
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/show.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  };
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify(data));
  console.log("isshow: julkortet ritat");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
