// nobel: one year of Nobel Prizes a week (the Ig Nobel Prizes have their own
// plugin, ignobel) - Monday to Saturday one category a
// day with the laureates, facts and the committee's motivation, Sunday the
// whole year - in a cinematic flat-polygon pixel style (style.mjs); formerly a pixel
// style in the spirit of early-90s first-person shooters: heavy bevelled
// letters, riveted metal panels on a stone wall and a status bar at the
// bottom. Our own drawing; nothing taken from any game.
//
// A new year every Monday (Europe/Stockholm), from 1901 and onwards, round
// again after the latest year that has been awarded.
//
// Data: the Nobel Prize API (api.nobelprize.org/2.1, open, no key) - the
// year's prizes, laureates and motivations, in Swedish where there is a
// Swedish text. Fetched when the year changes; otherwise the last fetch is
// reused (prizes.json on GitHub Pages).
//
// Output (GitHub Pages):
//   public/nobel/data.json   <- TRMNL polls this (Polling URL)
//   public/nobel/nobel.png   <- the picture, ?v=<md5> in data.json
//   public/nobel/prizes.json <- the year's prizes, read back by the next run

import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { drawMotif, motifFor, G as MG } from "./motifs.mjs";
import { wall, skyBand, titleText, gothText, gothWidth, panel, finish, scene } from "./style.mjs";
import { loadFont, createCanvas, drawText, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "nobel");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/nobel";
const API = "https://api.nobelprize.org/2.1/nobelPrizes";
const USER_AGENT = "trmnl-plugins-hikmek/1.0 (+https://github.com/hikmek/trmnl_plugins)";
const TIMEZONE = "Europe/Stockholm";
const START = "2026-12-21"; // a Monday: the week 1901 is shown
const FIRST = 1901;

const W = 980;
const H = 680;

// ---------------------------------------------------------------------------
// Which year this week

const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(ms);
function weekIndex(ms) {
  const days = Math.round((Date.parse(`${dayKey(ms)}T12:00:00Z`) - Date.parse(`${START}T12:00:00Z`)) / 86400000);
  return Math.floor(days / 7);
}
// the latest year with prizes: this year once the prizes are announced
// (October), else last year
function lastYear(ms) {
  const [y, m] = dayKey(ms).split("-").map(Number);
  return m >= 11 ? y : y - 1;
}
function yearOf(ms) {
  if (process.env.NOBEL_YEAR) return Number(process.env.NOBEL_YEAR);
  const n = lastYear(ms) - FIRST + 1, k = weekIndex(ms);
  return FIRST + (((k % n) + n) % n);
}
// Monday-Saturday: one category a day; Sunday: the whole year
function viewOf(ms) {
  if (process.env.NOBEL_DAY) return Number(process.env.NOBEL_DAY); // 0-5 a category, 6 the overview
  const wd = new Date(`${dayKey(ms)}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return wd === 0 ? 6 : wd - 1;
}
// ISO week number, for the status bar
function isoWeek(ms) {
  const d = new Date(`${dayKey(ms)}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round((d - first) / 86400000 / 7 - ((first.getUTCDay() + 6) % 7 - 3) / 7);
}

// ---------------------------------------------------------------------------
// Data

const CATS = [
  { key: "Physics", name: "FYSIK", icon: "atom" },
  { key: "Chemistry", name: "KEMI", icon: "flask" },
  { key: "Physiology or Medicine", name: "MEDICIN", icon: "cross" },
  { key: "Literature", name: "LITTERATUR", icon: "book" },
  { key: "Peace", name: "FRED", icon: "dove" },
  { key: "Economic Sciences", name: "EKONOMI", icon: "coins" },
];
const sv = (o) => (o ? o.se ?? o.en ?? "" : "");

const place = (pl) => [sv(pl?.city), sv(pl?.country)].filter(Boolean).join(", ");
const yearOfDate = (d) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Nobel API: HTTP ${res.status} (${url})`);
  return res.json();
}

// the year's prizes, and for each laureate a few facts from their own record
async function fetchYear(year) {
  const j = await getJson(`${API}?nobelPrizeYear=${year}&limit=20`);
  const prizes = [];
  for (const p of j.nobelPrizes ?? []) {
    const laureates = [];
    for (const l of p.laureates ?? []) {
      const base = {
        id: l.id,
        name: sv(l.knownName) || sv(l.orgName) || sv(l.fullName),
        org: !l.knownName && !!l.orgName,
        portion: l.portion ?? "",
        motivation: sv(l.motivation),
      };
      try {
        const [d] = await getJson(`https://api.nobelprize.org/2.1/laureate/${l.id}`);
        const np = (d?.nobelPrizes ?? []).find((x) => x.awardYear === String(year) && x.category?.en === p.category?.en);
        const aff = np?.affiliations?.[0];
        Object.assign(base, {
          fullName: sv(d?.fullName),
          born: d?.birth?.date ?? null,
          bornPlace: place(d?.birth?.place),
          died: d?.death?.date ?? null,
          countryNow: sv(d?.birth?.place?.countryNow),
          founded: d?.founded?.date ?? null,
          foundedPlace: place(d?.founded?.place),
          affiliation: aff ? [sv(aff.name), sv(aff.city), sv(aff.country)].filter(Boolean).join(", ") : "",
          prizesTotal: (d?.nobelPrizes ?? []).length,
        });
      } catch (err) {
        console.error(`nobel: laureate ${l.id}: ${err.message}`);
      }
      laureates.push(base);
    }
    prizes.push({
      category: p.category?.en ?? "",
      fullName: sv(p.categoryFullName),
      dateAwarded: p.dateAwarded ?? null,
      amount: p.prizeAmount ?? null,
      amountToday: p.prizeAmountAdjusted ?? null,
      topMotivation: sv(p.topMotivation),
      laureates,
    });
  }
  return prizes;
}

