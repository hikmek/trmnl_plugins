// "Nederbörd närmaste 90 min" for weather-gb - like Yr's precipitation
// nowcast graph, in Game Boy style: the curve, grid and rain-drop symbols are
// drawn on a coarse grid where every Game Boy pixel is a 2x2 block; the small
// text uses the same 1:1 pixel font as the other boxes.
//
// Data: MET Norway's radar nowcast (nowcast/2.0/complete), precipitation
// rate in mm/h every 5 minutes for the next 90 minutes - the same request
// fetch.mjs already makes for the "nu" weather.
//
// Scale like Yr's: three bands - svag (< 1 mm/h), måttlig (1-4), kraftig
// (> 4) - each a third of the height, with a drop symbol per band (empty,
// half, full). One image per quarter for the next 2 hours, each showing the
// 90 minutes from that quarter ("Nu" = the quarter the screen shows).

import { loadFont, createCanvas, drawText, fillRect, setPixel, textWidth, toPng, LINE_H } from "./pixeltext.mjs";

export const RAIN_W = 250;
export const RAIN_H = 112;
const HEADER_H = 20;
const PX = 2; // one Game Boy pixel = 2x2 screen pixels
const WINDOW = 90 * 60000;

// Plot area on the coarse grid.
const GX0 = 11; // coarse columns 0..10: drop symbols
const GW = Math.floor(RAIN_W / PX) - GX0; // 114 columns
const GY0 = Math.ceil((HEADER_H + 6) / PX); // 13
const GH = 33; // coarse rows (66 px)

// MET nowcast JSON -> { fetched_at, coverage, points: [{ t, r }] } (r in mm/h)
export function parseNowcast(j) {
  const points = (j?.properties?.timeseries ?? [])
    .map((e) => ({ t: Date.parse(e.time), r: e.data?.instant?.details?.precipitation_rate }))
    .filter((p) => typeof p.r === "number");
  return points.length ? { fetched_at: new Date().toISOString(), coverage: j.properties.meta?.radar_coverage ?? null, points } : null;
}

// mm/h -> height 0..1 in three equal bands (0-1, 1-4, 4-10+).
function level(r) {
  if (r <= 0) return 0;
  if (r < 1) return (r / 1) / 3;
  if (r < 4) return 1 / 3 + ((r - 1) / 3) / 3;
  return 2 / 3 + (Math.min(r - 4, 6) / 6) / 3;
}

function rateAt(points, t) {
  if (!points.length || t > points[points.length - 1].t + 5 * 60000) return null; // beyond the data
  if (t <= points[0].t) return points[0].r;
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i].t) {
      const [a, b] = [points[i - 1], points[i]];
      return a.r + ((b.r - a.r) * (t - a.t)) / (b.t - a.t);
    }
  }
  return points[points.length - 1].r;
}

// 5x7 drop on the coarse grid; fill = 0 (outline), 0.5 (half), 1 (full).
const DROP = ["..#..", ".###.", ".###.", "#####", "#####", "#####", ".###."];
function drop(c, gx, gy, fill) {
  DROP.forEach((rowStr, y) => {
    [...rowStr].forEach((ch, x) => {
      if (ch !== "#") return;
      const edge = y === 0 || y === 6 || x === 0 || x === 4 || DROP[y][x - 1] !== "#" || DROP[y][x + 1] !== "#" || DROP[y - 1]?.[x] !== "#";
      const filled = fill >= 1 || (fill > 0 && y >= 4);
      if (edge || filled) block(c, gx + x, gy + y);
    });
  });
}

function block(c, gx, gy) {
  for (let dy = 0; dy < PX; dy++) for (let dx = 0; dx < PX; dx++) setPixel(c, gx * PX + dx, gy * PX + dy);
}

export async function renderRain(nowcast, qMs) {
  await loadFont();
  const c = createCanvas(RAIN_W, RAIN_H);
  fillRect(c, 0, 0, RAIN_W, HEADER_H);
  drawText(c, 4, 2, "NEDERBÖRD", { bold: true, v: 0 });
  const right = "närmaste 90 min";
  drawText(c, RAIN_W - 4 - textWidth(right), 2, right, { v: 0 });

  // band lines (dotted, coarse) and drop symbols
  const yOfLevel = (f) => GY0 + GH - 1 - Math.round(f * (GH - 1));
  [[1 / 3, 0], [2 / 3, 0.5], [1, 1]].forEach(([f, fill]) => {
    const gy = yOfLevel(f);
    for (let gx = GX0; gx < GX0 + GW; gx += 2) block(c, gx, gy);
    drop(c, 2, Math.max(GY0 - 2, gy - 3), fill);
  });
  // baseline
  for (let gx = GX0; gx < GX0 + GW; gx++) block(c, gx, GY0 + GH);

  const points = nowcast?.points ?? [];
  const off = nowcast?.coverage && nowcast.coverage !== "ok";
  let max = 0, known = 0;
  for (let i = 0; i < GW; i++) {
    const r = rateAt(points, qMs + (i / (GW - 1)) * WINDOW);
    if (r === null) continue;
    known++;
    max = Math.max(max, r);
    const top = yOfLevel(level(r));
    if (r > 0.02) for (let gy = Math.min(top, GY0 + GH - 1); gy < GY0 + GH; gy++) block(c, GX0 + i, gy);
  }

  // minute labels under the baseline
  const ly = (GY0 + GH + 1) * PX + 1;
  [0, 15, 30, 45, 60, 75, 90].forEach((m) => {
    const label = m === 0 ? "Nu" : String(m);
    const x = (GX0 + (m / 90) * (GW - 1)) * PX;
    const lx = Math.max(GX0 * PX, Math.min(x - textWidth(label) / 2, RAIN_W - textWidth(label)));
    drawText(c, Math.round(lx), ly, label);
  });

  const msg = off ? "Radarn ur funktion" : !known ? "Ingen radardata just nu" : max <= 0.02 ? "Ingen nederbörd" : null;
  if (msg) {
    const w = textWidth(msg);
    const x = GX0 * PX + Math.round((GW * PX - w) / 2);
    const y = (GY0 + Math.round(GH / 2)) * PX - 8;
    fillRect(c, x - 3, y - 1, w + 6, LINE_H + 2, 0);
    drawText(c, x, y, msg);
  }
  return toPng(c);
}
