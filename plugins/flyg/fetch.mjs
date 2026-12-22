// flyg: "Kommer flygplan?" - the planes flying over our house in Game
// Boy pixel style with a dash of glam rock (lightning bolts, stars, glitter).
// Light look: white with black lines, the big plane drawn as an outline.
//
//  - the plane closest to the house right now: a big pixel picture of its
//    kind, flight, airline, route (from - to), height, speed, distance
//  - facts about the type: maker, seats, range
//  - VAR ÄR PLANET? a small radar map with the house in the middle and every
//    plane within 25 km
//  - statistics: today and in total since the start
//
// Data: adsb.lol - an open, community-run ADS-B network (no key; ODbL), with
// opendata.adsb.fi as a fallback; routes from adsb.lol's routeset. Home from
// the GitHub secrets FLYG_LAT/FLYG_LON (or GLASS_LAT/GLASS_LON), else Gråbo.
// The workflow runs about every 5 minutes; the statistics count the planes
// seen within 25 km on those runs (state.json keeps them between runs).
//
// Output (GitHub Pages):
//   public/flyg/data.json   <- TRMNL polls this (Polling URL)
//   public/flyg/flyg.png    <- the picture, ?v=<md5> in data.json
//   public/flyg/state.json  <- the statistics, read back by the next run

