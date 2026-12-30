// nobelig: "Nobel & Ig Nobel" - the prizes laid out like a scientific journal.
// A spin-off of nobel and ignobel (which stay as they are).
//
// Monday-Saturday one subject a day (physics, chemistry, medicine,
// literature, peace, economics):
//   ARTIKEL 1  the Nobel Prize of the week's year in that subject - the
//              committee's motivation as the title, the laureates as the
//              author line with their institutions, a data table (age at the
//              prize, share, prize sum then and in today's money)
//   ARTIKEL 2  an Ig Nobel Prize in the same subject (from the Ig Nobel year
//              of the week when it has one) - first laugh, then think
// Sunday: the whole year - six abstracts and the Ig Nobel year.
//
// Data: the week's Nobel year from the nobel plugin (public/nobel/prizes.json,
// so this must run after nobel) and the Ig Nobel Prizes from
// ../ignobel/data.mjs. No network calls of its own.
//
// Output (GitHub Pages):
//   public/nobelig/data.json   <- TRMNL polls this (Polling URL)
//   public/nobelig/nobelig.png

import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { drawMotif, motifFor, G as MG } from "../nobel/motifs.mjs";
import { IG } from "../ignobel/data.mjs";
import { MOTIV_SV } from "./motiv-sv.mjs";
import { uniquePortrait, building, sexOf, hash, rng, PW, PH } from "./portrait.mjs";
import { domainFor } from "./domains.mjs";
import { IG_BORN, IG_LAND } from "./igages.mjs";
import { loadFont, createCanvas, drawText, setPixel, textWidth as tw0, wrap as wrap0, toPng, LINE_H, hasGlyph } from "../weather-gb/pixeltext.mjs";
// letters the pixel font lacks (è, ő, ...) fall back to the plain letter
const safe = (t) => [...String(t)].map((ch) => (hasGlyph(ch) ? ch : ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "") || "?")).join("");
const textWidth = (t, b) => tw0(safe(t), b);
const wrap = (t, w, n) => wrap0(safe(t), w, n);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..", "..");
const PUBLIC_DIR = path.join(ROOT, "public", "nobelig");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/nobelig";
const NOBEL_URL = "https://hikmek.github.io/trmnl_plugins/nobel";
const API = "https://api.nobelprize.org/2.1/nobelPrizes";
const UA = "trmnl-plugins-hikmek/1.0 (+https://github.com/hikmek/trmnl_plugins)";
const TIMEZONE = "Europe/Stockholm";
const START = "2026-12-21"; // the same weeks as the nobel and ignobel plugins
const W = 980;
const H = 680;

const CATS = [
  { key: "Physics", code: "phy", name: "FYSIK", sv: "fysik", ig: "Fysik" },
  { key: "Chemistry", code: "che", name: "KEMI", sv: "kemi", ig: "Kemi" },
  { key: "Physiology or Medicine", code: "med", name: "MEDICIN", sv: "fysiologi eller medicin", ig: "Medicin" },
  { key: "Literature", code: "lit", name: "LITTERATUR", sv: "litteratur", ig: "Litteratur" },
  { key: "Peace", code: "pea", name: "FRED", sv: "fred", ig: "Fred" },
  { key: "Economic Sciences", code: "eco", name: "EKONOMI", sv: "ekonomi", ig: "Ekonomi" },
];

