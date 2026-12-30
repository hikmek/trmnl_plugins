// molnen: "Dödsrikets moln" - how the clouds move over Gråbo and past our
// house, as a chunky 8-bit game screen (our own NES-inspired style: puffy
// pixel clouds with outlines, bricks, block letters - no game characters).
//
//   - the big map: about 60 x 60 km around Gråbo (135 x 135 cells of 4 px),
//     lakes, roads and railways from OpenStreetMap (basemap.mjs), and the
//     clouds right now from the satellite
//   - the trajectory: the line the clouds move along through our house, with
//     a mark every 10 minutes, and the ETA - when the next cloud (or the next
//     clear patch) reaches the house
//   - the last hour (satellite, -60 / -30 min / latest) and the next three
//     hours (forecast) as small maps
//
// The house is shown only roughly: a ring of about 500 m, moved a little off
// the real spot, since the picture is public. Its position comes from the
// secrets GLASS_LAT / GLASS_LON (the same as glassbilen) and is never written
// out.
//
// Data, no keys needed:
//   - EUMETSAT EUMETView WMS: MTG-I FCI IR 10.5 µm every 10 min (cloud tops,
//     day and night) and the MSG cloud mask every 15 min (cloud or not)
//   - movement: the satellite's last two IR frames matched against each other
//     over about 200 x 200 km; if that is unclear, the wind at 850 hPa from
//     Open-Meteo
//   - forecast: MET Nordic (MET Norway) - via Open-Meteo, or straight from
//     api.met.no when Open-Meteo refuses GitHub's servers; fetched at most
//     every 50 min and kept in forecast.json between runs; cloud cover on an
//     8 x 8 grid over the map
// MOLNEN_MOCK=1 draws made-up clouds (for testing without network).
// Drawn at most every 9 minutes (a new satellite picture comes every 10).
//
// Output (GitHub Pages):
//   public/molnen/data.json   <- TRMNL polls this (Polling URL)
//   public/molnen/molnen.png

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { loadFont, createCanvas, drawText, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";
import { G, BBOX, PLACES, decodeBase } from "./basemap.mjs";
import { shouldSkipFetch } from "../../lib/throttle.mjs";
import { LINES } from "../dodsriket/lines.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "molnen");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/molnen";
const WMS = "https://view.eumetsat.int/geoserver/ows?service=WMS&version=1.3.0";
const IR = "mtg_fd:ir105_hrfi", CLM = "msg_fes:clm";
const TZ = "Europe/Stockholm";
const UA = "trmnl-plugins-hikmek/1.0 github.com/hikmek/trmnl_plugins";
const W = 980, H = 680, CELL = 4;
const KM_PER_CELL = 60 / G; // about 0.44 km
// the wide box for the movement and the ETA: about 200 x 200 km, 1 km a pixel
const WIDE = { s: 56.94, w: 10.6, n: 58.74, e: 14.0, n_px: 200 };
const GRABO = { lat: 57.835, lon: 12.3 };

// ---------------------------------------------------------------------------
// small helpers

const hm = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(ms);
const hh = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(ms);
function hashS(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const toCell = (b, n, lat, lon) => [((lon - b.w) / (b.e - b.w)) * n, ((b.n - lat) / (b.n - b.s)) * n];
const COMPASS = ["N", "NO", "O", "SO", "S", "SV", "V", "NV"];
const towardName = (dx, dy) => COMPASS[Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360 / 45) % 8]; // dx east, dy south
const FROM_NAME = { N: "norr", NO: "nordost", O: "öster", SO: "sydost", S: "söder", SV: "sydväst", V: "väster", NV: "nordväst" };
const TO_NAME = { N: "norrut", NO: "mot nordost", O: "österut", SO: "mot sydost", S: "söderut", SV: "mot sydväst", V: "västerut", NV: "mot nordväst" };
const OPP = { N: "S", NO: "SV", O: "V", SO: "NV", S: "N", SV: "NO", V: "O", NV: "SO" };

// ---------------------------------------------------------------------------
// fetching

async function getBuf(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status} ${url.slice(0, 90)}`);
  return Buffer.from(await res.arrayBuffer());
}
async function latestTime(layer) {
  const [ws, name] = layer.split(":");
  const txt = (await getBuf(`https://view.eumetsat.int/geoserver/${ws}/${name}/ows?service=WMS&request=GetCapabilities&version=1.3.0`)).toString();
  const m = txt.match(/<Dimension[^>]*name="time"[^>]*default="([^"]+)"/i);
  if (!m) throw new Error(`no time for ${layer}`);
  return Date.parse(m[1]);
}
// a WMS picture as one value per pixel: brightness (IR) or cloud yes/no (CLM)
async function wms(layer, b, n, ms, kind) {
  const url = `${WMS}&request=GetMap&layers=${layer}&styles=&crs=EPSG:4326&format=image/png&width=${n}&height=${n}&bbox=${b.s},${b.w},${b.n},${b.e}&time=${new Date(ms).toISOString().slice(0, 19)}Z`;
  const { data, info } = await sharp(await getBuf(url)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = new Float32Array(n * n), ch = info.channels;
  for (let i = 0; i < n * n; i++) {
    const r = data[i * ch], g = data[i * ch + 1], bl = data[i * ch + 2], a = data[i * ch + 3];
    out[i] = kind === "clm" ? (a > 0 && r > 200 && g > 200 && bl > 200 ? 1 : 0) : a > 0 ? r : NaN;
  }
  return out;
}
async function forecastGrid(nowMs) {
  const N = 8, lats = [], lons = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { lats.push((BBOX.n - ((j + 0.5) / N) * (BBOX.n - BBOX.s)).toFixed(3)); lons.push((BBOX.w + ((i + 0.5) / N) * (BBOX.e - BBOX.w)).toFixed(3)); }
  const j = JSON.parse((await getBuf(`https://api.open-meteo.com/v1/forecast?latitude=${lats.join(",")}&longitude=${lons.join(",")}&hourly=cloud_cover&models=metno_nordic&forecast_hours=6&timezone=GMT`)).toString());
  const list = Array.isArray(j) ? j : [j];
  const times = (list[0]?.hourly?.time ?? []).map((t) => Date.parse(`${t}Z`));
  const hours = times.map((t, k) => ({ time: t, k })).filter((x) => x.time > nowMs - 1800000).slice(1, 4); // the next three whole hours
  return hours.map(({ time, k }) => ({ time, grid: Float32Array.from(list.map((p) => (p.hourly?.cloud_cover?.[k] ?? 0) / 100)), N }));
}
// MET Norway directly - the same MET Nordic model, and no shared rate limit
// like Open-Meteo has for GitHub's servers: an N x N grid, a few at a time
async function metnoSeries(lat, lon) {
  const j = JSON.parse((await getBuf(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`)).toString());
  return (j.properties?.timeseries ?? []).map((e) => ({ time: Date.parse(e.time), cover: e.data?.instant?.details?.cloud_area_fraction }));
}
async function forecastGridMetno(nowMs) {
  const N = 5, pts = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) pts.push([BBOX.n - ((j + 0.5) / N) * (BBOX.n - BBOX.s), BBOX.w + ((i + 0.5) / N) * (BBOX.e - BBOX.w)]);
  const series = [];
  for (let k = 0; k < pts.length; k += 5) series.push(...(await Promise.all(pts.slice(k, k + 5).map(([la, lo]) => metnoSeries(la, lo)))));
  const hours = [1, 2, 3].map((h) => Math.floor(nowMs / 3600000) * 3600000 + h * 3600000);
  return hours.map((time) => ({ time, N, grid: series.map((s) => (s.find((e) => e.time === time)?.cover ?? 0) / 100) }));
}
// the forecast changes once an hour: fetch it at most every 50 minutes and
// keep it in public/molnen/forecast.json between runs (no house position in it)
async function forecasts(nowMs, home) {
  try {
    const old = JSON.parse((await getBuf(`${BASE_URL}/forecast.json?t=${nowMs}`)).toString());
    if (nowMs - old.fetched < 50 * 60000 && old.fc?.length) return old;
  } catch { /* none yet - fetch */ }
  let fc = [], via = null, hf = [];
  try { fc = await forecastGrid(nowMs); via = "Open-Meteo"; } catch (e) { console.error("molnen: Open-Meteo grid:", e.message); }
  if (!fc.length) try { fc = await forecastGridMetno(nowMs); via = "MET Norway"; } catch (e) { console.error("molnen: MET Norway grid:", e.message); }
  try { hf = await houseForecast(home); } catch (e) {
    console.error("molnen: Open-Meteo house:", e.message);
    try { hf = (await metnoSeries(home.lat, home.lon)).slice(0, 8).map((x) => ({ time: x.time, cover: Math.round(x.cover ?? 0) })); } catch (e2) { console.error("molnen: MET Norway house:", e2.message); }
  }
  return { fetched: nowMs, via, fc: fc.map((f) => ({ time: f.time, N: f.N, grid: Array.from(f.grid) })), hf };
}
async function houseForecast(home) {
  const j = JSON.parse((await getBuf(`https://api.open-meteo.com/v1/forecast?latitude=${home.lat}&longitude=${home.lon}&hourly=cloud_cover,wind_speed_850hPa,wind_direction_850hPa&forecast_hours=6&timezone=GMT`)).toString());
  return (j.hourly?.time ?? []).map((t, k) => ({ time: Date.parse(`${t}Z`), cover: j.hourly.cloud_cover[k], ws: j.hourly.wind_speed_850hPa?.[k], wd: j.hourly.wind_direction_850hPa?.[k] }));
}

// made-up clouds that drift east-north-east, for testing
function mockField(lat, lon, ms) {
  const t = (ms - Date.UTC(2026, 11, 27, 8)) / 3600000, dx = t * 0.45, dy = t * 0.12; // degrees an hour
  let v = 0;
  for (const [a, b, r, s] of [[57.9, 11.6, 0.18, 1], [57.6, 11.9, 0.25, 0.9], [58.1, 12.5, 0.15, 0.8], [57.75, 12.9, 0.2, 1], [57.4, 12.2, 0.3, 0.7], [58.4, 11.4, 0.22, 1]]) {
    const d2 = ((lat - a - dy) / r) ** 2 + ((lon - b - dx) / (r * 1.8)) ** 2;
    v += s * Math.exp(-d2);
  }
  return v;
}
function mockPicture(b, n, ms, kind) {
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const lat = b.n - ((y + 0.5) / n) * (b.n - b.s), lon = b.w + ((x + 0.5) / n) * (b.e - b.w), v = mockField(lat, lon, ms);
    out[y * n + x] = kind === "clm" ? (v > 0.45 ? 1 : 0) : 90 + v * 60;
  }
  return out;
}

// ---------------------------------------------------------------------------
// the movement: where the second frame best matches the first, shifted

function motion(a, b, n, maxShift = 40, margin = 45) {
  const mean = (arr) => { let s = 0, c = 0; for (const v of arr) if (Number.isFinite(v)) { s += v; c++; } return s / Math.max(1, c); };
  const ma = mean(a), mb = mean(b);
  let sd = 0; for (const v of a) if (Number.isFinite(v)) sd += (v - ma) ** 2;
  if (sd / (n * n) < 4) return null; // a featureless field (all one grey): nothing to follow
  let best = null;
  for (let dy = -maxShift; dy <= maxShift; dy += 1) for (let dx = -maxShift; dx <= maxShift; dx += 1) {
    let sab = 0, saa = 0, sbb = 0;
    for (let y = margin; y < n - margin; y += 2) for (let x = margin; x < n - margin; x += 2) {
      const va = a[y * n + x] - ma, vb = b[(y + dy) * n + (x + dx)] - mb;
      if (!Number.isFinite(va) || !Number.isFinite(vb)) continue;
      sab += va * vb; saa += va * va; sbb += vb * vb;
    }
    const r = sab / Math.sqrt(saa * sbb || 1);
    if (!best || r > best.r) best = { dx, dy, r };
  }
  return best && best.r > 0.5 ? best : null;
}

// ---------------------------------------------------------------------------
// drawing (1 = ink)

function fill(c, x, y, w, h, v = 1) {
  x = Math.round(x); y = Math.round(y);
  for (let yy = Math.max(0, y); yy < Math.min(H, y + Math.round(h)); yy++) for (let xx = Math.max(0, x); xx < Math.min(W, x + Math.round(w)); xx++) setPixel(c, xx, yy, v);
}
const getPx = (c, x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : c.px[y * W + x]);
function text(c, n, x, y, t, { bold = false, v = 1 } = {}) {
  x = Math.round(x); y = Math.round(y);
  const w = textWidth(t, bold);
  if (n === 1) { drawText(c, x, y, t, { bold, v }); return w; }
  const tmp = createCanvas(w, LINE_H); drawText(tmp, 0, 0, t, { bold });
  if (Number.isInteger(n)) { for (let yy = 0; yy < LINE_H; yy++) for (let xx = 0; xx < w; xx++) if (tmp.px[yy * w + xx]) fill(c, x + xx * n, y + yy * n, n, n, v); }
  else for (let ty = 0; ty < Math.round(LINE_H * n); ty++) for (let tx = 0; tx < Math.round(w * n); tx++) if (tmp.px[Math.floor(ty / n) * w + Math.floor(tx / n)]) setPixel(c, x + tx, y + ty, v);
  return Math.round(w * n);
}
const tw = (n, t, bold = false) => textWidth(t, bold) * n;
const center = (c, n, cx, y, t, o) => text(c, n, cx - tw(n, t, o?.bold) / 2, y, t, o);
function label(c, x, y, t, bold = false) { // text on a white plate with a black edge - like a sign in a game
  const w = tw(1, t, bold) + 6;
  fill(c, x - 3, y - 1, w + 2, LINE_H + 2, 1); fill(c, x - 2, y, w, LINE_H, 0);
  text(c, 1, x, y, t, { bold });
}
function box(c, x, y, w, h, t = 3) { fill(c, x, y, w, h, 0); fill(c, x, y, w, t); fill(c, x, y + h - t, w, t); fill(c, x, y, t, h); fill(c, x + w - t, y, t, h); }
function frame(c, x, y, w, h, t = 3) { fill(c, x, y, w, t); fill(c, x, y + h - t, w, t); fill(c, x, y, t, h); fill(c, x + w - t, y, t, h); }
function bricks(c, x0, y0, w, h) { // a row of bricks
  fill(c, x0, y0, w, h, 0);
  for (let y = y0; y < y0 + h; y += 8) { fill(c, x0, y, w, 1); const off = ((y - y0) / 8) % 2 ? 8 : 0; for (let x = x0 + off; x < x0 + w; x += 16) fill(c, x, y, 1, 8); }
  fill(c, x0, y0 + h - 1, w, 1);
}
// a small cloud icon of our own, for the title band
function puff(c, x, y, s, v) {
  const pts = [[2, 2, 2], [5, 1, 3], [8, 2, 2], [5, 3, 3]];
  for (const [cx, cy, r] of pts) for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) if (xx * xx + yy * yy <= r * r) fill(c, x + (cx + xx) * s, y + (cy + yy) * s, s, s, v);
}

// ---------------------------------------------------------------------------
// Dödsriket style: art deco, film noir and the Day of the Dead (our own
// letters, frames and lines - the same look as the dodsriket plugin)

const DECO = {
  D: ["####.", "#..#.", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#", "#..#.", "####."],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "....#", "....#", "....#", "####."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#..#.", "#...#", "#...#", "#...#"],
  I: ["#", "#", "#", "#", "#", "#", "#", "#", "#", "#"],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#..#.", "#...#", "#...#", "#...#"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#....", "#....", "#....", "#####"],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", ".#.#.", ".#.#.", "..#..", "..#.."],
  A: ["..#..", ".#.#.", "#...#", "#####", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#", "#...#", "#...#", "#...#"],
  G: [".####", "#....", "#....", "#....", "#.###", "#...#", "#...#", "#...#", "#...#", ".###."],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
};
DECO["Ö"] = DECO.O; DECO["Ä"] = DECO.A; DECO["Å"] = DECO.A;
const decoWidth = (s) => [...s].reduce((w, ch) => w + (ch === " " ? 4 : DECO[ch][0].length + 1), -1);
function decoTitle(c, n, s, x, y, v) {
  for (const ch of s) {
    if (ch === " ") { x += 4 * n; continue; }
    const g = DECO[ch];
    const dot = (gx, gy) => fill(c, x + gx * n, y + gy * n, n, n, v);
    g.forEach((row, gy) => [...row].forEach((p, gx) => p === "#" && dot(gx, gy)));
    if (ch === "Ö" || ch === "Ä") { dot(1, -2); dot(3, -2); }
    if (ch === "Å") { dot(2, -3); dot(1, -2); dot(3, -2); dot(2, -1); }
    x += (g[0].length + 1) * n;
  }
}
// a black deco tile with stepped corners and a thin inner line
function decoTile(c, x, y, w, h) {
  fill(c, x + 6, y, w - 12, h); fill(c, x, y + 6, w, h - 12); fill(c, x + 3, y + 3, w - 6, h - 6);
  for (let xx = x + 8; xx < x + w - 8; xx++) { setPixel(c, xx, y + 4, 0); setPixel(c, xx, y + h - 5, 0); }
  for (let yy = y + 8; yy < y + h - 8; yy++) { setPixel(c, x + 4, yy, 0); setPixel(c, x + w - 5, yy, 0); }
}
// a deco frame round a picture: thick, stepped corners, a thin line inside
function decoFrame(c, x, y, w, h) {
  fill(c, x, y + 6, 5, h - 12); fill(c, x + w - 5, y + 6, 5, h - 12); fill(c, x + 6, y, w - 12, 5); fill(c, x + 6, y + h - 5, w - 12, 5);
  for (const [cx, cy] of [[x, y], [x + w - 8, y], [x, y + h - 8], [x + w - 8, y + h - 8]]) fill(c, cx + 2, cy + 2, 4, 4);
  for (let xx = x + 8; xx < x + w - 8; xx += 2) { setPixel(c, xx, y + 7, 1); setPixel(c, xx, y + h - 8, 1); }
  for (let yy = y + 8; yy < y + h - 8; yy += 2) { setPixel(c, x + 7, yy, 1); setPixel(c, x + w - 8, yy, 1); }
}
// little skulls, each a bit different, for the corners
const SKULLS = [
  ["...........", "...#####...", "..#######..", ".##.###.##.", ".##.###.##.", ".####.####.", "..#######..", "...#.#.#...", "...#####..."],
  ["....###....", "...#.#.#...", "...#####...", "..#######..", ".##.###.##.", ".####.####.", "..#######..", "...#.#.#...", "...#####..."],
  ["###########", "...#####...", "..#######..", ".##.###.##.", ".##.###.##.", ".####.####.", "..#######..", "...#.#.#...", "...#####..."],
  ["...#####...", ".#########.", "..#######..", ".##.###.##.", ".##.###.##.", ".####.####.", "..#######..", "...#...#...", "...#####..."],
];
function skull(c, x, y, k, s = 2, v = 1) { SKULLS[k % SKULLS.length].forEach((row, j) => [...row].forEach((ch, i) => ch === "#" && fill(c, x + i * s, y + j * s, s, s, v))); }

// the map: land white, lakes with little waves, roads solid, railways dashed
function drawBase(c, ox, oy, base, n, cell) {
  const f = G / n;
  for (let cy = 0; cy < n; cy++) for (let cx = 0; cx < n; cx++) {
    // the most important kind among the base cells under this cell
    let k = 0;
    for (let yy = Math.floor(cy * f); yy < Math.ceil((cy + 1) * f); yy++) for (let xx = Math.floor(cx * f); xx < Math.ceil((cx + 1) * f); xx++) { const v = base[Math.min(G - 1, yy) * G + Math.min(G - 1, xx)]; if (v === 2 || (v === 3 && k !== 2) || (v === 1 && k === 0)) k = v; }
    const x = ox + cx * cell, y = oy + cy * cell;
    if (k === 1) { for (let yy = 0; yy < cell; yy++) for (let xx = 0; xx < cell; xx++) if ((y + yy) % 2 === 0 && ((x + xx) + ((y + yy) >> 1)) % 3 !== 0) setPixel(c, x + xx, y + yy, 1); }
    else if (k >= 2) {
      // roads and railways as thin lines joining the neighbouring cells of the same kind
      const at = (X, Y) => { if (X < 0 || Y < 0 || X >= n || Y >= n) return false; let hit = false; for (let yy = Math.floor(Y * f); yy < Math.ceil((Y + 1) * f) && !hit; yy++) for (let xx = Math.floor(X * f); xx < Math.ceil((X + 1) * f); xx++) if (base[Math.min(G - 1, yy) * G + Math.min(G - 1, xx)] === k) { hit = true; break; } return hit; };
      const m = Math.floor(cell / 2) - 1, wd = k === 2 ? 2 : 1;
      if (k === 2 || (cx + cy) % 2 === 0) fill(c, x + m, y + m, wd, wd);
      for (const [a, b] of [[1, 0], [0, 1], [1, 1], [1, -1]]) if (at(cx + a, cy + b)) for (let t = 0; t <= cell; t++) { if (k === 3 && Math.floor((x + y + t) / 3) % 2) continue; fill(c, x + m + Math.round((a * t)), y + m + Math.round((b * t)), wd, wd); }
    }
  }
}
// clouds in the NES way: puffy round blobs with a thick outline. cover: 0..1
// a cell, thick: 0..1 a cell (cold, high tops are thicker). Thin clouds let
// the map show through; thick ones are solid white with a little shading.
function drawClouds(c, ox, oy, n, cell, cover, thick, limit = 0.5) {
  const on = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) on[i] = cover[i] >= limit ? 1 : 0;
  // tidy: a lone cell goes, a lone hole closes
  const tidy = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < n && Y < n) s += on[Y * n + X]; else s += on[y * n + x]; }
    tidy[y * n + x] = s >= 5 ? 1 : 0;
  }
  const PW = n * cell, mask = new Uint8Array(PW * PW), dense = new Uint8Array(PW * PW);
  const r = Math.max(2, Math.round(cell * 1.15));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!tidy[y * n + x]) continue;
    const cx = x * cell + cell / 2, cy = y * cell + cell / 2, rr = r + ((x * 7 + y * 13) % 3 === 0 ? 1 : 0), th = thick ? thick[y * n + x] : 0;
    for (let b = -rr; b <= rr; b++) for (let a = -rr; a <= rr; a++) {
      if (a * a + b * b > rr * rr) continue;
      const X = Math.round(cx + a), Y = Math.round(cy + b);
      if (X < 0 || Y < 0 || X >= PW || Y >= PW) continue;
      mask[Y * PW + X] = 1; if (th > 0.6) dense[Y * PW + X] = 1;
    }
  }
  for (let y = 0; y < PW; y++) for (let x = 0; x < PW; x++) {
    if (!mask[y * PW + x]) continue;
    let edge = false;
    for (let b = -2; b <= 2 && !edge; b++) for (let a = -2; a <= 2; a++) { if (Math.abs(a) + Math.abs(b) > 2) continue; const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= PW || Y >= PW || !mask[Y * PW + X]) { edge = true; break; } }
    const sx = ox + x, sy = oy + y;
    if (edge) { setPixel(c, sx, sy, 1); continue; }
    // heavy noir clouds with striped shading: thick ones solid stripes, thin ones let the map through
    if (dense[y * PW + x]) setPixel(c, sx, sy, sy % 3 === 0 ? 1 : 0);
    else if (sy % 4 === 0) setPixel(c, sx, sy, (sx >> 1) % 2 ? 1 : 0);
    else if (!((x % 2 === 0) && (y % 2 === 0) && getPx(c, sx, sy))) setPixel(c, sx, sy, 0);
  }
}
// a cloud map at n x n cells (from a fine grid at m x m) - for the small maps
function resample(src, m, n) {
  const out = new Float32Array(n * n), f = m / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0, k = 0;
    for (let yy = Math.floor(y * f); yy < Math.ceil((y + 1) * f); yy++) for (let xx = Math.floor(x * f); xx < Math.ceil((x + 1) * f); xx++) { const v = src[Math.min(m - 1, yy) * m + Math.min(m - 1, xx)]; if (Number.isFinite(v)) { s += v; k++; } }
    out[y * n + x] = k ? s / k : 0;
  }
  return out;
}
function bilinear(grid, N, n) { // an N x N grid of points (cell centres) to n x n cells
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const gx = Math.min(N - 1.001, Math.max(0, ((x + 0.5) / n) * N - 0.5)), gy = Math.min(N - 1.001, Math.max(0, ((y + 0.5) / n) * N - 0.5));
    const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j;
    out[y * n + x] = grid[j * N + i] * (1 - fx) * (1 - fy) + grid[j * N + i + 1] * fx * (1 - fy) + grid[(j + 1) * N + i] * (1 - fx) * fy + grid[(j + 1) * N + i + 1] * fx * fy;
  }
  return out;
}
// the house, roughly: a ring and a little house of our own above it
function home(c, x, y, big) {
  const R = big ? 7 : 4;
  for (let a = 0; a < 64; a++) { const t = (a / 64) * 2 * Math.PI; fill(c, x + Math.cos(t) * R - 1, y + Math.sin(t) * R - 1, 3, 3, 1); }
  for (let a = 0; a < 64; a++) { const t = (a / 64) * 2 * Math.PI; setPixel(c, Math.round(x + Math.cos(t) * (R + 2)), Math.round(y + Math.sin(t) * (R + 2)), 0); }
  if (!big) return;
  const hx = x - 7, hy = y - R - 20;
  const roof = ["......##......", "....######....", "..##########..", "##############"];
  roof.forEach((row, j) => [...row].forEach((ch, i) => ch === "#" && fill(c, hx + i, hy + j * 2, 1, 2)));
  box(c, hx + 1, hy + 8, 12, 9, 1); fill(c, hx + 5, hy + 12, 3, 5); fill(c, hx + 9, hy + 10, 2, 2);
}
function arrowHead(c, x, y, dx, dy, s = 10) {
  const L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  for (let t = 0; t <= s; t++) for (let w = -t * 0.6; w <= t * 0.6; w++) fill(c, x - ux * (s - t) * 1.2 - uy * w - 1, y - uy * (s - t) * 1.2 + ux * w - 1, 3, 3, 1);
}

