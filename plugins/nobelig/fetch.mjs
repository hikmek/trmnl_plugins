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

function masthead(c, left, rightText) {
  hrule(c, 6, W - 6, 8, 3);
  textN(c, 2, 14, 18, "NOBEL & IG NOBEL", { bold: true });
  textN(c, 1, 14 + widthN(2, "NOBEL & IG NOBEL", true) + 16, 30, left);
  right(c, W - 14, 30, rightText);
  hrule(c, 6, W - 6, 54, 1); hrule(c, 6, W - 6, 57, 1);
}
function section(c, x, y, w, label, tab = null) {
  let lx = x;
  if (tab) { const tw2 = textWidth(tab, true) + 12; fill(c, x, y - 3, tw2, LINE_H + 5); textN(c, 1, x + 6, y, tab, { bold: true, v: 0 }); lx = x + tw2 + 8; }
  textN(c, 1, lx, y, label, { bold: true });
  hrule(c, lx + textWidth(label, true) + 8, x + w, y + 8);
}

// ---- Monday-Saturday: one subject ----
function renderSubject(c, year, prizes, hist, ci, igYear, week) {
  const cat = CATS[ci];
  masthead(c, "", `Nobel ${year} · Ig Nobel ${igYear} · Nr ${ci + 1}/6 · Vecka ${week}`);
  const p = prizes?.find((q) => q.category === cat.key);
  const ls = p?.laureates ?? [];
  const noEco = cat.key === "Economic Sciences" && year < 1969;

  // ---- ARTIKEL 1: the Nobel Prize ----
  const LX = 14, LW = 600, top = 68;
  section(c, LX, top, LW, `I ${cat.sv.toUpperCase()} ${year}`, "NOBELPRISET");
  const FIG = 3, fw = MG * FIG; // the figure: 216 px
  const text = ls.map((l) => l.motivation).join(" ") + " " + (p?.topMotivation ?? "");
  let y = top + 26;
  const motives = [...new Set(ls.map((l) => unquote(l.motivation)).filter(Boolean))];
  if (!motives.length && p?.topMotivation) motives.push(unquote(p.topMotivation));
  if (noEco) { textN(c, 2, LX, y, "Priset fanns inte än", { bold: true }); y += 36; textN(c, 1, LX, y, "Ekonomipriset instiftades 1968 och delas ut sedan 1969."); y += 24; }
  else if (!ls.length) { textN(c, 2, LX, y, "Inget pris detta år", { bold: true }); y += 36; textN(c, 1, LX, y, "Ibland delas ett pris inte ut, till exempel under krigsåren."); y += 24; }
  else {
    // the motivation is the title, across the column: big when it fits in five lines
    const title = `"${motives.join(" / ")}"`;
    const big = wrap(title, Math.floor(LW / 2), 99);
    const lines = big.length <= 5 ? big : wrap(title, LW, 8);
    const n = big.length <= 5 ? 2 : 1;
    for (const t of lines) { textN(c, n, LX, y, t); y += n === 2 ? 30 : LINE_H; }
    y += 6;
  }
  // under the title: the authors to the left, the figure to the right
  const fx = LX + LW - fw - 4, fy = y + 4;
  figure(c, fx, fy, FIG, noEco ? "chart" : motifFor(cat.key, text));
  textN(c, 1, fx - 4, fy + fw + 6, "Fig. 1");
  const tw = fx - LX - 20;
  if (ls.length) {
    const insts = [...new Set(ls.map((l) => l.affiliation).filter(Boolean))];
    const authors = ls.map((l) => `${l.name}${l.affiliation ? ` [${insts.indexOf(l.affiliation) + 1}]` : ""}`).join(", ");
    for (const t of wrap(authors, tw - 20, 3)) { textN(c, 1, LX, y, t, { bold: true }); y += LINE_H; }
    insts.slice(0, 3).forEach((s2, k) => { for (const t of wrap(`[${k + 1}] ${s2}`, tw, 2)) { textN(c, 1, LX, y, t); y += LINE_H; } });
    y += 8;
  }
  // the data table
  section(c, LX, y, tw, "DATA");
  y += 22;
  const rows = [];
  for (const l of ls.slice(0, 3)) {
    const age = !l.org && yearOfDate(l.born) ? `${year - yearOfDate(l.born)} år` : l.org ? "organisation" : "-";
    const share = l.portion === "1" ? "hela" : l.portion ? l.portion : "-";
    rows.push([clip(l.name, 190), age, share, l.prizesTotal > 1 ? `${l.prizesTotal} Nobelpris` : ""]);
  }
  if (rows.length) {
    textN(c, 1, LX, y, "Pristagare", { bold: true }); textN(c, 1, LX + 200, y, "Ålder", { bold: true }); textN(c, 1, LX + 280, y, "Andel", { bold: true });
    y += LINE_H + 2; dotted(c, LX, LX + tw, y - 1); y += 2;
    for (const r of rows) { textN(c, 1, LX, y, r[0]); textN(c, 1, LX + 200, y, r[1]); textN(c, 1, LX + 280, y, r[2]); textN(c, 1, LX + 340, y, r[3]); y += LINE_H; }
    if (ls.length > 3) { textN(c, 1, LX, y, `+ ${ls.length - 3} till`); y += LINE_H; }
  }
  const money = [];
  if (p?.amount) money.push(`Prissumma ${kr(p.amount)}`);
  if (p?.amountToday) money.push(`i dag ca ${kr(p.amountToday)}`);
  if (money.length) { y += 4; for (const t of wrap(money.join(" · "), tw, 2)) { if (y + LINE_H > H - 10) break; textN(c, 1, LX, y, t); y += LINE_H; } }

  // ---- ARTIKEL 2: the Ig Nobel Prize in the same subject ----
  const RX = LX + LW + 16, RW = W - RX - 14;
  vrule(c, RX - 9, top, H - 10);
  const ig = igFor(cat, igYear);
  section(c, RX, top, RW, `${ig?.year ?? ""}`, "IG NOBELPRISET");
  let ry = top + 28;
  if (ig) {
    textN(c, 1, RX, ry, ig.cat.toUpperCase(), { bold: true }); ry += LINE_H + 6;
    for (const t of wrap(ig.what, Math.floor(RW / 2), 9)) { textN(c, 2, RX, ry, t); ry += 30; }
    ry += 6;
    for (const t of wrap(ig.who, RW, 3)) { textN(c, 1, RX, ry, t, { bold: true }); ry += LINE_H; }
    const s = 2, iw = MG * s, ix = RX + Math.round((RW - iw) / 2), iy = H - 10 - iw - 34;
    if (iy > ry + 6) figure(c, ix, iy, s, igMotif(ig.cat, ig.what));
    textN(c, 1, RX, H - 30, "Först skratta, sedan tänka.");
  } else textN(c, 1, RX, ry, `Inget Ig Nobelpris i ${cat.sv} ännu.`);

}