import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { loadFont, createCanvas, drawText, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";
import { TYPES, KIND_NAMES, CATEGORY_KIND, AIRLINES } from "./types.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "flyg");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/flyg";
const TIMEZONE = "Europe/Stockholm";
const HOME = {
  lat: Number(process.env.FLYG_LAT || process.env.GLASS_LAT) || 57.835,
  lon: Number(process.env.FLYG_LON || process.env.GLASS_LON) || 12.3,
};
const RADIUS_KM = 50;
// "nära över huset": close enough to see and hear - within 5 km of the house
// at most 3 000 m up (not on the ground)
const CLOSE_KM = 5, CLOSE_ALT_M = 3000;
const isClose = (km, altM, ground) => !ground && altM !== null && km <= CLOSE_KM && altM <= CLOSE_ALT_M;
// the picture and statistics are made at most every 15 minutes; runs in
// between keep the last published files
const INTERVAL_MIN = Number(process.env.FLYG_INTERVAL ?? 14);
const UA = "trmnl-plugins-hikmek/1.0 (+https://github.com/hikmek/trmnl_plugins)";

const W = 980;
const H = 680;

// ---------------------------------------------------------------------------
// Data

const km = (a, b) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(x));
};
const bearing = (a, b) => {
  const r = Math.PI / 180, y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
};
const getJson = async (url, opts = {}) => {
  const res = await fetch(url, { ...opts, headers: { "User-Agent": UA, Accept: "application/json", ...(opts.headers ?? {}) }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
};

async function fetchPlanes() {
  const nm = Math.ceil((RADIUS_KM * 1.4) / 1.852);
  const urls = [
    `https://api.adsb.lol/v2/lat/${HOME.lat}/lon/${HOME.lon}/dist/${nm}`,
    `https://opendata.adsb.fi/api/v2/lat/${HOME.lat}/lon/${HOME.lon}/dist/${nm}`,
  ];
  for (const u of urls) {
    try {
      const j = await getJson(u);
      return (j.ac ?? j.aircraft ?? []).filter((a) => typeof a.lat === "number" && typeof a.lon === "number");
    } catch (err) { console.error(`flyg: ${err.message}`); }
  }
  throw new Error("no ADS-B source answered");
}

async function fetchRoutes(planes) {
  const ask = planes.filter((p) => p.flight).map((p) => ({ callsign: p.flight, lat: p.lat, lng: p.lon }));
  if (!ask.length) return {};
  try {
    const r = await getJson("https://api.adsb.lol/api/0/routeset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planes: ask }) });
    const out = {};
    for (const x of r ?? []) {
      const aps = x._airports ?? [];
      if (aps.length >= 2 && x.plausible !== false) out[x.callsign] = { from: aps[0], to: aps[aps.length - 1], airline: x.airline_code };
      else if (x.airline_code) out[x.callsign] = { airline: x.airline_code };
    }
    return out;
  } catch (err) {
    console.error(`flyg: routes: ${err.message}`);
    return {};
  }
}


// when the plane passes closest to the house, if it keeps its course and speed
function passInfo(a) {
  if (typeof a.track !== "number" || typeof a.gs !== "number" || a.gs < 30) return null;
  const x = (a.lon - HOME.lon) * Math.cos((HOME.lat * Math.PI) / 180) * 111.32, y = (a.lat - HOME.lat) * 111.32;
  const t = (a.track * Math.PI) / 180, sx = Math.sin(t), sy = Math.cos(t);
  const along = -(x * sx + y * sy); // km left to the closest point (negative: already passed)
  return { min: (along / (a.gs * 1.852)) * 60, closestKm: Math.abs(x * sy - y * sx) };
}

function describe(a, routes) {
  const flight = (a.flight ?? "").trim();
  const t = (a.t ?? "").toUpperCase();
  const info = TYPES[t];
  const kind = info?.[4] ?? CATEGORY_KIND[a.category] ?? "narrow";
  const route = routes[flight] ?? null;
  const code = route?.airline ?? (/^[A-Z]{3}\d/.test(flight) ? flight.slice(0, 3) : null);
  const altFt = typeof a.alt_baro === "number" ? a.alt_baro : typeof a.alt_geom === "number" ? a.alt_geom : null;
  return {
    hex: a.hex, flight: flight || a.r || a.hex, reg: a.r ?? "", type: t, info, kind,
    airline: code ? AIRLINES[code] ?? code : a.ownOp ?? "",
    from: route?.from ?? null, to: route?.to ?? null,
    altM: altFt === null ? null : Math.round(altFt * 0.3048), ground: a.alt_baro === "ground",
    kmh: typeof a.gs === "number" ? Math.round(a.gs * 1.852) : null,
    track: typeof a.track === "number" ? a.track : null,
    climb: typeof a.baro_rate === "number" ? a.baro_rate : null,
    lat: a.lat, lon: a.lon, km: km(HOME, a), brg: bearing(HOME, a),
    pass: passInfo(a),
  };
}

// ---------------------------------------------------------------------------
// Statistics: today and in total, kept in state.json between runs

async function loadState() {
  if (process.env.FLYG_STATE) { try { return JSON.parse(await readFile(process.env.FLYG_STATE, "utf8")); } catch {} }
  // a missing file (first run) starts the count; any other failure stops the
  // run, so a network glitch never resets the statistics (the workflow then
  // keeps the last published files)
  const res = await fetch(`${BASE_URL}/state.json`, { signal: AbortSignal.timeout(15000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`state.json: HTTP ${res.status}`);
  return res.json();
}
const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(ms);

function freshDay(today) { return { date: today, seen: {}, closeSeen: {}, count: 0, close: 0, airlines: {}, lowest: null, highest: null, fastest: null, closest: null, chunks: [], log: {} }; }

// one plane seen near the house: s = { hex, flight, type, airline, altM, kmh,
// km, ground, at, close }
function addSighting(st, s) {
  const rec = { flight: s.flight, type: s.type, altM: s.altM, kmh: s.kmh, km: Math.round(s.km * 10) / 10, at: new Date(s.at).toISOString() };
  const better = (cur, key, cmp) => (s[key] === null || s[key] === undefined || s.ground ? cur : !cur || cmp(s[key], cur[key]) ? rec : cur);
  const firstToday = !st.day.seen[s.hex], firstClose = s.close && !st.day.closeSeen[s.hex];
  st.day.seen[s.hex] = 1;
  if (s.close) st.day.closeSeen[s.hex] = 1;
  for (const d of [st.day, st.total]) {
    if (firstToday) {
      d.count++;
      if (s.airline) d.airlines[s.airline] = (d.airlines[s.airline] ?? 0) + 1;
      if (d === st.total && s.type) d.types[s.type] = (d.types[s.type] ?? 0) + 1;
    }
    if (firstClose) d.close = (d.close ?? 0) + 1;
    if (s.altM === null || s.altM === undefined || s.altM >= 50) d.lowest = better(d.lowest, "altM", (x, y) => x < y); // skip planes on or near the ground
    d.highest = better(d.highest, "altM", (x, y) => x > y);
    d.fastest = better(d.fastest, "kmh", (x, y) => x > y);
    d.closest = !d.closest || s.km < d.closest.km ? rec : d.closest;
  }
  // today's schedule: when each plane passed (or will pass) closest
  const prev = st.day.log[s.hex];
  if (!prev || s.km < prev.km || (prev.at > s.at && s.km <= prev.km + 0.5)) st.day.log[s.hex] = { f: s.flight, t: s.type || prev?.t || "", at: s.at, km: Math.round(s.km * 10) / 10, c: s.close || prev?.c ? 1 : 0 };
  else if (s.close) prev.c = 1;
}

function prepState(st, nowMs) {
  const today = dayKey(nowMs);
  st ??= {};
  st.total ??= { since: today, count: 0, close: 0, types: {}, airlines: {}, lowest: null, highest: null, fastest: null, closest: null };
  st.total.close ??= 0;
  if (st.day?.date !== today) st.day = freshDay(today);
  for (const k of ["closeSeen", "log"]) st.day[k] ??= {};
  st.day.chunks ??= [];
  st.day.close ??= 0;
  return st;
}

function updateState(st, near, nowMs) {
  for (const p of near) {
    const at = p.pass && p.pass.min > -30 && p.pass.min < 60 ? Math.round(nowMs + p.pass.min * 60000) : nowMs;
    const kmc = p.pass && p.pass.min > -30 && p.pass.min < 60 ? Math.min(p.pass.closestKm, p.km) : p.km;
    addSighting(st, { hex: p.hex, flight: p.flight, type: p.info?.[0] ?? p.type ?? "", airline: p.airline, altM: p.altM, kmh: p.kmh, km: kmc, ground: p.ground, at, close: isClose(kmc, p.altM, p.ground) });
  }
  // recent positions per plane, for the trail on the radar (last 30 minutes)
  st.trails ??= {};
  for (const p of near) (st.trails[p.hex] ??= []).push([Math.round(p.lat * 1e4) / 1e4, Math.round(p.lon * 1e4) / 1e4, nowMs]);
  for (const [h, pts] of Object.entries(st.trails)) {
    const keep = pts.filter((q) => nowMs - q[2] < 30 * 60000).slice(-8);
    if (keep.length) st.trails[h] = keep; else delete st.trails[h];
  }
  if (near.length) st.last = { flight: near[0].flight, type: near[0].info?.[0] ?? near[0].type, at: new Date(nowMs).toISOString() };
  st.lastRun = nowMs;
  return st;
}

// ---------------------------------------------------------------------------
// Landvetter's arrivals for the next day, from Swedavia's FlightInfo API (key
// in the GitHub secret SWEDAVIA_KEY). Fetched at most every 30 minutes, kept
// in state.json. Whether a landing will pass over the house is guessed from
// today: how many of the planes that landed in the last three hours came close
// over the house (that depends on which way they land, which follows the wind).

const SWEDAVIA_KEY = process.env.SWEDAVIA_KEY;
const lowerKeys = (v) => (Array.isArray(v) ? v.map(lowerKeys) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k.toLowerCase(), lowerKeys(x)])) : v);
const normCs = (cs) => String(cs ?? "").replace(/\s+/g, "").toUpperCase();

async function fetchArrivals(st, nowMs) {
  if (!SWEDAVIA_KEY) return;
  if (st.arr?.at && nowMs - st.arr.at < 30 * 60000 && !process.env.FLYG_ARRFIX) return;
  const list = new Map();
  let fmt = st.arr?.fmt ?? null, err = null;
  for (const day of [0, 1].map((k) => new Date(nowMs + k * 86400e3).toISOString().slice(0, 10))) {
    for (const f of fmt ? [fmt] : ["iso", "short"]) {
      const ds = f === "iso" ? day : day.slice(2).replace(/-/g, "");
      try {
        let j;
        if (process.env.FLYG_ARRFIX) j = JSON.parse(await readFile(process.env.FLYG_ARRFIX, "utf8"));
        else {
          const res = await fetch(`https://api.swedavia.se/flightinfo/v2/GOT/arrivals/${ds}`, { headers: { "Ocp-Apim-Subscription-Key": SWEDAVIA_KEY, "Cache-Control": "no-cache", Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
          if (!res.ok) { err = `GOT/arrivals/${ds}: HTTP ${res.status}`; continue; }
          j = await res.json();
        }
        const flights = lowerKeys(j).flights ?? [];
        for (const x of flights) {
          const t = x.arrivaltime ?? {}, id = x.flightid ?? x.flightlegidentifier?.flightid;
          const sch = Date.parse(t.scheduledutc ?? "");
          if (!id || !sch) continue;
          list.set(`${id}|${sch}`, {
            id, cs: normCs(x.flightlegidentifier?.callsign), from: x.departureairportswedish ?? x.departureairportenglish ?? "",
            fromIata: x.flightlegidentifier?.departureairportiata ?? "", airline: x.airlineoperator?.name ?? "",
            sch, est: Date.parse(t.estimatedutc ?? "") || null, act: Date.parse(t.actualutc ?? "") || null,
            status: x.locationandstatus?.flightlegstatus ?? "", statusSv: x.locationandstatus?.flightlegstatusswedish ?? "",
          });
        }
        if (flights.length || f === "short" || fmt) { fmt = f; break; }
      } catch (e) { err = `GOT/arrivals/${ds}: ${e.message}`; }
    }
  }
  if (list.size) st.arr = { at: nowMs, fmt, list: [...list.values()].filter((a) => (a.act ?? a.est ?? a.sch) > nowMs - 6 * 3600e3).sort((a, b) => (a.est ?? a.sch) - (b.est ?? b.sch)) };
  st.arrErr = err && !list.size ? `${new Date(nowMs).toISOString()} ${err}` : undefined;
}

// the planes that landed in the last 3 hours, and how many came over the house
function landingGuess(st, nowMs) {
  const log = st.day?.log ?? {}, byCs = new Map(Object.values(log).map((e) => [normCs(e.f), e]));
  const landed = (st.arr?.list ?? []).filter((a) => { const t = a.act ?? a.est ?? a.sch; return t <= nowMs && t > nowMs - 3 * 3600e3 && a.status !== "CAN"; });
  const seen = landed.filter((a) => a.cs && byCs.has(a.cs));
  const over = seen.filter((a) => byCs.get(a.cs).c);
  return { landed: landed.length, seen: seen.length, over: over.length, likely: seen.length >= 2 ? over.length / seen.length >= 0.5 : null };
}
const arrTime = (a) => a.est ?? a.sch;

// ---------------------------------------------------------------------------
// Since midnight: adsb.lol's heatmap history, one file per half hour (every
// plane's position every 10 seconds). Each completed half hour of today is
// read once; the planes within the radius are added to today's statistics, so
// planes passing between two runs are counted too.

const HEAT_URL = "https://adsb.lol/globe_history";
const MAX_CHUNKS = Number(process.env.FLYG_CHUNKS ?? 8);

function chunkList(nowMs, today) {
  const out = [];
  const start = Math.floor((nowMs - 26 * 3600e3) / 1800e3) * 1800e3;
  for (let t = start; t + 1800e3 + 3 * 60e3 <= nowMs; t += 1800e3) {
    if (dayKey(t + 1800e3 - 1) !== today) continue;
    const d = new Date(t);
    const key = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/heatmap/${String(d.getUTCHours() * 2 + (d.getUTCMinutes() >= 30 ? 1 : 0)).padStart(2, "0")}`;
    out.push({ key, t });
  }
  return out;
}

function readHeatmap(buf, dayStartMs) {
  const p = new Int32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
  const u = new Uint32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
  const dLat = (RADIUS_KM + 2) / 111.32, dLon = dLat / Math.cos((HOME.lat * Math.PI) / 180);
  const best = new Map(), calls = new Map();
  let ts = 0;
  for (let i = 0; i + 3 < p.length; i += 4) {
    if (u[i] === 0x0e7f7c9d) { ts = u[i + 1] * 4294967296 + u[i + 2]; continue; }
    const hex = (u[i] & 0xffffff).toString(16).padStart(6, "0");
    if (p[i + 1] > 1073741824) { // callsign record
      const b = Buffer.alloc(8); b.writeInt32LE(p[i + 2], 0); b.writeInt32LE(p[i + 3], 4);
      const cs = b.toString("latin1").replace(/[^A-Z0-9]/gi, "").trim();
      if (cs) calls.set(hex, cs);
      continue;
    }
    const lat = p[i + 1] / 1e6, lon = p[i + 2] / 1e6;
    if (Math.abs(lat - HOME.lat) > dLat || Math.abs(lon - HOME.lon) > dLon || ts < dayStartMs) continue;
    const d = km(HOME, { lat, lon });
    if (d > RADIUS_KM) continue;
    let alt = p[i + 3] & 0xffff; if (alt & 0x8000) alt -= 0x10000;
    const ground = alt === -123, altM = ground ? 0 : Math.round(alt * 25 * 0.3048), kmh = Math.round(((p[i + 3] >> 16) / 10) * 1.852);
    const close = isClose(d, altM, ground);
    const cur = best.get(hex);
    if (!cur || d < cur.km) best.set(hex, { hex, km: d, at: ts, altM: ground ? null : altM, ground, kmh: kmh > 0 ? kmh : null, close: close || cur?.close || false });
    else if (close) cur.close = true;
  }
  for (const [hex, b] of best) b.flight = calls.get(hex) ?? hex.toUpperCase();
  return [...best.values()];
}

async function backfill(st, nowMs) {
  if (process.env.FLYG_HEATFIX) { // test: [hex, flight, km, at, altM, kmh, close]
    for (const [hex, flight, kmv, at, altM, kmh, close] of JSON.parse(await readFile(process.env.FLYG_HEATFIX, "utf8"))) {
      const code = /^[A-Z]{3}\d/.test(flight) ? flight.slice(0, 3) : null;
      addSighting(st, { hex, flight, km: kmv, at, altM, kmh, ground: false, close: !!close, type: "", airline: code ? AIRLINES[code] ?? code : "" });
    }
    return;
  }
  const today = st.day.date;
  if (st.day.heatBlocked) return; // the history server refuses us today: don't keep asking
  const todo = chunkList(nowMs, today).filter((c) => !st.day.chunks.includes(c.key)).slice(0, MAX_CHUNKS);
  for (const c of todo) {
    try {
      const res = await fetch(`${HEAT_URL}/${c.key}.bin.ttf`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(90000) });
      if (res.status === 403) { st.day.heatBlocked = true; st.heatErr = `${new Date(nowMs).toISOString()} ${c.key}: 403 (adsb.lol släpper inte in GitHub)`; break; }
      if (res.status === 404) { st.heatErr = `${new Date(nowMs).toISOString()} ${c.key}: 404`; if (nowMs - c.t > 3 * 3600e3) st.day.chunks.push(c.key); continue; }
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.headers.get("content-type") ?? ""}`);
      const buf = Buffer.from(await res.arrayBuffer());
      for (const b of readHeatmap(buf, midnightMs(today))) { // only today's points
        const code = /^[A-Z]{3}\d/.test(b.flight) ? b.flight.slice(0, 3) : null;
        addSighting(st, { ...b, type: "", airline: code ? AIRLINES[code] ?? code : "" });
      }
      st.day.chunks.push(c.key);
      console.log(`flyg: heatmap ${c.key} read`);
    } catch (err) {
      console.error(`flyg: heatmap ${c.key}: ${err.message}`);
      st.heatErr = `${new Date(nowMs).toISOString()} ${c.key}: ${err.message}${err.cause ? ` (${err.cause.code ?? err.cause.message})` : ""}`;
    }
  }
}
function midnightMs(day) {
  // local midnight of `day` in Stockholm, as UTC ms
  const guess = Date.parse(`${day}T00:00:00Z`);
  for (const off of [-1, -2, 0]) { const t = guess + off * 3600e3; if (dayKey(t) === day && dayKey(t - 1) !== day) return t; }
  return guess - 3600e3;
}

const top = (obj) => Object.entries(obj ?? {}).sort((a, b) => b[1] - a[1])[0] ?? null;

// ---------------------------------------------------------------------------
// Words

const DIRS = ["norr", "nordost", "öster", "sydost", "söder", "sydväst", "väster", "nordväst"];
const dirName = (deg) => DIRS[Math.round(deg / 45) % 8];
const kmText = (k) => (k < 1 ? `${Math.round(k * 1000)} m` : `${k.toFixed(1).replace(".", ",")} km`);
const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const hm = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(ms);
function etaText(p, nowMs) {
  if (!p?.pass) return null;
  const { min, closestKm } = p.pass;
  if (min < -0.5) return `Har passerat, närmast ${kmText(closestKm)}`;
  if (min > 90) return null;
  const at = hm(nowMs + Math.max(0, min) * 60000);
  return min < 1 ? `ETA nu, kl ${at} - närmast ${kmText(closestKm)}` : `ETA kl ${at}, om ${Math.round(min)} min - närmast ${kmText(closestKm)}`;
}
const city = (ap) => (ap ? ap.location || ap.name : "");

// ---------------------------------------------------------------------------
// Drawing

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

// a big side-view plane of each kind, built on a cell grid (G px per cell),
// facing right. Cells set to 2 are cut out (windows, intakes).
function planeGrid(kind) {
  const Wc = 46, Hc = 20, g = Array.from({ length: Hc }, () => new Uint8Array(Wc));
  const set = (x, y, v = 1) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < Wc && y < Hc) g[y][x] = v; };
  const rect = (x, y, w, h, v = 1) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) set(xx, yy, v); };
  // fuselage: tail upsweep at the back, a rounded nose at the front
  const fus = (a, b, top, h) => {
    for (let x = a; x <= b; x++) {
      const t = (x - a) / (b - a);
      let y0 = top, y1 = top + h - 1;
      if (t < 0.22) y1 = Math.round(top + h - 1 - ((0.22 - t) / 0.22) * (h - 2)); // tail sweeps up
      if (t > 0.86) { const u = (t - 0.86) / 0.14; y0 = Math.round(top + u * u * (h * 0.55)); y1 = Math.round(top + h - 1 - u * u * (h * 0.25)); }
      for (let y = y0; y <= y1; y++) set(x, y);
    }
  };
  // swept tail fin rising from the back of the fuselage
  const fin = (a, top, w, h) => { for (let k = 1; k <= h; k++) { const x0 = a + Math.round(k * 0.35), x1 = a + w - Math.round(k * (w - 3) / h); for (let x = x0; x <= x1; x++) set(x, top - k); } };
  const stab = (a, y, w) => { rect(a, y, w, 1); rect(a + 1, y - 1, w - 2, 1); };
  const wins = (a, b, y) => { for (let x = a; x <= b; x += 2) set(x, y, 2); };
  const engine = (x, y, w, h) => { rect(x, y, w, h); for (let yy = y + 1; yy < y + h - 1; yy++) set(x + w - 1, yy, 2); set(x, y, 0); set(x, y + h - 1, 0); };
  const wing = (x, y, len, drop) => { for (let k = 0; k <= drop; k++) rect(x - k * 2, y + k, len - k, 1); };
  if (kind === "heli") {
    for (let y = 0; y < 8; y++) { const r = Math.round(Math.sqrt(16 - (y - 3.5) ** 2) * 1.6); rect(26 - r, 7 + y, r * 2, 1); }
    rect(6, 10, 16, 2); fin(4, 11, 4, 4); rect(3, 8, 1, 5);
    rect(8, 4, 34, 1); rect(25, 5, 2, 2); // rotor and mast
    rect(18, 17, 18, 1); rect(21, 15, 1, 2); rect(32, 15, 1, 2); // skids
    rect(29, 9, 4, 3, 2); rect(23, 9, 4, 3, 2);
    return g;
  }
  if (kind === "small") {
    fus(4, 34, 9, 5); fin(4, 9, 6, 5); stab(3, 11, 7);
    rect(12, 7, 18, 1); set(15, 8); set(16, 9); set(26, 8); set(25, 9); // high wing with struts
    rect(35, 6, 1, 10); rect(34, 10, 1, 2); // propeller
    rect(20, 15, 1, 2); rect(19, 17, 3, 1); rect(31, 14, 1, 3); rect(30, 17, 3, 1);
    rect(24, 10, 3, 2, 2); rect(28, 10, 2, 2, 2);
    return g;
  }
  const L = kind === "wide" ? 44 : kind === "narrow" ? 42 : kind === "regional" ? 38 : kind === "prop" ? 40 : 36;
  const top = kind === "wide" ? 7 : 8, h = kind === "wide" ? 7 : kind === "bizjet" ? 5 : 6;
  fus(1, L, top, h);
  fin(1, top, kind === "wide" ? 10 : 9, kind === "wide" ? 7 : 7);
  stab(0, top + 2, 8);
  wins(kind === "bizjet" ? 12 : 8, L - 6, top + 2);
  rect(L - 4, top + 1, 2, 1, 2); // cockpit
  if (kind === "prop") {
    rect(14, top - 2, 20, 2); // high wing on top
    for (const ex of [17, 26]) { rect(ex, top - 3, 6, 3); set(ex + 5, top - 2, 2); rect(ex + 6, top - 6, 1, 7); }
    rect(20, top + h, 2, 2); rect(L - 4, top + h, 1, 2);
  } else if (kind === "bizjet") {
    engine(8, top - 4, 8, 3); rect(11, top - 1, 2, 1); // engine on the tail
    wing(24, top + h - 1, 10, 2);
    rect(26, top + h, 1, 2); rect(L - 4, top + h - 1, 1, 2);
  } else {
    const wx = Math.round(L * 0.62);
    wing(wx, top + h - 1, Math.round(L * 0.34), 3);
    const engs = kind === "wide" ? [wx - 14, wx - 5] : kind === "regional" ? [wx - 9] : [wx - 8];
    for (const e of engs) engine(e, top + h + 1, kind === "wide" ? 8 : 7, kind === "wide" ? 4 : 3);
    rect(wx - 6, top + h, 1, 3); rect(L - 5, top + h, 1, 2); // gear
  }
  return g;
}
function drawPlane(c, x0, y0, kind, G) {
  const g = planeGrid(kind);
  for (let y = 0; y < g.length; y++) for (let x = 0; x < g[0].length; x++) if (g[y][x] === 1) fill(c, x0 + x * G, y0 + y * G, G, G);
  return g;
}
function cutouts(c, x0, y0, g, G) {
  for (let y = 0; y < g.length; y++) for (let x = 0; x < g[0].length; x++) if (g[y][x] === 2) {
    fill(c, x0 + x * G, y0 + y * G, G, G, 0); fill(c, x0 + x * G + 1, y0 + y * G + 1, G - 2, G - 2, 1); fill(c, x0 + x * G + 3, y0 + y * G + 3, G - 6, G - 6, 0);
  }
}

