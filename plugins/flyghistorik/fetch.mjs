// flyghistorik: a spin-off of flyg. How the air traffic over Gråbo changes
// over time, in the same Game Boy + glam rock look.
//
//  - Earlier years, per month: landings at Göteborg Landvetter (the airport
//    ~20 km south of the house), official figures from Transportstyrelsen
//    ("Landningsfrekvens per flygplats", all traffic, Summa total). The
//    figures below are built in (2024 - Nov 2026); every run also looks for
//    newer Excel files on Transportstyrelsen's statistics page and reads them.
//  - This year, per week: the house's own count from the flyg plugin (planes
//    within 50 km; solid part: close over the house, within 5 km and under 3 000 m), kept day by day
//    in public/flyghistorik/history.json from 2026-12-22 on.
//  - A table and a trend curve (monthly values plus a 12-month average).
//
// Output (GitHub Pages):
//   public/flyghistorik/data.json     <- TRMNL polls this (Polling URL)
//   public/flyghistorik/flyghistorik.png
//   public/flyghistorik/history.json  <- the daily counts, read back next run

import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { loadFont, createCanvas, drawText, setPixel, textWidth, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..", "..");
const PUBLIC_DIR = path.join(ROOT, "public", "flyghistorik");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/flyghistorik";
const FLYG_URL = "https://hikmek.github.io/trmnl_plugins/flyg";
const TS_PAGE = "https://www.transportstyrelsen.se/sv/om-oss/statistik-och-analys/statistik-inom-luftfart/flygplatsstatistik/";
const TIMEZONE = "Europe/Stockholm";
const UA = "trmnl-plugins-hikmek/1.0 (+https://github.com/hikmek/trmnl_plugins)";
const W = 980;
const H = 680;

// Landvetter, landings per month, all traffic (Transportstyrelsen)
const LANDVETTER = {
  2024: [1823, 1782, 2011, 2198, 2394, 2449, 2525, 2407, 2452, 2312, 1883, 1818],
  2025: [1716, 1743, 1980, 2020, 2197, 2329, 2426, 2391, 2324, 2243, 1803, 1794],
  2026: [1653, 1681, 1931, 2026, 2258, 2341, 2396, 2391, 2290, 2214, 1711],
};
// Landvetter, landings per year before the monthly figures (all traffic;
// Trafikanalys' statistics database, which takes them from Transportstyrelsen)
const YEARLY = { 2019: 34681, 2020: 12126, 2021: 13678, 2022: 23742, 2023: 26019 };
const MONTHS = ["Januari", "Februari", "Mars", "April", "Maj", "Juni", "Juli", "Augusti", "September", "Oktober", "November", "December"];
const MON = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

// ---------------------------------------------------------------------------
// Newer figures: read Transportstyrelsen's Excel files (an .xlsx is a zip)

function unzip(buf) {
  let e = buf.length - 22;
  while (e > 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const out = {};
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), cs = buf.readUInt32LE(p + 20), fl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + fl);
    if (/worksheets\/sheet\d+\.xml$|sharedStrings\.xml$/.test(name)) {
      const start = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
      const data = buf.subarray(start, start + cs);
      out[name] = (method === 0 ? data : inflateRawSync(data)).toString("utf8");
    }
    p += 46 + fl + xl + cl;
  }
  return out;
}

function landvetterFromXlsx(buf) {
  const z = unzip(buf);
  const ss = [...(z["xl/sharedStrings.xml"] ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => [...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((x) => x[1]).join(""));
  for (const [name, xml] of Object.entries(z)) {
    if (!name.includes("worksheets")) continue;
    const rows = [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) => {
      const cells = {};
      for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const v = (c[3] ?? "").match(/<v>([^<]*)<\/v>/);
        let val = v ? v[1] : "";
        if (/t="s"/.test(c[2])) val = ss[Number(val)] ?? "";
        cells[c[1]] = val.trim();
      }
      return cells;
    });
    if (!rows.some((r) => /LANDVETTER/i.test(r.B ?? ""))) continue;
    const year = Number(rows.find((r) => /^\d{4}$/.test(r.B ?? ""))?.B);
    const months = [];
    for (const r of rows) {
      const i = MONTHS.indexOf(r.B);
      const v = Number(String(r.R ?? "").replace(/\s/g, ""));
      if (i >= 0 && v > 0) months[i] = v;
    }
    if (year && months.length) return { year, months };
  }
  return null;
}