// ---- Sunday: the whole year ----
function renderYear(c, year, prizes, hist, igYear, week) {
  masthead(c, "Årets sammanfattning", `Nobel ${year} · Ig Nobel ${igYear} · Vecka ${week}`);
  const LX = 14, LW = 600, top = 68;
  section(c, LX, top, LW, `${year} - SEX SAMMANFATTNINGAR`, "NOBELPRISERNA");
  const cw = Math.floor((LW - 16) / 2), chh = 194;
  CATS.forEach((cat, i) => {
    const x = LX + (i % 2) * (cw + 16), y = top + 24 + Math.floor(i / 2) * (chh + 6);
    textN(c, 1, x, y, cat.name, { bold: true });
    const p = prizes?.find((q) => q.category === cat.key), ls = p?.laureates ?? [];
    let yy = y + LINE_H + 2;
    if (!ls.length) { textN(c, 1, x, yy, cat.key === "Economic Sciences" && year < 1969 ? "Fanns inte än (sedan 1969)." : "Inget pris detta år."); return; }
    textN(c, 1, x, yy, clip(ls.map((l) => l.name).join(", "), cw), { bold: true }); yy += LINE_H + 2;
    const m = unquote(ls[0].motivation || p.topMotivation);
    for (const t of wrap(m, cw, 9)) { textN(c, 1, x, yy, t); yy += LINE_H; }
  });
  // the Ig Nobel year
  const RX = LX + LW + 16, RW = W - RX - 14;
  vrule(c, RX - 9, top, H - 10);
  section(c, RX, top, RW, `${igYear}`, "IG NOBELPRISET");
  let ry = top + 24;
  for (const [cat, who, what] of IG[igYear]?.prizes ?? []) {
    if (ry + LINE_H * 2 > H - 10) break;
    textN(c, 1, RX, ry, cat.toUpperCase(), { bold: true }); ry += LINE_H;
    for (const t of wrap(what, RW, 3)) { textN(c, 1, RX, ry, t); ry += LINE_H; }
    ry += 4;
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
