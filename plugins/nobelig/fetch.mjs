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
import { loadFont, createCanvas, drawText, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";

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
  const w = textWidth(text, bold);
  if (n === 1) { drawText(c, x, y, text, { bold, v }); return w; }
  const tmp = createCanvas(w, LINE_H);
  drawText(tmp, 0, 0, text, { bold });
  for (let yy = 0; yy < LINE_H; yy++) for (let xx = 0; xx < w; xx++) if (tmp.px[yy * w + xx]) fill(c, x + xx * n, y + yy * n, n, n, v);
  return w * n;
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
    const lh = n === 1 ? LINE_H : 16 * n - 2;
    const lines = wrap(text, Math.floor((bold ? w * 0.86 : w) / n), 99);
    const fitsW = lines.every((t) => textWidth(t, bold) * n <= w);
    const last = n === sizes[sizes.length - 1];
    if ((fitsW && lines.length * lh <= h) || last) {
      const max = Math.max(1, Math.floor(h / lh));
      lines.slice(0, max).forEach((t, i) => textN(c, n, x, y + i * lh, i === max - 1 && lines.length > max ? clip(t + " ...", Math.floor(w / n), bold) : t, { bold }));
      return Math.min(lines.length, max) * lh;
    }
  }
  return 0;
}

// ---- Monday-Saturday ----
function renderSubject(c, year, prizes, hist, ci, igYear, week) {
  const cat = CATS[ci];
  topbar(c, `Vecka ${week} · Nobel ${year} · Ig Nobel ${igYear}`);
  weekStrip(c, ci);
  const p = prizes?.find((q) => q.category === cat.key);
  const ls = p?.laureates ?? [];
  const noEco = cat.key === "Economic Sciences" && year < 1969;
  const top = TOPBAR + 20, bottom = H - STRIP - 8, ch = bottom - top;
  const NW = 584, NX = M, IX = NX + NW + 16, IW = W - M - IX;

  // ---- the Nobel card ----
  card(c, NX, top, NW, ch);
  label(c, NX + 16, top, `NOBELPRISET ${year}`, "medal");
  const P = 20; // padding
  let y = top + 24;
  const text = ls.map((l) => l.motivation).join(" ") + " " + (p?.topMotivation ?? "");
  const fs = 2, fw = MG * fs, fx = NX + NW - P - fw, fy = top + 24;
  // the subject, as big as fits left of the picture (4, 3 or 2), icon in the same size
  const room = fx - NX - P - 16;
  let tn = 4; while (tn > 2 && (ICONS[cat.key][0].length * tn + 14 + widthN(tn, cat.name, true)) > room) tn--;
  const ciw = icon(c, cat.key, NX + P, y + Math.round((16 * tn - iconH(cat.key, tn)) / 2), tn);
  textN(c, tn, NX + P + ciw + 14, y + (4 - tn) * 8, cat.name, { bold: true });
  figure(c, fx, fy, fs, noEco ? "chart" : motifFor(cat.key, text));
  y += 72;
  const tw = fx - NX - P - 20;
  if (noEco || !ls.length) {
    fitText(c, NX + P, y, tw, 120, noEco ? "Ekonomipriset fanns inte än. Det delas ut sedan 1969." : "Inget pris delades ut detta år.", [2]);
  } else {
    // who: names in reading size, institutions small
    const names = ls.map((l) => l.name).join(", ");
    icon(c, "person", NX + P, y + 6, 3);
    y += fitText(c, NX + P + 26, y, tw - 26, 60, names, [2, 1], true) + 6;
    const insts = [...new Set(ls.map((l) => l.affiliation).filter(Boolean))];
    if (insts.length) icon(c, "place", NX + P + 4, y + 2, 2);
    for (const t of wrap(insts.join("; "), tw - 26, 2)) { textN(c, 1, NX + P + 26, y, t); y += LINE_H; }
    // why: the motivation, big, with a large opening quote mark
    y = Math.max(y + 30, fy + fw + 24);
    const motives = [...new Set(ls.map((l) => unquote(l.motivation)).filter(Boolean))];
    if (!motives.length && p?.topMotivation) motives.push(unquote(p.topMotivation));
    textN(c, 4, NX + P - 4, y - 14, "\u201c", { bold: true });
    const ages = ls.filter((l) => !l.org && yearOfDate(l.born)).map((l) => `${year - yearOfDate(l.born)} år`);
    const items = [];
    if (ages.length) items.push(["age", ages.join(", ")]);
    items.push(["share", ls.length > 1 ? `delat ${ls.map((l) => l.portion || "-").join(" + ")}` : "hela priset"]);
    if (p?.amount) items.push(["money", `${kr(p.amount)}${p.amountToday ? ` (i dag ca ${kr(p.amountToday)})` : ""}`]);
    const probe = createCanvas(W, 60);
    const factsH = factRow(probe, 0, 0, NW - 2 * P, items) + 20;
    fitText(c, NX + P + 34, y, NW - 2 * P - 34, bottom - y - factsH - 16, motives.join(" / "), [3, 2, 1]);
    // facts: one quiet line at the bottom
    hrule(c, NX + P, NX + NW - P, bottom - factsH, 1);
    factRow(c, NX + P, bottom - factsH + 10, NW - 2 * P, items);
  }

  // ---- the Ig Nobel card: dashed, playful, clearly the side story ----
  const ig = igFor(cat, igYear);
  card(c, IX, top, IW, ch, true);
  label(c, IX + 16, top, `IG NOBEL ${ig?.year ?? igYear}`, "smile");
  let iy = top + 24;
  if (!ig) { fitText(c, IX + P, iy, IW - 2 * P, 100, `Inget Ig Nobelpris i ${cat.sv} ännu.`, [2]); return; }
  const igc = CATS.find((k) => ig.cat.toLowerCase().startsWith(k.ig.toLowerCase()));
  const igw = igc ? icon(c, igc.key, IX + P, iy + 4, 2) + 10 : 0;
  textN(c, 2, IX + P + igw, iy, ig.cat.toUpperCase(), { bold: true });
  iy += 44;
  const is = 1, iw = MG * is, ifx = IX + IW - P - iw, ify = bottom - iw - 46;
  const whoH = Math.min(3, wrap(ig.who, IW - 2 * P, 3).length) * LINE_H;
  iy += fitText(c, IX + P, iy, IW - 2 * P, ify - iy - whoH - 24, ig.what, [2, 1]) + 12;
  icon(c, "person", IX + P, iy + 2, 2);
  for (const t of wrap(ig.who, IW - 2 * P - 18, 3)) { textN(c, 1, IX + P + 18, iy, t, { bold: true }); iy += LINE_H; }
  // the picture: big and centred under the text when there is room, else small in the corner
  if (bottom - 46 - (iy + 20) >= MG * 2 + 8) figure(c, IX + Math.round((IW - MG * 2) / 2), iy + 20 + Math.round((bottom - 46 - (iy + 20) - MG * 2) / 2), 2, igMotif(ig.cat, ig.what));
  else figure(c, ifx, ify, is, igMotif(ig.cat, ig.what));
  hrule(c, IX + P, IX + IW - P, bottom - 36, 1);
  icon(c, "smile", IX + P, bottom - 26, 2);
  textN(c, 1, IX + P + 26, bottom - 26, "Först skratta, sedan tänka.");
  if (ig.year !== igYear) textN(c, 1, IX + P, ify + 8, `(${igYear} saknar ${cat.sv})`);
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
    const m = unquote(ls[0].motivation || p.topMotivation);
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
  else renderSubject(c, nob.year, nob.prizes, hist?.cats ?? {}, view, igYear, week);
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
