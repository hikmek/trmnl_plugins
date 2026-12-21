// forecast-gb: today + the next 5 days for Gråbo in Game Boy pixel style,
// laid out like SMHI's app, sized for TRMNL X (one 980x680 1-bit picture).
//
//   Top, "Gråbo" + date: your weather drawing (big), the hour, temperature in
//   chunky digital Game Boy digits and "känns som"; four periods (kväll / natt /
//   fm / em, starting with the current one) with drawing, temperature, känns
//   som, wind arrow + speed (gusts) and precipitation; today's electricity
//   price - lowest, average, highest.
//   Below: the next 5 days - day, drawing, low / high, wind direction, arrow
//   and max speed (gusts), precipitation risk, mm range, sunrise / sunset and
//   the electricity price (lowest-highest, average) where it's published.
//
// Data: up to 8 sources vote - SMHI, MET/Yr and 5 Open-Meteo models (ECMWF,
// ICON, GFS, MET Nordic, DMI), plus MET's radar nowcast for "now" (see
// buildModel); the mm range is the lowest-highest of the sources; electricity: Nord Pool SE3 day-ahead via elprisetjustnu.se (today,
// and tomorrow from about 13:00 - later days aren't published yet).
// Weather is fetched at most every ~15 min; the picture is redrawn every run.
//
// Output (GitHub Pages):
//   public/forecast-gb/data.json     <- TRMNL polls this (Polling URL), small
//   public/forecast-gb/forecast.png  <- the picture, ?v=<md5> in data.json
//   public/forecast-gb/raw.json      <- source data, read back by the next run
//   public/forecast-gb/model.json    <- the finished forecast, for dodsriket

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { fetchWithRetry } from "../../lib/http.mjs";
import { loadFont, createCanvas, drawText, fillRect, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "forecast-gb");
const ART = path.join(__dirname, "..", "weather-gb", "art");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/forecast-gb";
const LOCATION = { name: "Lilla Gråboli", lat: 57.835, lon: 12.3 };
const TIMEZONE = "Europe/Stockholm";
const USER_AGENT = "trmnl-plugins-hikmek/1.0 (+https://github.com/hikmek/trmnl_plugins)";
const MIN_INTERVAL_MINUTES = 14;
const MODELS = [
  { id: "ecmwf_ifs025", name: "ECMWF" },
  { id: "icon_seamless", name: "ICON" },
  { id: "gfs_seamless", name: "GFS" },
  { id: "metno_seamless", name: "MET Nordic" },
  { id: "dmi_seamless", name: "DMI" },
];

// WMO weather code -> hand-drawn status (same as weather-gb).
const WMO = {
  0: "klart", 1: "mest-klart", 2: "halvklart", 3: "mycket-moln", 45: "dimma", 48: "dimma",
  51: "latt-regn", 53: "latt-regn", 55: "regn", 56: "latt-snoblandat-regn", 57: "snoblandat-regn",
  61: "latt-regn", 63: "regn", 65: "kraftigt-regn", 66: "latt-snoblandat-regn", 67: "snoblandat-regn",
  71: "latt-snofall", 73: "snofall", 75: "ymnigt-snofall", 77: "latt-snofall",
  80: "latt-regnskur", 81: "regnskur", 82: "kraftig-regnskur", 85: "latt-snoby", 86: "kraftig-snoby",
  95: "askskur", 96: "askskur", 99: "askskur",
};
// The names as handwritten on the drawings (weather-gb/generate-art.mjs).
const NAMES = {
  klart: "Klart", "mest-klart": "Mest klart", halvklart: "Halvklart", "mycket-moln-sol": "Mycket moln", "mycket-moln": "Mycket moln",
  dimma: "Dimma", "latt-regnskur": "Lätt regnskur", regnskur: "Regnskur", "kraftig-regnskur": "Kraftig regnskur", askskur: "Åskskur",
  "latt-by-regn-sno": "Lätt by av regn och snö", "by-regn-sno": "By av regn och snö", "kraftig-by-sno-regn": "Kraftig by av snö och regn",
  "latt-snoby": "Lätt snöby", snoby: "Snöby", "kraftig-snoby": "Kraftig snöby", "latt-regn": "Lätt regn", regn: "Regn",
  "kraftigt-regn": "Kraftigt regn", "regn-med-aska": "Regn med åska", "latt-snoblandat-regn": "Lätt snöblandat regn",
  "snoblandat-regn": "Snöblandat regn", "kraftigt-snoblandat-regn": "Kraftigt snöblandat regn", "latt-snofall": "Lätt snöfall",
  snofall: "Snöfall", "ymnigt-snofall": "Ymnigt snöfall",
};
const nameOf = (status) => NAMES[status] ?? status;