async function refreshLandvetter() {
  const data = structuredClone(LANDVETTER);
  try {
    const html = await (await fetch(TS_PAGE, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) })).text();
    const links = [...new Set([...html.matchAll(/href="([^"]*landningsfrekvens[^"]*\.xlsx)"/gi)].map((m) => new URL(m[1].replace(/&amp;/g, "&"), TS_PAGE).href))];
    for (const url of links) {
      try {
        const buf = Buffer.from(await (await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) })).arrayBuffer());
        const got = landvetterFromXlsx(buf);
        if (got && got.year >= 2024 && got.months.filter(Boolean).length >= (data[got.year]?.length ?? 0)) data[got.year] = got.months.filter((v, i) => i < 12 && v);
      } catch (err) { console.error(`flyghistorik: ${url}: ${err.message}`); }
    }
  } catch (err) { console.error(`flyghistorik: statistics page: ${err.message}`); }
  return data;
}

// ---------------------------------------------------------------------------
// The house's own count, day by day, from the flyg plugin

async function loadJson(local, url, envName) {
  if (process.env[envName]) return JSON.parse(await readFile(process.env[envName], "utf8"));
  if (local) { try { return JSON.parse(await readFile(local, "utf8")); } catch {} }
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(ms);
function isoWeek(dateStr) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const y = d.getUTCFullYear(), first = new Date(Date.UTC(y, 0, 4));
  return { year: y, week: 1 + Math.round(((d - first) / 86400000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7) };
}

// ---------------------------------------------------------------------------
// Drawing (the same building blocks as flyg)

function fill(c, x, y, w, h, v = 1) {
  for (let yy = Math.max(0, y); yy < Math.min(H, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) setPixel(c, xx, yy, v);
}
function textN(c, n, x, y, text, { bold = false, v = 1 } = {}) {
  const w = textWidth(text, bold);
  if (n === 1) { drawText(c, x, y, text, { bold, v }); return w; }
  const tmp = createCanvas(w, LINE_H);
  drawText(tmp, 0, 0, text, { bold });
  for (let yy = 0; yy < LINE_H; yy++) for (let xx = 0; xx < w; xx++) if (tmp.px[yy * w + xx]) fill(c, x + xx * n, y + yy * n, n, n, v);
  return w * n;
}
const widthN = (n, t, bold = false) => textWidth(t, bold) * n;
const frame = (c, x, y, w, h) => {
  fill(c, x, y, w, 2); fill(c, x, y + h - 2, w, 2); fill(c, x, y, 2, h); fill(c, x + w - 2, y, 2, h);
  for (const [cx, cy] of [[x + 4, y + 4], [x + w - 8, y + 4], [x + 4, y + h - 8], [x + w - 8, y + h - 8]]) fill(c, cx, cy, 4, 4);
};
const dotted = (c, x0, x1, y) => { for (let x = x0; x < x1; x += 4) fill(c, x, y, 2, 2); };

// glam rock: bolts, stars, sparkles
function bolt(c, x, y, s, v = 1) {
  const pts = [[2, 0], [6, 0], [4, 4], [7, 4], [1, 12], [3, 6], [0, 6]];
  for (let yy = 0; yy <= 12 * s; yy++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
      const a = y1 * s, b = y2 * s;
      if (yy >= Math.min(a, b) && yy < Math.max(a, b)) xs.push(x1 * s + ((yy - a) * (x2 - x1) * s) / (b - a));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) fill(c, Math.round(x + xs[k]), y + yy, Math.round(xs[k + 1] - xs[k]) + 1, 1, v);
  }
}
function star(c, x, y, r, v = 1) {
  for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) {
    const a = Math.atan2(yy, xx), d = Math.hypot(xx, yy);
    const lim = r * (0.45 + 0.55 * Math.pow(Math.abs(Math.cos(((a + Math.PI / 2) * 5) / 2)), 6));
    if (d <= lim) setPixel(c, x + xx, y + yy, v);
  }
}
const sparkle = (c, x, y, v = 1) => { fill(c, x - 4, y, 9, 1, v); fill(c, x, y - 4, 1, 9, v); fill(c, x - 1, y - 1, 3, 3, v); };

