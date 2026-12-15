// kafka: one Game Boy style portrait a day of a character from Franz Kafka's
// stories (portraits.mjs - 12 own drawings from the texts; Kafka's work is
// public domain), with the character, the work, its year and a short line.
// Shuffled order (fixed seed), a new one at midnight Stockholm time, then
// round again.
//
// No network needed. Output (GitHub Pages):
//   public/kafka/data.json     <- TRMNL polls this (Polling URL)
//   public/kafka/portratt.png  <- the picture, ?v=<md5> in data.json

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { loadFont, hasGlyph, createCanvas, drawText, fillRect, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";
import { PORTRAITS, GW, GH } from "./portraits.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "kafka");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/kafka";
const TIMEZONE = "Europe/Stockholm";
const START = "2026-12-16";
const SHUFFLE_SEED = 1883; // Kafka was born 1883

// Sized for TRMNL X (plugin area about 990x700): the picture as big as the
// height allows (3x3 blocks, 600x630), the text small in a column beside it.
const W = 980, H = 680;
const PX = 3; // screen pixels per Game Boy pixel in the picture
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

function order() {
  let a = SHUFFLE_SEED;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const idx = PORTRAITS.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(new Date(ms));
const dayNumber = (key) => Math.round((Date.parse(`${key}T12:00:00Z`) - Date.parse(`${START}T12:00:00Z`)) / 86400000);

async function render(m, nr) {
  await loadFont();
  const c = createCanvas(W, H);

  // picture at 3x3 blocks
  const pic = { px: new Uint8Array(GW * GH) };
  m.draw(pic);
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++)
      if (pic.px[y * GW + x]) fillRect(c, x * PX, PIC_Y + y * PX, PX, PX);

  // small text column: KAFKA, the character, the work + year, original title, a line
  let y = PIC_Y;
  fillRect(c, TX, y, TW, 20);
  textN(c, 1, TX + 4, y + 2, "KAFKA", { bold: true, v: 0 });
  const nrText = `${nr}/${PORTRAITS.length}`;
  textN(c, 1, W - 4 - textWidth(nrText), y + 2, nrText, { v: 0 });
  y += 30;
  for (const l of wrap(forFont(m.who), Math.floor(TW * 8 / 9) - 2, 2)) {
    textN(c, 1, TX, y, l, { bold: true });
    y += LINE_H;
  }
  y += 4;
  for (const l of wrap(forFont(`${m.work}, ${m.year}`), TW - 2, 3)) {
    textN(c, 1, TX, y, l);
    y += LINE_H;
  }
  for (const l of wrap(forFont(`(${m.orig})`), TW - 2, 2)) {
    textN(c, 1, TX, y, l);
    y += LINE_H;
  }
  y += 8;
  for (let x = TX; x < W; x += 4) fillRect(c, x, y, 2, 1);
  y += 10;
  for (const l of wrap(forFont(m.fact), TW - 2, 12)) {
    textN(c, 1, TX, y, l);
    y += LINE_H;
  }
  textN(c, 1, TX, PIC_Y + GH * PX - LINE_H, "Bild: egen pixeltolkning");
  return toPng(c);
}

async function main() {
  const nowMs = Date.now();
  const today = dayKey(nowMs);
  const ord = order();
  // KAFKA_INDEX=0..29 shows a given place in the order (for testing)
  const k = process.env.KAFKA_INDEX ? Number(process.env.KAFKA_INDEX) : ((dayNumber(today) % ord.length) + ord.length) % ord.length;
  const m = PORTRAITS[ord[k]];
  const png = await render(m, k + 1);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "portratt.png"), png);
  const data = {
    plugin: "kafka",
    date: today,
    number: k + 1,
    total: PORTRAITS.length,
    who: m.who,
    work: m.work,
    year: m.year,
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/portratt.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  };
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify(data));
  console.log(`kafka: ${k + 1}/${ord.length} - ${m.who}, ${m.work} (${m.year})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