// ---------------------------------------------------------------------------
// Fetching: every source becomes a list of hours
//   { t (hour start, ms), temp, status, mm (this hour), wind, gust?, dir }
// Steps longer than an hour (later days) are spread over their hours.

const HOUR = 3600000;

async function getJson(url) {
  const res = await fetchWithRetry(url, { headers: { "User-Agent": USER_AGENT } }, { retries: 2 });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

// MET Norway symbol_code (Yr) -> your statuses (same as weather-gb).
const MET = {
  clearsky: "klart", fair: "mest-klart", partlycloudy: "halvklart", cloudy: "mycket-moln", fog: "dimma",
  lightrainshowers: "latt-regnskur", rainshowers: "regnskur", heavyrainshowers: "kraftig-regnskur",
  lightrainshowersandthunder: "askskur", rainshowersandthunder: "askskur", heavyrainshowersandthunder: "askskur",
  lightsleetshowers: "latt-by-regn-sno", sleetshowers: "by-regn-sno", heavysleetshowers: "kraftig-by-sno-regn",
  lightssleetshowersandthunder: "latt-by-regn-sno", lightsleetshowersandthunder: "latt-by-regn-sno",
  sleetshowersandthunder: "by-regn-sno", heavysleetshowersandthunder: "kraftig-by-sno-regn",
  lightsnowshowers: "latt-snoby", snowshowers: "snoby", heavysnowshowers: "kraftig-snoby",
  lightssnowshowersandthunder: "latt-snoby", lightsnowshowersandthunder: "latt-snoby",
  snowshowersandthunder: "snoby", heavysnowshowersandthunder: "kraftig-snoby",
  lightrain: "latt-regn", rain: "regn", heavyrain: "kraftigt-regn",
  lightrainandthunder: "regn-med-aska", rainandthunder: "regn-med-aska", heavyrainandthunder: "regn-med-aska",
  lightsleet: "latt-snoblandat-regn", sleet: "snoblandat-regn", heavysleet: "kraftigt-snoblandat-regn",
  lightsleetandthunder: "latt-snoblandat-regn", sleetandthunder: "snoblandat-regn", heavysleetandthunder: "kraftigt-snoblandat-regn",
  lightsnow: "latt-snofall", snow: "snofall", heavysnow: "ymnigt-snofall",
  lightsnowandthunder: "latt-snofall", snowandthunder: "snofall", heavysnowandthunder: "ymnigt-snofall",
};
const fromMet = (code) => (code ? MET[code.replace(/_(day|night|polartwilight)$/, "")] ?? null : null);

// SMHI weather symbol 1-27 -> your statuses (same as weather-gb).
const SMHI = [null,
  "klart", "mest-klart", "halvklart", "halvklart", "mycket-moln-sol", "mycket-moln", "dimma",
  "latt-regnskur", "regnskur", "kraftig-regnskur", "askskur",
  "latt-by-regn-sno", "by-regn-sno", "kraftig-by-sno-regn",
  "latt-snoby", "snoby", "kraftig-snoby",
  "latt-regn", "regn", "kraftigt-regn", "regn-med-aska",
  "latt-snoblandat-regn", "snoblandat-regn", "kraftigt-snoblandat-regn",
  "latt-snofall", "snofall", "ymnigt-snofall"];

function spread(out, start, hours, v) {
  for (let k = 0; k < hours; k++) out.push({ ...v, t: start + k * HOUR, mm: (v.mm ?? 0) / hours });
}

async function smhi() {
  const j = await getJson(
    `https://opendata-download-metfcst.smhi.se/api/category/snow1g/version/1/geotype/point/lon/${LOCATION.lon}/lat/${LOCATION.lat}/data.json`,
  );
  const out = [];
  for (const e of j.timeSeries) {
    const end = Date.parse(e.time);
    const start = e.intervalParametersStartTime ? Date.parse(e.intervalParametersStartTime) : end - HOUR;
    const n = Math.max(1, Math.round((end - start) / HOUR));
    const d = e.data;
    if (typeof d.air_temperature !== "number") continue;
    // SMHI gives precipitation as an intensity (mm/h) -> mm for the whole step
    const rate = d.precipitation_amount_mean ?? d.precipitation_amount_median ?? 0;
    spread(out, start, n, { temp: d.air_temperature, status: SMHI[d.symbol_code] ?? null, mm: Math.max(0, rate) * n, wind: d.wind_speed, gust: d.wind_speed_of_gust, dir: d.wind_from_direction });
  }
  return { name: "SMHI", hours: out };
}

async function metYr() {
  const j = await getJson(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${LOCATION.lat}&lon=${LOCATION.lon}`);
  const out = [];
  const ts = j.properties.timeseries;
  for (let i = 0; i < ts.length; i++) {
    const e = ts[i];
    const t = Date.parse(e.time);
    const next = ts[i + 1] ? Date.parse(ts[i + 1].time) : t + HOUR;
    const n = Math.max(1, Math.round((next - t) / HOUR));
    const per = e.data.next_1_hours ?? e.data.next_6_hours;
    if (!per) continue;
    const perHours = e.data.next_1_hours ? 1 : 6;
    const inst = e.data.instant.details;
    spread(out, t, n, {
      temp: inst.air_temperature,
      status: fromMet(per.summary?.symbol_code),
      mm: ((per.details?.precipitation_amount ?? 0) / perHours) * n,
      wind: inst.wind_speed,
      gust: inst.wind_speed_of_gust,
      dir: inst.wind_from_direction,
    });
  }
  return { name: "MET (Yr)", hours: out };
}

async function metNowcast() {
  const j = await getJson(`https://api.met.no/weatherapi/nowcast/2.0/complete?lat=${LOCATION.lat}&lon=${LOCATION.lon}`);
  const e = j.properties.timeseries[0];
  return { name: "MET nowcast", now: { temp: e.data.instant.details.air_temperature, status: fromMet(e.data.next_1_hours?.summary?.symbol_code) } };
}

// All five Open-Meteo models in one request (keys get a _<model> suffix).
// Open-Meteo's hourly weather code and precipitation describe the PRECEDING hour.
async function openMeteoModels() {
  const j = await getJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}&timeformat=unixtime&timezone=GMT&wind_speed_unit=ms` +
      `&forecast_days=7&past_days=1&models=${MODELS.map((m) => m.id).join(",")}` +
      `&hourly=temperature_2m,weather_code,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m&daily=sunrise,sunset`,
  );
  const h = j.hourly;
  const sources = MODELS.map(({ id, name }) => {
    const get = (v, k) => h[`${v}_${id}`]?.[k];
    const hours = h.time
      .map((t, k) => ({
        t: t * 1000 - HOUR,
        temp: get("temperature_2m", k),
        status: WMO[get("weather_code", k)] ?? null,
        mm: get("precipitation", k) ?? 0,
        wind: get("wind_speed_10m", k),
        gust: get("wind_gusts_10m", k),
        dir: get("wind_direction_10m", k),
      }))
      .filter((x) => typeof x.temp === "number" && x.status);
    return { name, hours };
  }).filter((s) => s.hours.length);
  // sunrise / sunset: the same for every model - take the first that has it
  const d = j.daily;
  const sun = {};
  d.time.forEach((t, k) => {
    const rise = MODELS.map((m) => d[`sunrise_${m.id}`]?.[k]).find((v) => typeof v === "number");
    const set = MODELS.map((m) => d[`sunset_${m.id}`]?.[k]).find((v) => typeof v === "number");
    if (rise && set) sun[dayKey(rise * 1000)] = { rise: rise * 1000, set: set * 1000 };
  });
  return { sources, sun };
}

async function fetchEl(dates) {
  const prices = [];
  for (const date of dates) {
    try {
      const res = await fetch(`https://www.elprisetjustnu.se/api/v1/prices/${date.slice(0, 4)}/${date.slice(5, 7)}-${date.slice(8, 10)}_SE3.json`, {
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) continue; // tomorrow's aren't out before ~13:00
      for (const p of await res.json()) prices.push({ start: Date.parse(p.time_start), ore: p.SEK_per_kWh * 100 });
    } catch (err) {
      console.error(`forecast-gb: elpris ${date} failed: ${err.message}`);
    }
  }
  return prices;
}