const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(ms);
const weekIndex = (ms) => Math.floor(Math.round((Date.parse(`${dayKey(ms)}T12:00:00Z`) - Date.parse(`${START}T12:00:00Z`)) / 86400000) / 7);
function viewOf(ms) {
  if (process.env.NOBELIG_DAY) return Number(process.env.NOBELIG_DAY);
  const wd = new Date(`${dayKey(ms)}T12:00:00Z`).getUTCDay();
  return wd === 0 ? 6 : wd - 1;
}
function isoWeek(ms) {
  const d = new Date(`${dayKey(ms)}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  jan4.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + 3); // the Thursday of week 1
  return 1 + Math.round((d - jan4) / (7 * 86400000));
}
function igYearOf(ms) {
  if (process.env.NOBELIG_IGYEAR) return Number(process.env.NOBELIG_IGYEAR);
  const [y, m] = dayKey(ms).split("-").map(Number);
  const last = m >= 10 ? y : y - 1;
  const years = Object.keys(IG).map(Number).filter((x) => x <= last).sort((a, b) => a - b);
  const k = weekIndex(ms);
  return years[((k % years.length) + years.length) % years.length];
}
// an Ig Nobel Prize in the subject: from the week's Ig year if it has one,
// otherwise the next year that does
function igFor(cat, igYear) {
  const years = Object.keys(IG).map(Number).sort((a, b) => a - b);
  const start = Math.max(0, years.indexOf(igYear));
  for (let k = 0; k < years.length; k++) {
    const y = years[(start + k) % years.length];
    const hit = IG[y].prizes.find(([c]) => c.toLowerCase().startsWith(cat.ig.toLowerCase()));
    if (hit) return { year: y, cat: hit[0], who: hit[1], what: hit[2] };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Data

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}
async function loadJson(local, url, envName) {
  if (process.env[envName]) return JSON.parse(await readFile(process.env[envName], "utf8"));
  if (local) { try { return JSON.parse(await readFile(local, "utf8")); } catch {} }
  try { const res = await fetch(url, { signal: AbortSignal.timeout(15000) }); return res.ok ? await res.json() : null; } catch { return null; }
}
// ---------------------------------------------------------------------------
// Drawing

function fill(c, x, y, w, h, v = 1) {
  x = Math.round(x); y = Math.round(y);
  for (let yy = Math.max(0, y); yy < Math.min(H, y + Math.round(h)); yy++) for (let xx = Math.max(0, x); xx < Math.min(W, x + Math.round(w)); xx++) setPixel(c, xx, yy, v);
}
function textN(c, n, x, y, text, { bold = false, v = 1 } = {}) {
  text = safe(text); x = Math.round(x); y = Math.round(y);
  const w = textWidth(text, bold);
  if (n === 1) { drawText(c, x, y, text, { bold, v }); return w; }
  const tmp = createCanvas(w, LINE_H);
  drawText(tmp, 0, 0, text, { bold });
  if (Number.isInteger(n)) { for (let yy = 0; yy < LINE_H; yy++) for (let xx = 0; xx < w; xx++) if (tmp.px[yy * w + xx]) fill(c, x + xx * n, y + yy * n, n, n, v); }
  else for (let ty = 0; ty < Math.round(LINE_H * n); ty++) for (let tx = 0; tx < Math.round(w * n); tx++) if (tmp.px[Math.floor(ty / n) * w + Math.floor(tx / n)]) setPixel(c, x + tx, y + ty, v);
  return Math.round(w * n);
}
const widthN = (n, t, bold = false) => textWidth(t, bold) * n;
const right = (c, xr, y, t, bold = false) => textN(c, 1, xr - textWidth(t, bold), y, t, { bold });
const hrule = (c, x0, x1, y, t = 1) => fill(c, x0, y, x1 - x0, t);
const dotted = (c, x0, x1, y) => { for (let x = x0; x < x1; x += 3) setPixel(c, x, y, 1); };
const vrule = (c, x, y0, y1) => fill(c, x, y0, 1, y1 - y0);
const fmtNum = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const kr = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} milj. kr` : `${fmtNum(n)} kr`);
const yearOfDate = (d) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);
const clip = (t, w, bold = false) => { if (textWidth(t, bold) <= w) return t; let s = t; while (s.length > 2 && textWidth(s + "...", bold) > w) s = s.slice(0, -1); return s.replace(/\s+\S*$/, "") + "..."; };
// everything in Swedish: our translation when the API only has English, and
// university names turned Swedish
const isEnglish = (t) => /^(for|in recognition|the|as a|through)\b/i.test(String(t ?? "").trim());
const motivSv = (year, l) => (isEnglish(l.motivation) ? MOTIV_SV[`${year}|${l.id}`] ?? l.motivation : l.motivation);
const CITY_SV = { Munich: "München", Vienna: "Wien", Copenhagen: "Köpenhamn", Rome: "Rom", Prague: "Prag", Warsaw: "Warszawa", Brussels: "Bryssel", Lisbon: "Lissabon", Athens: "Aten", Moscow: "Moskva", Cologne: "Köln", Leiden: "Leiden", Geneva: "Genève", Gothenburg: "Göteborg", Uppsala: "Uppsala" };
const instSv = (t) => String(t ?? "").replace(/\b(Munich|Vienna|Copenhagen|Rome|Prague|Warsaw|Brussels|Lisbon|Athens|Moscow|Cologne|Geneva|Gothenburg)\b/g, (m) => CITY_SV[m]).replace(/\bUniversity of ([^,]+)/g, "$1s universitet").replace(/([A-ZÅÄÖ][\wåäöéü-]+) University\b/g, "$1s universitet").replace(/\bInstitute of Technology\b/g, "tekniska högskola").replace(/\bInstitute\b/g, "institut").replace(/\bss universitet/g, "s universitet");
const unquote = (m) => String(m ?? "").replace(/^["“”]+|["“”]+$/g, "");

// a motif as a figure: black ink on white, in a thin frame
function figure(c, x, y, s, name) {
  const px = drawMotif(name), w = MG * s;
  hrule(c, x - 4, x + w + 4, y - 4); hrule(c, x - 4, x + w + 4, y + w + 3); vrule(c, x - 4, y - 4, y + w + 4); vrule(c, x + w + 3, y - 4, y + w + 4);
  for (let yy = 0; yy < MG; yy++) for (let xx = 0; xx < MG; xx++) if (px[yy * MG + xx]) fill(c, x + xx * s, y + yy * s, s, s);
}
function smallMotif(c, x, y, name) {
  const px = drawMotif(name), h = MG / 2;
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < h; xx++) {
    let n = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) n += px[(yy * 2 + b) * MG + xx * 2 + a] ? 1 : 0;
    if (n >= 2) setPixel(c, x + xx, y + yy, 1);
  }
}
const igMotif = (cat, text) => {
  const t = `${cat} ${text}`.toLowerCase();
  if (/^fred/.test(cat.toLowerCase())) return "dove";
  if (/litteratur/.test(t)) return "book";
  if (/ekonomi/.test(cat.toLowerCase())) return /bank|sedlar|valuta|pengar|mut/.test(t) ? "bank" : "chart";
  const m = motifFor("Ig", t);
  if (m !== "atom" || /fysik|atom/.test(t)) return m;
  if (/kemi/.test(t)) return "molecule";
  if (/medicin|hälsa|vård|anatomi|fysiologi/.test(t)) return "microscope";
  return "masks";
};

