// TRMNL Plugin #7: Game Boy weather for Gråbo
//
// Top left, "nu": the current weather (next 0-120 min) as your hand-drawn
// picture, the clock and temperature in handwritten digits, and your
// handwritten name for it. Under it, "kommande": the next weather change
// within 8 hours (time, picture, temperature, name). Middle: the daily
// math riddles for kids (riddle.mjs). Right: SVT Text-TV headlines
// (news.mjs) over the SE3 electricity price - spot price for the hour and
// the price for the current 15 minutes (el.mjs). Bottom: school food /
// hemmamat (food.mjs).
// All Game Boy pixel art; "nu"/"kommande" are made from your own
// handwritten letters.
//
// Weather = a vote between every source that answers (each is optional):
//   - MET Norway nowcast        (radar-based, right now)        api.met.no
//   - MET Norway locationforecast (hourly)                     api.met.no
//   - SMHI snow1g                (hourly)        opendata-download-metfcst.smhi.se
//   - Open-Meteo, one request per model (hourly): ECMWF, DWD ICON, NOAA GFS,
//     MET Nordic, DMI HARMONIE                                api.open-meteo.com
// Each source's forecast is mapped to your 26 weather statuses, split into
// features (precipitation type, intensity, showers, thunder, cloud cover,
// fog), and the features are voted on - so e.g. 3 of 7 sources saying
// "light rain" doesn't win over 4 saying "dry". Temperature = median.
//
// Output (like the pictures plugin, so the clock redraws every refresh even
// when GitHub delays this workflow):
//   public/weather-gb/slots/0000.json ... 2359.json  <- TRMNL polls these
//   public/weather-gb/data.json                      <- latest data
// plus the static art (icons, labels, glyphs, headings) and the drawn
// riddle, news and electricity panels and the food band images.
//
// The weather is fetched at most every MIN_INTERVAL_MINUTES (15). Runs in
// between republish the slot files from the last data.json, so nothing
// disappears from GitHub Pages.

import { readdir, writeFile, mkdir, copyFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { fetchWithRetry } from "../../lib/http.mjs";
import { buildFood } from "./food.mjs";
import { riddlesFor, renderRiddles } from "./riddle.mjs";
import { fetchNews, renderNews } from "./news.mjs";
import { fetchEl, renderEl } from "./el.mjs";
import { parseNowcast, renderRain } from "./rain.mjs";
import { parseWeek, renderWeek } from "./week.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ART_DIR = path.join(__dirname, "art");
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "weather-gb");
const OUTPUT_PATH = path.join(PUBLIC_DIR, "data.json");

const LOCATION = { name: "Gråbo", lat: 57.835, lon: 12.3 };
const TIMEZONE = "Europe/Stockholm";
const USER_AGENT = "trmnl-plugins-hikmek/1.0 github.com/hikmek/trmnl_plugins";
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/weather-gb";
const LIVE_DATA_URL = `${BASE_URL}/data.json`;
// The school food / hemmamat comes from the lunch-lerum ("Matn") plugin:
// its freshly written file from this same workflow run if there is one,
// otherwise its published copy.
const LUNCH_LOCAL = path.join(__dirname, "..", "..", "public", "lunch-lerum", "data.json");
const LUNCH_LIVE_URL = "https://hikmek.github.io/trmnl_plugins/lunch-lerum/data.json";
const MIN_INTERVAL_MINUTES = 14; // ~every 15 min (a bit under to absorb schedule jitter)
const NOW_WINDOW_HOURS = 2; // "current weather" = the next 0-120 minutes
const LATER_FROM_HOURS = 3; // the "coming weather" side looks at +3h ...
const LATER_TO_HOURS = 8; // ... to +8h
const OPEN_METEO_MODELS = {
  ecmwf_ifs025: "ECMWF",
  icon_seamless: "DWD ICON",
  gfs_seamless: "NOAA GFS",
  metno_seamless: "MET Nordic",
  dmi_seamless: "DMI HARMONIE",
};
const HOUR = 3600 * 1000;