// ---------------------------------------------------------------------------

async function main() {
  const nowMs = process.env.MOLNEN_NOW ? Date.parse(process.env.MOLNEN_NOW) : Date.now();
  const mock = !!process.env.MOLNEN_MOCK;
  // a new satellite picture comes every 10 minutes: no point drawing more often
  // (exit 3 = skipped; the workflow then keeps the last published files)
  if (!mock && (await shouldSkipFetch(`${BASE_URL}/data.json`, 9))) { console.log("molnen: published less than 9 min ago - skipped"); process.exit(3); }
  const realHome = process.env.GLASS_LAT && process.env.GLASS_LON ? { lat: Number(process.env.GLASS_LAT), lon: Number(process.env.GLASS_LON) } : null;
  const homeGeo = realHome ?? GRABO;
  // the house on the map, moved 150-350 m off the real spot in a fixed direction (the picture is public)
  const j = hashS(`${homeGeo.lat.toFixed(4)},${homeGeo.lon.toFixed(4)}`), ang = ((j % 360) * Math.PI) / 180, off = (0.15 + ((j >> 9) % 200) / 1000) / KM_PER_CELL;
  const [hcx0, hcy0] = toCell(BBOX, G, homeGeo.lat, homeGeo.lon);
  const hcx = hcx0 + Math.cos(ang) * off, hcy = hcy0 + Math.sin(ang) * off;

  // ---- satellite ----
  const tIR = mock ? Math.floor(nowMs / 600000) * 600000 - 1200000 : await latestTime(IR);
  const pic = (layer, b, n, ms, kind) => (mock ? mockPicture(b, n, ms, kind) : wms(layer, b, n, ms, kind));
  const [irNow, clmNow, ir30, clm30, ir60, clm60, wideA, wideB, wideClm] = await Promise.all([
    pic(IR, BBOX, G, tIR, "ir"), pic(CLM, BBOX, G, tIR, "clm"),
    pic(IR, BBOX, G, tIR - 1800000, "ir"), pic(CLM, BBOX, G, tIR - 1800000, "clm"),
    pic(IR, BBOX, G, tIR - 3600000, "ir"), pic(CLM, BBOX, G, tIR - 3600000, "clm"),
    pic(IR, WIDE, WIDE.n_px, tIR - 1200000, "ir"), pic(IR, WIDE, WIDE.n_px, tIR, "ir"), pic(CLM, WIDE, WIDE.n_px, tIR, "clm"),
  ]);
  let fc = [], hf = [], fcache = null;
  if (mock) {
    fc = [1, 2, 3].map((k) => ({ time: Math.floor(nowMs / 3600000) * 3600000 + k * 3600000, N: 8, grid: Float32Array.from({ length: 64 }, (_, i) => Math.min(1, Math.max(0, mockField(BBOX.n - ((Math.floor(i / 8) + 0.5) / 8) * 0.54, BBOX.w + ((i % 8) + 0.5) / 8, nowMs + k * 3600000) * 1.2))) }));
    hf = [0, 1, 2, 3, 4].map((k) => ({ time: Math.floor(nowMs / 3600000) * 3600000 + k * 3600000, cover: [95, 80, 55, 30, 40][k], ws: 32, wd: 255 }));
  } else {
    fcache = await forecasts(nowMs, homeGeo);
    fc = fcache.fc.filter((f) => f.time > nowMs - 1800000); hf = fcache.hf ?? [];
  }

  // ---- movement: km/h and a direction (dx east, dy south, km per minute) ----
  let mv = motion(wideA, wideB, WIDE.n_px), vx = 0, vy = 0, src = "satellit";
  if (mv) { vx = mv.dx / 20; vy = mv.dy / 20; } // pixels (1 km) per 20 min
  else {
    const h = hf.find((x) => x.time >= nowMs - 1800000);
    if (h?.ws != null) { const to = ((h.wd + 180) * Math.PI) / 180, v = h.ws / 60; vx = Math.sin(to) * v; vy = -Math.cos(to) * v; src = "vind 850 hPa"; }
  }
  const speed = Math.hypot(vx, vy) * 60, dir = speed > 3 ? towardName(vx, vy) : null;

  // ---- ETA: follow the line upwind from the house in the wide cloud mask ----
  const [hwx, hwy] = toCell(WIDE, WIDE.n_px, homeGeo.lat, homeGeo.lon);
  const clmAt = (x, y) => { const X = Math.round(x), Y = Math.round(y); return X >= 0 && Y >= 0 && X < WIDE.n_px && Y < WIDE.n_px ? wideClm[Y * WIDE.n_px + X] : null; };
  const lag = (nowMs - tIR) / 60000; // the picture is this many minutes old
  const stateAt = (min) => clmAt(hwx - vx * min, hwy - vy * min); // what is over the house `min` minutes after the picture
  const nowCloudy = stateAt(lag) ?? clmNow[Math.round(hcy0) * G + Math.round(hcx0)];
  let eta = null;
  if (dir) for (let t = lag + 2; t <= lag + 150; t += 2) { const s1 = stateAt(t), s2 = stateAt(t + 4); if (s1 == null || s2 == null) break; if (s1 !== nowCloudy && s2 !== nowCloudy) { eta = { min: Math.round(t - lag), toCloudy: !!s1, at: nowMs + (t - lag) * 60000, edge: t }; break; } }

  // ---- thickness from the IR (cold tops are bright): 0..1 in the cloudy cells ----
  const thickOf = (ir, clm) => { const v = [...ir].filter((x, i) => clm[i] && Number.isFinite(x)).sort((a, b) => a - b); if (v.length < 20) return new Float32Array(ir.length); const lo = v[Math.floor(v.length * 0.2)], hi = v[Math.floor(v.length * 0.97)]; return Float32Array.from(ir, (x, i) => (clm[i] && hi > lo + 3 ? Math.min(1, Math.max(0, (x - lo) / (hi - lo))) : 0)); };

  // ======================= the picture =======================
  await loadFont();
  const c = createCanvas(W, H), base = decodeBase();
  fill(c, 0, 0, W, H, 0);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(nowMs);

  // ---- the deco band: black, a sunburst, the title in deco letters ----
  const BAND = 108;
  fill(c, 0, 0, W, BAND);
  for (let y = 0; y < BAND; y++) for (let x = 0; x < W; x++) {
    const a = Math.atan2(y - (BAND + 40), x - W / 2);
    if (Math.floor(((a + Math.PI) / Math.PI) * 36) % 2 === 0 && (x >> 1) % 2 === 0 && (y >> 1) % 2 === 0) setPixel(c, x, y, 0);
  }
  const title = "DÖDSRIKETS MOLN", n = 5, tW = decoWidth(title) * n, tX = Math.round((W - tW) / 2), tY = 22;
  fill(c, tX - 14, tY - 18, tW + 28, 10 * n + 26, 1);
  decoTitle(c, n, title, tX, tY, 0);
  for (const x of [tX - 10, tX + tW + 6]) for (let y = tY; y < tY + 10 * n; y += 6) fill(c, x, y, 4, 3, 0);
  skull(c, tX - 54, tY + 8, 0, 3, 0); skull(c, tX + tW + 22, tY + 8, 2, 3, 0);
  fill(c, 0, BAND - 6, W, 2, 0);
  const sub = `Molnrapport från andra sidan - Lilla Gråboli, ${today}`, subW = tw(1, sub);
  fill(c, Math.round(W / 2 - subW / 2) - 10, BAND - 28, subW + 20, 22, 1);
  center(c, 1, W / 2, BAND - 25, sub, { v: 0 });

  // ---- the big map in a deco frame ----
  const MX = 18, MY = BAND + 14, MS = G * CELL;
  drawBase(c, MX, MY, base, G, CELL);
  drawClouds(c, MX, MY, G, CELL, clmNow, thickOf(irNow, clmNow));
  const px = (cx) => MX + cx * CELL, py = (cy) => MY + cy * CELL;
  const inside = (x, y, m) => x > MX + m && y > MY + m && x < MX + MS - m && y < MY + MS - m;
  if (dir) {
    // the trajectory through the house: diamonds every 10 min, a dashed line between
    const vcx = vx / KM_PER_CELL, vcy = vy / KM_PER_CELL;
    const diamond = (x, y, r, v) => { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.abs(a) + Math.abs(b) <= r) setPixel(c, Math.round(x + a), Math.round(y + b), v); };
    for (let t = -60; t <= 60; t += 1) {
      const x = px(hcx + vcx * t), y = py(hcy + vcy * t);
      if (!inside(x, y, 6)) continue;
      if (t % 10 === 0) { diamond(x, y, 7, 0); diamond(x, y, 5, 1); if (t < 0) diamond(x, y, 2, 0); }
      else if (Math.floor((t + 60) / 2) % 2 === 0) { fill(c, x - 2, y - 2, 5, 5, 0); fill(c, x - 1, y - 1, 3, 3, 1); }
    }
    let te = 60; while (te > 5 && !inside(px(hcx + vcx * te), py(hcy + vcy * te), 16)) te -= 2;
    arrowHead(c, px(hcx + vcx * te), py(hcy + vcy * te), vcx, vcy, 12);
    if (eta) {
      const x = px(hcx - vcx * eta.min), y = py(hcy - vcy * eta.min);
      if (inside(x, y, 30)) {
        fill(c, x - 1, y - 28, 3, 28);
        const f = `${eta.min} MIN`, fw = tw(1, f, true) + 12;
        decoTile(c, x + 2, y - 32, fw, 26); text(c, 1, x + 8, y - 27, f, { bold: true, v: 0 });
      }
    }
  }
  for (const [name, x, y, kind] of PLACES) {
    const X = px(x), Y = py(y), t = kind === "village" ? name : name.toUpperCase(), bold = kind !== "village";
    fill(c, X - 2, Y - 2, 5, 5, 1);
    const near = Math.hypot(x - hcx, y - hcy) < 9;
    label(c, near ? X - tw(1, t, bold) - 10 : X + 6, Y - 8, t, bold);
  }
  home(c, Math.round(px(hcx)), Math.round(py(hcy)), true);
  decoFrame(c, MX - 10, MY - 10, MS + 20, MS + 20);
  skull(c, MX + MS - 40, MY + MS - 34, 1, 2, 1);
  fill(c, MX + 8, MY + MS - 14, Math.round(10 / KM_PER_CELL) * CELL, 4); label(c, MX + 12 + Math.round(10 / KM_PER_CELL) * CELL, MY + MS - 22, "10 km");
  label(c, MX + 8, MY + 6, `SATELLIT KL ${hm(tIR)}`, true);

  // ---- right: black deco tiles ----
  const RX = 582, RW = W - 10 - RX, mn = 30, mc = 4, SW = mn * mc, GAP = Math.floor((RW - 24 - 3 * SW) / 2);
  const small = (x, y, cover, thick, cap, limit) => {
    fill(c, x - 2, y - 2, SW + 4, SW + 4, 0);
    drawBase(c, x, y, base, mn, mc);
    drawClouds(c, x, y, mn, mc, cover, thick, limit);
    home(c, Math.round(x + (hcx / G) * SW), Math.round(y + (hcy / G) * SW), false);
    center(c, 1, x + SW / 2, y + SW + 5, cap, { bold: true, v: 0 });
  };
  const tile = (y, h, head, maps) => {
    decoTile(c, RX, y, RW, h);
    const hw = tw(1, head, true);
    text(c, 1, RX + 12, y + 9, head, { bold: true, v: 0 });
    for (let x = RX + 20 + hw; x < RX + RW - 12; x += 4) fill(c, x, y + 16, 2, 2, 0);
    maps.forEach((m, k) => small(RX + 12 + k * (SW + GAP), y + 32, ...m));
  };
  let y = MY - 10;
  tile(y, 176, "SENASTE TIMMEN", [[clm60, ir60, `kl ${hm(tIR - 3600000)}`], [clm30, ir30, `kl ${hm(tIR - 1800000)}`], [clmNow, irNow, `kl ${hm(tIR)}`]].map(([cl, ir, cap]) => [resample(cl, G, mn), resample(thickOf(ir, cl), G, mn), cap, 0.5]));
  y += 184;
  if (fc.length) tile(y, 176, "PROGNOS", fc.map((f) => [bilinear(f.grid, f.N, mn), null, `kl ${hh(f.time)}`, 0.6]));
  else { decoTile(c, RX, y, RW, 176); text(c, 1, RX + 12, y + 9, "PROGNOS - ingen just nu", { bold: true, v: 0 }); }
  y += 184;

  // ---- the report: what it means at the house, and a noir line ----
  const RH = H - 44 - y;
  decoTile(c, RX, y, RW, RH);
  const IW = RW - 28;
  let ty = y + 12;
  const big = (t) => { let k = 2; while (k > 1 && tw(k, t, true) > IW) k -= 0.25; text(c, k, RX + 14, ty, t, { bold: true, v: 0 }); ty += Math.round(16 * k) + 3; };
  const para = (t, max = 3) => { for (const l of wrap(t, IW, max)) { text(c, 1, RX + 14, ty, l, { v: 0 }); ty += 16; } ty += 3; };
  big(nowCloudy ? "VID HUSET: MOLN" : "VID HUSET: KLART");
  if (dir) {
    para(`Molnen kommer från ${FROM_NAME[OPP[dir]]} och drar ${TO_NAME[dir]}, ca ${Math.round(speed)} km/h (${src}).`, 2);
    big(eta ? (eta.toCloudy ? `MOLN OM ${eta.min} MIN` : `UPPEHÅLL OM ${eta.min} MIN`) : nowCloudy ? "MOLNIGT EN BRA STUND" : "KLART EN BRA STUND");
    if (eta) para(`${eta.toCloudy ? "Nästa moln" : "Nästa glugg"} når huset kring kl ${hm(eta.at)}.`, 1);
  } else para("Molnen står still eller går inte att följa just nu (jämnt molntäcke).", 2);
  const noir = (LINES[nowCloudy ? "moln" : "klart"] ?? [])[(Math.floor(nowMs / 10800000)) % 14];
  if (noir && ty + 16 < y + RH - 8) para(`"${noir}"`, Math.max(1, Math.floor((y + RH - 10 - ty) / 16)));

  text(c, 1, RX + 4, H - 38, "Satellit EUMETSAT. Prognos MET Norway.");
  text(c, 1, RX + 4, H - 21, "Karta OpenStreetMap.");
  const png = await toPng(c);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "molnen.png"), png);
  if (fcache) await writeFile(path.join(PUBLIC_DIR, "forecast.json"), JSON.stringify(fcache));
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify({
    plugin: "molnen",
    sky: nowCloudy ? "moln" : "klart",
    direction: dir ? TO_NAME[dir] : null,
    speed_kmh: dir ? Math.round(speed) : null,
    eta: eta ? `${eta.toCloudy ? "Moln" : "Uppehåll"} om ca ${eta.min} min` : null,
    satellite_at: new Date(tIR).toISOString(),
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/molnen.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  }));
  console.log(`molnen: ${nowCloudy ? "moln" : "klart"}, ${dir ?? "-"} ${Math.round(speed)} km/h (${src}), eta ${eta ? eta.min : "-"} min`);
}

main().catch((err) => { console.error(err); process.exit(1); });