// ---------------------------------------------------------------------------
// Layout (UX): one clear focus per screen, read from across the room.
//  - Nobel is the main card (left, solid frame); Ig Nobel is the side card
//    (right, dashed frame, its own label) - never mistaken for each other.
//  - Three text sizes only: display (x4/x3), reading (x2), small (x1).
//  - The week strip at the bottom shows where we are: six subjects + Sunday.
//  - 24 px outer margin, 16 px inside cards, rows on an 8 px grid.


// small pixel icons (our own), drawn at scale s; v = ink colour
const ICONS = {
  Physics: ["......#......", ".....#.#.....", ".##..#.#..##.", "#..##...##..#", "#...#####...#", ".#.#..#..#.#.", "..#..###..#..", ".#.#..#..#.#.", "#...#####...#", "#..##...##..#", ".##..#.#..##.", ".....#.#.....", "......#......"],
  Chemistry: ["...#####...", "....#.#....", "....#.#....", "....#.#....", "...#...#...", "..#.....#..", ".#..#.#..#.", "#.........#", "#.#.#.#.#.#", "#.#.#.#.#.#", "###########"],
  "Physiology or Medicine": [".###...###.", "#####.#####", "###########", "###########", ".#########.", "..#######..", "...#####...", "....###....", ".....#....."],
  Literature: ["###.....###", "#..##.##..#", "#.#..#..#.#", "#..#.#.#..#", "#.#..#..#.#", "#..#.#.#..#", "#.#..#..#.#", "#####.#####", ".....#....."],
  Peace: ["..........##.", ".........####", "..##....###..", ".####..###...", "######.##....", ".###########.", "..##########.", "....#######..", "......###....", ".....#..#...."],
  "Economic Sciences": ["#..........", "#.......##.", "#.......##.", "#....##.##.", "#....##.##.", "#.##.##.##.", "#.##.##.##.", "###########"],
  year: [".#.....#.", "#########", "#.......#", "#########", "#.#.#.#.#", "#.......#", "#.#.#.#.#", "#########"],
  age: ["#######", ".#...#.", "..#.#..", "...#...", "..#.#..", ".#.#.#.", "#######"],
  share: ["..###..", ".#..##.", "#...###", "#...###", "#.....#", ".#...#.", "..###.."],
  money: ["..###..", ".#...#.", "#..#..#", "#.###.#", "#..#..#", ".#...#.", "..###.."],
  medal: ["#...#", ".#.#.", "..#..", ".###.", "#####", "#.#.#", "#####", ".###."],
  smile: ["..#####..", ".#.....#.", "#..#.#..#", "#.......#", "#.#####.#", "#..###..#", ".#.....#.", "..#####.."],
  person: [".###.", ".###.", "..#..", "#####", "..#..", ".#.#.", "#...#"],
  place: [".###.", "#...#", "#.#.#", "#...#", ".#.#.", "..#.."],
};
function icon(c, name, x, y, s = 2, v = 1) {
  const rows = ICONS[name] ?? [];
  rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === "#") fill(c, x + i * s, y + j * s, s, s, v); }));
  return (rows[0]?.length ?? 0) * s;
}
const iconH = (name, s = 2) => (ICONS[name]?.length ?? 0) * s;

const M = 24, TOPBAR = 44, STRIP = 46;
const DAYS = ["MÅN", "TIS", "ONS", "TOR", "FRE", "LÖR", "SÖN"];