// ---------------------------------------------------------------------------
// Your 26 statuses, described as features.
//   p: precipitation (none | rain | sleet | snow), i: intensity 1-3,
//   s: showers, t: thunder, c: cloud cover 0-4, f: fog
// ---------------------------------------------------------------------------
const STATUS = {
  "klart": { p: "none", c: 0 },
  "mest-klart": { p: "none", c: 1 },
  "halvklart": { p: "none", c: 2 },
  "mycket-moln-sol": { p: "none", c: 3 },
  "mycket-moln": { p: "none", c: 4 },
  "dimma": { p: "none", c: 4, f: true },
  "latt-regnskur": { p: "rain", i: 1, s: true },
  "regnskur": { p: "rain", i: 2, s: true },
  "kraftig-regnskur": { p: "rain", i: 3, s: true },
  "askskur": { p: "rain", i: 2, s: true, t: true },
  "latt-by-regn-sno": { p: "sleet", i: 1, s: true },
  "by-regn-sno": { p: "sleet", i: 2, s: true },
  "kraftig-by-sno-regn": { p: "sleet", i: 3, s: true },
  "latt-snoby": { p: "snow", i: 1, s: true },
  "snoby": { p: "snow", i: 2, s: true },
  "kraftig-snoby": { p: "snow", i: 3, s: true },
  "latt-regn": { p: "rain", i: 1 },
  "regn": { p: "rain", i: 2 },
  "kraftigt-regn": { p: "rain", i: 3 },
  "regn-med-aska": { p: "rain", i: 2, t: true },
  "latt-snoblandat-regn": { p: "sleet", i: 1 },
  "snoblandat-regn": { p: "sleet", i: 2 },
  "kraftigt-snoblandat-regn": { p: "sleet", i: 3 },
  "latt-snofall": { p: "snow", i: 1 },
  "snofall": { p: "snow", i: 2 },
  "ymnigt-snofall": { p: "snow", i: 3 },
};

function statusFromFeatures({ p, i, s, t, c, f }) {
  if (p === "none") return f ? "dimma" : ["klart", "mest-klart", "halvklart", "mycket-moln-sol", "mycket-moln"][c];
  if (p === "rain" && t) return s ? "askskur" : "regn-med-aska";
  const names = {
    rain: s ? ["latt-regnskur", "regnskur", "kraftig-regnskur"] : ["latt-regn", "regn", "kraftigt-regn"],
    sleet: s ? ["latt-by-regn-sno", "by-regn-sno", "kraftig-by-sno-regn"] : ["latt-snoblandat-regn", "snoblandat-regn", "kraftigt-snoblandat-regn"],
    snow: s ? ["latt-snoby", "snoby", "kraftig-snoby"] : ["latt-snofall", "snofall", "ymnigt-snofall"],
  };
  return names[p][i - 1];
}

// How "big" a status is - used to pick the most notable weather a single
// source expects within a time window.
function weight(slug) {
  const st = STATUS[slug];
  if (st.p !== "none") return 100 + st.i * 10 + (st.t ? 5 : 0) + (st.p === "snow" ? 2 : st.p === "sleet" ? 1 : 0);
  return st.f ? 50 : st.c;
}

