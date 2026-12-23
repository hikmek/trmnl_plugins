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
// The house before our own count started: an estimate from adsb.lol's
// history (every plane's position every 10 s). 102 half hours were sampled,
// one a week from 23 Dec 2024 to 19 Dec 2026, rotating through the day; each
// counted the planes within 5 km of the house under 3 000 m ("nära") and all
// within 50 km. Per day = mean per half hour x 48; +- is a 95 % interval.
const HOUSE_EST = {
  perDay: 23.5, perDayCi: 8.2, all50PerDay: 408, chunks: 102,
  halves: [["H1 -25", 19.2, 10.9], ["H2 -25", 27.7, 23.4], ["H1 -26", 18.0, 12.4], ["H2 -26", 26.9, 15.4]],
  years: { 2025: [24.5, 12.8], 2026: [22.5, 9.9] },
  hours3: [0, 0.15, 0.67, 2.77, 0.86, 1.5, 1.0, 0.83], // nära per hour, in 3-hour blocks from 00
};
// 1-21 December 2026, before our own count started: estimated from adsb.lol's
// history, 6 half hours a day (07-21 local, rotating), scaled with the
// two-year hour profile above and pulled halfway toward the month's mean (few
// samples per day). [nära, all within 50 km]. Drawn hatched: an estimate.
const BACKFILL = {
  "2026-12-01": [23, 347], "2026-12-02": [22, 360], "2026-12-03": [18, 533], "2026-12-04": [27, 387], "2026-12-05": [23, 353],
  "2026-12-06": [10, 400], "2026-12-07": [18, 440], "2026-12-08": [10, 420], "2026-12-09": [20, 333], "2026-12-10": [19, 393],
  "2026-12-11": [10, 500], "2026-12-12": [10, 320], "2026-12-13": [10, 473], "2026-12-14": [27, 460], "2026-12-15": [18, 300],
  "2026-12-16": [30, 407], "2026-12-17": [15, 560], "2026-12-18": [29, 507], "2026-12-19": [32, 473], "2026-12-20": [24, 460],
  "2026-12-21": [12, 373],
};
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