function card(c, x, y, w, h, dashed = false) {
  for (let k = 0; k < 2; k++) {
    for (let xx = x; xx < x + w; xx++) if (!dashed || Math.floor((xx - x) / 6) % 2 === 0) { setPixel(c, xx, y + k, 1); setPixel(c, xx, y + h - 1 - k, 1); }
    for (let yy = y; yy < y + h; yy++) if (!dashed || Math.floor((yy - y) / 6) % 2 === 0) { setPixel(c, x + k, yy, 1); setPixel(c, x + w - 1 - k, yy, 1); }
  }
}
function label(c, x, y, text, ic = null) { // an inverted tab sitting on a card's top edge
  const iw = ic ? (ICONS[ic][0].length * 2) + 6 : 0;
  const w = textWidth(text, true) + 16 + iw;
  fill(c, x, y - 12, w, LINE_H + 10);
  if (ic) icon(c, ic, x + 8, y - 12 + Math.round((LINE_H + 10 - iconH(ic)) / 2), 2, 0);
  textN(c, 1, x + 8 + iw, y - 7, text, { bold: true, v: 0 });
  return w;
}
function topbar(c, rightText) {
  textN(c, 1, M, 14, "NOBEL & IG NOBEL", { bold: true });
  right(c, W - M, 14, rightText);
  hrule(c, M, W - M, 36, 2);
}
function weekStrip(c, active) {
  const y = H - STRIP + 8, w = Math.floor((W - 2 * M - 6 * 6) / 7);
  const names = [...CATS.map((k) => k.name), "ÅRET"], keys = [...CATS.map((k) => k.key), "year"];
  names.forEach((n, i) => {
    const x = M + i * (w + 6), on = i === active, v = on ? 0 : 1;
    if (on) fill(c, x, y, w, 30); else card(c, x, y, w, 30);
    const s2 = ICONS[keys[i]].length > 10 ? 1 : 2, iw = ICONS[keys[i]][0].length * s2;
    const t = `${DAYS[i]} ${n}`, tt = textWidth(t, on) + iw + 6 <= w - 8 ? t : n;
    const total = iw + 6 + textWidth(tt, on), x0 = x + Math.round((w - total) / 2);
    icon(c, keys[i], x0, y + Math.round((30 - iconH(keys[i], s2)) / 2), s2, v);
    textN(c, 1, x0 + iw + 6, y + 7, tt, { bold: on, v });
  });
}
// a row of facts, each with its icon: [[icon, text], ...]
function factRow(c, x, y, w, items) {
  let cx = x, cy = y;
  for (const [ic, t] of items) {
    const iw = ICONS[ic][0].length * 2, tw2 = textWidth(t);
    if (cx > x && cx + iw + 6 + tw2 > x + w) { cx = x; cy += LINE_H + 6; }
    icon(c, ic, cx, cy + 1, 2);
    textN(c, 1, cx + iw + 6, cy, t);
    cx += iw + 6 + tw2 + 18;
  }
  return cy + LINE_H - y;
}
// text in the largest of the given sizes that fits the box
function fitText(c, x, y, w, h, text, sizes = [3, 2, 1], bold = false) {
  for (const n of sizes) {
    const lh = n === 1 ? LINE_H : Math.round(16 * n) - 2;
    const lines = wrap(text, Math.floor((bold ? w * 0.86 : w) / n), 99);
    const fitsW = lines.every((t) => textWidth(t, bold) * n <= w);
    const last = n === sizes[sizes.length - 1];
    if ((fitsW && lines.length * lh <= h) || last) {
      const max = Math.max(1, Math.floor(h / lh));
      lines.slice(0, max).forEach((t, i) => textN(c, n, x, y + i * lh, i === max - 1 && lines.length > max ? clip(t + " ...", Math.floor(w / n), bold) : t, { bold }));
      fitText.last = n;
      return Math.min(lines.length, max) * lh;
    }
  }
  return 0;
}

// ---- Monday-Saturday: one subject, two prizes with the same structure ----
//   Fig. (an interpretation of the prize as a picture) + the people (fictional
//   portraits, not likenesses) / the motivation / the narrow field behind it
const grid = (c, x, y, g, s = 2) => { for (let yy = 0; yy < PH; yy++) for (let xx = 0; xx < PW; xx++) if (g[yy * PW + xx]) fill(c, x + xx * s, y + yy * s, s, s); };
const PATTERN = { Physics: "rings", Chemistry: "hex", "Physiology or Medicine": "cells", Literature: "lines", Peace: "rays", "Economic Sciences": "grid" };