function hollow(c, x0, y0, w, h) {
  const src = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) src[y * w + x] = c.px[(y0 + y) * c.w + x0 + x];
  const ink = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : src[y * w + x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!src[y * w + x]) continue;
    let solid = true;
    for (let dy = -2; dy <= 2 && solid; dy++) for (let dx = -2; dx <= 2; dx++) if (!ink(x + dx, y + dy)) { solid = false; break; }
    if (solid) c.px[(y0 + y) * c.w + x0 + x] = (x + y) % 6 === 0 ? 1 : 0; // a light sprinkle inside
  }
}

function render(planes, st, nowMs) {
  const c = createCanvas(W, H);
  fill(c, 0, 0, W, H, 0);
  const today = dayKey(nowMs);
  const near = planes.filter((p) => p.km <= RADIUS_KM).sort((a, b) => a.km - b.km);
  const p0 = near[0] ?? null;

  // ---- title band with bolts and glitter (light: black on white, a frame) ----
  frame(c, 6, 6, W - 12, 70);
  const title = "KOMMER FLYGPLAN?";
  const tw = widthN(3, title, true), tx = Math.round((W - tw) / 2);
  textN(c, 3, tx, 18, title, { bold: true });
  bolt(c, tx - 56, 14, 4); bolt(c, tx + tw + 26, 14, 4);
  let seed = 13;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < 40; k++) { const x = 16 + rnd() * (W - 32), y = 12 + rnd() * 58; if (x > tx - 70 && x < tx + tw + 70 && y > 14 && y < 66) continue; k % 5 === 0 ? sparkle(c, Math.round(x), Math.round(y)) : fill(c, Math.round(x), Math.round(y), 2, 2); }

  // ---- left: the plane closest to the house ----
  const LX = 6, LW = 470, TOP = 84;
  frame(c, LX, TOP, LW, 250);
  const answer = p0 ? (p0.km < 5 ? "JA - JUST NU!" : p0.pass && p0.pass.min < -0.5 ? "JA, HAR PASSERAT" : "JA, PÅ VÄG FÖRBI") : "INTE JUST NU";
  textN(c, 2, LX + 16, TOP + 12, answer, { bold: true });
  star(c, LX + LW - 30, TOP + 26, 12); star(c, LX + LW - 60, TOP + 20, 6);
  const eta = etaText(p0, nowMs);
  if (eta) textN(c, 1, LX + 18, TOP + 44, eta, { bold: true });
  const kind = p0?.kind ?? "narrow";
  const G = 9, spX = LX + 26, spY = TOP + 54;
  const grid = drawPlane(c, spX, spY, kind, G);
  hollow(c, LX + 10, TOP + 64, LW - 20, 180);
  cutouts(c, spX, spY, grid, G);
  // motion lines and a couple of stars behind the plane
  for (let k = 0; k < 3; k++) fill(c, LX + 4, spY + 70 + k * 20, 14 - k * 3, 2);
  sparkle(c, LX + 420, TOP + 230); sparkle(c, LX + 40, TOP + 230);

  const IY = TOP + 258;
  frame(c, LX, IY, LW, H - IY - 6);
  let y = IY + 12;
  const row = (k, v) => {
    if (y + LINE_H > H - 16) return;
    textN(c, 1, LX + 16, y, k, { bold: true });
    textN(c, 1, LX + 130, y, v.length > 42 ? v.slice(0, 41) + "." : v);
    y += LINE_H + 2;
  };
  if (p0) {
    textN(c, 2, LX + 16, y, `${p0.flight}${p0.airline ? "  " + p0.airline : ""}`.slice(0, 26), { bold: true });
    y += 36;
    row("Typ", p0.info?.[0] ?? (p0.type || "okänd typ"));
    if (p0.from && p0.to) row("Rutt", `${city(p0.from)} - ${city(p0.to)}`);
    row("Höjd", p0.ground ? "på marken" : p0.altM !== null ? `${num(p0.altM)} m${p0.climb > 300 ? ", stiger" : p0.climb < -300 ? ", sjunker" : ""}` : "-");
    row("Fart", p0.kmh !== null ? `${num(p0.kmh)} km/h` : "-");
    if (eta) row("ETA", eta.replace(/^ETA /, ""));
    row("Avstånd", `${kmText(p0.km)} åt ${dirName(p0.brg)}${p0.track !== null ? `, på väg mot ${dirName(p0.track)}` : ""}`);
    y += 4; dotted(c, LX + 16, LX + LW - 16, y); y += 8;
    textN(c, 1, LX + 16, y, "FAKTA OM PLANET", { bold: true }); y += LINE_H + 2;
    if (p0.info) {
      row("Tillverkare", p0.info[1]);
      row("Platser", `ca ${p0.info[2]} passagerare`);
      row("Räckvidd", `ca ${num(p0.info[3])} km`);
    }
    for (const t of wrap(KIND_NAMES[p0.kind] ?? "", LW - 32, 2)) { if (y + LINE_H > H - 16) break; textN(c, 1, LX + 16, y, t); y += LINE_H; }
  } else {
    textN(c, 2, LX + 16, y, "Himlen är tom.", { bold: true }); y += 40;
    for (const t of wrap(`Inga plan inom ${RADIUS_KM} km från huset just nu.${st?.last ? ` Senast: ${st.last.flight}${st.last.type ? ", " + st.last.type : ""}, ${new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(new Date(st.last.at))}.` : ""}`, LW - 32, 4)) { textN(c, 1, LX + 16, y, t); y += LINE_H; }
  }

  // ---- right top: VAR ÄR PLANET? a small radar map ----
  const RX = LX + LW + 8, RW = W - RX - 6, RH = 300;
  frame(c, RX, TOP, RW, RH);
  textN(c, 1, RX + 16, TOP + 12, "VAR ÄR PLANET?", { bold: true });
  const cx = RX + Math.round(RW / 2), cy = TOP + 34 + Math.round((RH - 44) / 2), R = Math.round((RH - 60) / 2);
  for (const [rk, lab] of [[CLOSE_KM, ""], [25, "25"], [RADIUS_KM, "50 km"]]) {
    const rr = Math.round((rk / RADIUS_KM) * R);
    for (let a = 0; a < 360; a += rk === RADIUS_KM ? 1 : 3) setPixel(c, Math.round(cx + Math.cos((a * Math.PI) / 180) * rr), Math.round(cy + Math.sin((a * Math.PI) / 180) * rr), 1);
    if (lab) { fill(c, cx + 3, cy + rr - LINE_H - 2, textWidth(lab) + 2, LINE_H, 0); textN(c, 1, cx + 4, cy + rr - LINE_H - 2, lab); }
  }
  textN(c, 1, cx - 4, cy - R - 16, "N", { bold: true });
  // the house in the middle
  for (let k = 0; k < 6; k++) fill(c, cx - k, cy - 8 + k, 2 * k + 1, 1); fill(c, cx - 5, cy - 2, 11, 7); fill(c, cx - 1, cy + 1, 3, 4, 0);
  const kx = Math.cos((HOME.lat * Math.PI) / 180);
  const P = (p) => [Math.round(cx + (((p.lon - HOME.lon) * kx * 111.32) / RADIUS_KM) * R), Math.round(cy - (((p.lat - HOME.lat) * 111.32) / RADIUS_KM) * R)];
  for (const p of near.slice(0, 12)) {
    const [x, y2] = P(p), t = ((p.track ?? 90) * Math.PI) / 180;
    // a little arrow pointing where the plane is heading
    for (let k = -5; k <= 6; k++) fill(c, Math.round(x + Math.sin(t) * k) - 1, Math.round(y2 - Math.cos(t) * k) - 1, 3, 3);
    for (const s of [-1, 1]) for (let k = 0; k <= 5; k++) fill(c, Math.round(x + Math.sin(t) * (6 - k) + Math.cos(t) * s * k * 0.9), Math.round(y2 - Math.cos(t) * (6 - k) + Math.sin(t) * s * k * 0.9), 2, 2);
    if (p === p0) for (let a = 0; a < 360; a += 20) setPixel(c, Math.round(x + Math.cos((a * Math.PI) / 180) * 11), Math.round(y2 + Math.sin((a * Math.PI) / 180) * 11), 1);
    const lab = p.flight.slice(0, 8);
    fill(c, x + 9, y2 - 6, textWidth(lab) + 2, LINE_H - 2, 0);
    textN(c, 1, x + 10, y2 - 7, lab);
  }
  // trajectories: the way flown (from earlier runs, solid) and the way ahead
  // if the plane keeps its course (dotted), clipped to the radar
  const inR = (x, y2) => Math.hypot(x - cx, y2 - cy) <= R;
  for (const p of near.slice(0, 12)) {
    const [x, y2] = P(p);
    const pts = (st?.trails?.[p.hex] ?? []).map(([la, lo]) => P({ lat: la, lon: lo }));
    pts.push([x, y2]);
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay)));
      for (let k = 0; k <= n; k++) { const qx = Math.round(ax + ((bx - ax) * k) / n), qy = Math.round(ay + ((by - ay) * k) / n); if (inR(qx, qy)) fill(c, qx, qy, 2, 2); }
    }
    if (p.track === null) continue;
    const t = (p.track * Math.PI) / 180, step = p === p0 ? 5 : 8;
    for (let d = 10; d < 2 * R + 20; d += step) {
      const qx = Math.round(x + Math.sin(t) * d), qy = Math.round(y2 - Math.cos(t) * d);
      if (!inR(qx, qy)) break;
      fill(c, qx, qy, 2, 2);
    }
    // the point where the nearest plane passes closest to the house
    if (p === p0 && p.pass && p.pass.min > 0.5) {
      const d = ((p.kmh / 60) * p.pass.min / RADIUS_KM) * R;
      const qx = Math.round(x + Math.sin(t) * d), qy = Math.round(y2 - Math.cos(t) * d);
      if (inR(qx, qy)) {
        for (let k = -4; k <= 4; k++) { fill(c, qx + k, qy + k, 2, 2); fill(c, qx + k, qy - k, 2, 2); }
        const lab = hm(nowMs + p.pass.min * 60000);
        fill(c, qx + 7, qy + 2, textWidth(lab, true) + 4, LINE_H, 0);
        textN(c, 1, qx + 9, qy + 2, lab, { bold: true });
      }
    }
  }
  star(c, RX + RW - 26, TOP + 22, 8);
  // legend
  const LY = TOP + RH - 24;
  for (let k = 0; k < 4; k++) fill(c, RX + 20 - k, LY + 2 + k, 2 * k + 1, 1); fill(c, RX + 16, LY + 6, 9, 6);
  textN(c, 1, RX + 32, LY, "Huset");
  for (let k = -5; k <= 5; k++) fill(c, RX + 100 + k, LY + 7, 2, 2); for (let k = 0; k < 4; k++) { fill(c, RX + 103 - k, LY + 7 - k, 2, 2); fill(c, RX + 103 - k, LY + 7 + k, 2, 2); }
  textN(c, 1, RX + 114, LY, "Plan");
  for (let a = 0; a < 360; a += 30) setPixel(c, Math.round(RX + 168 + Math.cos(a * Math.PI / 180) * 6), Math.round(LY + 8 + Math.sin(a * Math.PI / 180) * 6), 1);
  textN(c, 1, RX + 180, LY, "Närmast");
  for (let k = 0; k < 5; k++) fill(c, RX + 252 + k * 5, LY + 7, 2, 2);
  textN(c, 1, RX + 280, LY, "Kurs framåt");
  fill(c, RX + 380, LY + 7, 20, 2);
  textN(c, 1, RX + 406, LY, "Flugit");

  // ---- right bottom: the others now, and the statistics ----
  const SY = TOP + RH + 8;
  frame(c, RX, SY, RW, H - SY - 6);
  let sy = SY + 12;
  const srow = (k, v) => {
    if (sy + LINE_H > H - 32) return;
    textN(c, 1, RX + 16, sy, k, { bold: true });
    textN(c, 1, RX + 176, sy, v.length > 33 ? v.slice(0, 32) + "." : v);
    sy += LINE_H + 1;
  };
  const d = st?.day ?? { count: 0 }, tot = st?.total ?? { count: 0 };
  // today: all planes within the radius against those close over the house
  textN(c, 1, RX + 16, sy, `I DAG: ${num(d.count)} INOM ${RADIUS_KM} KM`, { bold: true });
  textN(c, 1, RX + 250, sy, `${num(d.close ?? 0)} NÄRA ÖVER HUSET`, { bold: true });
  sy += LINE_H + 2;
  const barW = RW - 32, part = d.count ? Math.max(d.close ? 3 : 0, Math.round(((d.close ?? 0) / d.count) * barW)) : 0;
  frame(c, RX + 16, sy, barW, 12);
  fill(c, RX + 16, sy, part, 12);
  sy += 16;
  const since = tot.since ? `, sedan ${Number(tot.since.slice(8))}/${Number(tot.since.slice(5, 7))}` : "";
  textN(c, 1, RX + 16, sy, `Totalt ${num(tot.count)} plan, ${num(tot.close ?? 0)} nära${since}`);
  sy += LINE_H;
  textN(c, 1, RX + 16, sy, `Nära = inom ${CLOSE_KM} km och under ${num(CLOSE_ALT_M)} m - syns och hörs`);
  sy += LINE_H + 4;
  // the schedule: upcoming ETAs first, then the latest passes
  const log = Object.values(d.log ?? {}).sort((a, b) => a.at - b.at);
  const upLive = log.filter((e) => e.at > nowMs), past = log.filter((e) => e.at <= nowMs);
  // coming landings at Landvetter (Swedavia), with the guess if they pass over us
  const guess = landingGuess(st, nowMs), liveCs = new Set(upLive.map((e) => normCs(e.f)));
  const upArr = (st.arr?.list ?? []).filter((a) => arrTime(a) > nowMs && a.status !== "CAN" && !liveCs.has(a.cs) && !liveCs.has(normCs(a.id)))
    .slice(0, 3).map((a) => ({ f: a.id, t: a.from, at: arrTime(a), km: null, c: 0, arr: true, likely: guess.likely }));
  const up = [...upLive, ...upArr].sort((a, b) => a.at - b.at);
  // upcoming ETAs, the planes that were close over the house, then the latest others
  const ROWS = 5, upS = up.slice(0, 3), last = (arr, n) => (n > 0 ? arr.slice(Math.max(0, arr.length - n)) : []);
  const closeS = last(past.filter((e) => e.c), ROWS - upS.length);
  const rest = last(past.filter((e) => !e.c), ROWS - upS.length - closeS.length);
  const show = [...closeS, ...rest, ...upS].sort((a, b) => a.at - b.at);
  textN(c, 1, RX + 16, sy, "SCHEMA I DAG", { bold: true });
  if (log.length > show.length) textN(c, 1, RX + 136, sy, `(urval ${show.length} av ${log.length})`);
  sy += LINE_H + 2;
  if (!show.length) { textN(c, 1, RX + 16, sy, "Inga plan ännu i dag."); sy += LINE_H; }
  for (const e of show) {
    const fut = e.at > nowMs;
    textN(c, 1, RX + 16, sy, hm(e.at), { bold: fut });
    textN(c, 1, RX + 70, sy, e.f.slice(0, 8), { bold: fut || e.c });
    textN(c, 1, RX + 150, sy, e.t.replace(/^(Airbus|Boeing|Bombardier|Embraer|Cessna|Gulfstream) /, "").slice(0, 13));
    textN(c, 1, RX + 270, sy, e.arr ? "landar" : kmText(e.km));
    if (e.c) textN(c, 1, RX + 342, sy, "NÄRA", { bold: true });
    else if (e.arr && e.likely) textN(c, 1, RX + 342, sy, "trol.");
    textN(c, 1, RX + 396, sy, fut ? (e.arr ? "GOT" : "ETA") : "förbi", { bold: fut });
    sy += LINE_H;
  }
  sy += 4; dotted(c, RX + 16, RX + RW - 16, sy); sy += 8;
  const fmtRec = (r, key) => (r ? `${key === "altM" ? num(r.altM) + " m" : key === "kmh" ? num(r.kmh) + " km/h" : kmText(r.km)}, ${r.flight}` : "-");
  srow("Lägst i dag", fmtRec(d.lowest, "altM"));
  srow("Snabbast i dag", fmtRec(d.fastest, "kmh"));
  srow("Närmast någonsin", fmtRec(tot.closest, "km"));
  const tt = top(tot.types);
  if (tt) srow("Vanligaste typ", `${tt[0]} (${tt[1]} st totalt)`);
  textN(c, 1, RX + 16, H - 6 - 20, `Data: adsb.lol (ODbL), kl ${new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(nowMs)}`);
  return toPng(c);
}

