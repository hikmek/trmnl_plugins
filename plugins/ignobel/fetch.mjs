// ignobel: the Ig Nobel Prizes - research that first makes you laugh and then
// makes you think - one year a week from 1991 onwards: Monday-Saturday one or
// two prizes a day, big, with a picture of our own; Sunday the whole year.
// Cinematic polygon look shared with nobel (../nobel/style.mjs).
//
// Data: data.mjs - every prize 1991-2026, compiled from Wikipedia's "List of
// Ig Nobel Prize winners" (CC BY-SA); the descriptions are our own short
// Swedish summaries. No network needed.
//
// Output (GitHub Pages):
//   public/ignobel/data.json   <- TRMNL polls this (Polling URL)
//   public/ignobel/ignobel.png <- the picture, ?v=<md5> in data.json

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { drawMotif, motifFor, G as MG } from "../nobel/motifs.mjs";
import { wall, skyBand, titleText, gothText, gothWidth, panel, finish, scene } from "../nobel/style.mjs";
import { IG } from "./data.mjs";
import { loadFont, createCanvas, drawText, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "ignobel");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/ignobel";
const TIMEZONE = "Europe/Stockholm";
const START = "2026-12-21"; // a Monday: the week 1991 is shown
const W = 980;
const H = 680;

const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(ms);
const weekIndex = (ms) => Math.floor(Math.round((Date.parse(`${dayKey(ms)}T12:00:00Z`) - Date.parse(`${START}T12:00:00Z`)) / 86400000) / 7);
function yearOf(ms) {
  if (process.env.IGNOBEL_YEAR) return Number(process.env.IGNOBEL_YEAR);
  const [y, m] = dayKey(ms).split("-").map(Number);
  const last = m >= 10 ? y : y - 1; // the ceremony is in September
  const years = Object.keys(IG).map(Number).filter((x) => x <= last).sort((a, b) => a - b);
  const k = weekIndex(ms);
  return years[((k % years.length) + years.length) % years.length];
}
function viewOf(ms) {
  if (process.env.IGNOBEL_DAY) return Number(process.env.IGNOBEL_DAY);
  const wd = new Date(`${dayKey(ms)}T12:00:00Z`).getUTCDay();
  return wd === 0 ? 6 : wd - 1;
}
function isoWeek(ms) {
  const d = new Date(`${dayKey(ms)}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round((d - first) / 86400000 / 7 - ((first.getUTCDay() + 6) % 7 - 3) / 7);
}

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

// small category icons: 11 x 11, drawn at 2x
const ICONS = {
  atom: ["..#.....#..", ".#.#...#.#.", "#...#.#...#", "#....#....#", ".#..###..#.", "..#######..", ".#..###..#.", "#....#....#", "#...#.#...#", ".#.#...#.#.", "..#.....#.."],
  flask: ["...#####...", "....#.#....", "....#.#....", "....#.#....", "...#...#...", "..#.....#..", ".#..#.#..#.", "#.#######.#", "#.#######.#", "#.........#", ".#########."],
  cross: ["...#####...", "...#...#...", "...#...#...", "####...####", "#.........#", "#.........#", "#.........#", "####...####", "...#...#...", "...#...#...", "...#####..."],
  book: [".####.####.", "#....#....#", "#.##.#.##.#", "#....#....#", "#.##.#.##.#", "#....#....#", "#.##.#.##.#", "#....#....#", "#....#....#", ".####.####.", "....###...."],
  dove: ["...........", "......##...", "...#.####..", "..##.###.#.", ".####.##...", "###########", ".#########.", "...######..", "....#..#...", "...#...#...", "..........."],
  coins: ["..#######..", ".#.......#.", "..#######..", ".#.......#.", "..#######..", ".#.......#.", "..#######..", ".#.......#.", "..#######..", ".#.......#.", "..#######.."],
  wreath: ["..#.....#..", ".##.....##.", "#.#.....#.#", "##.......##", "#.#.....#.#", "##.......##", ".##.....##.", "..##...##..", "...##.##...", ".....#.....", "....#.#...."],
};
function icon(c, name, x, y, n = 2, v = 0) {
  ICONS[name].forEach((row, r) => [...row].forEach((p, k) => p === "#" && fill(c, x + k * n, y + r * n, n, n, v)));
}

const fmtNum = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const fmtDate = (d) => {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return null;
  const [y, m, dd] = d.slice(0, 10).split("-").map(Number);
  if (!m || !dd) return String(y);
  return `${dd} ${["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"][m - 1]} ${y}`;
};
const portionText = (p) => (p === "1" ? "hela priset" : p ? `${p} av priset` : "");

const SY = 88 + 2 * 248 + 8 + 6;
function statusBar(c, boxes) {
  const GX = 8, SH = H - SY - 4;
  const bw = Math.floor((W - 2 * GX - 5 * 6) / 6);
  boxes.forEach((b, i) => {
    const x = GX + i * (bw + 6);
    panel(c, x, SY, bw, SH);
    if (b.emblem) { icon(c, "wreath", x + Math.round(bw / 2 - 16), SY + Math.round(SH / 2 - 16), 3); return; }
    if (b.word) {
      const opts = [[2, true], [2, false], [1, true]].find(([n, bold]) => widthN(n, b.word, bold) <= bw - 16) ?? [1, true];
      const ww = widthN(opts[0], b.word, opts[1]);
      textN(c, opts[0], x + Math.round((bw - ww) / 2), SY + (opts[0] === 2 ? 10 : 18), b.word, { bold: opts[1], v: 0 });
    }
    else { const dn = 3; gothText(c, b.value, dn, x + Math.round((bw - gothWidth(b.value, dn)) / 2), SY + 14, 0); }
    const lw = widthN(1, b.label, true);
    textN(c, 1, x + Math.round((bw - lw) / 2), SY + SH - 22, b.label, { bold: true, v: 0 });
  });
}

// ---- Ig Nobel weeks: drawn like the Nobel pages, then inverted to white ----
const igMotif = (cat, text) => {
  const t = `${cat} ${text}`.toLowerCase();
  if (/^fred/.test(cat.toLowerCase())) return "dove";
  if (/litteratur/.test(t)) return "book";
  if (/ekonomi|matematik|statistik|sannolikhet|demografi/.test(cat.toLowerCase())) return /bank|sedlar|valuta|pengar|mut/.test(t) ? "bank" : "chart";
  if (/psykologi|kognition|neuro|perception/.test(cat.toLowerCase())) return "brain";
  const m = motifFor("Ig", t);
  if (m !== "atom" || /fysik|atom/.test(t)) return m;
  if (/kemi/.test(t)) return "molecule";
  if (/biologi|entomologi|ekologi|botanik/.test(t)) return "cell";
  if (/medicin|hälsa|vård|anatomi|fysiologi/.test(t)) return "microscope";
  return "masks"; // research that makes you laugh first
};
const igDays = (n) => { // Monday-Saturday: n prizes split as evenly as possible
  const out = [], base = Math.floor(n / 6), extra = n % 6;
  let i = 0;
  for (let d = 0; d < 6; d++) { const k = base + (d < extra ? 1 : 0); out.push([i, i + k]); i += k; }
  return out;
};
function igTitle(c, year) {
  wall(c);
  skyBand(c, 80);
  const title = `IG NOBELPRISET ${year}`;
  titleText(c, title, 6, Math.round((W - 120 - gothWidth(title, 6)) / 2), 12);
}
function renderIg(c, year, week, view) {
  const ig = IG[year];
  const ps = ig.prizes, days = igDays(ps.length);
  igTitle(c, year);
  const BY = 88, BH = 62;
  panel(c, 8, BY, W - 16, BH);
  icon(c, "wreath", 22, BY + 11, 3);
  const ceremony = ig.date ? `Ceremonin hölls ${fmtDate(ig.date)}` : "Ceremonin hölls på hösten";
  textN(c, 2, 70, BY + 6, view >= 6 ? `ALLA ${ps.length} PRISER ${year}` : `IG NOBELPRISET ${year}`, { bold: true, v: 0 });
  textN(c, 1, 70, BY + 40, `${ceremony} - den ${year - 1990}:e i ordningen. Forskning som först får en att skratta, sedan att tänka.`, { v: 0 });
  const top = BY + BH + 8, bottom = SY - 8;
  if (view >= 6) {
    // Sunday: the whole year as a list in two columns
    const half = Math.ceil(ps.length / 2), cw = Math.floor((W - 24) / 2);
    [ps.slice(0, half), ps.slice(half)].forEach((col, ci) => {
      const x = 8 + ci * (cw + 8);
      panel(c, x, top, cw, bottom - top);
      let y = top + 14;
      const each = Math.floor((bottom - top - 20) / Math.max(1, col.length));
      for (const [cat, who, what] of col) {
        const m = drawMotif(igMotif(cat, what));
        for (let yy = 0; yy < MG; yy += 2) for (let xx = 0; xx < MG; xx += 2) if (m[yy * MG + xx]) fill(c, x + 14 + xx / 2, y + yy / 2, 1, 1, 0);
        textN(c, 1, x + 58, y, cat.toUpperCase(), { bold: true, v: 0 });
        wrap(what, cw - 72, Math.max(1, Math.floor((each - 20) / LINE_H))).forEach((t, k) => textN(c, 1, x + 58, y + LINE_H + k * LINE_H, t, { v: 0 }));
        y += each;
      }
    });
  } else {
    // Monday-Saturday: one or two prizes, big
    const [a, b] = days[view];
    const today = ps.slice(a, b);
    const n = Math.max(1, today.length), gap = 8, ph = Math.floor((bottom - top - gap * (n - 1)) / n);
    today.forEach(([cat, who, what], i) => {
      const y = top + i * (ph + gap);
      panel(c, 8, y, W - 16, ph);
      const sc = ph >= MG * 3 + 20 ? 3 : 2;
      const m = drawMotif(igMotif(cat, what));
      const boxW = Math.max(MG * sc + 40, 250);
      scene(c, 12, y + 6, boxW, ph - 12, m, MG, sc);
      const tx = 12 + boxW + 22, tw = W - 16 - tx - 8;
      let ty = y + 14;
      textN(c, 2, tx, ty, cat.toUpperCase(), { bold: true, v: 0 });
      ty += 38;
      for (const t of wrap(who, tw, 2)) { textN(c, 1, tx, ty, t, { bold: true, v: 0 }); ty += LINE_H; }
      ty += 8;
      const big = wrap(what, Math.floor(tw / 2), 99);
      const lines = big.length * 32 <= y + ph - ty - 8 ? big : wrap(what, tw, 99);
      const lh = lines === big ? 32 : LINE_H;
      for (const t of lines) { if (ty + lh > y + ph - 6) break; textN(c, lh === 32 ? 2 : 1, tx, ty, t, { v: 0 }); ty += lh; }
    });
  }
  const nextDay = view < 5 ? (days[view + 1][1] > days[view + 1][0] ? ps[days[view + 1][0]][0].toUpperCase() : "ÖVERSIKT") : view === 5 ? "ÖVERSIKT" : "NYTT ÅR";
  statusBar(c, [
    { label: "ÅR", value: String(year) },
    { label: "PRISER", value: String(ps.length) },
    { label: "CEREMONI NR", value: String(year - 1990) },
    { emblem: true },
    { label: "VECKA", value: String(week) },
    { label: "I MORGON", word: nextDay },
  ]);
}


async function main() {
  const nowMs = Date.now();
  await loadFont();
  const year = yearOf(nowMs), view = viewOf(nowMs);
  const c = createCanvas(W, H);
  renderIg(c, year, isoWeek(nowMs), view);
  finish(c);
  const png = await toPng(c);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "ignobel.png"), png);
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify({
    plugin: "ignobel", year, view: view >= 6 ? "Hela året" : "Dagens priser",
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/ignobel.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  }));
  console.log(`ignobel: ${year}, view ${view}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