// the prize as a picture: its motif, large, on a background that belongs to the subject
function scene(c, x, y, w, h, motif, pattern, seed) {
  const s = Math.max(1, Math.min(2, Math.floor(Math.min(w - 8, h - 8) / MG)));
  const mw = MG * s, mx = Math.round((w - mw) / 2), my = Math.round((h - mw) / 2);
  const px = drawMotif(motif), mask = new Uint8Array(w * h), halo = new Uint8Array(w * h);
  for (let yy = 0; yy < MG; yy++) for (let xx = 0; xx < MG; xx++) if (px[yy * MG + xx]) for (let b = 0; b < s; b++) for (let a = 0; a < s; a++) mask[(my + yy * s + b) * w + mx + xx * s + a] = 1;
  const R = 5;
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (mask[yy * w + xx]) for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const X = xx + a, Y = yy + b; if (X >= 0 && Y >= 0 && X < w && Y < h) halo[Y * w + X] = 1; }
  const r = rng(hash(seed));
  const circles = Array.from({ length: 18 }, () => [r() * w, r() * h, 4 + r() * 9]);
  const bits = Array.from({ length: 46 }, () => [Math.floor(r() * w), Math.floor(r() * h), Math.floor(r() * 3)]);
  const cx = w / 2, cy = h / 2;
  for (let yy = 4; yy < h - 4; yy++) for (let xx = 4; xx < w - 4; xx++) {
    if (halo[yy * w + xx]) continue;
    let on = false;
    if (pattern === "rings") on = Math.round(Math.hypot(xx - cx, yy - cy)) % 12 === 0 && (xx + yy) % 2 === 0;
    else if (pattern === "hex") { const off = (Math.floor(yy / 10) % 2) * 6; on = yy % 10 < 2 && (xx + off) % 12 < 2; }
    else if (pattern === "cells") on = circles.some(([a, b, rr]) => Math.abs(Math.hypot(xx - a, yy - b) - rr) < 0.6);
    else if (pattern === "lines") on = (yy % 10 === 0 && xx % 2 === 0) || xx === 16;
    else if (pattern === "rays") on = Math.floor((Math.atan2(h + 40 - yy, xx - cx) * 20) / Math.PI) % 2 === 0 && (xx + yy) % 3 === 0;
    else if (pattern === "grid") on = (xx % 12 === 0 || yy % 12 === 0) && (xx + yy) % 2 === 0;
    else on = bits.some(([a, b, k]) => (k === 0 ? xx - a >= 0 && xx - a < 3 && yy - b >= 0 && yy - b < 3 : k === 1 ? (xx === a && Math.abs(yy - b) <= 2) || (yy === b && Math.abs(xx - a) <= 2) : xx - a === yy - b && xx - a >= 0 && xx - a < 5));
    if (on) setPixel(c, x + xx, y + yy, 1);
  }
  for (let i = 0; i < w * h; i++) if (mask[i]) setPixel(c, x + (i % w), y + Math.floor(i / w), 1);
  card(c, x, y, w, h);
}
function figCap(c, x, yb, w, t) { // an inverted caption in the picture's lower left corner
  let s = t; while (s.length > 4 && textWidth(s) > w - 16) s = s.slice(0, -1);
  if (s !== t) s = s.slice(0, -1) + ".";
  fill(c, x, yb - LINE_H - 4, textWidth(s) + 12, LINE_H + 4);
  textN(c, 1, x + 6, yb - LINE_H - 2, s, { v: 0 });
}
function sec(c, x, y, w, t) { textN(c, 1, x, y, t, { bold: true }); hrule(c, x + textWidth(t, true) + 8, x + w, y + 8); return y + LINE_H + 8; }
function lines(c, x, y, w, t, max, bold = false) {
  const ls = wrap(t, bold ? Math.floor(w * 0.88) : w, 99), out = ls.slice(0, max);
  out.forEach((s, i) => textN(c, 1, x, y + i * LINE_H, i === max - 1 && ls.length > max ? clip(s + " ...", w, bold) : s, { bold }));
  return out.length * LINE_H;
}
// the field of knowledge: its name big, what it is, and where it is today
function domainH(d, w, n = 1) {
  const tsz = textWidth(d.title, true) * 2 <= w ? 2 : 1, lh = n === 1 ? LINE_H : Math.round(16 * n) - 2;
  return { tsz, h: LINE_H + 8 + (tsz === 2 ? 30 : 20) + wrap(d.what, Math.floor(w / n), 99).length * lh + 6 + wrap(`I dag: ${d.today}`, w, 99).length * LINE_H };
}
function domainBlock(c, x, y, w, head, d, n = 1) {
  let yy = sec(c, x, y, w, head);
  const { tsz } = domainH(d, w, n), lh = n === 1 ? LINE_H : Math.round(16 * n) - 2;
  textN(c, tsz, x, yy, d.title, { bold: true }); yy += tsz === 2 ? 30 : 20;
  wrap(d.what, Math.floor(w / n), 99).forEach((t) => { textN(c, n, x, yy, t); yy += lh; });
  yy += 6;
  textN(c, 1, x, yy, "I dag:", { bold: true });
  const t = wrap(`I dag: ${d.today}`, w, 99);
  t.forEach((s, i) => textN(c, 1, i === 0 ? x + textWidth("I dag: ", true) : x, yy + i * LINE_H, i === 0 ? s.replace(/^I dag: /, "") : s));
}
// the text and the field share the space below the picture: the text as big
// as fits, the field right after it, its own text bigger when there is room
function textAndDomain(c, x, y, w, bottom, head, text, sizes, dhead, d) {
  const ty = sec(c, x, y, w, head), avail = bottom - ty;
  const lh = (n) => (n === 1 ? LINE_H : Math.round(16 * n) - 2);
  const textH = (n) => wrap(text, Math.floor(w / n), 99).length * lh(n);
  const fitsW = (n) => wrap(text, Math.floor(w / n), 99).every((t) => textWidth(t) * n <= w);
  // the pair of sizes (text, field) that fills the space best, bigger text first
  let best = null;
  const steps = (hi) => [3, 2.5, 2, 1.75, 1.5, 1.25, 1].filter((v) => v <= hi);
  for (const ts of text ? steps(Math.max(...sizes)) : [1]) for (const dn of [2, 1.5, 1.25, 1]) {
    if (text && !fitsW(ts)) continue;
    const need = (text ? textH(ts) : 0) + 8 + domainH(d, w, dn).h;
    if (need > avail) continue;
    const score = need + ts * 4 + dn * 2;
    if (!best || score > best.score) best = { ts, dn, score, need };
  }
  if (!best) { // nothing fits whole: the smallest text, cut, and the field below
    const dh = domainH(d, w, 1).h, used = text ? fitText(c, x, ty, w, avail - dh - 14, text, [sizes[sizes.length - 1]]) : 0;
    domainBlock(c, x, Math.max(ty + used + 14, bottom - dh), w, dhead, d, 1);
    return;
  }
  let used = 0;
  if (text) used = fitText(c, x, ty, w, textH(best.ts), text, [best.ts]);
  // spread what is left: half above the field, so it sits close to the text
  const gap = avail - best.need;
  domainBlock(c, x, ty + used + 8 + Math.floor(gap / 2), w, dhead, d, best.dn);
}