const CODES = { Physics: "phy", Chemistry: "che", "Physiology or Medicine": "med", Literature: "lit", Peace: "pea", "Economic Sciences": "eco" };
async function fetchHistory(year) {
  const out = {};
  for (const [cat, code] of Object.entries(CODES)) {
    try {
      const j = await getJson(`${API}?nobelPrizeCategory=${code}&limit=300`);
      const ps = (j.nobelPrizes ?? []).filter((p) => Number(p.awardYear) <= year);
      const awarded = ps.filter((p) => (p.laureates ?? []).length);
      const first = cat === "Economic Sciences" ? 1969 : FIRST;
      out[cat] = {
        number: awarded.length,
        laureates: awarded.reduce((n, p) => n + p.laureates.length, 0),
        notAwarded: Math.max(0, year - first + 1 - new Set(awarded.map((p) => p.awardYear)).size),
        first,
      };
    } catch (err) {
      console.error(`nobel: history ${code}: ${err.message}`);
    }
  }
  return out;
}

async function lastFetch() {
  try {
    const res = await fetch(`${BASE_URL}/prizes.json`, { signal: AbortSignal.timeout(10000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Drawing helpers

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

// ---------------------------------------------------------------------------
// The picture

function renderOverview(c, year, prizes, week) {
  wall(c);

  // ---- title: NOBELPRISET <year> on a black band ----
  const TB = 80;
  skyBand(c, TB);
  const title = `NOBELPRISET ${year}`, n = 6;
  titleText(c, title, n, Math.round((W - 120 - gothWidth(title, n)) / 2), 12);

  // ---- the six categories in riveted panels ----
  const GX = 8, GY = TB + 8, gap = 8;
  const pw = Math.floor((W - 2 * GX - 2 * gap) / 3), ph = 248;
  let laureateCount = 0, prizeCount = 0;
  CATS.forEach((cat, i) => {
    const x = GX + (i % 3) * (pw + gap), y = GY + Math.floor(i / 3) * (ph + gap);
    panel(c, x, y, pw, ph);
    icon(c, cat.icon, x + 16, y + 14);
    textN(c, 2, x + 46, y + 10, cat.name, { bold: true, v: 0 });
    for (let k = x + 14; k < x + pw - 14; k += 4) fill(c, k, y + 46, 2, 2, 0);
    const tx = x + 14, tw = pw - 28;
    let ty = y + 54;
    const maxY = y + ph - 16;
    const line = (t, bold = false) => { if (ty + LINE_H > maxY) return false; textN(c, 1, tx, ty, t, { bold, v: 0 }); ty += LINE_H; return true; };
    const p = prizes.find((q) => q.category === cat.key);
    if (cat.key === "Economic Sciences" && year < 1969) { line("Priset fanns inte än."); line("Det delas ut sedan 1969."); return; }
    if (!p || !p.laureates.length) { line("Inget pris delades ut"); line(`i ${cat.name.toLowerCase()} ${year}.`); return; }
    prizeCount++;
    laureateCount += p.laureates.length;
    // names big when they fit, otherwise in the small bold font
    const big = p.laureates.length <= 3 && p.laureates.every((l) => widthN(2, l.name) <= tw);
    for (const l of p.laureates) {
      if (big) { textN(c, 2, tx, ty, l.name, { v: 0 }); ty += 32; }
      else for (const t of wrap(l.name, tw, 2)) line(t, true);
    }
    ty += 6;
    // the motivations, each once (shared prizes often have one each)
    const motives = [...new Set(p.laureates.map((l) => l.motivation).filter(Boolean))];
    if (!motives.length && p.topMotivation) motives.push(p.topMotivation);
    for (const mtv of motives) {
      const room = Math.floor((maxY - ty) / LINE_H);
      if (room < 2) break; // no room for a readable motivation: leave it out
      const all = wrap(`"${mtv.replace(/^["“]|["”]$/g, "")}"`, tw, 99);
      const shown = all.slice(0, room);
      if (all.length > room) shown[room - 1] = shown[room - 1].replace(/\s*\S*$/, "") + "...";
      shown.forEach((t) => line(t));
      ty += 4;
    }
  });

  // ---- the status bar ----
  const boxes = [
    { label: "ÅR", value: String(year) },
    { label: "PRISER", value: String(prizeCount) },
    { label: "PRISTAGARE", value: String(laureateCount) },
    { emblem: true },
    { label: "VECKA", value: String(week) },
    { label: "NÄSTA ÅR", value: String(year + 1 > lastYear(Date.now()) ? FIRST : year + 1) },
  ];
  statusBar(c, boxes);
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

// ---- one category: laureates with facts, the committee's motivation ----
function renderCategory(c, year, prizes, week, ci, history = {}) {
  wall(c);
  const cat = CATS[ci];
  const TB = 80;
  skyBand(c, TB);
  const title = `NOBELPRISET ${year}`;
  titleText(c, title, 6, Math.round((W - 120 - gothWidth(title, 6)) / 2), 12);

  const p = prizes.find((q) => q.category === cat.key);
  const ls = p?.laureates ?? [];
  const h = history[cat.key];
  const noEco = cat.key === "Economic Sciences" && year < 1969;
  // the category band
  const BY = TB + 8, BH = 62;
  panel(c, 8, BY, W - 16, BH);
  icon(c, cat.icon, 22, BY + 11, 3);
  textN(c, 2, 70, BY + 6, (p?.fullName || cat.name).toUpperCase(), { bold: true, v: 0 });
  textN(c, 1, 70, BY + 40, `Kategori ${ci + 1} av 6 - på söndag hela året ${year}`, { v: 0 });

  const top = BY + BH + 8, bottom = SY - 8;
  // ---- left: the picture of what the prize was for, and the prize facts ----
  const LW = 304, PH = 2 * 4 + MG * 4 + 8;
  panel(c, 8, top, LW, PH);
  const text = ls.map((l) => l.motivation).join(" ") + " " + (p?.topMotivation ?? "");
  const motif = noEco ? "chart" : motifFor(cat.key, text);
  const mp = drawMotif(motif), mx = 8 + Math.round((LW - MG * 4) / 2), my = top + 8;
  scene(c, 10, top + 2, LW - 4, PH - 4, mp, MG, 4);
  if (!ls.length) for (let k = 0; k < MG * 4; k += 3) { setPixel(c, mx + k, my + k, 1); setPixel(c, mx + MG * 4 - k, my + k, 1); } // struck through: no prize

  const FY = top + PH + 8, FH = bottom - FY;
  panel(c, 8, FY, LW, FH);
  textN(c, 1, 22, FY + 10, "FAKTA OM PRISET", { bold: true, v: 0 });
  const pf = [];
  const kr = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} milj. kr` : `${fmtNum(n)} kr`);
  if (p?.amount) pf.push(["Prissumma", kr(p.amount)]);
  if (p?.amountToday) pf.push(["I dag värt", `ca ${kr(p.amountToday)}`]);
  if (fmtDate(p?.dateAwarded)) pf.push(["Utdelat", fmtDate(p.dateAwarded)]);
  if (h && ls.length) pf.push(["Pris nummer", `${h.number} i ordningen`]);
  if (h) pf.push(["Pristagare", `${h.laureates} sedan ${h.first}`]);
  if (h && h.notAwarded) pf.push(["Ej utdelat", `${h.notAwarded} år`]);
  let fy = FY + 28;
  for (const [k, v] of pf) {
    if (fy + LINE_H > FY + FH - 4) break;
    textN(c, 1, 22, fy, k, { bold: true, v: 0 });
    textN(c, 1, 22 + 104, fy, v, { v: 0 });
    fy += LINE_H;
  }
  if (!pf.length) textN(c, 1, 22, fy, "Inga uppgifter.", { v: 0 });

  // ---- right: the laureates, then the committee's motivation ----
  const RX = 8 + LW + 8, RW = W - RX - 8;
  const tx = RX + 16, tw = RW - 32, colW = Math.floor(tw / 2);
  const blocks = ls.map((l) => {
    const facts = [];
    if (l.org) {
      if (l.founded) facts.push(["Grundad", [fmtDate(l.founded), l.foundedPlace].filter(Boolean).join(", "), true]);
    } else {
      if (l.born) facts.push(["Född", [fmtDate(l.born), l.bornPlace].filter(Boolean).join(", "), true]);
      if (l.born && yearOfDate(l.born)) facts.push(["Ålder", `${year - yearOfDate(l.born)} år vid priset`]);
      if (l.died && yearOfDate(l.died) && yearOfDate(l.born)) facts.push(["Död", `${yearOfDate(l.died)}, ${yearOfDate(l.died) - yearOfDate(l.born)} år gammal`]);
      if (l.countryNow && l.bornPlace && !l.bornPlace.endsWith(l.countryNow)) facts.push(["Land i dag", l.countryNow]);
    }
    if (l.portion) facts.push(["Andel", portionText(l.portion)]);
    if (l.prizesTotal > 1) facts.push(["Nobelpris", `${l.prizesTotal} st totalt`]);
    if (l.affiliation) facts.push(["Verksam vid", l.affiliation, true]);
    return { l, facts };
  });
  // lay the facts out in two columns (wide ones take a whole row)
  const rowsOf = (facts) => { let r = 0, col = 0; for (const f of facts) { if (f[2]) { r += col ? 2 : 1; col = 0; } else { if (col) { r++; col = 0; } else col = 1; } } return r + col; };
  const nameH = 34;
  let need = blocks.reduce((n, b) => n + nameH + rowsOf(b.facts) * LINE_H + 10, 20);
  const maxLaur = bottom - top - 104; // leave room for the motivation
  // with many laureates, trim each one's facts to fit
  let keep = 99;
  while (need > maxLaur && keep > 1) { keep--; need = blocks.reduce((n, b) => n + nameH + rowsOf(b.facts.slice(0, keep)) * LINE_H + 10, 20); }
  const LH = ls.length ? Math.min(need, maxLaur) : 120;
  panel(c, RX, top, RW, LH);
  let ty = top + 12;
  if (noEco) {
    textN(c, 2, tx, ty, "Priset fanns inte än.", { v: 0 });
    textN(c, 1, tx, ty + 40, "Ekonomipriset instiftades 1968 och delas ut sedan 1969.", { v: 0 });
  } else if (!ls.length) {
    textN(c, 2, tx, ty, `Inget pris i ${cat.name.toLowerCase()} ${year}.`, { v: 0 });
    textN(c, 1, tx, ty + 40, "Ibland delas ett pris inte ut - till exempel under krigsåren,", { v: 0 });
    textN(c, 1, tx, ty + 56, "eller när inget arbete uppfyller kraven.", { v: 0 });
  }
  for (const { l, facts } of blocks) {
    const nameN = widthN(2, l.name) <= tw ? 2 : 1;
    textN(c, nameN, tx, ty, l.name, { bold: nameN === 1, v: 0 });
    ty += nameN === 2 ? nameH : 20;
    let col = 0;
    for (const [k, v, wide] of facts.slice(0, keep)) {
      if (ty + LINE_H > top + LH - 6) break;
      if (wide && col) { ty += LINE_H; col = 0; }
      const x = tx + col * colW, vw = (wide ? tw : colW) - 104;
      textN(c, 1, x, ty, k, { bold: true, v: 0 });
      let val = v;
      while (val.length > 3 && textWidth(val) > vw) val = val.slice(0, -2);
      if (val !== v) val = val.slice(0, -1) + "...";
      textN(c, 1, x + 104, ty, val, { v: 0 });
      if (wide || col) { ty += LINE_H; col = 0; } else col = 1;
    }
    if (col) ty += LINE_H;
    ty += 10;
  }

  const MY = top + LH + 8, MH = bottom - MY;
  panel(c, RX, MY, RW, MH);
  textN(c, 1, tx, MY + 10, "KOMMITTÉNS MOTIVERING", { bold: true, v: 0 });
  const motives = [...new Set(ls.map((l) => l.motivation).filter(Boolean))];
  if (!motives.length && p?.topMotivation) motives.push(p.topMotivation);
  const allText = motives.map((m) => `"${m.replace(/^["“]|["”]$/g, "")}"`);
  const room = MH - 40;
  const bigLines = allText.reduce((n, t) => n + wrap(t, Math.floor(tw / 2), 99).length, 0);
  const useBig = bigLines * 32 + (allText.length - 1) * 6 <= room;
  let my2 = MY + 30;
  for (const t of allText) {
    const lh2 = useBig ? 32 : LINE_H;
    for (const l of useBig ? wrap(t, Math.floor(tw / 2), 99) : wrap(t, tw, 99)) {
      if (my2 + lh2 > MY + MH - 6) break;
      textN(c, useBig ? 2 : 1, tx, my2, l, { v: 0 });
      my2 += lh2;
    }
    my2 += 6;
  }
  if (!motives.length) textN(c, 1, tx, my2, noEco ? "-" : "Inget pris - ingen motivering.", { v: 0 });

  const next = ci < 5 ? CATS[ci + 1].name : "ÅRET";
  statusBar(c, [
    { label: "ÅR", value: String(year) },
    { label: "KATEGORI", value: `${ci + 1}` },
    { label: "PRISTAGARE", value: String(ls.length) },
    { emblem: true },
    { label: "VECKA", value: String(week) },
    { label: "I MORGON", word: next },
  ]);
}

async function render(year, prizes, week, view, history = {}) {
  await loadFont();
  const c = createCanvas(W, H);
  if (view >= 6) renderOverview(c, year, prizes, week);
  else renderCategory(c, year, prizes, week, view, history);
  finish(c);
  return toPng(c);
}

// ---------------------------------------------------------------------------

async function main() {
  const nowMs = Date.now();
  const year = yearOf(nowMs);
  let prizes = null;
  let history = {};
  let fetchedAt = null;
  if (process.env.NOBEL_SAMPLE) {
    prizes = JSON.parse(await readFile(process.env.NOBEL_SAMPLE, "utf8"));
    if (process.env.NOBEL_HISTORY) history = JSON.parse(await readFile(process.env.NOBEL_HISTORY, "utf8"));
    fetchedAt = new Date(nowMs).toISOString();
  } else {
    const last = await lastFetch();
    if (last?.year === year && Array.isArray(last.prizes) && last.prizes.length && (nowMs - Date.parse(last.fetched_at)) < 24 * 3600000) {
      prizes = last.prizes;
      history = last.history ?? {};
      fetchedAt = last.fetched_at;
      console.log(`nobel: ${year} - reusing the fetch from ${fetchedAt}`);
    } else {
      try {
        prizes = await fetchYear(year);
        history = await fetchHistory(year);
        fetchedAt = new Date(nowMs).toISOString();
        console.log(`nobel: ${year} - ${prizes.length} prizes fetched`);
      } catch (err) {
        if (last?.year === year && last.prizes) { prizes = last.prizes; history = last.history ?? {}; fetchedAt = last.fetched_at; console.error(`nobel: fetch failed (${err.message}) - using the last data`); }
        else throw err;
      }
    }
  }
  const view = viewOf(nowMs);
  const png = await render(year, prizes, isoWeek(nowMs), view, history);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "nobel.png"), png);
  await writeFile(path.join(PUBLIC_DIR, "prizes.json"), JSON.stringify({ year, fetched_at: fetchedAt, prizes, history }));
  const data = {
    plugin: "nobel",
    year,
    view: view >= 6 ? "Hela året" : CATS[view].name.charAt(0) + CATS[view].name.slice(1).toLowerCase(),
    generated_at: fetchedAt,
    drawn_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/nobel.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  };
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify(data));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
