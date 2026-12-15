// solsystem: one body a day from our solar system - the Sun, then Merkurius
// out to Neptunus, then round again - as a shaded Game Boy pixel sphere with
// its typical features, beside it the facts in small pixel text and a
// "Fakta" about what it would take for humans to live there.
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

  // small text column: the name, its place from the Sun, the facts, "Fakta"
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
  // the whole solar system in a row, true to size against each other: the
  // Sun's edge on the left, then the 8 planets; today's one filled in black
  // with an arrow. Drawn on a 2 px grid so it stays chunky.
  y += 4;
  textN(c, 1, TX, y, "I solsystemet", { bold: true });
  y += LINE_H + 2;
  {
    const G = 2; // screen px per unit
    const dot = (ux, uy) => fillRect(c, TX + ux * G, y + uy * G, G, G);
    const disc = (cx, cy, r, filled) => {
      for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++)
        for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
          const d = Math.hypot(dx, dy);
          if (d <= r + 0.35 && (filled || d > r - 1.1)) dot(cx + dx, cy + dy);
        }
    };
    const unitsW = Math.floor(TW / G) - 1;
    const E = 1.1; // Earth radius in units
    const sizes = PLANETS.filter((p) => !p.star).map((p) => Math.max(1.6, p.earths * E));
    const half = (k) => (k === 5 ? sizes[k] * 1.8 : sizes[k]); // Saturn's rings are wider
    const sunEdge = 7;
    const used = sunEdge + sizes.reduce((a, _, k) => a + 2 * half(k), 0);
    const gap = (unitsW - used - 3) / sizes.length;
    const mid = 16; // centre line in units
    // the Sun: a slice of a huge disc, checkered, with a few rays
    const SR = 90;
    for (let uy = mid - 14; uy <= mid + 14; uy++)
      for (let ux = 0; ux <= sunEdge; ux++) {
        const d = Math.hypot(ux - (sunEdge - SR), uy - mid);
        if (d <= SR && (m.star || d > SR - 1 || (ux + uy) % 2 === 0)) dot(ux, uy);
      }
    let ux = sunEdge;
    let markX = m.star ? 3 : -1, markR = mid;
    sizes.forEach((r, k) => {
      ux += gap + half(k);
      const cx = Math.round(ux), isToday = m.nr === k + 1;
      disc(cx, mid, r, isToday);
      if (k === 5) for (let a = 0; a < 360; a += 3) { // Saturn's ring
        const t = (a * Math.PI) / 180;
        const rx = r * 1.8, ry = r * 0.45;
        const px = Math.round(cx + Math.cos(t) * rx), py = Math.round(mid + Math.sin(t) * ry);
        if (Math.hypot(px - cx, py - mid) > r || Math.sin(t) > 0) dot(px, py);
      }
      if (isToday) { markX = cx; markR = r; }
      ux += half(k);
    });
    // arrow under today's body
    const ay = Math.max(mid + Math.ceil(markR) + 3, mid + 4);
    for (let k = 0; k < 4; k++) for (let dx = -k; dx <= k; dx++) dot(markX + dx, ay + k);
    y += (ay + 5) * G;
    const label = m.star ? "Solen - allt kretsar kring den" : `${forFont(m.name)} - nr ${m.nr} av 8`;
    textN(c, 1, Math.min(W - textWidth(label), Math.max(TX, TX + markX * G - textWidth(label) / 2)), y, label);
    y += LINE_H + 10;
  }
  // Fakta
  for (let x = TX; x < W; x += 4) fillRect(c, x, y, 2, 1);
  y += 10;
  textN(c, 1, TX, y, "Fakta", { bold: true });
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
