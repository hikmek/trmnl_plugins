// forecast-gb: today + the next 5 days for Gråbo in Game Boy pixel style,
// laid out like SMHI's app, sized for TRMNL X (one 980x680 1-bit picture).
//
//   Top, "Gråbo" + date: your weather drawing (big), the hour, temperature in
//   your handwritten digits and "känns som"; four periods (kväll / natt /
//   fm / em, starting with the current one) with drawing, temperature, känns
//   som, wind arrow + speed (gusts) and precipitation; today's electricity
//   price - lowest, average, highest.
//   Below: the next 5 days - day, drawing, low / high, wind direction, arrow
//   and max speed (gusts), precipitation risk, mm range, sunrise / sunset and
//   the electricity price (lowest-highest, average) where it's published.
//
// Data: Open-Meteo (best match = MET Nordic for Sweden) for everything, plus
// the daily precipitation of 5 models (ECMWF, ICON, GFS, MET, DMI) for the mm
// range; electricity: Nord Pool SE3 day-ahead via elprisetjustnu.se (today,
// and tomorrow from about 13:00 - later days aren't published yet).
// Weather is fetched at most every ~15 min; the picture is redrawn every run.
//
// Output (GitHub Pages):
//   public/forecast-gb/data.json     <- TRMNL polls this (Polling URL)
//   public/forecast-gb/forecast.png  <- the picture, ?v=<md5> in data.json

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
const LOCATION = { name: "Gråbo", lat: 57.835, lon: 12.3 };
const TIMEZONE = "Europe/Stockholm";
const USER_AGENT = "trmnl-plugins-hikmek/1.0 (+https://github.com/hikmek/trmnl_plugins)";
const MIN_INTERVAL_MINUTES = 14;
const RANGE_MODELS = ["ecmwf_ifs025", "icon_seamless", "gfs_seamless", "metno_seamless", "dmi_seamless"];

// WMO weather code -> hand-drawn status (same as weather-gb).
const WMO = {
  0: "klart", 1: "mest-klart", 2: "halvklart", 3: "mycket-moln", 45: "dimma", 48: "dimma",
  51: "latt-regn", 53: "latt-regn", 55: "regn", 56: "latt-snoblandat-regn", 57: "snoblandat-regn",
  61: "latt-regn", 63: "regn", 65: "kraftigt-regn", 66: "latt-snoblandat-regn", 67: "snoblandat-regn",
  71: "latt-snofall", 73: "snofall", 75: "ymnigt-snofall", 77: "latt-snofall",
  80: "latt-regnskur", 81: "regnskur", 82: "kraftig-regnskur", 85: "latt-snoby", 86: "kraftig-snoby",
  95: "askskur", 96: "askskur", 99: "askskur",
};
const statusOf = (code) => WMO[code] ?? "mycket-moln";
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
// Fetching

