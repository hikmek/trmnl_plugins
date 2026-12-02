// Veckans väder for weather-gb: a 7-day forecast for Gråbo drawn as one
// Game Boy style picture for its own TRMNL screen (the "weather-gb-week"
// plugin polls the same slot files as weather-gb, with its own template).
//
// One row per day: weekday + date | the hand-drawn weather picture and the
// handwritten weather name (1 Game Boy pixel = 1 screen pixel) | high / low
// in the handwritten digits | precipitation in mm | max wind in m/s - text
// in the Unifont pixel font, doubled to chunky 2x2 blocks.
//
// Data: Open-Meteo's daily forecast (weather code -> one of the hand-drawn
// statuses, max/min temperature, precipitation sum, max wind).

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { loadFont, createCanvas, drawText, fillRect, setPixel, textWidth, toPng, LINE_H } from "./pixeltext.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ART = path.join(__dirname, "art");

// Sized for TRMNL X (1040x780 screen; the plugin area is about 990x700).
export const WEEK_W = 980;
export const WEEK_H = 680;
const HEADER_H = 24;
const ROW_H = Math.floor((WEEK_H - HEADER_H) / 7); // 93
const COL = { day: 4, icon: 206, label: 306, temp: 556, rain: 796, wind: 900 };
const WEEKDAYS = ["Söndag", "Måndag", "Tisdag", "Onsdag", "Torsdag", "Fredag", "Lördag"];
const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

// Art is stored at 3x (3x3 screen pixels per Game Boy pixel): sample every
// 3rd pixel to get it at 1 screen pixel per Game Boy pixel.
const artCache = new Map();
async function loadArt(rel) {
  if (artCache.has(rel)) return artCache.get(rel);
  let res = null;
  try {
    const { data, info } = await sharp(path.join(ART, rel)).flatten({ background: "#ffffff" }).greyscale().raw().toBuffer({ resolveWithObject: true });
    const w = Math.floor(info.width / 3), h = Math.floor(info.height / 3);
    const bmp = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) bmp[y * w + x] = data[((y * 3 + 1) * info.width + (x * 3 + 1)) * info.channels] < 128 ? 1 : 0;
    res = { bmp, w, h };
  } catch {
    res = null;
  }
  artCache.set(rel, res);
  return res;
}

function put(c, art, x, y) {
  if (!art) return;
  for (let yy = 0; yy < art.h; yy++) for (let xx = 0; xx < art.w; xx++) if (art.bmp[yy * art.w + xx]) setPixel(c, x + xx, y + yy);
}

// Text blown up to n x n blocks (chunky Game Boy text, 16n px tall).
function drawTextN(c, n, x, y, text, { bold = false, v = 1 } = {}) {
  const w = textWidth(text, bold);
  const tmp = createCanvas(w, LINE_H);
  drawText(tmp, 0, 0, text, { bold });
  for (let yy = 0; yy < LINE_H; yy++)
    for (let xx = 0; xx < w; xx++)
      if (tmp.px[yy * w + xx]) for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) setPixel(c, x + xx * n + dx, y + yy * n + dy, v);
  return w * n;
}
const drawText2 = (c, x, y, text, opts) => drawTextN(c, 2, x, y, text, opts);

// Handwritten temperature: digits, minus and degree glyphs side by side.
async function tempArt(t) {
  const chars = [...`${Math.round(t)}`].map((ch) => (ch === "-" ? "minus" : ch));
  const parts = await Promise.all([...chars, "degree"].map((g) => loadArt(`glyphs/${g}.png`)));
  return parts.filter(Boolean);
}
// Drawn at 2x2 blocks per Game Boy pixel (like the clock on the main screen).
function put2(c, art, x, y) {
  for (let yy = 0; yy < art.h; yy++)
    for (let xx = 0; xx < art.w; xx++)
      if (art.bmp[yy * art.w + xx]) for (let d = 0; d < 4; d++) setPixel(c, x + xx * 2 + (d & 1), y + yy * 2 + (d >> 1));
}
function putRow2(c, parts, x, y, gap = 3) {
  for (const p of parts) {
    put2(c, p, x, y);
    x += p.w * 2 + gap;
  }
  return x;
}