const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const pct = (a, b) => (b ? `${a >= b ? "+" : "-"}${Math.abs(((a - b) / b) * 100).toFixed(1).replace(".", ",")}%` : "");
function line(c, x0, y0, x1, y1, t = 2) {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0)));
  for (let k = 0; k <= n; k++) fill(c, Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), t, t);
}
const right = (c, xr, y, t, bold = false) => textN(c, 1, xr - textWidth(t, bold), y, t, { bold });

function render(lv, weeks, info, nowMs) {
  const c = createCanvas(W, H);
  fill(c, 0, 0, W, H, 0);
  const years = Object.keys(lv).map(Number).sort();

  // ---- title band ----
  frame(c, 6, 6, W - 12, 70);
  const title = "FLYGHISTORIK";
  const tw = widthN(3, title, true), tx = Math.round((W - tw) / 2);
  textN(c, 3, tx, 18, title, { bold: true });
  bolt(c, tx - 56, 14, 4); bolt(c, tx + tw + 26, 14, 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < 44; k++) { const x = Math.round(16 + rnd() * (W - 32)), y = Math.round(14 + rnd() * 54); if (x > tx - 70 && x < tx + tw + 70) continue; k % 5 === 0 ? sparkle(c, x, y) : fill(c, x, y, 2, 2); }

  // ---- left: the table, Landvetter landings per month ----
  const LX = 6, LW = 470, TOP = 84;
  frame(c, LX, TOP, LW, H - TOP - 6);
  textN(c, 1, LX + 16, TOP + 12, "LANDVETTER - LANDNINGAR PER MÅNAD", { bold: true });
  star(c, LX + LW - 26, TOP + 20, 8);
  const shown = years.slice(-3), cur = shown[shown.length - 1], prev = shown[shown.length - 2];
  const COLS = [LX + 170, LX + 236, LX + 302], CX = LX + 374, NX = LX + LW - 18;
  const nearM = (yr, m) => info.closeByMonth[`${yr}-${String(m + 1).padStart(2, "0")}`];
  let y = TOP + 36;
  textN(c, 1, LX + 16, y, "Månad", { bold: true });
  shown.forEach((yr, i) => right(c, COLS[i], y, String(yr), true));
  right(c, CX, y, `${String(cur).slice(2)}/${String(prev).slice(2)}`, true);
  right(c, NX, y, "Nära", true);
  y += LINE_H + 2; dotted(c, LX + 16, LX + LW - 16, y); y += 6;
  const maxOf = Math.max(...years.flatMap((yr) => lv[yr]));
  for (let m = 0; m < 12; m++) {
    textN(c, 1, LX + 16, y, MONTHS[m]);
    shown.forEach((yr, i) => {
      const v = lv[yr][m];
      right(c, COLS[i], y, v ? num(v) : "-", v === maxOf);
    });
    const a = lv[cur][m], b = lv[prev][m];
    if (a && b) right(c, CX, y, pct(a, b));
    const nm = nearM(info.year, m);
    right(c, NX, y, nm !== undefined ? num(nm) : "-", nm !== undefined);
    y += LINE_H + 1;
  }
  dotted(c, LX + 16, LX + LW - 16, y + 1); y += 7;
  const n = lv[cur].length;
  const sum = (arr, k = 12) => arr.slice(0, k).reduce((s, v) => s + (v ?? 0), 0);
  textN(c, 1, LX + 16, y, n < 12 ? `Jan-${MON[n - 1]}` : "Summa", { bold: true });
  shown.forEach((yr, i) => right(c, COLS[i], y, num(sum(lv[yr], n)), true));
  right(c, CX, y, pct(sum(lv[cur], n), sum(lv[prev], n)), true);
  right(c, NX, y, num(info.yearClose), true);
  y += LINE_H + 1;
  y += 6;

  // facts under the table
  const all = years.flatMap((yr) => lv[yr].map((v, m) => ({ yr, m, v })));
  const hi = all.reduce((a, b) => (b.v > a.v ? b : a)), lo = all.reduce((a, b) => (b.v < a.v ? b : a));
  const last = all[all.length - 1];
  const daysIn = new Date(Date.UTC(last.yr, last.m + 1, 0)).getUTCDate();
  const facts = [
    (() => { const full = years.filter((yr) => lv[yr].length === 12).pop(); const v = full ? sum(lv[full]) : 0; return ["Mot 2019", full ? `${full}: ${num(v)}, ${pct(v, YEARLY[2019])} mot 2019 (${num(YEARLY[2019])})` : "-"]; })(),
  ];
  for (const [k, v] of facts) { textN(c, 1, LX + 16, y, k, { bold: true }); textN(c, 1, LX + 150, y, v); y += LINE_H + 1; }
  // the house's own "nära" statistics
  y += 6; dotted(c, LX + 16, LX + LW - 16, y); y += 8;
  textN(c, 1, LX + 16, y, "NÄRA ÖVER HUSET", { bold: true }); y += LINE_H + 2;
  const hrows = [
    ["I år", info.yearTotal ? `${num(info.yearClose)} av ${num(info.yearTotal)} inom 50 km (${Math.round((info.yearClose / info.yearTotal) * 100)} %)` : "-"],
    ["Snitt per dag", info.days ? `${(info.yearClose / info.days).toFixed(1).replace(".", ",")} nära, senaste 7 dagar ${num(info.last7)}` : "-"],
    ["Bästa dagen", info.bestDay ? `${num(info.bestDay[1])} nära, ${Number(info.bestDay[0].slice(8))}/${Number(info.bestDay[0].slice(5, 7))}` : "-"],
  ];
  for (const [k, v] of hrows) { textN(c, 1, LX + 16, y, k, { bold: true }); textN(c, 1, LX + 150, y, v); y += LINE_H + 1; }
  // the years side by side as bars
  y += 6; dotted(c, LX + 16, LX + LW - 16, y); y += 8;
  textN(c, 1, LX + 16, y, "PER ÅR", { bold: true });
  fill(c, LX + 80, y + 3, 14, 10); for (let yy = y + 5; yy < y + 11; yy++) for (let xx = LX + 82; xx < LX + 92; xx++) if ((xx + yy) % 4) setPixel(c, xx, yy, 0);
  textN(c, 1, LX + 98, y, "Landvetter");
  fill(c, LX + 190, y + 3, 14, 10); textN(c, 1, LX + 208, y, "nära över huset");
  y += LINE_H + 2;
  const tot = [...Object.entries(YEARLY).filter(([yr]) => !lv[yr]).map(([yr, v]) => ({ yr: Number(yr), v, full: true })), ...years.map((yr) => ({ yr, v: sum(lv[yr]), full: lv[yr].length === 12 }))];
  const tmax = Math.max(...tot.map((t) => t.v));
  for (const t of tot) {
    if (y + 14 > H - 30) break;
    textN(c, 1, LX + 16, y, String(t.yr), { bold: true });
    const bw = Math.round((t.v / tmax) * 250);
    fill(c, LX + 64, y + 1, bw, 12);
    for (let yy = y + 3; yy < y + 11; yy++) for (let xx = LX + 66; xx < LX + 62 + bw; xx++) if ((xx + yy) % 4) setPixel(c, xx, yy, 0);
    const nc = info.closeByYear[t.yr];
    if (nc !== undefined) fill(c, LX + 64, y + 1, Math.max(4, Math.round((nc / tmax) * 250)), 12); // the house's "nära", black, same scale
    textN(c, 1, LX + 72 + bw, y, `${num(t.v)}${t.full ? "" : ` (jan-${MON[lv[t.yr].length - 1]})`}${info.closeByYear[t.yr] !== undefined ? `, nära ${num(info.closeByYear[t.yr])}` : ""}`);
    y += 15;
  }
  textN(c, 1, LX + 16, H - 6 - 22, "Källa: Transportstyrelsen, Trafikanalys");
  sparkle(c, LX + LW - 24, H - 22);

  // ---- right top: two trends - Landvetter and our house ----
  const RX = LX + LW + 8, RW = W - RX - 6, RH = 300;
  frame(c, RX, TOP, RW, RH);
  textN(c, 1, RX + 16, TOP + 12, "TRENDER", { bold: true });
  // a big arrow: up, down or flat
  const arrow = (x, y, dir) => {
    if (dir === 0) { fill(c, x, y + 14, 34, 6); for (let k = 0; k < 12; k++) fill(c, x + 30 + k, y + 5 + k, 2, 24 - 2 * k); return; }
    const up = dir > 0;
    for (let k = 0; k < 18; k++) fill(c, x + 17 - k, up ? y + k : y + 34 - k, 2 * k + 2, 1);
    fill(c, x + 11, up ? y + 18 : y, 14, 17);
  };
  const slope = (pts) => { // least squares: change per step
    const n2 = pts.length, mx = pts.reduce((s2, p) => s2 + p[0], 0) / n2, my = pts.reduce((s2, p) => s2 + p[1], 0) / n2;
    const sxx = pts.reduce((s2, p) => s2 + (p[0] - mx) ** 2, 0);
    return { k: sxx ? pts.reduce((s2, p) => s2 + (p[0] - mx) * (p[1] - my), 0) / sxx : 0, mx, my };
  };
  const AX = RX + RW - 128; // the arrow column

  // Landvetter: every month (2019-2023 as yearly average per month), 12-month average, a trend line
  const series = all.map((p) => p.v);
  const avg = series.map((_, i) => (i >= 11 ? series.slice(i - 11, i + 1).reduce((s2, v) => s2 + v, 0) / 12 : null));
  const early = Object.entries(YEARLY).filter(([yr]) => !lv[yr]).map(([yr, v]) => ({ yr: Number(yr), v: v / 12 }));
  const nAll = early.length * 12 + series.length;
  const gx = RX + 56, gy = TOP + 50, gw = AX - gx - 14, gh = 100;
  const allV = [...series, ...early.map((e) => e.v)];
  const vmin = Math.floor(Math.min(...allV) / 1000) * 1000, vmax = Math.ceil(Math.max(...allV) / 1000) * 1000;
  const X = (i) => Math.round(gx + ((i + early.length * 12) / (nAll - 1)) * gw), Y = (v) => Math.round(gy + gh - ((v - vmin) / (vmax - vmin)) * gh);
  textN(c, 1, RX + 100, TOP + 12, "Landvetter, landningar per månad", { bold: true });
  for (let v = vmin; v <= vmax; v += 1000) { for (let x = gx; x <= gx + gw; x += 6) setPixel(c, x, Y(v), 1); right(c, gx - 6, Y(v) - 8, num(v)); }
  fill(c, gx, gy, 2, gh + 2); fill(c, gx, gy + gh, gw + 2, 2);
  const yearStart = [...early.map((e, k) => ({ yr: e.yr, i: k * 12 - early.length * 12 })), ...years.map((yr) => ({ yr, i: all.findIndex((p) => p.yr === yr) }))];
  yearStart.forEach(({ yr, i }) => { fill(c, X(i), gy + gh, 2, 5); textN(c, 1, X(i) + 2, gy + gh + 4, `'${String(yr).slice(2)}`); });
  early.forEach((e, k) => { const i0 = k * 12 - early.length * 12; for (let x = X(i0); x < X(Math.min(i0 + 12, 0)); x += 5) fill(c, x, Y(e.v) - 1, 3, 3); });
  for (let i = 1; i < series.length; i++) line(c, X(i - 1), Y(series[i - 1]), X(i), Y(series[i]), 1);
  for (let i = 12; i < series.length; i++) line(c, X(i - 1), Y(avg[i - 1]), X(i), Y(avg[i]), 3);
  // trend: the last 12 months against the 12 before
  const last12 = series.slice(-12).reduce((s2, v) => s2 + v, 0), prev12 = series.slice(-24, -12).reduce((s2, v) => s2 + v, 0);
  const lvPct = prev12 ? (last12 - prev12) / prev12 : 0, lvDir = lvPct > 0.01 ? 1 : lvPct < -0.01 ? -1 : 0;
  // the trend line over the 12-month average of the last two years
  const tp = avg.map((v, i) => [i, v]).filter(([i, v]) => v !== null && i >= series.length - 24);
  if (tp.length >= 2) { const { k, mx, my } = slope(tp), i0 = tp[0][0], i1 = series.length - 1; for (let x = X(i0); x <= X(i1); x += 2) { const i = i0 + ((x - X(i0)) / (X(i1) - X(i0))) * (i1 - i0); fill(c, x, Y(my + k * (i - mx)), 2, 2); } }
  arrow(AX + 8, gy - 2, lvDir);
  textN(c, 1, AX + 56, gy + 8, lvDir > 0 ? "ÖKAR" : lvDir < 0 ? "MINSKAR" : "STILLA", { bold: true });
  textN(c, 2, AX + 4, gy + 40, pct(last12, prev12), { bold: true });
  textN(c, 1, AX + 4, gy + 74, "12 mån mot");
  textN(c, 1, AX + 4, gy + 90, "12 mån före");

  // our house: "nära över huset" per complete week, with a trend line
  const hy = gy + gh + 38, hh = 56;
  dotted(c, RX + 16, RX + RW - 16, hy - 12);
  textN(c, 1, RX + 16, hy - 4, "Nära över huset, per vecka", { bold: true });
  const full = weeks.filter((w) => !w.partial);
  const hx = gx, hw = gw;
  fill(c, hx, hy + 14, 2, hh + 2); fill(c, hx, hy + 14 + hh, hw + 2, 2);
  if (full.length >= 3) {
    const pts = full.slice(-16), m2 = Math.max(1, ...pts.map((w) => w.c));
    const HX = (k) => Math.round(hx + 8 + (k / Math.max(1, pts.length - 1)) * (hw - 16)), HY = (v) => Math.round(hy + 14 + hh - (v / m2) * (hh - 6));
    right(c, hx - 6, hy + 10, num(m2)); right(c, hx - 6, hy + hh, "0");
    pts.forEach((w, k) => { fill(c, HX(k) - 2, HY(w.c) - 2, 5, 5); if (k) line(c, HX(k - 1), HY(pts[k - 1].c), HX(k), HY(w.c), 1); });
    const { k, mx, my } = slope(pts.map((w, i) => [i, w.c]));
    for (let x = HX(0); x <= HX(pts.length - 1); x += 2) { const i = ((x - HX(0)) / Math.max(1, HX(pts.length - 1) - HX(0))) * (pts.length - 1); fill(c, x, HY(Math.max(0, my + k * (i - mx))), 3, 3); }
    const per = my ? k / my : 0, dir = per > 0.02 ? 1 : per < -0.02 ? -1 : 0;
    arrow(AX + 8, hy + 8, dir);
    textN(c, 1, AX + 56, hy + 18, dir > 0 ? "ÖKAR" : dir < 0 ? "MINSKAR" : "STILLA", { bold: true });
    textN(c, 1, AX + 4, hy + 50, `${per >= 0 ? "+" : "-"}${Math.abs(per * 100).toFixed(1).replace(".", ",")}%/vecka`, { bold: true });
    textN(c, 1, AX + 4, hy + 66, `${pts.length} veckor`);
  } else {
    const left = 3 - full.length;
    textN(c, 1, hx + 12, hy + 30, `Samlar data - trend om ${left} ${left === 1 ? "vecka" : "veckor"}.`);
    textN(c, 1, hx + 12, hy + 48, `Hittills ${num(info.yearClose)} nära i år.`);
    textN(c, 2, AX + 22, hy + 20, "?", { bold: true });
  }

  // ---- right bottom: the house's own count per week ----
  const SY = TOP + RH + 8;
  frame(c, RX, SY, RW, H - SY - 6);
  textN(c, 1, RX + 16, SY + 12, `HUSETS RÄKNING PER VECKA ${info.year}`, { bold: true });
  const bx = RX + 20, by = SY + 40, bw = RW - 40, bh = 120;
  if (!weeks.length) {
    textN(c, 1, RX + 16, by + 20, "Räkningen startar nu - första veckan kommer snart.");
  } else {
    const show = weeks.slice(-16), maxW = Math.max(...show.map((w) => w.n), 1);
    const slot = Math.min(56, Math.floor(bw / show.length)), barW = Math.max(8, slot - 10);
    show.forEach((w, i) => {
      const hgt = Math.max(2, Math.round((w.n / maxW) * (bh - 20)));
      const x = bx + i * slot, top = by + bh - hgt;
      fill(c, x, top, barW, hgt);
      if (barW > 8) for (let yy = top + 2; yy < by + bh - 2; yy++) for (let xx = x + 2; xx < x + barW - 2; xx++) if ((xx + yy) % 4) setPixel(c, xx, yy, 0);
      const ch = Math.round((w.c / maxW) * (bh - 20));
      if (ch > 0) fill(c, x, by + bh - ch, barW, ch);
      if (w.partial) for (let yy = top - 2; yy < top; yy++) for (let xx = x; xx < x + barW; xx += 3) setPixel(c, xx, yy, 1);
      const short = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1).replace(".", ",")}k` : String(v));
      const t = short(w.n), lw = textWidth(t);
      textN(c, 1, x + Math.round((barW - lw) / 2), top - 18, t);
      const l = `v${w.week}`;
      textN(c, 1, x + Math.round((barW - textWidth(l)) / 2), by + bh + 4, l, { bold: w.partial });
      const cl = String(w.c);
      textN(c, 1, x + Math.round((barW - textWidth(cl, true)) / 2), by + bh + 20, cl, { bold: true });
    });
    fill(c, bx - 4, by + bh, bw + 8, 2);
  }
  let sy = by + bh + 42;
  const rows = [
    ["Denna vecka", weeks.length ? `${num(weeks[weeks.length - 1].n)} plan, ${num(weeks[weeks.length - 1].c)} nära${weeks[weeks.length - 1].partial ? " (hittills)" : ""}` : "-"],
    ["Förra veckan", weeks.length > 1 ? `${num(weeks[weeks.length - 2].n)} plan, ${num(weeks[weeks.length - 2].c)} nära` : "-"],
    [`Totalt ${info.year}`, `${num(info.yearTotal)} plan, ${num(info.yearClose)} nära huset`],
  ];
  for (const [k, v] of rows) { if (sy + LINE_H > H - 30) break; textN(c, 1, RX + 16, sy, k, { bold: true }); textN(c, 1, RX + 150, sy, v); sy += LINE_H + 1; }
  textN(c, 1, RX + 16, H - 6 - 22, `Rutig = inom 50 km, svart/tal under = nära huset`);
  return toPng(c);
}

// ---------------------------------------------------------------------------

async function main() {
  const nowMs = process.env.FLYGH_NOW ? Date.parse(process.env.FLYGH_NOW) : Date.now();
  await loadFont();
  // the daily counts: the history so far plus today from flyg's state.json
  const hist = (await loadJson(null, `${BASE_URL}/history.json`, "FLYGH_HISTORY")) ?? { days: {} };
  // Transportstyrelsen's figures are looked up once a day
  let lv = hist.lv ?? LANDVETTER;
  if (!process.env.FLYGH_OFFLINE && hist.lvDate !== dayKey(nowMs)) { lv = await refreshLandvetter(); hist.lv = lv; hist.lvDate = dayKey(nowMs); }
  for (const [yr, months] of Object.entries(LANDVETTER)) if (!lv[yr] || lv[yr].length < months.length) lv[yr] = months;
  const st = await loadJson(path.join(ROOT, "public", "flyg", "state.json"), `${FLYG_URL}/state.json`, "FLYGH_STATE").catch(() => null);
  hist.close ??= {};
  if (st?.day?.date) {
    hist.days[st.day.date] = Math.max(hist.days[st.day.date] ?? 0, st.day.count ?? 0);
    hist.close[st.day.date] = Math.max(hist.close[st.day.date] ?? 0, st.day.close ?? 0);
  }
  const today = dayKey(nowMs), thisYear = Number(today.slice(0, 4));
  const tw = isoWeek(today);

  // weeks of this year (and, early in the year, the last weeks of last year)
  const byWeek = new Map();
  for (const [d, n] of Object.entries(hist.days)) {
    const w = isoWeek(d), key = `${w.year}-${String(w.week).padStart(2, "0")}`;
    const cur = byWeek.get(key) ?? { year: w.year, week: w.week, n: 0, c: 0, days: 0 };
    cur.n += n; cur.c += hist.close[d] ?? 0; cur.days++;
    byWeek.set(key, cur);
  }
  let weeks = [...byWeek.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, w]) => ({ ...w, partial: w.year === tw.year && w.week === tw.week }));
  const ofYear = weeks.filter((w) => w.year === tw.year);
  if (ofYear.length >= 6) weeks = ofYear; else weeks = weeks.slice(-8);
  const yearDays = Object.entries(hist.days).filter(([d]) => Number(d.slice(0, 4)) === thisYear);
  const yearTotal = yearDays.reduce((s, [, n]) => s + n, 0);
  const since = Object.keys(hist.days).sort()[0];
  const yearClose = yearDays.reduce((s2, [d]) => s2 + (hist.close[d] ?? 0), 0);
  const closeByMonth = {}, closeByYear = {};
  for (const [d, n] of Object.entries(hist.close ?? {})) { closeByMonth[d.slice(0, 7)] = (closeByMonth[d.slice(0, 7)] ?? 0) + n; closeByYear[d.slice(0, 4)] = (closeByYear[d.slice(0, 4)] ?? 0) + n; }
  const yearCloseDays = Object.entries(hist.close ?? {}).filter(([d]) => Number(d.slice(0, 4)) === thisYear);
  const bestDay = yearCloseDays.sort((a, b) => b[1] - a[1])[0] ?? null;
  const weekAgo = dayKey(nowMs - 7 * 86400e3);
  const last7 = Object.entries(hist.close ?? {}).filter(([d]) => d > weekAgo).reduce((s2, [, n]) => s2 + n, 0);
  const info = { closeByMonth, closeByYear, bestDay, last7, days: yearDays.length, year: thisYear, yearTotal, yearClose, perDay: yearDays.length ? yearTotal / yearDays.length : 0, since };

  const png = await render(lv, weeks, info, nowMs);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "flyghistorik.png"), png);
  await writeFile(path.join(PUBLIC_DIR, "history.json"), JSON.stringify(hist));
  const last = weeks[weeks.length - 1];
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify({
    plugin: "flyghistorik",
    week: last ? `v${last.week}: ${last.n} plan` : "",
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/flyghistorik.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  }));
  console.log(`flyghistorik: ${Object.keys(hist.days).length} days, ${weeks.length} weeks, Landvetter ${Object.keys(lv).join(",")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