// the pictures never repeat the subject's own icon in the heading, nor each other
const HEAD_MOTIF = { Physics: "atom", Chemistry: "molecule", "Physiology or Medicine": "heart", Literature: "book", Peace: "dove", "Economic Sciences": "chart" };
const ALT = { Physics: ["light", "electron", "particles", "magnet"], Chemistry: ["crystal", "protein", "battery", "microscope"], "Physiology or Medicine": ["microscope", "cell", "dna", "brain"], Literature: ["lyre", "masks"], Peace: ["handshake", "torch", "wheat", "tents"], "Economic Sciences": ["bank", "chess", "factory", "gavel"] };
const IG_ALT = ["masks", "brain", "chess", "particles", "cell", "light", "crystal", "magnet", "electron", "lyre"];
function pickMotifs(catKey, nText, ig, noEco) {
  const head = HEAD_MOTIF[catKey];
  let n = noEco ? null : motifFor(catKey, nText);
  if (n && n === head) n = ALT[catKey].find((m) => m !== head) ?? n;
  let i = ig ? igMotif(ig.cat, ig.what) : null;
  if (i && (i === n || i === head)) { const alts = IG_ALT.filter((m) => m !== n && m !== head); i = alts[hash(ig.what) % alts.length]; }
  return [n, i];
}

// every face of the week (all six subjects, Nobel and Ig) is handed out in
// the same order on every run, so no two people share a face
const igNames = (who) => who.replace(/\s*\(.*?\)\s*/g, " ").trim().split(/,\s*| och | & | and /).filter(Boolean);
function weekFaces(year, prizes, igYear) {
  const used = new Set(), faces = new Map();
  for (const cat of CATS) {
    const p = prizes?.find((q) => q.category === cat.key);
    for (const l of (p?.laureates ?? []).slice(0, 3)) {
      if (l.org) { faces.set(`n:${l.id ?? l.name}`, building(l.name)); continue; }
      const b = yearOfDate(l.born);
      faces.set(`n:${l.id ?? l.name}`, uniquePortrait(used, { seed: l.id ?? l.name, sex: sexOf(l.name, `${l.motivation} ${motivSv(year, l)}`), born: b, age: b ? year - b : null }));
    }
    const ig = igFor(cat, igYear);
    if (ig) for (const nm of igNames(ig.who).slice(0, 2)) faces.set(`i:${ig.year}:${nm}`, uniquePortrait(used, { seed: nm, sex: sexOf(nm), fun: true }));
  }
  return faces;
}