// ---------------------------------------------------------------------------

async function main() {
  const nowMs = process.env.FLYG_NOW ? Date.parse(process.env.FLYG_NOW) : Date.now();
  await loadFont();
  const st = prepState(await loadState(), nowMs);
  if (st.lastRun && nowMs - st.lastRun < INTERVAL_MIN * 60000 && !process.env.FLYG_SAMPLE) {
    console.log(`flyg: last run ${Math.round((nowMs - st.lastRun) / 60000)} min ago - keeping the published files`);
    process.exit(3); // the workflow then copies the last published files
  }
  if (!process.env.FLYG_SAMPLE || process.env.FLYG_HEAT) await backfill(st, nowMs);
  await fetchArrivals(st, nowMs);
  let raw;
  if (process.env.FLYG_SAMPLE) raw = JSON.parse(await readFile(process.env.FLYG_SAMPLE, "utf8"));
  else {
    const ac = await fetchPlanes();
    const routes = await fetchRoutes(ac.filter((a) => km(HOME, a) <= RADIUS_KM).map((a) => ({ flight: (a.flight ?? "").trim(), lat: a.lat, lon: a.lon })).filter((p) => p.flight));
    raw = { ac, routes };
  }
  const planes = raw.ac.map((a) => describe(a, raw.routes ?? {}));
  const near = planes.filter((p) => p.km <= RADIUS_KM).sort((a, b) => a.km - b.km);
  updateState(st, near, nowMs);
  const png = await render(planes, st, nowMs);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "flyg.png"), png);
  await writeFile(path.join(PUBLIC_DIR, "state.json"), JSON.stringify(st));
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify({
    plugin: "flyg",
    answer: near.length ? `${near.length} plan just nu` : "Inga plan just nu",
    eta: near[0] ? etaText(near[0], nowMs) ?? "" : "",
    today: st.day?.count ?? 0,
    close: st.day?.close ?? 0,
    total: st.total?.count ?? 0,
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/flyg.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  }));
  console.log(`flyg: ${near.length} near, today ${st.day.count}, total ${st.total.count}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
