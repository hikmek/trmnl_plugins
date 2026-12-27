// dodsriket: "Dödsrikets väder" - the weather in Lilla Gråboli as a film noir
// weather report from the land of the dead, in a Game Boy pixel take on the
// Day of the Dead / art deco / noir mood: a deco title band with a sunburst,
// one of seven skeleton characters of our own a day (Don Huesos, La Catrina,
// Pepe Taxi ...) whose props follow the weather, and the forecast in black
// deco tiles.
//
// Data: the finished forecast from forecast-gb (8 sources voting), read from
// public/forecast-gb/model.json written earlier in the same workflow run, or
// from GitHub Pages. No network of its own beyond that.
//
// Output (GitHub Pages):
//   public/dodsriket/data.json  <- TRMNL polls this (Polling URL)
//   public/dodsriket/vader.png  <- the picture, ?v=<md5> in data.json

import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { LINES, EL_LINES, elLevel } from "./lines.mjs";
import { drawIcon } from "./icons.mjs";
import { loadFont, createCanvas, drawText, fillRect, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "dodsriket");
const MODEL_FILE = path.join(__dirname, "..", "..", "public", "forecast-gb", "model.json");
const MODEL_URL = "https://hikmek.github.io/trmnl_plugins/forecast-gb/model.json";
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/dodsriket";
const TIMEZONE = "Europe/Stockholm";
const LAT = 57.835, LON = 12.3; // Lilla Gråboli

const W = 980;
const H = 680;

// ---------------------------------------------------------------------------
// Words

const NAMES = {
  klart: "Klart", "mest-klart": "Mest klart", halvklart: "Halvklart", "mycket-moln-sol": "Mycket moln", "mycket-moln": "Mycket moln",
  dimma: "Dimma", "latt-regnskur": "Lätt regnskur", regnskur: "Regnskur", "kraftig-regnskur": "Kraftig regnskur", askskur: "Åskskur",
  "latt-by-regn-sno": "Lätt by av regn och snö", "by-regn-sno": "By av regn och snö", "kraftig-by-sno-regn": "Kraftig by av snö och regn",
  "latt-snoby": "Lätt snöby", snoby: "Snöby", "kraftig-snoby": "Kraftig snöby", "latt-regn": "Lätt regn", regn: "Regn",
  "kraftigt-regn": "Kraftigt regn", "regn-med-aska": "Regn med åska", "latt-snoblandat-regn": "Lätt snöblandat regn",
  "snoblandat-regn": "Snöblandat regn", "kraftigt-snoblandat-regn": "Kraftigt snöblandat regn", "latt-snofall": "Lätt snöfall",
  snofall: "Snöfall", "ymnigt-snofall": "Ymnigt snöfall",
};
const nameOf = (s) => NAMES[s] ?? s ?? "";

// what kind of weather it is, for the props and the noir line
function kind(s = "") {
  if (/aska/.test(s)) return "aska";
  if (/snoblandat|regn-sno|sno-regn/.test(s)) return "blandat";
  if (/sno/.test(s)) return "sno";
  if (/skur/.test(s)) return "skur";
  if (/regn/.test(s)) return "regn";
  if (s === "dimma") return "dimma";
  if (/klart/.test(s)) return "klart";
  return "moln";
}