const median = (xs) => {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const mode = (xs) => {
  const n = {};
  for (const x of xs) n[x] = (n[x] ?? 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
};

// Combine several sources' statuses into one, feature by feature.
function vote(slugs) {
  const sts = slugs.map((s) => STATUS[s]);
  const wet = sts.filter((s) => s.p !== "none");
  if (wet.length * 2 > sts.length) {
    // most sources expect precipitation
    return statusFromFeatures({
      p: mode(wet.map((s) => s.p)),
      i: Math.round(median(wet.map((s) => s.i))),
      s: wet.filter((s) => s.s).length * 2 > wet.length,
      t: sts.filter((s) => s.t).length * 3 >= sts.length, // thunder if a third say so
    });
  }
  const dry = sts.filter((s) => s.p === "none");
  if (dry.filter((s) => s.f).length * 2 > dry.length) return "dimma";
  // Clouds: median of everyone (wet sources count as overcast).
  return statusFromFeatures({ p: "none", c: Math.round(median(sts.map((s) => (s.p === "none" ? s.c : 4)))) });
}

// ---------------------------------------------------------------------------
// Each source -> your statuses
// ---------------------------------------------------------------------------

// MET Norway symbol_code (Yr's symbols), with _day/_night/_polartwilight removed.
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

// SMHI weather symbol 1-27 (same numbering as the classic Wsymb2).
const SMHI = [null,
  "klart", "mest-klart", "halvklart", "halvklart", "mycket-moln-sol", "mycket-moln", "dimma",
  "latt-regnskur", "regnskur", "kraftig-regnskur", "askskur",
  "latt-by-regn-sno", "by-regn-sno", "kraftig-by-sno-regn",
  "latt-snoby", "snoby", "kraftig-snoby",
  "latt-regn", "regn", "kraftigt-regn", "regn-med-aska",
  "latt-snoblandat-regn", "snoblandat-regn", "kraftigt-snoblandat-regn",
  "latt-snofall", "snofall", "ymnigt-snofall"];
const fromSmhi = (n) => SMHI[n] ?? null;

// WMO weather code (Open-Meteo).
const WMO = {
  0: "klart", 1: "mest-klart", 2: "halvklart", 3: "mycket-moln", 45: "dimma", 48: "dimma",
  51: "latt-regn", 53: "latt-regn", 55: "regn", 56: "latt-snoblandat-regn", 57: "snoblandat-regn",
  61: "latt-regn", 63: "regn", 65: "kraftigt-regn", 66: "latt-snoblandat-regn", 67: "snoblandat-regn",
  71: "latt-snofall", 73: "snofall", 75: "ymnigt-snofall", 77: "latt-snofall",
  80: "latt-regnskur", 81: "regnskur", 82: "kraftig-regnskur", 85: "latt-snoby", 86: "kraftig-snoby",
  95: "askskur", 96: "askskur", 99: "askskur",
};
const fromWmo = (n) => WMO[n] ?? null;

// Every source returns { name, hours: [{ start, temp, status }], now?: { temp, status } }
// where `start` (ms) begins the hour the status describes and `temp` is the
// temperature at `start`.

async function getJson(url, headers = {}) {
  const res = await fetchWithRetry(url, { headers: { "User-Agent": USER_AGENT, ...headers } }, { retries: 2 });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

async function metNowcast() {
  const j = await getJson(`https://api.met.no/weatherapi/nowcast/2.0/complete?lat=${LOCATION.lat}&lon=${LOCATION.lon}`);
  const e = j.properties.timeseries[0];
  const status = fromMet(e.data.next_1_hours?.summary?.symbol_code);
  return { name: "MET nowcast", hours: [], now: { temp: e.data.instant.details.air_temperature, status }, nowcast: parseNowcast(j) };
}

async function metForecast() {
  const j = await getJson(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${LOCATION.lat}&lon=${LOCATION.lon}`);
  const hours = j.properties.timeseries.map((e) => ({
    start: Date.parse(e.time),
    temp: e.data.instant.details.air_temperature,
    status: fromMet(e.data.next_1_hours?.summary?.symbol_code ?? e.data.next_6_hours?.summary?.symbol_code),
  }));
  return { name: "MET (Yr)", hours };
}

async function smhi() {
  const j = await getJson(
    `https://opendata-download-metfcst.smhi.se/api/category/snow1g/version/1/geotype/point/lon/${LOCATION.lon}/lat/${LOCATION.lat}/data.json`,
  );
  const hours = j.timeSeries.map((e) => {
    const end = Date.parse(e.time);
    const start = e.intervalParametersStartTime ? Date.parse(e.intervalParametersStartTime) : end - HOUR;
    return { start, temp: e.data.air_temperature, status: fromSmhi(e.data.symbol_code) };
  });
  return { name: "SMHI", hours };
}

async function openMeteo(model, name) {
  const j = await getJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}` +
      `&hourly=temperature_2m,weather_code&models=${model}&forecast_days=2&timeformat=unixtime&timezone=GMT`,
  );
  const h = j.hourly;
  // Open-Meteo's hourly weather code describes the PRECEDING hour.
  const hours = h.time.map((t, k) => ({
    start: t * 1000 - HOUR,
    temp: h.temperature_2m[k],
    status: fromWmo(h.weather_code[k]),
  })).filter((x) => x.status && typeof x.temp === "number");
  if (!hours.length) throw new Error("no data");
  return { name: `Open-Meteo ${name}`, hours };
}

// Hourly temperature and wind for the curve over the electricity prices.
// past_days=1 so the day is complete from midnight even early in the morning.
async function fetchWx() {
  try {
    const j = await getJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}` +
        `&hourly=temperature_2m,wind_speed_10m&wind_speed_unit=ms&past_days=1&forecast_days=2&timeformat=unixtime&timezone=GMT`,
    );
    const h = j.hourly;
    const hours = h.time
      .map((t, k) => ({ t: t * 1000, temp: h.temperature_2m[k], wind: h.wind_speed_10m[k] }))
      .filter((x) => typeof x.temp === "number" && typeof x.wind === "number");
    return hours.length ? { fetched_at: new Date().toISOString(), hours } : null;
  } catch (err) {
    console.error(`  hourly temp/wind failed: ${err.message}`);
    return null;
  }
}