// The layout answers one question: is the air traffic growing or shrinking -
// at Landvetter and over our house? Seasons are taken out of the way (each
// year on its own Jan-Dec line; a rolling 12-month sum for the trend), every
// number is shown against a comparison, and charts carry their labels at the
// lines instead of in legends.
function render(lv, hist, nowMs) {
  const c = createCanvas(W, H);
  fill(c, 0, 0, W, H, 0);
  const years = Object.keys(lv).map(Number).sort();
  const all = years.flatMap((yr) => lv[yr].map((v, m) => ({ yr, m, v })));
  const series = all.map((p) => p.v);
  const roll = series.map((_, i) => (i >= 11 ? series.slice(i - 11, i + 1).reduce((a, v) => a + v, 0) : null));
  const r12 = roll[roll.length - 1], r12prev = roll[roll.length - 13] ?? null;
  const last = all[all.length - 1];
  const today = dayKey(nowMs);
  const days = Object.keys(hist.days).sort();
  const close = hist.close ?? {};
  const sumDays = (obj, from, to) => Object.entries(obj).filter(([d]) => d > from && d <= to).reduce((a, [, n]) => a + n, 0);
  const d7 = dayKey(nowMs - 7 * 86400e3), d14 = dayKey(nowMs - 14 * 86400e3);
  const near7 = sumDays(close, d7, today), near7prev = sumDays(close, d14, d7);
  const all7 = sumDays(hist.days, d7, today);
  const daysCounted = days.filter((d) => d > d7).length;

  // ---- title ----
  frame(c, 6, 6, W - 12, 56);
  const title = "FLYGHISTORIK";
  const tw = widthN(2, title, true), tx = Math.round((W - tw) / 2);
  textN(c, 2, tx, 18, title, { bold: true });
  bolt(c, tx - 40, 12, 3); bolt(c, tx + tw + 18, 12, 3);
  for (const [x, y] of [[40, 22], [120, 46], [W - 60, 24], [W - 140, 46]]) sparkle(c, x, y);

  // ---- four key numbers, each against a comparison ----
  const KY = 70, KH = 104, KW = Math.floor((W - 12 - 3 * 8) / 4);
  const tile = (i, label, value, sub, dir) => {
    const x = 6 + i * (KW + 8);
    frame(c, x, KY, KW, KH);
    textN(c, 1, x + 12, KY + 10, label, { bold: true });
    const n = widthN(3, value, true) <= KW - 60 ? 3 : 2;
    textN(c, n, x + 12, KY + 26, value, { bold: true });
    if (dir !== null && dir !== undefined) {
      const ax = x + KW - 38, ay = KY + 34;
      if (dir === 0) { fill(c, ax, ay + 12, 20, 4); for (let k = 0; k < 8; k++) fill(c, ax + 18 + k, ay + 6 + k, 2, 16 - 2 * k); }
      else for (let k = 0; k < 13; k++) fill(c, ax + 13 - k, dir > 0 ? ay + k : ay + 26 - k, 2 * k + 1, 1), k > 6 || fill(c, ax + 9, dir > 0 ? ay + 13 : ay, 9, 14);
    }
    sub.forEach((t, k) => textN(c, 1, x + 12, KY + 70 + k * 15, t));
  };
  const dirOf = (a, b, tol = 0.01) => (b ? (a > b * (1 + tol) ? 1 : a < b * (1 - tol) ? -1 : 0) : null);
  tile(0, "LANDVETTER, 12 MÅN", num(r12), [`${pct(r12, r12prev)} mot 12 mån innan`, `t.o.m. ${MON[last.m]} ${last.yr}`], dirOf(r12, r12prev));
  const rec = YEARLY[2019] ? r12 / YEARLY[2019] : null;
  tile(1, "MOT 2019 (FÖRE COVID)", rec ? `${Math.round(rec * 100)} %` : "-", [`av 2019 års nivå`, `${num(YEARLY[2019])} landningar 2019`], null);
  if (daysCounted >= 7 && near7prev) tile(2, "NÄRA HUSET, 7 DGR", num(near7), [`${pct(near7, near7prev)} mot veckan innan`, `${(near7 / 7).toFixed(1).replace(".", ",")} per dag`], dirOf(near7, near7prev, 0.05));
  else { const [a25, a26] = [HOUSE_EST.years[2025][0], HOUSE_EST.years[2026][0]]; tile(2, "NÄRA HUSET PER DAG", `~${Math.round(HOUSE_EST.perDay)}`, [`uppskattat 2025-26, +-${Math.round(HOUSE_EST.perDayCi)}`, `2026 mot 2025: ${pct(a26, a25)}, osäkert`], 0); }
  tile(3, "ANDEL NÄRA", `${Math.round((HOUSE_EST.perDay / HOUSE_EST.all50PerDay) * 100)} %`, [`av ~${num(HOUSE_EST.all50PerDay)} plan/dag inom 50 km`, "nära = <5 km, <3000 m"], null);

  // ---- left: each year on its own line, Jan-Dec ----
  const PY = KY + KH + 8, PH = 292, LW = 476;
  frame(c, 6, PY, LW, PH);
  textN(c, 1, 22, PY + 10, "LANDNINGAR PER MÅNAD - ÅR FÖR ÅR", { bold: true });
  const gx = 74, gy = PY + 40, gw = LW - 140, gh = PH - 80;
  const y2019 = YEARLY[2019] / 12;
  const vals = [...series, y2019];
  const vmin = Math.floor(Math.min(...vals) / 500) * 500 - 0, vmax = Math.ceil(Math.max(...vals) / 500) * 500;
  const X = (m) => Math.round(gx + (m / 11) * gw), Y = (v) => Math.round(gy + gh - ((v - vmin) / (vmax - vmin)) * gh);
  for (let v = vmin; v <= vmax; v += 500) { for (let x = gx; x <= gx + gw; x += 6) setPixel(c, x, Y(v), 1); right(c, gx - 8, Y(v) - 8, num(v)); }
  fill(c, gx, gy + gh, gw + 2, 2);
  MON.forEach((m, i) => { if (i % 2 === 0) textN(c, 1, X(i) - 10, gy + gh + 6, m); });
  // 2019 as a level: a dithered band (no months for 2019)
  for (let x = gx; x <= gx + gw; x++) if (x % 3 === 0) { setPixel(c, x, Y(y2019), 1); setPixel(c, x, Y(y2019) + 1, 1); }
  { const t2 = `2019: ${num(Math.round(y2019))}/mån`; fill(c, gx + 6, Y(y2019) - 18, textWidth(t2) + 4, LINE_H, 0); textN(c, 1, gx + 8, Y(y2019) - 18, t2); }
  const styles = { 0: { t: 3, dash: 0 }, 1: { t: 2, dash: 6 }, 2: { t: 1, dash: 3 } }; // newest year thickest
  const shownYears = years.slice(-3);
  const labelY = [];
  shownYears.slice().reverse().forEach((yr, k) => {
    const st = styles[k], ms = lv[yr];
    for (let m = 1; m < ms.length; m++) {
      const x0 = X(m - 1), y0 = Y(ms[m - 1]), x1 = X(m), y1 = Y(ms[m]), n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0)));
      for (let j = 0; j <= n; j++) { if (st.dash && Math.floor(j / st.dash) % 2) continue; fill(c, Math.round(x0 + ((x1 - x0) * j) / n), Math.round(y0 + ((y1 - y0) * j) / n), st.t, st.t); }
    }
    ms.forEach((v, m) => k === 0 && fill(c, X(m) - 2, Y(v) - 2, 5, 5));
    // the label right at the end of the line, pushed apart if they collide
    let ly = Y(ms[ms.length - 1]) - 8;
    while (labelY.some((q) => Math.abs(q - ly) < 15)) ly += 15;
    labelY.push(ly);
    textN(c, 1, X(ms.length - 1) + 8, ly, `${yr}${ms.length < 12 ? ` ${num(ms[ms.length - 1])}` : ""}`, { bold: k === 0 });
  });
  // the gap to last year, month by month, written under the chart
  const cur = shownYears[shownYears.length - 1], prev = shownYears[shownYears.length - 2];
  const nm = lv[cur].length, s1 = lv[cur].reduce((a, v) => a + v, 0), s0 = lv[prev].slice(0, nm).reduce((a, v) => a + v, 0);
  const upM = lv[cur].filter((v, m) => v > lv[prev][m]).length;
  textN(c, 1, 22, PY + PH - 22, `${cur} jan-${MON[nm - 1]}: ${pct(s1, s0)} mot ${prev}, högre ${upM} av ${nm} mån`, { bold: true });

  // ---- right: the trend without the seasons - rolling 12 months ----
  const RX = 6 + LW + 8, RW = W - RX - 6;
  frame(c, RX, PY, RW, PH);
  textN(c, 1, RX + 16, PY + 10, "LANDNINGAR PER ÅR (RULLANDE 12 MÅN)", { bold: true });
  const pts = [...Object.entries(YEARLY).filter(([yr]) => !lv[yr]).map(([yr, v]) => ({ t: Number(yr) + 11 / 12, v, year: true })),
    ...years.filter((yr) => lv[yr].length === 12).map((yr) => ({ t: yr + 11 / 12, v: lv[yr].reduce((a, v) => a + v, 0), year: true })),
    ...roll.map((v, i) => (v === null ? null : { t: all[i].yr + all[i].m / 12, v })).filter(Boolean)];
  pts.sort((a, b) => a.t - b.t);
  const tx0 = Math.floor(pts[0].t), tx1 = Math.ceil(pts[pts.length - 1].t);
  const rgx = RX + 62, rgy = PY + 40, rgw = RW - 96, rgh = PH - 80;
  const rmin = 0, rmax = Math.ceil(Math.max(...pts.map((p) => p.v)) / 10000) * 10000;
  const RXp = (t) => Math.round(rgx + ((t - tx0) / (tx1 - tx0)) * rgw), RYp = (v) => Math.round(rgy + rgh - ((v - rmin) / (rmax - rmin)) * rgh);
  for (let v = rmin; v <= rmax; v += 10000) { for (let x = rgx; x <= rgx + rgw; x += 6) setPixel(c, x, RYp(v), 1); right(c, rgx - 8, RYp(v) - 8, `${v / 1000}k`); }
  fill(c, rgx, rgy + rgh, rgw + 2, 2);
  for (let yr = tx0; yr <= tx1; yr++) { fill(c, RXp(yr), rgy + rgh, 2, 5); if (yr < tx1) textN(c, 1, RXp(yr + 0.5) - 8, rgy + rgh + 6, `'${String(yr).slice(2)}`); }
  // yearly totals as bars (2019-), the rolling sum as a thick line
  for (const p of pts.filter((q) => q.year)) {
    const x0 = RXp(p.t - 11 / 12) + 3, x1 = RXp(p.t + 1 / 12) - 3, yv = RYp(p.v);
    fill(c, x0, yv, x1 - x0, rgy + rgh - yv);
    for (let yy = yv + 2; yy < rgy + rgh - 1; yy++) for (let xx = x0 + 2; xx < x1 - 2; xx++) if ((xx + yy) % 4) setPixel(c, xx, yy, 0);
    const t2 = `${Math.round(p.v / 1000)}k`; textN(c, 1, Math.round((x0 + x1 - textWidth(t2)) / 2), yv - 17, t2);
  }
  const rl = pts.filter((q) => !q.year);
  for (let i = 1; i < rl.length; i++) line(c, RXp(rl[i - 1].t), RYp(rl[i - 1].v), RXp(rl[i].t), RYp(rl[i].v), 3);
  const lp = rl[rl.length - 1];
  fill(c, RXp(lp.t) - 3, RYp(lp.v) - 3, 7, 7);
  const lbl = `${num(lp.v)}`; { const lx = Math.min(RXp(lp.t) - textWidth(lbl, true), rgx + rgw - textWidth(lbl, true)), ly = RYp(lp.v) - 40; fill(c, lx - 3, ly - 2, textWidth(lbl, true) + 6, LINE_H + 2, 0); textN(c, 1, lx, ly, lbl, { bold: true }); fill(c, RXp(lp.t), ly + LINE_H, 1, RYp(lp.v) - ly - LINE_H - 3); }
  textN(c, 1, RX + 16, PY + PH - 22, "Staplar: helår. Linje: senaste 12 mån.");

  // ---- bottom: our house - the estimate by half year, our own days, the hours ----
  const BY = PY + PH + 8, BH = H - BY - 6;
  frame(c, 6, BY, W - 12, BH);
  // (1) half years with 95 % intervals
  textN(c, 1, 22, BY + 10, "NÄRA ÖVER HUSET PER DAG", { bold: true });
  textN(c, 1, 22, BY + 26, "uppskattning per halvår, +-95 %");
  const hx0 = 62, hw0 = 300, hb = BY + BH - 30, hh0 = BH - 82, hmax0 = 60;
  const HY = (v) => Math.round(hb - (Math.min(v, hmax0) / hmax0) * hh0);
  for (let v = 0; v <= hmax0; v += 20) { for (let x = hx0; x <= hx0 + hw0; x += 6) setPixel(c, x, HY(v), 1); right(c, hx0 - 6, HY(v) - 8, String(v)); }
  HOUSE_EST.halves.forEach(([lab, v, ci], k) => {
    const x = hx0 + 16 + k * 72, w2 = 40;
    fill(c, x, HY(v), w2, hb - HY(v));
    for (let yy = HY(v) + 2; yy < hb; yy++) for (let xx = x + 2; xx < x + w2 - 2; xx++) if ((xx + yy) % 4) setPixel(c, xx, yy, 0);
    const lo = Math.max(0, v - ci), hi = v + ci, cx2 = x + w2 / 2;
    fill(c, cx2 - 1, HY(hi), 3, HY(lo) - HY(hi)); fill(c, cx2 - 8, HY(hi), 17, 2); fill(c, cx2 - 8, HY(lo), 17, 2);
    const t = String(Math.round(v)); fill(c, x + w2 + 2, HY(v) - 8, textWidth(t, true) + 2, LINE_H, 0); textN(c, 1, x + w2 + 3, HY(v) - 8, t, { bold: true });
    textN(c, 1, x - 2, hb + 4, lab);
  });
  fill(c, hx0, hb, hw0, 2);
  // (2) our own count, the last 28 days
  const ox = 400, ow = 300;
  textN(c, 1, ox, BY + 10, "SENASTE 28 DAGARNA", { bold: true });
  const N = 28, dayList = Array.from({ length: N }, (_, k) => dayKey(nowMs - (N - 1 - k) * 86400e3)), dv = dayList.map((d) => close[d]);
  const ob = hb, oh = BH - 82, slot = ow / N, OY = (v) => Math.round(ob - (Math.min(v, hmax0) / hmax0) * oh);
  for (let v = 0; v <= hmax0; v += 20) for (let x = ox; x <= ox + ow; x += 6) setPixel(c, x, OY(v), 1);
  for (let x = ox; x <= ox + ow; x += 3) { setPixel(c, x, OY(HOUSE_EST.perDay), 1); setPixel(c, x, OY(HOUSE_EST.perDay) + 1, 1); }
  textN(c, 1, ox + 4, OY(HOUSE_EST.perDay) - 17, `snitt ~${Math.round(HOUSE_EST.perDay)}`);
  dv.forEach((v, k) => {
    if (v === undefined) return;
    const x = Math.round(ox + k * slot + 1), w2 = Math.max(2, Math.round(slot - 2));
    fill(c, x, OY(v), w2, ob - OY(v));
    if (hist.est?.[dayList[k]] && w2 > 4) for (let yy = OY(v) + 1; yy < ob - 1; yy++) for (let xx = x + 1; xx < x + w2 - 1; xx++) if ((xx + yy) % 3) setPixel(c, xx, yy, 0);
  });
  fill(c, ox, ob, ow, 2);
  textN(c, 1, ox, ob + 4, `${Number(dayList[0].slice(8))}/${Number(dayList[0].slice(5, 7))}`); textN(c, 1, ox + ow - 40, ob + 4, "i dag");
  textN(c, 1, ox, BY + 26, Object.keys(hist.est ?? {}).length ? "rutig = uppskattad, svart = räknad" : `${days.length} dag${days.length === 1 ? "" : "ar"}, räknat var 15:e min`);
  // (3) when during the day: the estimate in 3-hour blocks, our own hours as dots
  const qx = 740, qw = W - 22 - qx;
  textN(c, 1, qx, BY + 10, "NÄR PÅ DYGNET?", { bold: true });
  const est = HOUSE_EST.hours3, qmax = Math.max(...est), qslot = qw / 8, QY = (v) => Math.round(hb - (v / qmax) * (BH - 82));
  est.forEach((v, k) => { const x = Math.round(qx + k * qslot + 2), w2 = Math.round(qslot - 4); fill(c, x, QY(v), w2, hb - QY(v)); });
  fill(c, qx, hb, qw, 2);
  ["00", "06", "12", "18"].forEach((t, k) => textN(c, 1, Math.round(qx + k * 2 * qslot), hb + 4, t));
  const peak = est.indexOf(qmax);
  textN(c, 1, qx, BY + 26, `oftast kl ${String(peak * 3).padStart(2, "0")}-${String(peak * 3 + 3).padStart(2, "0")}`);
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
  hist.est ??= {};
  for (const [d, [near, all]] of Object.entries(BACKFILL)) if (hist.close[d] === undefined) { hist.close[d] = near; hist.days[d] = all; hist.est[d] = 1; }
  if (st?.day?.date) {
    hist.days[st.day.date] = Math.max(hist.days[st.day.date] ?? 0, st.day.count ?? 0);
    hist.close[st.day.date] = Math.max(hist.close[st.day.date] ?? 0, st.day.close ?? 0);
    // the hour of the day of each plane that came close over the house
    hist.hours ??= {};
    const hrs = new Array(24).fill(0);
    for (const e of Object.values(st.day.log ?? {})) if (e.c && e.at <= nowMs) hrs[Number(new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", hourCycle: "h23" }).format(e.at))]++;
    hist.hours[st.day.date] = hrs;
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

  const png = await render(lv, hist, nowMs);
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