async function getJson(url) {
  const res = await fetchWithRetry(url, { headers: { "User-Agent": USER_AGENT } }, { retries: 2 });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

const OM = `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}&timezone=${encodeURIComponent(TIMEZONE)}&timeformat=unixtime&wind_speed_unit=ms`;

async function fetchForecast() {
  return getJson(
    `${OM}&forecast_days=7` +
      `&current=temperature_2m,apparent_temperature,weather_code` +
      `&hourly=temperature_2m,apparent_temperature,weather_code,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,sunrise,sunset`,
  );
}

// Daily precipitation from several models -> { "YYYY-MM-DD": [min, max] }
async function fetchRanges() {
  try {
    const j = await getJson(`${OM}&forecast_days=7&daily=precipitation_sum&models=${RANGE_MODELS.join(",")}`);
    const out = {};
    j.daily.time.forEach((t, k) => {
      const vals = RANGE_MODELS.map((m) => j.daily[`precipitation_sum_${m}`]?.[k]).filter((v) => typeof v === "number");
      if (vals.length >= 2) out[dayKey(t * 1000)] = [Math.min(...vals), Math.max(...vals)];
    });
    return out;
  } catch (err) {
    console.error(`forecast-gb: model precipitation range failed - showing one value: ${err.message}`);
    return {};
  }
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

async function getLiveData() {
  try {
    const res = await fetch(`${BASE_URL}/data.json`, { signal: AbortSignal.timeout(10000) });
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

// Handwritten temperature (digits, minus, degree) at n x n blocks.
async function handTemp(c, n, x, y, t) {
  const names = [...`${Math.round(t)}`].map((ch) => (ch === "-" ? "minus" : ch)).concat("degree");
  for (const name of names) {
    const g = await loadArt(`glyphs/${name}.png`);
    if (!g) continue;
    putN(c, g, n, x, y);
    x += (g.w + 1) * n;
  }
  return x;
}
async function handTempWidth(n, t) {
  let w = 0;
  for (const name of [...`${Math.round(t)}`].map((ch) => (ch === "-" ? "minus" : ch)).concat("degree")) {
    const g = await loadArt(`glyphs/${name}.png`);
    if (g) w += (g.w + 1) * n;
  }
  return w;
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
// Model of what to show

const PERIODS = [
  { name: "Natt", from: 0, to: 6 },
  { name: "Fm", from: 6, to: 12 },
  { name: "Em", from: 12, to: 18 },
  { name: "Kväll", from: 18, to: 24 },
];

function buildModel(raw, nowMs) {
  const fc = raw.fc;
  const h = fc.hourly;
  const hours = h.time.map((t, k) => ({
    t: t * 1000,
    temp: h.temperature_2m[k],
    feels: h.apparent_temperature[k],
    code: h.weather_code[k],
    mm: h.precipitation[k] ?? 0,
    wind: h.wind_speed_10m[k],
    gust: h.wind_gusts_10m[k],
    dir: h.wind_direction_10m[k],
  }));
  const today = dayKey(nowMs);
  const hourNow = Number(parts(nowMs).hour);

  // current: Open-Meteo's "current" if it's recent, else the hour we're in
  const cur = fc.current && Math.abs(fc.current.time * 1000 - nowMs) < 2 * 3600000 ? fc.current : null;
  const thisHour = hours.find((x) => x.t <= nowMs && nowMs < x.t + 3600000) ?? hours[0];
  const now = {
    hour: String(hourNow).padStart(2, "0"),
    temp: cur?.temperature_2m ?? thisHour.temp,
    feels: cur?.apparent_temperature ?? thisHour.feels,
    status: statusOf(cur?.weather_code ?? thisHour.code),
  };

  // four periods from the current one
  const periods = [];
  let p = PERIODS.findIndex((x) => hourNow >= x.from && hourNow < x.to);
  let day = today;
  for (let i = 0; i < 4; i++) {
    const def = PERIODS[p];
    const hs = hours.filter((x) => dayKey(x.t) === day && Number(parts(x.t).hour) >= def.from && Number(parts(x.t).hour) < def.to && x.t + 3600000 > nowMs);
    if (hs.length) {
      const mid = hs[Math.floor(hs.length / 2)];
      const wet = hs.filter((x) => x.code >= 51);
      periods.push({
        name: def.name,
        status: statusOf(wet.length ? Math.max(...wet.map((x) => x.code)) : mid.code),
        temp: mid.temp,
        feels: mid.feels,
        wind: mid.wind,
        gust: Math.max(...hs.map((x) => x.gust)),
        dir: mid.dir,
        mm: hs.reduce((s, x) => s + x.mm, 0),
      });
    }
    p = (p + 1) % 4;
    if (p === 0) day = dayKey(Date.parse(`${day}T12:00:00Z`) + 86400000);
  }

  // electricity per day
  const elDay = (key) => {
    const ps = (raw.el ?? []).filter((x) => dayKey(x.start) === key).map((x) => x.ore);
    return ps.length ? { lo: Math.min(...ps), hi: Math.max(...ps), avg: ps.reduce((s, v) => s + v, 0) / ps.length } : null;
  };

  // next 5 days
  const d = fc.daily;
  const days = d.time
    .map((t, k) => ({ key: dayKey(t * 1000), k }))
    .filter((x) => x.key > today)
    .slice(0, 5)
    .map(({ key, k }) => ({
      key,
      status: statusOf(d.weather_code[k]),
      lo: d.temperature_2m_min[k],
      hi: d.temperature_2m_max[k],
      dir: d.wind_direction_10m_dominant[k],
      wind: d.wind_speed_10m_max[k],
      gust: d.wind_gusts_10m_max[k],
      pop: d.precipitation_probability_max[k],
      mm: raw.ranges?.[key] ?? [d.precipitation_sum[k], d.precipitation_sum[k]],
      sunrise: d.sunrise[k] * 1000,
      sunset: d.sunset[k] * 1000,
      el: elDay(key),
    }));

  return { today, now, periods, elToday: elDay(today), days, tomorrowKey: days[0]?.key };
}

// ---------------------------------------------------------------------------
// The picture

const TOP_H = 356;
const ROW_H = 58;
const BOTTOM_Y = 364;
const COLS = { day: 0, icon: 148, name: 214, temp: 340, wind: 460, pop: 616, mm: 684, sun: 776, el: 862 };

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
  const icon = await loadArt(`icons-week/${m.now.status}.png`);
  const iconW = icon ? icon.w * 3 : 0;
  const tempW = await handTempWidth(3, m.now.temp);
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
  await handTemp(c, 3, tx, ty + 36, m.now.temp);
  textN(c, 2, tx, ty + 36 + 72 + 6, feels);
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
    const pi = await loadArt(`icons-week/${p.status}.png`);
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
    textN(c, 1, COLS.sun, mid - 16, `Upp ${hm(d.sunrise)}`);
    textN(c, 1, COLS.sun, mid, `Ned ${hm(d.sunset)}`);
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
  let raw = live?.raw ?? null;
  let generatedAt = live?.generated_at ?? null;

  if (!raw || ageMin >= MIN_INTERVAL_MINUTES || process.env.FORCE_FETCH === "true") {
    try {
      const today = dayKey(nowMs);
      const tomorrow = dayKey(Date.parse(`${today}T12:00:00Z`) + 86400000);
      const [fc, ranges, el] = await Promise.all([fetchForecast(), fetchRanges(), fetchEl([today, tomorrow])]);
      raw = { fc, ranges, el: el.length ? el : (live?.raw?.el ?? []) };
      generatedAt = new Date(nowMs).toISOString();
      console.log(`forecast-gb: fetched - ${Object.keys(ranges).length} days with a model range, ${el.length} quarter prices`);
    } catch (err) {
      if (!raw) throw err;
      console.error(`forecast-gb: fetch failed - redrawing the last data: ${err.message}`);
    }
  } else {
    console.log(`forecast-gb: last fetch ${ageMin.toFixed(1)} min ago - redrawing it`);
  }

  const png = await render(buildModel(raw, nowMs));
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "forecast.png"), png);
  const data = {
    plugin: "forecast-gb",
    location: LOCATION.name,
    generated_at: generatedAt,
    drawn_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/forecast.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
    raw,
  };
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify(data));
  console.log("forecast-gb: picture drawn");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