// New hours win; stored hours fill the gaps (so a failed fetch keeps the
// curve). Only the last ~2 days are kept.
function mergeWx(old, fresh) {
  const byT = new Map();
  for (const h of old?.hours ?? []) byT.set(h.t, h);
  for (const h of fresh?.hours ?? []) byT.set(h.t, h);
  const from = Date.now() - 36 * 3600000;
  const hours = [...byT.values()].filter((h) => h.t >= from).sort((a, b) => a.t - b.t);
  return hours.length ? { fetched_at: fresh?.fetched_at ?? old?.fetched_at, hours } : null;
}

// 7-day forecast for the week screen (weather-gb-week).
async function fetchWeek() {
  try {
    const j = await getJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max` +
        `&wind_speed_unit=ms&timezone=${encodeURIComponent(TIMEZONE)}&forecast_days=8`,
    );
    return parseWeek(j, fromWmo);
  } catch (err) {
    console.error(`  week forecast failed: ${err.message}`);
    return null;
  }
}

async function fetchAllSources() {
  const jobs = [
    metNowcast(),
    metForecast(),
    smhi(),
    ...Object.entries(OPEN_METEO_MODELS).map(([m, n]) => openMeteo(m, n)),
  ];
  const names = ["MET nowcast", "MET (Yr)", "SMHI", ...Object.values(OPEN_METEO_MODELS).map((n) => `Open-Meteo ${n}`)];
  const results = await Promise.allSettled(jobs);
  const ok = [];
  results.forEach((r, k) => {
    if (r.status === "fulfilled") ok.push(r.value);
    else console.error(`  ${names[k]} failed - skipping: ${r.reason?.message ?? r.reason}`);
  });
  return ok;
}

// ---------------------------------------------------------------------------
// Combine
// ---------------------------------------------------------------------------

// The most notable status a source expects in [from, to).
function notableIn(src, from, to) {
  const inWindow = src.hours.filter((h) => h.status && h.start < to && h.start + HOUR > from);
  if (!inWindow.length) return null;
  return inWindow.reduce((best, h) => (weight(h.status) > weight(best) ? h.status : best), inWindow[0].status);
}

// A source's temperature closest to time t (within 90 min).
function tempAt(src, t) {
  let best = null;
  for (const h of src.hours) {
    if (typeof h.temp !== "number") continue;
    const d = Math.abs(h.start - t);
    if (d <= 1.5 * HOUR && (!best || d < best.d)) best = { d, v: h.temp };
  }
  return best?.v ?? null;
}

function combine(sources, nowMs) {
  // Now: the next 0-120 minutes.
  const nowStatuses = [];
  const nowTemps = [];
  for (const src of sources) {
    const st = src.now?.status ?? notableIn(src, nowMs, nowMs + NOW_WINDOW_HOURS * HOUR);
    if (st) nowStatuses.push(st);
    const t = src.now?.temp ?? tempAt(src, nowMs);
    if (typeof t === "number") nowTemps.push(t);
  }
  if (!nowStatuses.length || !nowTemps.length) throw new Error("no usable weather from any source");
  const now = { status: vote(nowStatuses), temp: Math.round(median(nowTemps)) };

  // Later: the first whole hour in +3h..+8h where the kind of weather
  // (dry / rain / sleet / snow / fog) differs from now - "rain at 22:00".
  // If nothing changes, show +8h.
  const kind = (slug) => (STATUS[slug].f ? "fog" : STATUS[slug].p);
  const hourStart = Math.floor(nowMs / HOUR) * HOUR;
  let later = null;
  for (let h = LATER_FROM_HOURS; h <= LATER_TO_HOURS; h++) {
    const t = hourStart + h * HOUR;
    const sts = sources.map((s) => s.hours.find((x) => x.start === t)?.status).filter(Boolean);
    const temps = sources.map((s) => tempAt(s, t)).filter((v) => typeof v === "number");
    if (!sts.length || !temps.length) continue;
    later = { at: t, status: vote(sts), temp: Math.round(median(temps)) };
    if (kind(later.status) !== kind(now.status)) break;
  }
  return { now, later };
}

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

const glyphUrl = (g) => `${BASE_URL}/glyphs/${g}.png`;
function tempGlyphs(t) {
  const out = t < 0 ? [glyphUrl("minus")] : [];
  for (const ch of String(Math.abs(t))) out.push(glyphUrl(ch));
  out.push(glyphUrl("degree"));
  return out;
}
function localHHMM(ms) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hour12: false })
    .format(new Date(ms))
    .replace(".", ":");
}
function timeGlyphs(hhmm) {
  return [...hhmm].map((ch) => glyphUrl(ch === ":" ? "colon" : ch));
}
function describe(status, temp) {
  return {
    status,
    text: STATUS_TEXT[status],
    icon_url: `${BASE_URL}/icons/${status}.png`,
    label_url: `${BASE_URL}/labels/${status}.png`,
    temp,
    temp_glyphs: tempGlyphs(temp),
  };
}
let STATUS_TEXT = {};

async function copyDir(from, to, filter) {
  await mkdir(to, { recursive: true });
  let files = [];
  try {
    files = (await readdir(from)).filter(filter);
  } catch {
    return [];
  }
  for (const f of files) await copyFile(path.join(from, f), path.join(to, f));
  return files.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

async function getLunchData() {
  try {
    return JSON.parse(await readFile(LUNCH_LOCAL, "utf8"));
  } catch {
    try {
      const res = await fetch(LUNCH_LIVE_URL, { signal: AbortSignal.timeout(10000) });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }
}

// Food band: two pixel images (idag / imorgon), rebuilt on every run so
// the day rolls over within ~15 min of midnight. ?v= changes whenever the
// picture does, so nothing gets stuck in a cache.
async function publishFood(nowMs) {
  try {
    const slots = await buildFood(await getLunchData(), nowMs);
    const dir = path.join(PUBLIC_DIR, "food");
    await mkdir(dir, { recursive: true });
    const out = {};
    for (const [i, slot] of slots.entries()) {
      const name = `food-${i + 1}.png`;
      await writeFile(path.join(dir, name), slot.png);
      const v = createHash("md5").update(slot.png).digest("hex").slice(0, 8);
      out[i === 0 ? "food_today" : "food_tomorrow"] = { url: `${BASE_URL}/food/${name}?v=${v}`, kind: slot.kind, date: slot.date, heading: slot.heading };
    }
    console.log(`weather-gb: food band ${slots.map((s) => `${s.date} ${s.kind}`).join(", ")}`);
    return out;
  } catch (err) {
    console.error(`weather-gb: food band failed - leaving it out: ${err.message}`);
    return {};
  }
}

// Riddle panel: today's two riddles + yesterday's answers, re-drawn every
// run (it changes at midnight Stockholm time).
async function publishRiddles(nowMs) {
  try {
    const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(new Date(ms)); // YYYY-MM-DD
    const today = dayKey(nowMs);
    const yesterday = dayKey(Date.parse(`${today}T12:00:00Z`) - 86400000);
    const header = new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, weekday: "short", day: "numeric", month: "short" })
      .format(new Date(nowMs))
      .replace(/\./g, "");
    const png = await renderRiddles(riddlesFor(today), riddlesFor(yesterday), header);
    const dir = path.join(PUBLIC_DIR, "riddle");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "riddle.png"), png);
    return `${BASE_URL}/riddle/riddle.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`;
  } catch (err) {
    console.error(`weather-gb: riddle panel failed - leaving it out: ${err.message}`);
    return null;
  }
}

// News panel: one pixel image, re-drawn every run from the stored headlines.
async function publishNews(news) {
  try {
    const at = news?.fetched_at ? new Date(news.fetched_at) : null;
    const header = at
      ? `${new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, weekday: "short", day: "numeric", month: "short" }).format(at).replace(/\./g, "")} ${localHHMM(at.getTime())}`
      : "";
    const png = await renderNews(news, header);
    const dir = path.join(PUBLIC_DIR, "news");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "news.png"), png);
    return `${BASE_URL}/news/news.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`;
  } catch (err) {
    console.error(`weather-gb: news panel failed - leaving it out: ${err.message}`);
    return null;
  }
}

// Electricity panel: one image per quarter of the next 24 h (el/HHMM.png,
// local time), so each slot file points at the quarter it will be shown in.
// Returns Map(quarter start ms -> url).
async function publishEl(el, wx, nowMs) {
  try {
    const dir = path.join(PUBLIC_DIR, "el");
    await mkdir(dir, { recursive: true });
    const urls = new Map();
    const q0 = Math.floor(nowMs / 900000) * 900000;
    for (let i = 0; i < 96; i++) {
      const q = q0 + i * 900000;
      const name = localHHMM(q).replace(":", "");
      const png = await renderEl(el, wx, q, TIMEZONE);
      await writeFile(path.join(dir, `${name}.png`), png);
      urls.set(q, `${BASE_URL}/el/${name}.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`);
    }
    return urls;
  } catch (err) {
    console.error(`weather-gb: electricity panel failed - leaving it out: ${err.message}`);
    return null;
  }
}

// Today and tomorrow (Stockholm) as "YYYY-MM-DD", for the price API.
function elDates(nowMs) {
  const day = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(new Date(ms));
  const today = day(nowMs);
  return [today, day(Date.parse(`${today}T12:00:00Z`) + 86400000)];
}

// Rain box: one image per quarter for the next 2 hours (rain/q0..q7.png),
// each showing the 90 minutes from that quarter. Slots further ahead get
// none (they're rewritten long before they're shown).
async function publishRain(nowcast, nowMs) {
  try {
    const dir = path.join(PUBLIC_DIR, "rain");
    await mkdir(dir, { recursive: true });
    const urls = new Map();
    const q0 = Math.floor(nowMs / 900000) * 900000;
    for (let i = 0; i < 8; i++) {
      const q = q0 + i * 900000;
      const png = await renderRain(nowcast, q);
      await writeFile(path.join(dir, `q${i}.png`), png);
      urls.set(q, `${BASE_URL}/rain/q${i}.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`);
    }
    return urls;
  } catch (err) {
    console.error(`weather-gb: rain box failed - leaving it out: ${err.message}`);
    return null;
  }
}

// Week screen: one picture, re-drawn every run (the first row is "Idag").
async function publishWeek(week, nowMs) {
  try {
    const todayKey = new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(new Date(nowMs));
    const png = await renderWeek(week, todayKey);
    const dir = path.join(PUBLIC_DIR, "week");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "week.png"), png);
    return `${BASE_URL}/week/week.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`;
  } catch (err) {
    console.error(`weather-gb: week picture failed - leaving it out: ${err.message}`);
    return null;
  }
}

async function getLiveData() {
  try {
    const res = await fetch(LIVE_DATA_URL, { signal: AbortSignal.timeout(10000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------

async function main() {
  // Static art -> GitHub Pages (every run - the site is rebuilt each time).
  const isPng = (f) => f.endsWith(".png");
  await copyDir(path.join(ART_DIR, "icons"), path.join(PUBLIC_DIR, "icons"), isPng);
  await copyDir(path.join(ART_DIR, "labels"), path.join(PUBLIC_DIR, "labels"), isPng);
  await copyDir(path.join(ART_DIR, "glyphs"), path.join(PUBLIC_DIR, "glyphs"), isPng);
  await copyDir(path.join(ART_DIR, "headings"), path.join(PUBLIC_DIR, "headings"), isPng);
  STATUS_TEXT = Object.fromEntries(
    Object.entries(JSON.parse(await readFile(path.join(ART_DIR, "statuses.json"), "utf8"))).map(([k, v]) => [k, v.text]),
  );

  const live = await getLiveData();
  const nowMs = Date.now();
  const liveAgeMin = live?.generated_at ? (nowMs - Date.parse(live.generated_at)) / 60000 : Infinity;

  let data;
  if (live && liveAgeMin < MIN_INTERVAL_MINUTES && process.env.FORCE_FETCH !== "true") {
    console.log(`weather-gb: last fetch ${liveAgeMin.toFixed(1)} min ago - republishing it`);
    data = { ...live };
    // Fill in panels the stored data lacks (e.g. right after a code update).
    if (!data.news) {
      data.news = await fetchNews();
      console.log(`weather-gb: no stored headlines - Text-TV ${data.news ? `${data.news.items.length} headlines` : "unavailable"}`);
    }
    const q = Math.floor(nowMs / 900000) * 900000;
    if (!data.el?.prices?.some((p) => p.start <= q && q < p.end)) {
      data.el = (await fetchEl(elDates(nowMs))) ?? data.el ?? null;
      console.log(`weather-gb: no stored price for now - elpris ${data.el ? `${data.el.prices.length} quarters` : "unavailable"}`);
    }
    if (!data.week) {
      data.week = await fetchWeek();
      console.log(`weather-gb: no stored week forecast - ${data.week ? `${data.week.length} days` : "unavailable"}`);
    }
    if (!data.wx?.hours?.some((h) => Math.abs(h.t - nowMs) < 3600000)) {
      data.wx = mergeWx(live?.wx, await fetchWx());
      console.log(`weather-gb: no stored hourly weather - ${data.wx ? `${data.wx.hours.length} hours` : "unavailable"}`);
    }
  } else {
    const sources = await fetchAllSources();
    console.log(`weather-gb: ${sources.length} sources answered: ${sources.map((s) => s.name).join(", ")}`);
    let weather;
    try {
      weather = combine(sources, nowMs);
    } catch (err) {
      if (!live) throw err;
      console.error(`weather-gb: ${err.message} - keeping the last data`);
      data = live;
    }
    if (weather) {
      const news = await fetchNews();
      console.log(`weather-gb: Text-TV ${news ? `${news.items.length} headlines` : "unavailable - keeping the last ones"}`);
      const el = await fetchEl(elDates(nowMs));
      const wx = mergeWx(live?.wx, await fetchWx());
      const week = await fetchWeek();
      console.log(`weather-gb: week forecast ${week ? `${week.length} days` : "unavailable - keeping the last one"}`);
      console.log(`weather-gb: hourly temp/wind ${wx ? `${wx.hours.length} hours` : "unavailable"}`);
      console.log(`weather-gb: elpris ${el ? `${el.prices.length} quarters` : "unavailable - keeping the last ones"}`);
      data = {
        plugin: "weather-gb",
        generated_at: new Date(nowMs).toISOString(),
        location: LOCATION.name,
        sources: sources.map((s) => s.name),
        source_count: sources.length,
        digits_url: `${BASE_URL}/glyphs`, // clock: + "/0.png" ... "/9.png", "/colon.png"
        heading_now_url: `${BASE_URL}/headings/nu.png`,
        heading_later_url: `${BASE_URL}/headings/kommande.png`,
        now: describe(weather.now.status, weather.now.temp),
        later: weather.later
          ? {
              ...describe(weather.later.status, weather.later.temp),
              time: localHHMM(weather.later.at),
              time_glyphs: timeGlyphs(localHHMM(weather.later.at)),
            }
          : null,
        news: news ?? live?.news ?? null,
        el: el ?? live?.el ?? null,
        week: week ?? live?.week ?? null,
        // radar nowcast for the rain box; an old one (> 30 min) is useless
        nowcast:
          sources.find((x) => x.nowcast)?.nowcast ??
          (live?.nowcast && nowMs - Date.parse(live.nowcast.fetched_at) < 30 * 60000 ? live.nowcast : null),
        wx,
      };
    }
  }

  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(OUTPUT_PATH, JSON.stringify(data, null, 2));

  // One file per minute (see the pictures plugin for why): the minute in
  // the file name is UTC, because that's what TRMNL's "now" is.
  const food = await publishFood(nowMs);
  const riddleUrl = await publishRiddles(nowMs);
  const newsUrl = await publishNews(data.news);
  const elUrls = await publishEl(data.el, data.wx, nowMs);
  const rainUrls = await publishRain(data.nowcast, nowMs);
  const weekUrl = await publishWeek(data.week, nowMs);
  const { kid_blocks: _kb, food_today: _ft, food_tomorrow: _fm, news: _n, el: _el, wx: _wx, nowcast: _nc, week: _wk, ...rest } = data;
  Object.assign(rest, food, { riddle_url: riddleUrl, news_url: newsUrl, week_url: weekUrl });
  const minuteNow = Math.floor(nowMs / 60000) * 60000;
  const utcMidnight = Math.floor(nowMs / 86400000) * 86400000;
  const slotsDir = path.join(PUBLIC_DIR, "slots");
  await mkdir(slotsDir, { recursive: true });
  for (let m = 0; m < 24 * 60; m++) {
    const hhmm = `${String(Math.floor(m / 60)).padStart(2, "0")}${String(m % 60).padStart(2, "0")}`;
    // The moment this slot file will be shown: the next time it's this UTC minute.
    let at = utcMidnight + m * 60000;
    if (at < minuteNow) at += 86400000;
    const slot = { ...rest, slot: hhmm, el_url: elUrls?.get(Math.floor(at / 900000) * 900000) ?? null, rain_url: rainUrls?.get(Math.floor(at / 900000) * 900000) ?? null };
    await writeFile(path.join(slotsDir, `${hhmm}.json`), JSON.stringify(slot));
  }
  console.log(`weather-gb: now ${data.now.status} ${data.now.temp}°, later ${data.later?.time} ${data.later?.status} ${data.later?.temp}° - wrote 1440 slot files`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