function renderSubject(c, year, prizes, history, ci, igYear, week) {
  const cat = CATS[ci];
  topbar(c, `Vecka ${week} · Nobel ${year} · Ig Nobel ${igYear}`);
  weekStrip(c, ci);
  const p = prizes?.find((q) => q.category === cat.key);
  const ls = p?.laureates ?? [];
  const noEco = cat.key === "Economic Sciences" && year < 1969;
  const hy = TOPBAR + 10;
  const hiw = icon(c, cat.key, M, hy + Math.round((44 - iconH(cat.key, 3)) / 2), 3);
  textN(c, 3, M + hiw + 16, hy, cat.name, { bold: true });
  const top = hy + 64, bottom = H - STRIP - 8;
  const NW = 584, NX = M, IX = NX + NW + 16, IW = W - M - IX, P = 16;
  const PIC_H = 156, rowY = top + 26;

  // what each prize is about
  const raw = ls.map((l) => l.motivation).join(" ") + " " + (p?.topMotivation ?? "");
  const motives = [...new Set(ls.map((l) => unquote(motivSv(year, l))).filter(Boolean))];
  if (!motives.length && p?.topMotivation && !isEnglish(p.topMotivation)) motives.push(unquote(p.topMotivation));
  const ig = igFor(cat, igYear);
  const domN = domainFor(cat.key, `${motives.join(" ")} ${raw}`);
  const domI = ig ? domainFor(null, ig.what, cat.key) : null;
  const [motN, motI] = pickMotifs(cat.key, `${motives.join(" ")} ${raw}`, ig, noEco || !ls.length);

  card(c, NX, top, NW, bottom - top);
  label(c, NX + 16, top, `NOBELPRISET ${year}`, "medal");
  card(c, IX, top, IW, bottom - top, true);
  label(c, IX + 16, top, `IG NOBELPRISET ${ig?.year ?? igYear}`, "smile");

  // the field of knowledge sits at the bottom of both cards, at the same height
  const nw = NW - 2 * P, iw = IW - 2 * P;
  const textY = rowY + PIC_H + 12;

  // ---- Nobel ----
  if (noEco || !ls.length) {
    textAndDomain(c, NX + P, rowY, nw, bottom - 5, "INGET PRIS", noEco ? `Ekonomipriset fanns inte ${year}. Riksbanken instiftade det 1968 och det delades ut första gången 1969.` : `Inget pris i ${cat.sv} delades ut ${year}.`, [3, 2, 1], "KUNSKAPSDOMÄN", domN);
  } else {
    scene(c, NX + P, rowY, 216, PIC_H, motN, PATTERN[cat.key], `${year}${cat.key}`);
    figCap(c, NX + P, rowY + PIC_H, 216, `Fig. 1 ${domN.title}`);
    const px0 = NX + P + 232, pw = NX + NW - P - px0;
    let yy = sec(c, px0, rowY - 4, pw, "PRISTAGARE · FIKTIVA PORTRÄTT");
    const shown = ls.slice(0, 3), n = shown.length;
    const faces = weekFaces(year, prizes, igYear), face = (l) => faces.get(`n:${l.id ?? l.name}`);
    const ageOf = (l) => (yearOfDate(l.born) ? `${year - yearOfDate(l.born)} år` : "");
    if (n === 1) {
      const l = shown[0];
      grid(c, px0, yy, face(l), 3);
      const tx = px0 + 108, tw2 = pw - 108;
      let ty = yy + lines(c, tx, yy, tw2, l.fullName || l.name, 3, true) + 6;
      const b = yearOfDate(l.born);
      if (b) { ty += lines(c, tx, ty, tw2, `Född ${b}${l.countryNow ? ` i ${l.countryNow}` : ""}`, 2); ty += lines(c, tx, ty, tw2, `${year - b} år vid priset`, 1); }
      if (l.affiliation && ty + LINE_H <= rowY + PIC_H + 16) lines(c, tx, ty + 4, tw2, instSv(l.affiliation), Math.max(1, Math.floor((rowY + PIC_H + 20 - ty) / LINE_H)));
    } else {
      const cw = Math.floor(pw / n);
      shown.forEach((l, k) => {
        const x = px0 + k * cw;
        grid(c, x + Math.round((cw - 64) / 2), yy, face(l), 2);
        const ty = yy + 86 + lines(c, x + 2, yy + 86, cw - 6, l.name, 2, true);
        const at = ageOf(l) ? `${ageOf(l)} vid priset` : "";
        const ay = ty + (at ? lines(c, x + 2, ty, cw - 6, at, 2) : 0);
        if (n === 2 && l.countryNow) lines(c, x + 2, ay, cw - 6, l.countryNow, 1);
      });
      if (ls.length > 3) right(c, NX + NW - P, rowY + PIC_H - 14, `+ ${ls.length - 3} till`);
    }
    textAndDomain(c, NX + P, textY, nw, bottom - 5, "MOTIVERING", motives.length ? `"${motives.join(" / ")}"` : "", [3, 2, 1], "KUNSKAPSDOMÄN", domN);
  }

  // ---- Ig Nobel: the same structure ----
  if (!ig) { fitText(c, IX + P, rowY + 10, iw, 200, `Inget Ig Nobelpris i ${cat.sv} ännu.`, [2, 1]); return; }
  scene(c, IX + P, rowY, 156, PIC_H, motI, "confetti", `${ig.year}${ig.who}`);
  figCap(c, IX + P, rowY + PIC_H, 156, `Fig. 2 ${domI.title}`);
  const qx = IX + P + 168, qw = IX + IW - P - qx;
  const names = igNames(ig.who), wf = weekFaces(year, prizes, igYear);
  const two = names.length > 1;
  // the same heading as the Nobel card, over two lines in the narrow column
  let qy = sec(c, qx, rowY - 4, qw, "VINNARE ·");
  const fik = two ? "FIKTIVA PORTRÄTT" : "FIKTIVT PORTRÄTT";
  textN(c, 1, qx, qy - 6, fik, { bold: textWidth(fik, true) <= qw }); qy += 16;
  names.slice(0, 2).forEach((nm, k) => grid(c, two ? qx + k * 68 : qx + Math.round((qw - 64) / 2), qy, wf.get(`i:${ig.year}:${nm}`), 2));
  const ages = names.map((nm) => { const b = IG_BORN[nm.replace(/ m\.fl\.$/, "")] ?? IG_BORN[nm]; const a = b ? ig.year - b : null; return a > 15 && a < 100 ? a : null; });
  // no birth year known (most Ig winners have none in open sources): say so,
  // and that a group or an organisation has no single age
  const person = (nm) => /^[A-ZÀ-Ž][\p{L}.'-]+( [\p{L}.'-]+){1,3}$/u.test(nm.replace(/ m\.fl\.$/, ""));
  const ageTxt = ages.some((a) => a) ? (names.length === 1 ? `${ages[0]} år vid priset` : ages.map((a) => (a ? `${a} år` : "?")).slice(0, 2).join(" och ") + " vid priset")
    : !names.some(person) ? "En grupp - ingen ålder" : "Finns inget födelseår i någon öppen källa";
  const lands = [...new Set(names.map((nm) => IG_LAND[nm.replace(/ m\.fl\.$/, "")] ?? IG_LAND[nm]).filter(Boolean))].slice(0, 2).join(", ");
  const nl = lines(c, qx, qy + 86, qw, ig.who, ageTxt || lands ? 2 : 4, true);
  let ay = qy + 88 + nl;
  if (ageTxt) ay += lines(c, qx, ay, qw, ageTxt, 4);
  if (lands) ay += lines(c, qx, ay, qw, lands, 2);
  textAndDomain(c, IX + P, Math.max(textY, ay + 8), iw, bottom - 5, "VAD DE GJORDE", ig.what, [3, 2, 1], "ÄMNET BAKOM", domI);
}