// the noir line: one of 14 per kind of weather (lines.mjs), changing every
// three hours
function pick(list, todayKey, ms, salt = 0) {
  const day = Math.round(Date.parse(`${todayKey}T12:00:00Z`) / 86400000);
  const block = Math.floor(Number(new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", hourCycle: "h23" }).format(ms)) / 3);
  return list[(((day * 8 + block) * 5 + salt) % list.length + list.length) % list.length];
}
const lineFor = (k, todayKey, ms) => pick(LINES[k] ?? LINES.moln, todayKey, ms);

const WEEKDAYS = ["söndag", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag"];
const MONTHS = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];
const weekday = (key) => WEEKDAYS[new Date(`${key}T12:00:00Z`).getUTCDay()];
const longDate = (key) => `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
const deg = (t) => (t === undefined || t === null || Number.isNaN(t) ? "-" : `${Math.round(t)}°`);
const DIRS = ["N", "NO", "O", "SO", "S", "SV", "V", "NV"];
const dirName = (fromDeg) => (fromDeg === undefined || fromDeg === null ? "" : DIRS[Math.round(fromDeg / 45) % 8]);

// ---------------------------------------------------------------------------
// Drawing helpers

function textN(c, n, x, y, text, { bold = false, v = 1 } = {}) {
  const w = textWidth(text, bold);
  if (n === 1) { drawText(c, x, y, text, { bold, v }); return w; }
  const tmp = createCanvas(w, LINE_H);
  drawText(tmp, 0, 0, text, { bold });
  for (let yy = 0; yy < LINE_H; yy++)
    for (let xx = 0; xx < w; xx++)
      if (tmp.px[yy * w + xx]) for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) setPixel(c, x + xx * n + dx, y + yy * n + dy, v);
  return w * n;
}
const widthN = (n, t, bold = false) => textWidth(t, bold) * n;
const centerText = (c, n, cx, y, t, o = {}) => textN(c, n, Math.round(cx - widthN(n, t, o.bold) / 2), y, t, o);

// draw an icon bitmap with n x n blocks
function putN(c, art, n, x, y, v = 1) {
  if (!art) return;
  for (let yy = 0; yy < art.h; yy++)
    for (let xx = 0; xx < art.w; xx++)
      if (art.bmp[yy * art.w + xx]) for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) setPixel(c, x + xx * n + dx, y + yy * n + dy, v);
}

// Digital temperature digits (same as forecast-gb)
const DIGI = {
  0: [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  1: ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  2: [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  3: ["#####", "...#.", "..#..", "...#.", "....#", "#...#", ".###."],
  4: ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  5: ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  6: ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
  7: ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  8: [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  9: [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
  "-": ["....", "....", "....", "####", "....", "....", "...."],
  "°": [".##.", "#..#", "#..#", ".##.", "....", "....", "...."],
};
const digiChars = (t) => [...`${Math.round(t)}°`];
function digiTemp(c, n, x, y, t, v = 1) {
  for (const ch of digiChars(t)) {
    const g = DIGI[ch];
    g.forEach((row, yy) => [...row].forEach((p, xx) => { if (p === "#") for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) setPixel(c, x + xx * n + dx, y + yy * n + dy, v); }));
    x += (g[0].length + 1) * n;
  }
}

// Art deco title letters: tall and geometric, crossbars set high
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
};
DECO["Ö"] = DECO.O; DECO["Ä"] = DECO.A;
const decoWidth = (s) => [...s].reduce((w, ch) => w + (ch === " " ? 4 : DECO[ch][0].length + 1), -1);
function decoTitle(c, n, s, x, y, v) {
  for (const ch of s) {
    if (ch === " ") { x += 4 * n; continue; }
    const g = DECO[ch];
    const dot = (gx, gy) => fillRect2(c, x + gx * n, y + gy * n, n, n, v);
    g.forEach((row, gy) => [...row].forEach((p, gx) => p === "#" && dot(gx, gy)));
    if (ch === "Ö" || ch === "Ä") { dot(1, -2); dot(3, -2); }
    x += (g[0].length + 1) * n;
  }
}
// fillRect that can paint paper as well as ink
function fillRect2(c, x, y, w, h, v = 1) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) setPixel(c, xx, yy, v);
}
function dotted(c, x0, x1, y, v = 1) {
  for (let x = x0; x < x1; x += 4) fillRect2(c, x, y, 2, 2, v);
}
// a black deco tile with stepped (cut) corners and a thin inner line
function decoTile(c, x, y, w, h) {
  fillRect2(c, x + 6, y, w - 12, h, 1);
  fillRect2(c, x, y + 6, w, h - 12, 1);
  fillRect2(c, x + 3, y + 3, w - 6, h - 6, 1);
  for (let xx = x + 8; xx < x + w - 8; xx++) { setPixel(c, xx, y + 4, 0); setPixel(c, xx, y + h - 5, 0); }
  for (let yy = y + 8; yy < y + h - 8; yy++) { setPixel(c, x + 4, yy, 0); setPixel(c, x + w - 5, yy, 0); }
}

// ---------------------------------------------------------------------------
// The weatherman: our own skeleton, Don Huesos, drawn on a chunky grid

const GW = 66, GH = 80, GPX = 5;

// The cast - our own characters, one a day in turn; all of them carry the
// right props for the weather (umbrella, scarf, sunglasses, lantern, paper).
export const CAST = [
  { name: "Don Huesos", title: "dödsrikets väderman", hat: "fedora", clothes: "trench" },
  { name: "La Catrina", title: "dam på promenad", hat: "flowers", clothes: "dress", skull: "catrina" },
  { name: "Pepe Taxi", title: "chaufför på nattskiftet", hat: "cap", clothes: "taxi" },
  { name: "Kapten Revben", title: "sjöman i hamnen", hat: "captain", clothes: "sailor" },
  { name: "Maestro Tangent", title: "pianist på kasinot", hat: "tophat", clothes: "tails" },
  { name: "Nattvakten Knota", title: "vakt på stadens gator", hat: "kepi", clothes: "cape" },
  { name: "Lilla Skallen", title: "som just fått pulka", hat: "beanie", clothes: "puffer" },
];
const START = "2026-12-22";

function drawWeatherman(k, night, castIndex) {
  const px = new Uint8Array(GW * GH).fill(1); // a black noir backdrop
  const set = (x, y, v) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < GW && y < GH) px[y * GW + x] = v; };
  const ell = (cx, cy, rx, ry, v) => { for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) set(cx + x, cy + y, v); };
  const rect = (x0, y0, x1, y1, v) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, v); };
  const checker = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, (x + y) % 2 ? 1 : 0); };
  let seed = 1313;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

  // the deco arch: stepped top, double line
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const step = y < 4 ? (x < 22 || x > 43) : y < 8 ? (x < 12 || x > 53) : y < 12 ? (x < 5 || x > 60) : false;
    const edge = x <= 1 || x >= GW - 2 || y >= GH - 2;
    if (step || edge) set(x, y, 0);
  }
  for (let x = 22; x <= 43; x++) set(x, 4, 1);

  // the sky behind him
  if (k === "klart") {
    if (night) { ell(52, 18, 5, 5, 0); ell(54, 16, 4, 4, 1); for (let i = 0; i < 10; i++) set(6 + rnd() * 54, 13 + rnd() * 20, 0); }
    else { ell(52, 19, 4, 4, 0); for (let a = 0; a < 8; a++) { const t = (a * Math.PI) / 4; for (let r = 6; r <= 8; r++) set(52 + Math.cos(t) * r, 19 + Math.sin(t) * r, 0); } }
  }
  if (k === "regn" || k === "skur" || k === "aska" || k === "blandat")
    for (let i = 0; i < 70; i++) { const x = 3 + rnd() * 60, y = 13 + rnd() * 76; set(x, y, 0); set(x - 1, y + 1, 0); }
  if (k === "sno" || k === "blandat")
    for (let i = 0; i < 60; i++) set(3 + rnd() * 60, 13 + rnd() * 76, 0);
  if (k === "dimma") for (const y0 of [30, 44, 58, 72, 84]) for (let x = 3; x < 63; x++) if ((x + y0) % 2 === 0) set(x, y0 + (x % 7 === 0 ? 1 : 0), 0);
  if (k === "aska") for (const [x, y] of [[54, 14], [53, 15], [52, 16], [53, 17], [54, 18], [53, 19], [52, 20], [51, 21], [52, 22]]) { set(x, y, 0); set(x + 1, y, 0); }
  if (k === "moln") { ell(10, 15, 6, 2, 0); ell(14, 13, 4, 2, 0); ell(53, 16, 6, 2, 0); ell(57, 14, 4, 2, 0); } // clouds up high, clear of the hats

  const cx = 33;
  const who = CAST[castIndex];

  // ---- clothes, from the shoulders down ----
  const coat = (pat, widen = 4) => {
    for (let y = 50; y < GH - 2; y++) {
      const hw = 13 + Math.floor((y - 50) / widen);
      for (let x = cx - hw; x <= cx + hw; x++) {
        const v = pat === "check" ? ((x + y) % 2 ? 1 : 0)
          : pat === "dark" ? ((x % 4 === 0 && y % 4 === 0) ? 0 : 1)
          : pat === "light" ? ((x % 2 === 0 && y % 2 === 0) ? 1 : 0)
          : pat === "stripes" ? (y % 3 === 0 ? 1 : 0)
          : pat === "quilt" ? (y % 5 === 0 ? 1 : (x + y) % 2 ? 1 : 0) : 0;
        set(x, y, v);
      }
      set(cx - hw - 1, y, 0); set(cx + hw + 1, y, 0);
    }
  };
  const lapels = () => { for (let y = 50; y < 64; y++) { const d = y - 50; for (let t = 0; t <= 2; t++) { set(cx - 3 - Math.floor(d / 2) + t, y, 0); set(cx + 3 + Math.floor(d / 2) - t, y, 0); } } };
  const bowTie = (v = 0) => { for (let d = 0; d <= 3; d++) for (let t = -d; t <= d; t++) { set(cx - 4 + d, 49 + t, v); set(cx + 4 - d, 49 + t, v); } set(cx, 49, v); };
  const buttons = (xs, v = 0) => { for (const y of [56, 62, 68, 74]) for (const x of xs) set(cx + x, y, v); };

  if (who.clothes === "trench") {
    coat("check"); lapels(); rect(cx - 2, 50, cx + 2, GH - 3, 1);
    rect(cx - 18, 66, cx + 18, 67, 0); rect(cx - 2, 65, cx + 2, 68, 1); set(cx, 66, 0); set(cx, 67, 0);
    for (const y of [72, 78]) { set(cx - 5, y, 0); set(cx + 5, y, 0); }
    bowTie();
  } else if (who.clothes === "dress") {
    // a long light dress, a scalloped lace collar and a flower at the waist
    coat("light", 2);
    for (let x = cx - 14; x <= cx + 14; x++) { set(x, 50, 0); set(x, 51, 0); if (x % 3 === 0) set(x, 52, 0); }
    for (let x = cx - 16; x <= cx + 16; x++) set(x, 66, x % 2 ? 0 : 1);
    ell(cx + 6, 66, 2, 2, 0); set(cx + 6, 66, 1);
    for (let y = 70; y < GH - 3; y += 6) for (let x = cx - 20; x <= cx + 20; x += 6) set(x + (y % 12 ? 3 : 0), y, 0); // little dots
  } else if (who.clothes === "taxi") {
    // a dark driver's jacket, a light shirt, a badge and a row of buttons
    coat("dark"); rect(cx - 3, 50, cx + 3, 58, 0); for (let y = 50; y <= 58; y++) set(cx, y, 1);
    rect(cx - 12, 56, cx - 7, 60, 0); rect(cx - 11, 57, cx - 8, 59, 1); set(cx - 10, 58, 0); // badge
    buttons([4]);
  } else if (who.clothes === "sailor") {
    // a striped jumper under an open double-breasted pea coat
    coat("dark"); for (let y = 50; y < GH - 3; y++) for (let x = cx - 5; x <= cx + 5; x++) set(x, y, y % 3 === 0 ? 1 : 0);
    buttons([-8, 8]); buttons([-11, 11]);
    for (let x = cx - 8; x <= cx + 8; x++) set(x, 50, 0); set(cx - 9, 51, 0); set(cx + 9, 51, 0); // collar
  } else if (who.clothes === "tails") {
    // a black tailcoat, a white shirt front and a white bow tie
    coat("dark", 3); rect(cx - 5, 50, cx + 5, GH - 3, 0);
    for (const y of [56, 62, 68]) set(cx, y, 1);
    for (let y = 50; y < 70; y++) { set(cx - 6 - Math.floor((y - 50) / 3), y, 1); set(cx + 6 + Math.floor((y - 50) / 3), y, 1); }
    bowTie(1); set(cx - 3, 49, 0); set(cx + 3, 49, 0);
  } else if (who.clothes === "cape") {
    // the night watchman's long dark cape, clasped, with a whistle on a chain
    coat("dark", 2); for (let y = 50; y < GH - 3; y++) set(cx, y, (y % 6) ? 1 : 0);
    rect(cx - 2, 50, cx + 2, 52, 0); set(cx, 51, 1);
    for (let t = 0; t <= 8; t++) set(cx + 2 + t, 52 + t, t % 2 ? 0 : 1); rect(cx + 10, 60, cx + 13, 62, 0); // whistle
  } else if (who.clothes === "puffer") {
    // the little one: a quilted puffer jacket and mittens
    coat("quilt", 6); for (let y = 50; y < GH - 3; y++) set(cx, y, 1);
    rect(cx - 6, 50, cx + 6, 51, 0);
  }
  // neck bones
  rect(cx - 1, 44, cx + 1, 47, 0); set(cx, 45, 1);

  // ---- the skull ----
  ell(cx, 32, 11, 11, 0);
  rect(cx - 7, 38, cx + 7, 44, 0);
  for (const [ex, ey] of [[cx - 5, 31], [cx + 5, 31]]) ell(ex, ey, 3, 3, 1);
  set(cx - 5, 31, 0); set(cx + 5, 31, 0);
  set(cx, 36, 1); set(cx - 1, 37, 1); set(cx + 1, 37, 1);
  for (let x = cx - 6; x <= cx + 6; x++) set(x, 41, 1);
  for (const x of [cx - 4, cx - 2, cx, cx + 2, cx + 4]) set(x, 40, 1), set(x, 42, 1);
  set(cx - 7, 40, 1); set(cx + 7, 40, 1);
  for (const [x, y] of [[cx - 10, 35], [cx - 9, 37], [cx + 10, 35], [cx + 9, 37]]) set(x, y, 1);
  if (who.skull === "catrina") {
    // painted skull: petals round the eyes and a flower on the forehead
    for (const ex of [cx - 5, cx + 5]) for (let a = 0; a < 8; a++) { const t = (a * Math.PI) / 4; if (a % 2 === 0) set(ex + Math.round(Math.cos(t) * 4.6), 31 + Math.round(Math.sin(t) * 4.6), 1); }
    ell(cx, 25, 1, 1, 1); set(cx, 25, 0);
    set(cx - 11, 40, 0); set(cx - 11, 41, 1); set(cx + 11, 40, 0); set(cx + 11, 41, 1); // earrings
  }

  // ---- headwear ----
  const brim = (hw, y = 23) => { for (let x = cx - hw; x <= cx + hw; x++) { set(x, y, 0); set(x, y + 1, 1); } };
  if (who.hat === "fedora") {
    checker(cx - 9, 13, cx + 9, 22);
    for (let x = cx - 9; x <= cx + 9; x++) set(x, 13, 0);
    set(cx - 2, 14, 0); set(cx + 2, 14, 0); for (let x = cx - 1; x <= cx + 1; x++) set(x, 15, 0);
    for (let x = cx - 9; x <= cx + 9; x++) { set(x, 20, 0); set(x, 21, x % 2 ? 0 : 1); }
    brim(16); set(cx - 9, 22, 0); set(cx + 9, 22, 0); for (let y = 14; y < 23; y++) { set(cx - 10, y, 0); set(cx + 10, y, 0); }
    set(cx - 17, 22, 0); set(cx + 17, 22, 0);
  } else if (who.hat === "flowers") {
    // a very wide hat heaped with flowers and a tall plume
    ell(cx, 22, 24, 3, 0); for (let x = cx - 22; x <= cx + 22; x++) set(x, 22, x % 3 ? 0 : 1);
    ell(cx, 18, 10, 5, 0);
    for (const [fx, fy] of [[cx - 8, 16], [cx - 2, 13], [cx + 5, 15], [cx + 11, 18], [cx - 13, 19]]) { ell(fx, fy, 3, 3, 0); for (let a = 0; a < 6; a++) { const t = (a * Math.PI) / 3; set(fx + Math.round(Math.cos(t) * 2), fy + Math.round(Math.sin(t) * 2), 1); } set(fx, fy, 1); }
    for (let t = 0; t < 12; t++) { set(cx + 14 + t / 2, 15 - t, 0); if (t % 2) set(cx + 15 + t / 2, 15 - t, 0); }
  } else if (who.hat === "cap") {
    // a driver's flat cap with a visor to the side
    ell(cx, 20, 11, 6, 0); checker(cx - 9, 17, cx + 9, 21);
    for (let x = cx - 11; x <= cx + 11; x++) set(x, 23, 0);
    for (let x = cx + 4; x <= cx + 17; x++) { set(x, 24, 0); set(x, 25, x < cx + 15 ? 0 : 1); }
  } else if (who.hat === "captain") {
    // a captain's cap: white top, dark band, a little anchor, a shiny visor
    rect(cx - 12, 14, cx + 12, 18, 0); for (let x = cx - 12; x <= cx + 12; x++) set(x, 13, x % 2 ? 0 : 1); // white top with a stitched edge
    set(cx - 13, 15, 1); set(cx + 13, 15, 1); rect(cx - 10, 19, cx + 10, 22, 1); for (let x = cx - 10; x <= cx + 10; x++) set(x, 22, 0);
    set(cx, 19, 0); set(cx, 20, 0); set(cx, 21, 0); set(cx - 1, 21, 0); set(cx + 1, 21, 0); set(cx - 1, 19, 0); set(cx + 1, 19, 0); // anchor
    for (let x = cx - 9; x <= cx + 9; x++) { set(x, 23, 1); set(x, 24, x % 2 ? 1 : 0); }
  } else if (who.hat === "tophat") {
    // a tall top hat
    checker(cx - 8, 3, cx + 8, 21); for (let y = 3; y <= 21; y++) { set(cx - 9, y, 0); set(cx + 9, y, 0); }
    for (let x = cx - 8; x <= cx + 8; x++) { set(x, 3, 0); set(x, 18, 0); set(x, 19, 1); set(x, 20, 0); }
    brim(14);
  } else if (who.hat === "kepi") {
    // the watchman's kepi with a star badge
    rect(cx - 9, 13, cx + 9, 22, 1); for (let y = 13; y <= 22; y++) { set(cx - 10, y, 0); set(cx + 10, y, 0); }
    for (let x = cx - 9; x <= cx + 9; x++) { set(x, 13, 0); set(x, 21, 0); }
    for (const [x, y] of [[0, -2], [-1, -1], [0, -1], [1, -1], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [-1, 1], [1, 1]]) set(cx + x, 17 + y, 0);
    for (let x = cx - 10; x <= cx + 4; x++) set(x, 23, 0);
  } else if (who.hat === "beanie") {
    // a striped knit beanie with a big pompom
    for (let y = 13; y <= 22; y++) for (let x = cx - 11; x <= cx + 11; x++) if ((x - cx) * (x - cx) / 121 + (y - 22) * (y - 22) / 81 <= 1) set(x, y, y % 3 === 0 ? 1 : 0); // only the top half: the eyes stay free
    for (let x = cx - 11; x <= cx + 11; x++) { set(x, 23, 0); set(x, 24, x % 2 ? 0 : 1); }
    ell(cx, 11, 3, 3, 0); set(cx - 1, 10, 1); set(cx + 1, 12, 1);
  }

  // props
  const armR = () => { // his right arm (our left), raised to hold something
    for (let t = 0; t <= 12; t++) { set(cx - 15 - t / 3, 56 - t, 0); set(cx - 16 - t / 3, 56 - t, 0); set(cx - 14 - t / 3, 56 - t, (t % 2)); }
    ell(cx - 20, 42, 2, 2, 0); // the bony hand
  };
  if (k === "regn" || k === "skur" || k === "aska" || k === "blandat") {
    armR();
    // a big black umbrella with paper ribs over his hat
    for (let y = -10; y <= 0; y++) for (let x = -20; x <= 20; x++) if (x * x + (y * 2) * (y * 2) <= 400) set(cx - 6 + x, 12 + y, 1);
    for (let x = -20; x <= 20; x++) if ((x * x + 0) <= 400) set(cx - 6 + x, 12, 0);
    for (const x of [-20, -12, -4, 4, 12, 20]) for (let y = 0; y <= 2; y++) set(cx - 6 + x, 12 - y, 0);
    for (let y = 0; y <= 10; y++) { const xx = cx - 6 + Math.round(-Math.sqrt(Math.max(0, 400 - (y * 2) * (y * 2)))); set(xx, 12 - y, 0); set(2 * (cx - 6) - xx, 12 - y, 0); }
    for (let y = 2; y <= 10; y++) { set(cx - 6, 2 + y, 0); } // shaft... down to the hand
    for (let y = 12; y <= 40; y++) set(cx - 6 - Math.round((y - 12) * 0.5), y, 0);
  } else if (k === "sno") {
    // a striped scarf and snow on the brim
    for (let x = cx - 8; x <= cx + 8; x++) { set(x, 46, 0); set(x, 47, x % 2 ? 1 : 0); }
    for (let y = 47; y <= 60; y++) set(cx + 8, y, y % 2 ? 0 : 1), set(cx + 9, y, 0);
    for (let x = cx - 15; x <= cx + 15; x += 2) set(x, 22, 0);
    for (let x = cx - 8; x <= cx + 8; x += 3) set(x, 12, 0);
  } else if (k === "klart") {
    // clear weather: dark round sunglasses, day or night - he's that kind of skeleton
    for (const ex of [cx - 5, cx + 5]) { ell(ex, 31, 4, 3, 1); set(ex - 2, 30, 0); }
    for (let x = cx - 1; x <= cx + 1; x++) set(x, 30, 1);
    set(cx - 10, 30, 1); set(cx + 10, 30, 1);
  } else if (k === "dimma") {
    armR();
    // a lantern in his hand
    rect(cx - 23, 35, cx - 17, 41, 0); rect(cx - 22, 36, cx - 18, 40, 1); ell(cx - 20, 38, 1, 1, 0);
    for (let x = cx - 22; x <= cx - 18; x++) set(x, 34, 0); set(cx - 20, 33, 0);
  } else {
    // cloudy: the evening paper under his arm
    rect(cx + 11, 56, cx + 22, 70, 0);
    for (const y of [59, 61, 63, 65, 67]) for (let x = cx + 13; x <= cx + 20; x++) if (x % 3) set(x, y, 1);
    for (let x = cx + 13; x <= cx + 20; x++) set(x, 57, 1);
  }

  // marigold petals at his feet
  for (let i = 0; i < 9; i++) {
    const x = 6 + i * 7 + Math.floor(rnd() * 3), y = GH - 6 + Math.floor(rnd() * 2);
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) set(x + dx, y + dy, 0);
    set(x, y, 1);
  }
  return px;
}

// who reports today: in turn from START, DODSRIKET_CAST=0..6 to test
function castOf(todayKey) {
  if (process.env.DODSRIKET_CAST) return Number(process.env.DODSRIKET_CAST) % CAST.length;
  const d = Math.round((Date.parse(`${todayKey}T12:00:00Z`) - Date.parse(`${START}T12:00:00Z`)) / 86400000);
  return ((d % CAST.length) + CAST.length) % CAST.length;
}

// Is the sun down in Lilla Gråboli right now? (the sun's height from the
// usual solar position formula - below -0.83° means after sunset)
function isNight(ms) {
  const rad = Math.PI / 180;
  const d = ms / 86400000 - 10957.5; // days since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = (gmst * 15 + LON) * rad - ra;
  const alt = Math.asin(Math.sin(LAT * rad) * Math.sin(dec) + Math.cos(LAT * rad) * Math.cos(dec) * Math.cos(ha));
  return alt / rad < -0.83;
}

// ---------------------------------------------------------------------------
// The moon: its phase from the date alone (a mean synodic month counted from
// a known new moon, 6 Jan 2000 18:14 UTC - good to well under a day)

const SYNODIC = 29.530588853;
function moonOf(ms) {
  const age = ((((ms - Date.UTC(2000, 0, 6, 18, 14)) / 86400000) % SYNODIC) + SYNODIC) % SYNODIC;
  const phase = age / SYNODIC; // 0 new, 0.5 full
  const lit = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const name = phase < 0.03 || phase > 0.97 ? "Nymåne" : phase < 0.22 ? "Ny skära" : phase < 0.28 ? "Halvmåne" : phase < 0.47 ? "Växande" : phase < 0.53 ? "FULLMÅNE" : phase < 0.72 ? "Avtagande" : phase < 0.78 ? "Halvmåne" : "Nedan";
  return { age, phase, lit, name, full: phase >= 0.47 && phase < 0.53 };
}
// the moon as pixels: the lit part light, the dark part a ring and dust,
// waxing lit from the right (as seen from Sweden)
function drawMoon(c, cx, cy, n, moon) {
  const R = 13, D = 28, phi = 2 * Math.PI * moon.phase;
  const craters = [[-4, -5, 2], [5, -2, 3], [-2, 5, 2], [6, 6, 1.5], [-7, 1, 1.5]];
  for (let gy = 0; gy < D; gy++) for (let gx = 0; gx < D; gx++) {
    const x = (gx - 13.5) / R, y = (gy - 13.5) / R, r2 = x * x + y * y;
    if (r2 > 1) continue;
    const t = Math.cos(phi) * Math.sqrt(1 - y * y);
    const lit = moon.phase < 0.5 ? x > t : x < -t;
    let white;
    if (lit) white = !craters.some(([a, b, rr]) => (gx - 13.5 - a) ** 2 + (gy - 13.5 - b) ** 2 <= rr * rr);
    else white = r2 > 0.84; // the dark side: just its rim
    if (white) fillRect2(c, cx - 14 * n + gx * n, cy - 14 * n + gy * n, n, n, 0);
  }
}
// what the skeletons say when the moon is full (our own lines)
const FULLMOON_LINES = [
  "Fullmåne i natt. Benen lyser som nyputsat porslin.",
  "Fullmåne. Varulvarna ringer och vill låna kammen.",
  "Månen är full. Inte jag. Inte än.",
  "Fullmåne över Gråboli. Skuggorna jobbar övertid.",
  "Full måne, tomma ögonhålor. Perfekt utsikt.",
  "I natt lyser månen. Ingen behöver lykta i graven.",
  "Fullmåne. Kyrkogården har öppet hus.",
  "Månen är rund som en skalle. Jag tar det personligt.",
  "Fullmåne betyder dans. Revbenen skramlar i takt.",
  "Full måne. Det är nu vi skelett ser bäst ut.",
  "Fullmåne i kväll. Ta på dig ditt vitaste ben.",
  "Månen är full och himlen bjuder. Skål i tomma glas.",
  "Fullmåne. Även de döda får svårt att sova.",
  "Månen stirrar. Jag stirrar tillbaka. Ingen blinkar.",
];

// ---------------------------------------------------------------------------
// The picture

async function render(m) {
  const nowMs = process.env.DODSRIKET_NOW ? Date.parse(process.env.DODSRIKET_NOW) : Date.now();
  await loadFont();
  const c = createCanvas(W, H);
  const now = m.now ?? {};
  const k = kind(now.status);
  const night = isNight(nowMs);

  // ---- top: a black deco band with a sunburst and the title ----
  const BAND = 116;
  fillRect2(c, 0, 0, W, BAND, 1);
  const sx = W / 2, sy = BAND + 40;
  for (let y = 0; y < BAND; y++)
    for (let x = 0; x < W; x++) {
      const a = Math.atan2(y - sy, x - sx);
      const ray = Math.floor(((a + Math.PI) / Math.PI) * 36) % 2 === 0;
      if (ray && (x >> 1) % 2 === 0 && (y >> 1) % 2 === 0) setPixel(c, x, y, 0);
    }
  const title = "DÖDSRIKETS VÄDER", n = 6;
  const tw = decoWidth(title) * n, tx = Math.round((W - tw) / 2), ty = 24;
  fillRect2(c, tx - 14, ty - 18, tw + 28, 10 * n + 26, 1); // black plate under the letters
  decoTitle(c, n, title, tx, ty, 0);
  for (const x of [tx - 10, tx + tw + 6]) for (let y = ty; y < ty + 10 * n; y += 6) fillRect2(c, x, y, 4, 3, 0); // deco dashes
  fillRect2(c, 0, BAND - 6, W, 2, 0);
  const sub = `Prognos från andra sidan - ${m.location ?? "Lilla Gråboli"}, ${weekday(m.today)} ${longDate(m.today)}`;
  const subW = widthN(1, sub);
  fillRect2(c, Math.round(W / 2 - subW / 2) - 10, BAND - 28, subW + 20, 22, 1); // black plate under the line
  centerText(c, 1, W / 2, BAND - 25, sub, { v: 0 });

  // ---- left: Don Huesos under his deco arch ----
  const ci = castOf(m.today);
  const px = drawWeatherman(k, night, ci);
  const LX = 6, LY = BAND + 4;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) if (px[y * GW + x]) fillRect2(c, LX + x * GPX, LY + y * GPX, GPX, GPX, 1);
  const RX = LX + GW * GPX + 18, RW = W - RX;

  // ---- under him: today's electricity price in SE3, with a dark joke ----
  {
    const bx = LX, by = LY + GH * GPX + 4, bw = GW * GPX, bh = H - by;
    decoTile(c, bx, by, bw, bh);
    const FR = 2 * 11 + 6; // the skull frame's width
    let ey = by + FR + 2;
    const ex = bx + FR + 4, ew = bw - 2 * FR - 8;
    textN(c, 1, ex, ey, "ELPRIS SE3", { bold: true, v: 0 });
    const unit = "öre/kWh";
    textN(c, 1, ex + ew - textWidth(unit), ey, unit, { v: 0 });
    ey += LINE_H;
    const el = m.elToday;
    textN(c, 1, ex, ey, el ? `I dag: låg ${Math.round(el.lo)}, snitt ${Math.round(el.avg)}, hög ${Math.round(el.hi)}` : "I dag: inga priser än", { v: 0 });
    ey += LINE_H;
    const tm = (m.days ?? []).find((d) => d.key === m.tomorrowKey)?.el;
    if (tm) { textN(c, 1, ex, ey, `I morgon: snitt ${Math.round(tm.avg)} (${Math.round(tm.lo)}-${Math.round(tm.hi)})`, { v: 0 }); ey += LINE_H; }
    // a frame of little skulls all the way round, every one different
    const SKULLS = [
      ["...........", "...........", "...........", "...#####...", "..#######..", ".##.###.##.", ".##.###.##.", ".####.####.", "..#######..", "...#.#.#...", "...#####..."], // plain
      ["...........", "...........", "...........", "...#####...", "..#######..", ".##.#######", ".##.###...#", ".####.####.", "..#######..", "...#.#.#...", "...#####..."], // winking
      ["....###....", "...#.#.#...", "....###....", "...#####...", "..#######..", ".##.###.##.", ".##.###.##.", ".####.####.", "..#######..", "...#.#.#...", "...#####..."], // a flower on top
      ["...#####...", "...#####...", ".#########.", "...#####...", "..#######..", ".##.###.##.", ".##.###.##.", ".####.####.", "..#######..", "...#.#.#...", "...#####..."], // top hat
      ["....###....", "...#####...", "###########", "...#####...", "..#######..", ".##.###.##.", ".##.###.##.", ".####.####.", "..#######..", "...#.#.#...", "...#####..."], // sombrero
      ["...........", "...........", "##.........", "..#######..", ".#########.", ".#..####.##", ".#..####.##", ".####.####.", "..#######..", "...#.#.#...", "...#####..."], // eye patch
      ["...........", "...........", "...........", "...##.##...", "..###.###..", ".##.#.#.##.", ".##.###.##.", ".####.####.", "..#######..", "...#...#...", "...#####..."], // cracked, a tooth gone
      ["....#......", "....#......", "...###.....", "...#####...", "#.#######.#", ".##.###.##.", ".##.###.##.", "#####.#####", "..#######..", "#..#.#.#..#", "...#####..."], // a candle and crossbones
    ];
    {
      const sz = 2, S = 11 * sz, inset = 3;
      const spots = [];
      const along = (len) => { const n = Math.max(2, Math.floor((len - 2 * inset) / (S + 4)) + 1); return [...Array(n)].map((_, i) => inset + Math.round((i * (len - 2 * inset - S)) / (n - 1))); };
      const xs = along(bw), ys = along(bh);
      for (const x of xs) spots.push([bx + x, by + inset]); // top, left to right
      for (const y of ys.slice(1)) spots.push([bx + bw - inset - S, by + y]); // right, down
      for (const x of xs.slice(0, -1).reverse()) spots.push([bx + x, by + bh - inset - S]); // bottom, right to left
      for (const y of ys.slice(1, -1).reverse()) spots.push([bx + inset, by + y]); // left, up
      spots.forEach(([sx, sy], i) => {
        const g = SKULLS[i % SKULLS.length];
        g.forEach((row, yy) => [...row].forEach((ch, xx) => ch === "#" && fillRect2(c, sx + xx * sz, sy + yy * sz, sz, sz, 0)));
      });
    }
    const lvl = elLevel(el?.avg);
    if (lvl) for (const l of wrap(`"${pick(EL_LINES[lvl], m.today, nowMs, 3)}"`, ew, tm ? 2 : 3)) { textN(c, 1, ex, ey, l, { v: 0 }); ey += LINE_H; }
  }

  // ---- right: now ----
  let y = BAND + 10;
  textN(c, 2, RX, y, `Nu, kl ${now.hour ?? "--"}`, { bold: true });
  y += 38;
  const icon = drawIcon(now.status, night);
  const tileW = 104, tileH = 124, wxX = W - 2 * tileW - 12;
  decoTile(c, wxX, y, tileW, tileH);
  if (icon) putN(c, icon, 3, wxX + Math.round((tileW - icon.w * 3) / 2), y + Math.round((tileH - icon.h * 3) / 2), 0);
  // the moon tonight, beside the weather
  const moon = moonOf(nowMs);
  decoTile(c, W - tileW, y, tileW, tileH);
  drawMoon(c, W - tileW / 2, y + 52, 3, moon);
  centerText(c, 1, W - tileW / 2, y + tileH - 24, moon.name, { bold: moon.full && textWidth(moon.name, true) <= tileW - 14, v: 0 });
  digiTemp(c, 10, RX, y + 8, now.temp ?? 0);
  y += 86;
  textN(c, 2, RX, y, `Känns som ${deg(now.feels)}`);
  y += 44;
  textN(c, 2, RX, y, nameOf(now.status), { bold: true });
  y += 36;
  // at full moon the reporter talks about the moon instead of the weather
  const said = moon.full ? pick(FULLMOON_LINES, m.today, nowMs, 7) : lineFor(k, m.today, nowMs);
  for (const l of wrap(`"${said}"`, Math.floor((RW - 8) / 2), 2)) { textN(c, 2, RX, y, l); y += 32; }
  y += 4;
  dotted(c, RX, W, y);
  y += 10;

  // ---- the rest of the day and night, in four deco tiles ----
  const ps = (m.periods ?? []).slice(0, 4);
  const pw = Math.floor(RW / 4);
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], x0 = RX + i * pw;
    decoTile(c, x0, y, pw - 8, 114);
    centerText(c, 1, x0 + (pw - 8) / 2, y + 8, p.name, { bold: true, v: 0 });
    const pi = drawIcon(p.status, p.name === "Natt" || p.name === "Kväll");
    putN(c, pi, 2, Math.round(x0 + (pw - 8) / 2 - pi.w), y + 27, 0);
    centerText(c, 1, x0 + (pw - 8) / 2, y + 92, `${deg(p.temp)}  ${Math.round(p.wind ?? 0)} m/s`, { v: 0 });
  }
  y += 120;

  // ---- the coming days ----
  const ds = (m.days ?? []).slice(0, 5);
  const dw = Math.floor(RW / 5);
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i], cx = RX + i * dw + dw / 2;
    centerText(c, 1, cx, y, weekday(d.key).slice(0, 3).toUpperCase(), { bold: true });
    const di = drawIcon(d.status, false);
    putN(c, di, 2, Math.round(cx - di.w), y + 18);
    centerText(c, 1, cx, y + 86, `${deg(d.lo)}/${deg(d.hi)}`);
  }
  y += 106;
  dotted(c, RX, W, y);
  // who reported, and when the weather data was fetched (forecast-gb's time)
  const at = m.generated_at ? new Date(m.generated_at) : new Date();
  const hm = new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(at);
  const atDay = new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(at);
  const when = atDay === m.today ? `kl ${hm}` : `${Number(atDay.slice(8, 10))}/${Number(atDay.slice(5, 7))} kl ${hm}`;
  centerText(c, 1, RX + RW / 2, y + 6, `Rapporterat av ${CAST[ci].name}, ${CAST[ci].title}, ${when}`);
  return toPng(c);
}

async function loadModel() {
  try { return JSON.parse(await readFile(MODEL_FILE, "utf8")); } catch {}
  const res = await fetch(MODEL_URL, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`model.json: HTTP ${res.status}`);
  return res.json();
}

async function main() {
  const nowMs = Date.now();
  const m = process.env.DODSRIKET_SAMPLE ? JSON.parse(await readFile(process.env.DODSRIKET_SAMPLE, "utf8")) : await loadModel();
  const png = await render(m);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "vader.png"), png);
  const data = {
    plugin: "dodsriket",
    reporter: CAST[castOf(m.today)].name,
    location: m.location ?? "Lilla Gråboli",
    generated_at: m.generated_at ?? new Date(nowMs).toISOString(),
    drawn_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/vader.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  };
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify(data));
  console.log(`dodsriket: ${kind(m.now?.status)} - picture drawn`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