// The last run's raw source data (raw.json - kept out of data.json, which
// TRMNL polls and caps at 100 kB).
async function getLiveData() {
  try {
    const res = await fetch(`${BASE_URL}/raw.json`, { signal: AbortSignal.timeout(10000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Time helpers (Europe/Stockholm)

const parts = (ms) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  );
const dayKey = (ms) => {
  const p = parts(ms);
  return `${p.year}-${p.month}-${p.day}`;
};
const hm = (ms) => {
  const p = parts(ms);
  return `${p.hour}:${p.minute}`;
};
const WEEKDAYS = ["söndag", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag"];
const MONTHS = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];
const weekday = (key) => WEEKDAYS[new Date(`${key}T12:00:00Z`).getUTCDay()];
const longDate = (key) => `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// ---------------------------------------------------------------------------
// Drawing helpers

const W = 980;
const H = 680;

const artCache = new Map();
async function loadArt(rel) {
  if (artCache.has(rel)) return artCache.get(rel);
  let res = null;
  try {
    // art is stored at 3x: sample every 3rd pixel -> 1 Game Boy pixel each
    const { data, info } = await sharp(path.join(ART, rel)).flatten({ background: "#ffffff" }).greyscale().raw().toBuffer({ resolveWithObject: true });
    const w = Math.floor(info.width / 3), h = Math.floor(info.height / 3);
    const bmp = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) bmp[y * w + x] = data[((y * 3 + 1) * info.width + (x * 3 + 1)) * info.channels] < 128 ? 1 : 0;
    res = { bmp, w, h };
  } catch {
    res = null;
  }
  artCache.set(rel, res);
  return res;
}

// Draw art with n x n blocks per Game Boy pixel.
function putN(c, art, n, x, y) {
  if (!art) return;
  for (let yy = 0; yy < art.h; yy++)
    for (let xx = 0; xx < art.w; xx++)
      if (art.bmp[yy * art.w + xx]) for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) setPixel(c, x + xx * n + dx, y + yy * n + dy);
}

// Pixel-font text with n x n blocks (16n px tall). Returns the width.
function textN(c, n, x, y, text, { bold = false, v = 1 } = {}) {
  const w = textWidth(text, bold);
  if (n === 1) {
    drawText(c, x, y, text, { bold, v });
    return w;
  }
  const tmp = createCanvas(w, LINE_H);
  drawText(tmp, 0, 0, text, { bold });
  for (let yy = 0; yy < LINE_H; yy++)
    for (let xx = 0; xx < w; xx++)
      if (tmp.px[yy * w + xx]) for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) setPixel(c, x + xx * n + dx, y + yy * n + dy, v);
  return w * n;
}
const widthN = (n, text, bold = false) => textWidth(text, bold) * n;
const centerText = (c, n, cx, y, text, opts = {}) => textN(c, n, Math.round(cx - widthN(n, text, opts.bold) / 2), y, text, opts);

// Digital Game Boy digits for the big temperature: 5x7 pixels each (minus 4
// wide, degree 4 wide), drawn as n x n blocks.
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
const digiWidth = (n, t) => digiChars(t).reduce((w, ch) => w + (DIGI[ch][0].length + 1) * n, -n);
function digiTemp(c, n, x, y, t) {
  for (const ch of digiChars(t)) {
    const g = DIGI[ch];
    g.forEach((row, yy) => [...row].forEach((px, xx) => px === "#" && fillRect(c, x + xx * n, y + yy * n, n, n)));
    x += (g[0].length + 1) * n;
  }
}

// Wind arrows: 7x7 Game Boy pixels, drawn at 2x2 blocks, pointing where the
// wind blows TO (like SMHI's).
const ARROW_UP = ["...#...", "..###..", ".#.#.#.", "...#...", "...#...", "...#...", "...#..."];
const ARROW_NE = ["..#####", ".....##", "....#.#", "...#..#", "..#....", ".#.....", "#......"];
const rot = (g) => g.map((_, y) => g.map((row) => row[y]).reverse().join("")); // 90° clockwise
const ARROWS = [ARROW_UP, ARROW_NE];
for (let i = 2; i < 8; i++) ARROWS.push(rot(ARROWS[i - 2]));
function arrow(c, x, y, fromDeg) {
  const g = ARROWS[Math.round(((fromDeg + 180) % 360) / 45) % 8];
  g.forEach((row, yy) => [...row].forEach((ch, xx) => ch === "#" && [0, 1, 2, 3].forEach((d) => setPixel(c, x + xx * 2 + (d & 1), y + yy * 2 + (d >> 1)))));
}
const DIRS = ["N", "NO", "O", "SO", "S", "SV", "V", "NV"];
const dirName = (fromDeg) => DIRS[Math.round(fromDeg / 45) % 8];

function dotted(c, x0, x1, y) {
  for (let x = x0; x < x1; x += 4) for (let d = 0; d < 4; d++) setPixel(c, x + (d & 1), y + (d >> 1));
}
function frame(c, x, y, w, h) {
  fillRect(c, x, y, w, 2);
  fillRect(c, x, y + h - 2, w, 2);
  fillRect(c, x, y, 2, h);
  fillRect(c, x + w - 2, y, 2, h);
}

// Like SMHI: under 1 mm with one decimal, otherwise whole mm.
const fmtMm = (v) => (v > 0 && v < 0.95 ? (Math.round(v * 10) / 10).toFixed(1).replace(".", ",") : String(Math.round(v)));
const deg = (t) => `${Math.round(t)}°`;

// ---------------------------------------------------------------------------
// Voting: every hour, the sources that have it vote. Weather (drawing and
// name) by majority (ties: the source listed first - SMHI, MET, ECMWF ...),
// temperature, wind, gusts and mm as the middle value, wind direction as the
// average direction.

const PERIODS = [
  { name: "Natt", from: 0, to: 6 },
  { name: "Fm", from: 6, to: 12 },
  { name: "Em", from: 12, to: 18 },
  { name: "Kväll", from: 18, to: 24 },
];

const median = (xs) => {
  const v = xs.filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
function majority(statuses) {
  const count = new Map();
  for (const s of statuses) if (s) count.set(s, (count.get(s) ?? 0) + 1);
  let best = null, n = 0;
  for (const s of statuses) if (s && count.get(s) > n) [best, n] = [s, count.get(s)]; // first listed wins ties
  return best;
}
function meanDir(dirs, weights) {
  let x = 0, y = 0;
  dirs.forEach((d, i) => {
    if (typeof d !== "number") return;
    const w = weights?.[i] ?? 1;
    x += Math.sin((d * Math.PI) / 180) * w;
    y += Math.cos((d * Math.PI) / 180) * w;
  });
  return x === 0 && y === 0 ? 0 : ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
}
// "Känns som": wind chill (as SMHI) when it's cold and windy, else the temperature.
function feelsLike(t, wind) {
  if (t == null) return null;
  if (t > 10 || wind == null || wind < 1.4) return t;
  const v = Math.pow(wind * 3.6, 0.16);
  return 13.12 + 0.6215 * t - 11.37 * v + 0.3965 * t * v;
}
const WET = (s) => /regn|sno|by|skur|aska/.test(s ?? "");

function buildModel(raw, nowMs) {
  const sources = raw.sources;
  const idx = sources.map((s) => new Map(s.hours.map((x) => [x.t, x])));
  const vote = (t) => {
    const vs = idx.map((m) => m.get(t)).filter(Boolean);
    if (!vs.length) return null;
    const temp = median(vs.map((v) => v.temp));
    const wind = median(vs.map((v) => v.wind));
    return {
      t, n: vs.length, temp, wind,
      feels: feelsLike(temp, wind),
      gust: median(vs.map((v) => v.gust)),
      dir: meanDir(vs.map((v) => v.dir)),
      mm: median(vs.map((v) => v.mm)) ?? 0,
      status: majority(vs.map((v) => v.status)),
    };
  };
  const today = dayKey(nowMs);
  const hourNow = Number(parts(nowMs).hour);
  const hour0 = Math.floor(nowMs / HOUR) * HOUR;

  // now: this hour's vote, with MET's radar nowcast as one more voter
  const cur = vote(hour0) ?? vote(hour0 + HOUR);
  const nc = raw.nowcast;
  const nowStatuses = [nc?.status, ...idx.map((m) => m.get(hour0)?.status)];
  const nowTemp = median([nc?.temp, ...idx.map((m) => m.get(hour0)?.temp)]) ?? cur?.temp;
  const now = {
    hour: String(hourNow).padStart(2, "0"),
    temp: nowTemp,
    feels: feelsLike(nowTemp, cur?.wind),
    status: majority(nowStatuses) ?? cur?.status ?? "mycket-moln",
  };

  // all voted hours from midnight today, 7 days ahead
  const midnight = hour0 - hourNow * HOUR; // Stockholm is a whole-hour offset
  const voted = [];
  for (let t = midnight; t < midnight + 7 * 24 * HOUR; t += HOUR) {
    const v = vote(t);
    if (v) voted.push(v);
  }

  // four periods from the current one
  const periods = [];
  let p = PERIODS.findIndex((x) => hourNow >= x.from && hourNow < x.to);
  let day = today;
  for (let i = 0; i < 4; i++) {
    const def = PERIODS[p];
    const hs = voted.filter((x) => dayKey(x.t) === day && Number(parts(x.t).hour) >= def.from && Number(parts(x.t).hour) < def.to && x.t + HOUR > nowMs);
    if (hs.length) {
      const mid = hs[Math.floor(hs.length / 2)];
      const wet = hs.filter((x) => WET(x.status));
      periods.push({
        name: def.name,
        status: wet.length >= Math.max(1, hs.length / 3) ? majority(wet.map((x) => x.status)) : majority(hs.map((x) => x.status)),
        temp: mid.temp,
        feels: mid.feels,
        wind: mid.wind,
        gust: Math.max(...hs.map((x) => x.gust ?? 0)),
        dir: mid.dir,
        mm: hs.reduce((s, x) => s + x.mm, 0),
      });
    }
    p = (p + 1) % 4;
    if (p === 0) day = dayKey(Date.parse(`${day}T12:00:00Z`) + 86400000);
  }

  const elDay = (key) => {
    const ps = (raw.el ?? []).filter((x) => dayKey(x.start) === key).map((x) => x.ore);
    return ps.length ? { lo: Math.min(...ps), hi: Math.max(...ps), avg: ps.reduce((s, v) => s + v, 0) / ps.length } : null;
  };

  // next 5 days
  const keys = [...new Set(voted.map((x) => dayKey(x.t)))].filter((k) => k > today).slice(0, 5);
  const days = keys.map((key) => {
    const hs = voted.filter((x) => dayKey(x.t) === key);
    const daytime = hs.filter((x) => { const h = Number(parts(x.t).hour); return h >= 6 && h < 20; });
    const wet = daytime.filter((x) => WET(x.status));
    // per source: mm for the day (only sources covering most of it)
    const sums = sources
      .map((s) => s.hours.filter((x) => dayKey(x.t) === key))
      .filter((xs) => xs.length >= 20)
      .map((xs) => xs.reduce((a, x) => a + (x.mm ?? 0), 0));
    return {
      key,
      status: wet.length >= 3 ? majority(wet.map((x) => x.status)) : majority((daytime.length ? daytime : hs).map((x) => x.status)),
      lo: Math.min(...hs.map((x) => x.temp)),
      hi: Math.max(...hs.map((x) => x.temp)),
      dir: meanDir(hs.map((x) => x.dir), hs.map((x) => x.wind ?? 1)),
      wind: Math.max(...hs.map((x) => x.wind ?? 0)),
      gust: Math.max(...hs.map((x) => x.gust ?? 0)),
      pop: sums.length ? Math.round((sums.filter((v) => v >= 0.3).length / sums.length) * 10) * 10 : null,
      mm: sums.length ? [Math.min(...sums), Math.max(...sums)] : [0, 0],
      sources: Math.max(...hs.map((x) => x.n)),
      sunrise: raw.sun?.[key]?.rise,
      sunset: raw.sun?.[key]?.set,
      el: elDay(key),
    };
  });

  return { today, now, periods, elToday: elDay(today), days, tomorrowKey: days[0]?.key, sourceCount: sources.length + (nc ? 1 : 0) };
}

// ---------------------------------------------------------------------------
// The picture

const TOP_H = 356;
const ROW_H = 58;
const BOTTOM_Y = 364;
const COLS = { day: 0, icon: 148, name: 214, temp: 340, wind: 460, pop: 612, mm: 692, sun: 780, el: 866 };

// Is the sun down at LOCATION at time ms? (the sun's height from the usual
// solar position formula - below -0.83° means after sunset)
function isNight(ms) {
  const rad = Math.PI / 180;
  const d = ms / 86400000 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * rad;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const ha = (((18.697374558 + 24.06570982441908 * d) % 24) * 15 + LOCATION.lon) * rad - ra;
  const lat = LOCATION.lat * rad;
  return Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)) / rad < -0.83;
}
// clear sky at night: the moon instead of the sun (art/*/klart-natt.png)
const artName = (status, night) => (night && status === "klart" ? "klart-natt" : status);

async function render(m) {
  await loadFont();
  const c = createCanvas(W, H);

  // ---- top: "Gråbo" + date -------------------------------------------
  textN(c, 3, 0, 0, LOCATION.name, { bold: true });
  const dateLine = `${weekday(m.today)} ${longDate(m.today)}`;
  textN(c, 2, W - widthN(2, dateLine), 14, dateLine);

  // left panel: now
  const PX = 0, PY = 58, PW = 466, PH = TOP_H - PY;
  frame(c, PX, PY, PW, PH);
  // the pictures in their chunky versions (see weather-gb/generate-art.mjs
  // --week / --small): now at 3x3 blocks, periods 2x2, the 5 days 2x2
  const icon = await loadArt(`icons-week/${artName(m.now.status, isNight(Date.now()))}.png`);
  const iconW = icon ? icon.w * 3 : 0;
  const tempW = digiWidth(9, m.now.temp);
  const feels = `Känns som ${deg(m.now.feels)}`;
  const textW = Math.max(tempW, widthN(2, feels), widthN(2, `Kl. ${m.now.hour}`, true));
  const blockX = PX + Math.round((PW - (iconW + 24 + textW)) / 2);
  const upperH = PH - 80 - 38; // room left for the weather name and the electricity strip
  if (icon) putN(c, icon, 3, blockX, PY + Math.round((upperH - icon.h * 3) / 2) + 4);
  const tx = blockX + iconW + 24;
  const ty = PY + Math.round((upperH - (32 + 4 + 72 + 6 + 32)) / 2) + 6;
  const nowName = nameOf(m.now.status);
  centerText(c, 2, PX + PW / 2, PY + upperH + 2, nowName, { bold: widthN(2, nowName, true) <= PW - 12 });
  textN(c, 2, tx, ty, `Kl. ${m.now.hour}`, { bold: true });
  digiTemp(c, 9, tx, ty + 40, m.now.temp);
  textN(c, 2, tx, ty + 40 + 63 + 10, feels);
  // electricity today
  const ey = PY + PH - 80;
  dotted(c, PX + 10, PX + PW - 10, ey);
  centerText(c, 2, PX + PW / 2, ey + 6, "Elpris idag, öre/kWh", { bold: true });
  const elLine = m.elToday ? `Låg ${Math.round(m.elToday.lo)}  Snitt ${Math.round(m.elToday.avg)}  Hög ${Math.round(m.elToday.hi)}` : "Inga elpriser";
  centerText(c, 2, PX + PW / 2, ey + 40, elLine);

  // right: four periods
  const RX = PX + PW + 12, RW = W - RX, colW = RW / 4;
  for (let i = 0; i < m.periods.length; i++) {
    const p = m.periods[i];
    const cx = RX + colW * i + colW / 2;
    let y = PY + 2;
    centerText(c, 2, cx, y, p.name, { bold: true });
    y += 36;
    // the night period is always dark; the evening when the sun is down at 20
    const pNight = p.name === "Natt" || (p.name === "Kväll" && isNight(Date.parse(`${m.today}T19:00:00Z`)));
    const pi = await loadArt(`icons-week/${artName(p.status, pNight)}.png`);
    if (pi) putN(c, pi, 2, Math.round(cx - pi.w), y + Math.round((72 - pi.h * 2) / 2));
    y += 74;
    wrap(nameOf(p.status), colW - 8, 2).forEach((l, k) => centerText(c, 1, cx, y + k * LINE_H, l));
    y += 34;
    centerText(c, 2, cx, y, deg(p.temp), { bold: true });
    y += 32;
    centerText(c, 2, cx, y, deg(p.feels));
    y += 34;
    arrow(c, Math.round(cx - 7), y, p.dir);
    y += 18;
    centerText(c, 2, cx, y, `${Math.round(p.wind)} (${Math.round(p.gust)})`);
    y += 34;
    centerText(c, 2, cx, y, `${fmtMm(p.mm)} mm`);
    if (i > 0) for (let yy = PY + 4; yy < PY + PH - 4; yy += 4) fillRect(c, Math.round(RX + colW * i), yy, 2, 2);
  }

  // ---- bottom: next 5 days --------------------------------------------
  fillRect(c, 0, BOTTOM_Y, W, 20);
  const heads = { day: "DAG", icon: "VÄDER", temp: "LÅG / HÖG", wind: "VIND m/s", pop: "RISK", mm: "MM", sun: "SOL", el: "EL öre" };
  for (const [k, t] of Object.entries(heads)) textN(c, 1, COLS[k] + 2, BOTTOM_Y + 2, t, { bold: true, v: 0 });
  for (let i = 0; i < m.days.length; i++) {
    const d = m.days[i];
    const y0 = BOTTOM_Y + 22 + i * ROW_H;
    const mid = y0 + ROW_H / 2;
    textN(c, 2, COLS.day, y0 + 6, cap(weekday(d.key)), { bold: true });
    textN(c, 1, COLS.day, y0 + 38, longDate(d.key));
    const di = await loadArt(`icons-small/${d.status}.png`);
    if (di) putN(c, di, 2, COLS.icon + Math.round((62 - di.w * 2) / 2), Math.round(mid - di.h));
    const nl = wrap(nameOf(d.status), COLS.temp - COLS.name - 10, 3);
    nl.forEach((l, k) => textN(c, 1, COLS.name, Math.round(mid - (nl.length * LINE_H) / 2) + k * LINE_H, l));
    textN(c, 2, COLS.temp, mid - 16, `${deg(d.lo)}/${deg(d.hi)}`);
    let x = COLS.wind + textN(c, 2, COLS.wind, mid - 16, dirName(d.dir)) + 6;
    arrow(c, x, mid - 7, d.dir);
    textN(c, 2, x + 20, mid - 16, `${Math.round(d.wind)} (${Math.round(d.gust)})`);
    if (typeof d.pop === "number") textN(c, 2, COLS.pop, mid - 16, `${Math.round(d.pop)}%`);
    const [a, b] = d.mm;
    textN(c, 2, COLS.mm, mid - 16, fmtMm(a) === fmtMm(b) ? fmtMm(a) : `${fmtMm(a)}–${fmtMm(b)}`);
    if (d.sunrise && d.sunset) {
      textN(c, 1, COLS.sun, mid - 16, `Upp ${hm(d.sunrise)}`);
      textN(c, 1, COLS.sun, mid, `Ned ${hm(d.sunset)}`);
    }
    if (d.el) {
      textN(c, 2, COLS.el, y0 + 4, `${Math.round(d.el.lo)}–${Math.round(d.el.hi)}`);
      textN(c, 1, COLS.el, y0 + 38, `snitt ${Math.round(d.el.avg)}`);
    } else {
      textN(c, 2, COLS.el, mid - 16, "–");
      if (d.key === m.tomorrowKey) textN(c, 1, COLS.el + 20, mid - 6, "ca 13:00");
    }
    if (i < m.days.length - 1) dotted(c, 0, W, y0 + ROW_H - 1);
  }
  return toPng(c);
}

// ---------------------------------------------------------------------------

async function main() {
  const nowMs = Date.now();
  const live = await getLiveData();
  const ageMin = live?.generated_at ? (nowMs - Date.parse(live.generated_at)) / 60000 : Infinity;
  let raw = live?.raw?.sources ? live.raw : null;
  let generatedAt = live?.generated_at ?? null;

  if (!raw || ageMin >= MIN_INTERVAL_MINUTES || process.env.FORCE_FETCH === "true") {
    const today = dayKey(nowMs);
    const tomorrow = dayKey(Date.parse(`${today}T12:00:00Z`) + 86400000);
    const [rSmhi, rMet, rNow, rOm, rEl] = await Promise.allSettled([smhi(), metYr(), metNowcast(), openMeteoModels(), fetchEl([today, tomorrow])]);
    const fresh = [];
    for (const r of [rSmhi, rMet]) if (r.status === "fulfilled" && r.value.hours.length) fresh.push(r.value);
    if (rOm.status === "fulfilled") fresh.push(...rOm.value.sources);
    // a source that failed this time keeps its last data for up to 6 hours
    const oldOk = live?.raw?.sources && ageMin < 6 * 60;
    const names = ["SMHI", "MET (Yr)", ...MODELS.map((m) => m.name)];
    const sources = names
      .map((n) => fresh.find((x) => x.name === n) ?? (oldOk ? live.raw.sources.find((x) => x.name === n) : null))
      .filter(Boolean);
    for (const [r, n] of [[rSmhi, "SMHI"], [rMet, "MET (Yr)"], [rNow, "MET nowcast"], [rOm, "Open-Meteo"], [rEl, "elpris"]])
      if (r.status === "rejected") console.error(`forecast-gb: ${n} failed: ${r.reason?.message ?? r.reason}`);
    if (sources.length) {
      raw = {
        sources,
        nowcast: rNow.status === "fulfilled" ? rNow.value.now : null,
        sun: rOm.status === "fulfilled" ? rOm.value.sun : (live?.raw?.sun ?? {}),
        el: rEl.status === "fulfilled" && rEl.value.length ? rEl.value : (live?.raw?.el ?? []),
      };
      generatedAt = new Date(nowMs).toISOString();
      console.log(`forecast-gb: ${sources.map((x) => x.name).join(", ")}${raw.nowcast ? " + MET nowcast" : ""}`);
    } else if (!raw) {
      throw new Error("no weather source answered");
    } else {
      console.error("forecast-gb: no source answered - redrawing the last data");
    }
  } else {
    console.log(`forecast-gb: last fetch ${ageMin.toFixed(1)} min ago - redrawing it`);
  }

  const model = buildModel(raw, nowMs);
  const png = await render(model);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "forecast.png"), png);
  // data.json = what TRMNL polls: small (TRMNL refuses more than 100 kB)
  const data = {
    plugin: "forecast-gb",
    location: LOCATION.name,
    generated_at: generatedAt,
    drawn_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/forecast.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
    source_count: model.sourceCount,
    source_names: [...raw.sources.map((x) => x.name), ...(raw.nowcast ? ["MET nowcast"] : [])],
  };
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify(data));
  // model.json = the finished forecast, small, for other plugins of ours that
  // show the same weather in their own style (dodsriket)
  await writeFile(path.join(PUBLIC_DIR, "model.json"), JSON.stringify({ generated_at: generatedAt, location: LOCATION.name, ...model }));
  // raw.json = the source data, read back by the next run
  await writeFile(path.join(PUBLIC_DIR, "raw.json"), JSON.stringify({ generated_at: generatedAt, raw }));
  console.log(`forecast-gb: picture drawn (${model.sourceCount} sources)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