// ---- Sunday: the year ----
function renderYear(c, year, prizes, hist, igYear, week) {
  topbar(c, `Vecka ${week} · Nobel ${year} · Ig Nobel ${igYear}`);
  weekStrip(c, 6);
  const top = TOPBAR + 20, bottom = H - STRIP - 8, ch = bottom - top;
  const NW = 584, NX = M, IX = NX + NW + 16, IW = W - M - IX, P = 20;
  card(c, NX, top, NW, ch);
  label(c, NX + 16, top, `NOBELPRISERNA ${year}`, "medal");
  const cw = Math.floor((NW - 2 * P - 16) / 2), rh = Math.floor((ch - 36) / 3);
  CATS.forEach((cat, i) => {
    const x = NX + P + (i % 2) * (cw + 16), y = top + 24 + Math.floor(i / 2) * rh;
    if (i >= 2 && i % 2 === 0) hrule(c, NX + P, NX + NW - P, y - 8, 1);
    const sw = icon(c, cat.key, x, y + 4, 2) + 10;
    textN(c, 2, x + sw, y, cat.name, { bold: true });
    const p = prizes?.find((q) => q.category === cat.key), ls = p?.laureates ?? [];
    let yy = y + 36;
    if (!ls.length) { textN(c, 1, x, yy, cat.key === "Economic Sciences" && year < 1969 ? "Fanns inte än (sedan 1969)" : "Inget pris detta år"); return; }
    const m = unquote(motivSv(year, ls[0]) || p.topMotivation);
    // the prize's own picture to the left, the names and the motivation beside it
    figure(c, x + 4, yy + 4, 1, motifFor(cat.key, ls.map((l) => l.motivation).join(" ")));
    const tx = x + MG + 18, tw2 = cw - MG - 18;
    for (const t of wrap(ls.map((l) => l.name).join(", "), tw2, 2)) { textN(c, 1, tx, yy, t, { bold: true }); yy += LINE_H; }
    for (const t of wrap(m, tw2, 20)) { if (yy + LINE_H > y + rh - 18) break; textN(c, 1, tx, yy, t); yy += LINE_H; }
  });
  card(c, IX, top, IW, ch, true);
  label(c, IX + 16, top, `IG NOBEL ${igYear}`, "smile");
  let ry = top + 24;
  for (const [cat, who, what] of IG[igYear]?.prizes ?? []) {
    const lines = wrap(what, IW - 2 * P - 44, 2);
    if (ry + Math.max(36, LINE_H * (1 + lines.length)) > bottom - 10) break;
    smallMotif(c, IX + IW - P - 36, ry, igMotif(cat, what));
    const ry0 = ry;
    const kc = CATS.find((k) => cat.toLowerCase().startsWith(k.ig.toLowerCase()));
    icon(c, kc ? kc.key : "smile", IX + P, ry + 2, 1);
    textN(c, 1, IX + P + 18, ry, cat.toUpperCase(), { bold: true }); ry += LINE_H;
    for (const t of lines) { textN(c, 1, IX + P, ry, t); ry += LINE_H; }
    ry = Math.max(ry, ry0 + 36) + 6;
  }
}

async function main() {
  const nowMs = process.env.NOBELIG_NOW ? Date.parse(process.env.NOBELIG_NOW) : Date.now();
  await loadFont();
  const nob = await loadJson(path.join(ROOT, "public", "nobel", "prizes.json"), `${NOBEL_URL}/prizes.json`, "NOBELIG_PRIZES");
  if (!nob?.year) throw new Error("no Nobel year from the nobel plugin");
  const hist = null;
  const view = viewOf(nowMs), igYear = igYearOf(nowMs), week = isoWeek(nowMs);
  const c = createCanvas(W, H);
  fill(c, 0, 0, W, H, 0);
  if (view >= 6) renderYear(c, nob.year, nob.prizes, hist?.cats ?? {}, igYear, week);
  else renderSubject(c, nob.year, nob.prizes, nob.history ?? {}, view, igYear, week);
  const png = await toPng(c);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "nobelig.png"), png);
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify({
    plugin: "nobelig",
    year: nob.year,
    ig_year: igYear,
    view: view >= 6 ? "Hela året" : CATS[view].name.charAt(0) + CATS[view].name.slice(1).toLowerCase(),
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/nobelig.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  }));
  console.log(`nobelig: ${nob.year} / Ig ${igYear}, view ${view}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