// Big number + small unit, vertically centred on mid.
function numUnit(c, x, mid, num, unit) {
  const w = drawText2(c, x, mid - 16, num);
  drawText(c, x + w + 4, mid - 2, unit);
}

// Open-Meteo daily JSON -> [{ date, status, hi, lo, mm, wind }]
export function parseWeek(j, fromWmo) {
  const d = j?.daily;
  if (!d?.time?.length) return null;
  return d.time.map((date, k) => ({
    date,
    status: fromWmo(d.weather_code[k]) ?? "mycket-moln",
    hi: d.temperature_2m_max[k],
    lo: d.temperature_2m_min[k],
    mm: d.precipitation_sum[k] ?? 0,
    wind: d.wind_speed_10m_max[k] ?? 0,
  }));
}

export async function renderWeek(days, todayKey) {
  await loadFont();
  const c = createCanvas(WEEK_W, WEEK_H);

  // header bar with the column titles
  fillRect(c, 0, 0, WEEK_W, HEADER_H);
  const head = [["day", "DAG"], ["icon", "VÄDER"], ["temp", "HÖG / LÅG"], ["rain", "NEDERBÖRD"], ["wind", "VIND"]];
  for (const [k, t] of head) drawText(c, COL[k], 4, t, { bold: true, v: 0 });

  const list = (days ?? []).filter((d) => d.date >= todayKey).slice(0, 7);
  if (!list.length) {
    drawText2(c, 8, HEADER_H + 40, "Ingen prognos just nu");
    return toPng(c);
  }

  for (let i = 0; i < list.length; i++) {
    const d = list[i];
    const y0 = HEADER_H + i * ROW_H;
    const mid = y0 + Math.floor(ROW_H / 2);
    const dt = new Date(`${d.date}T12:00:00Z`);

    // day: weekday (big, bold) + date (small); today and tomorrow named
    const name = d.date === todayKey ? "Idag" : i === 1 && list[0].date === todayKey ? "Imorgon" : WEEKDAYS[dt.getUTCDay()];
    drawTextN(c, 3, COL.day, y0 + 4, name, { bold: true });
    const sub = `${d.date === todayKey || name === "Imorgon" ? WEEKDAYS[dt.getUTCDay()].toLowerCase() + " " : ""}${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]}`;
    drawText2(c, COL.day, y0 + 56, sub);

    // picture + handwritten name, centred in the row
    // (icons-week = the pictures pixelated coarser, see generate-art.mjs --week)
    const icon = (await loadArt(`icons-week/${d.status}.png`)) ?? (await loadArt(`icons/${d.status}.png`));
    if (icon) put2(c, icon, COL.icon + Math.floor((92 - icon.w * 2) / 2), mid - icon.h);
    const label = await loadArt(`labels/${d.status}.png`);
    if (label) put2(c, label, COL.label, mid - label.h);

    // high / low in the handwritten digits
    const hi = await tempArt(d.hi);
    const lo = await tempArt(d.lo);
    const gy = mid - 24;
    let x = putRow2(c, hi, COL.temp, gy);
    x += 4 + drawText2(c, x + 4, mid - 16, "/") + 6;
    putRow2(c, lo, x, gy);

    // precipitation and wind
    numUnit(c, COL.rain, mid, (Math.round(d.mm * 10) / 10).toFixed(1).replace(".", ","), "mm");
    numUnit(c, COL.wind, mid, String(Math.round(d.wind)), "m/s");

    // dotted separator (chunky)
    if (i < list.length - 1) for (let xx = 0; xx < WEEK_W; xx += 4) for (let d2 = 0; d2 < 4; d2++) setPixel(c, xx + (d2 & 1), y0 + ROW_H - 1 + (d2 >> 1) - 1);
  }
  return toPng(c);
}
