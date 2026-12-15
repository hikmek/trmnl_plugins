// solsystem: one body a day from our solar system - the Sun, then Merkurius
// out to Neptunus, then round again - as a shaded Game Boy pixel sphere with
// its typical features, beside it the facts in small pixel text and a
// "Visste du?" about what it would take for humans to live there.
// A new one at midnight Stockholm time.
//
// No network needed. Output (GitHub Pages):
//   public/solsystem/data.json   <- TRMNL polls this (Polling URL)
//   public/solsystem/planet.png  <- the picture, ?v=<md5> in data.json

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { loadFont, hasGlyph, createCanvas, drawText, fillRect, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";
import { PLANETS, GW, GH } from "./planets.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "solsystem");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/solsystem";
const TIMEZONE = "Europe/Stockholm";
const START = "2026-12-16";

// Sized for TRMNL X (plugin area about 990x700): the picture as big as the
// height allows (3x3 blocks, 600x630), the text small in a column beside it.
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

const order = () => PLANETS.map((_, i) => i); // the Sun, then Merkurius out to Neptunus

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

  // small text column: the name, its place from the Sun, the facts, "Visste du?"
  let y = PIC_Y;
  fillRect(c, TX, y, TW, 20);
  textN(c, 1, TX + 4, y + 2, "SOLSYSTEMET", { bold: true, v: 0 });
  const nrText = m.star ? "Stjärnan i mitten" : `Planet ${m.nr} av 8`;
  textN(c, 1, W - 4 - textWidth(nrText), y + 2, nrText, { v: 0 });
  y += 28;
  textN(c, 2, TX, y, forFont(m.name).toUpperCase(), { bold: true });
  y += 36;
  textN(c, 1, TX, y, m.star ? "Vår stjärna - mitt i solsystemet" : `Planet nummer ${m.nr} från solen`);
  y += LINE_H + 8;
  for (let x = TX; x < W; x += 4) fillRect(c, x, y, 2, 1);
  y += 10;
  const rows = m.star
    ? [["Diameter", m.diameter], ["Avstånd", m.distance], ["Ett varv", m.year], ["Ett dygn", m.day], ["Kretsar", m.moons], ["Temperatur", m.temp]]
    : [["Diameter", m.diameter], ["Från solen", m.distance], ["Ett år", m.year], ["Ett dygn", m.day], ["Månar", m.moons], ["Temperatur", m.temp]];
  for (const [k, v] of rows) {
    textN(c, 1, TX, y, k, { bold: true });
    const lines = wrap(forFont(v), TW - 96, 2);
    lines.forEach((l, i) => textN(c, 1, TX + 96, y + i * LINE_H, l));
    y += LINE_H * lines.length + 4;
  }
  // size compared with Earth: two circles, scaled so Jupiter still fits
  y += 6;
  textN(c, 1, TX, y, "Storlek jämfört med jorden", { bold: true });
  y += LINE_H + 6;
  const unit = 6; // Earth radius in px (Jupiter: 11x = 66)
  const rEarth = unit, rPlanet = m.star ? 70 : Math.max(2, Math.round(unit * m.earths));
  const cyc = y + Math.max(rPlanet, rEarth);
  const circle = (cx, r) => {
    for (let a = 0; a < 720; a++) {
      const t = (a * Math.PI) / 360;
      setPixel(c, Math.round(cx + Math.cos(t) * r), Math.round(cyc + Math.sin(t) * r));
    }
  };
  circle(TX + rEarth + 2, rEarth);
  textN(c, 1, TX, cyc + Math.max(rPlanet, rEarth) + 4, "Jorden");
  if (m.star) {
    // the Sun is 109 Earths wide: only a slice of its edge fits
    for (let a = 0; a < 2000; a++) {
      const t = Math.PI * 0.62 + (a / 2000) * Math.PI * 0.76;
      const R = 600, x = TX + 70 + R + Math.cos(t) * R, yy = cyc + Math.sin(t) * R * 0.12;
      if (x < W) setPixel(c, Math.round(x), Math.round(yy));
    }
    textN(c, 1, TX + 80, cyc + Math.max(rPlanet, rEarth) + 4, "Solen: 109 jordar bred");
  } else if (m.earths !== 1) {
    const px = TX + 64 + rPlanet;
    circle(px, rPlanet);
    const label = forFont(m.name);
    textN(c, 1, Math.max(TX + 56, Math.round(px - textWidth(label) / 2)), cyc + Math.max(rPlanet, rEarth) + 4, label);
  }
  y = cyc + Math.max(rPlanet, rEarth) + LINE_H + 14;
  // Visste du?
  for (let x = TX; x < W; x += 4) fillRect(c, x, y, 2, 1);
  y += 10;
  textN(c, 1, TX, y, "Visste du?", { bold: true });
  y += LINE_H + 2;
  const room = Math.floor((PIC_Y + GH * PX - y) / LINE_H);
  for (const l of wrap(forFont(m.fact), TW - 2, room)) {
    textN(c, 1, TX, y, l);
    y += LINE_H;
  }
  return toPng(c);
}

async function main() {
  const nowMs = Date.now();
  const today = dayKey(nowMs);
  const ord = order();
  // PLANET_INDEX=0..29 shows a given place in the order (for testing)
  const k = process.env.PLANET_INDEX ? Number(process.env.PLANET_INDEX) : ((dayNumber(today) % ord.length) + ord.length) % ord.length;
  const m = PLANETS[ord[k]];
  const png = await render(m, k + 1);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "planet.png"), png);
  const data = {
    plugin: "solsystem",
    date: today,
    number: k + 1,
    total: PLANETS.length,
    name: m.name,
    nr: m.nr,
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/planet.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  };
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify(data));
  console.log(`solsystem: ${k + 1}/${ord.length} - ${m.name}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
