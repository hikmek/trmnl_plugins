// bussen: "Kommer buss?" - the next buses from Mjörn to Gråbo busstation
// (line 525) and on from Gråbo towards Göteborg (X3), drawn as a poster in
// the style of a Chinese propaganda poster: sunburst rays, a heroic bus,
// banners, stars and a slogan. Our own slogans; no real political symbols.
//
// Data: Västtrafik "Planera Resa" v4 (the same stops, lines and secret as
// bus-grabo: VASTTRAFIK_AUTH_KEY = base64 client_id:secret).
//   - departures at Mjörn (line 525, towards Gråbo/Lerum only)
//   - departures at Gråbo busstation (X3 towards Göteborg, and 525 again,
//     which gives the 525's real arrival time at Gråbo - same serviceJourney)
//   - the connection: the first X3 that leaves at least 2 min after the 525
//     reaches Gråbo
// BUSSEN_MOCK=1 renders made-up departures (for testing without a key).
//
// Output (GitHub Pages):
//   public/bussen/data.json   <- TRMNL polls this (Polling URL)
//   public/bussen/bussen.png

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { loadFont, createCanvas, drawText, setPixel, textWidth, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "bussen");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/bussen";
const API_BASE = "https://ext-api.vasttrafik.se/pr/v4";
const TOKEN_URL = "https://ext-api.vasttrafik.se/token";
const MJORN_GID = "9021014017430000"; // "Mjörn, Lerum"
const GRABO_GID = "9021014017320000"; // "Gråbo busstation, Lerum"
const MJORN_LINE = "525"; // Sjövik -> Mjörn -> Gråbo -> Lerum
const GRABO_LINE = "X3"; // Gråbo -> Göteborg -> Särö
const isGras = (d) => /^gr[åa]\s?s/i.test(d.serviceJourney?.line?.shortName ?? d.serviceJourney?.line?.designation ?? ""); // GRÅS: Sjövik -> Mjörn -> Gråbo -> Göteborg, no change
const isMjornLine = (d) => d.serviceJourney?.line?.shortName === MJORN_LINE || isGras(d);
const AWAY = ["sjövik", "sjovik", "brobacka"]; // 525 the other way
const MIN_CHANGE = 2; // minutes to walk between the buses at Gråbo
const DEFAULT_RIDE = 7; // Mjörn -> Gråbo when the trip can't be matched
const TZ = "Europe/Stockholm";
const W = 980, H = 680;

// ---------------------------------------------------------------------------
// Västtrafik

async function getToken() {
  const key = process.env.VASTTRAFIK_AUTH_KEY;
  if (!key) throw new Error("VASTTRAFIK_AUTH_KEY is not set");
  const res = await fetch(TOKEN_URL, { method: "POST", headers: { Authorization: `Basic ${key}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials", signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`token: ${res.status}`);
  return (await res.json()).access_token;
}
async function departures(token, gid) {
  let err;
  for (const span of [1439, 1000, 720, 360, 180, 60]) { // the API refuses some long spans with 400
    const res = await fetch(`${API_BASE}/stop-areas/${gid}/departures?limit=40&timeSpanInMinutes=${span}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
    if (res.ok) return (await res.json()).results ?? [];
    err = new Error(`departures ${gid}: ${res.status}`);
    if (res.status !== 400) break;
  }
  throw err;
}

// the stops a departure calls at - for the X3's arrival in Göteborg
async function calls(token, gid, ref) {
  try {
    const res = await fetch(`${API_BASE}/stop-areas/${gid}/departures/${encodeURIComponent(ref)}/details?includes=servicejourneycalls`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const j = await res.json();
    return (j.serviceJourneys ?? []).flatMap((sj) => sj.callsOnServiceJourney ?? []);
  } catch { return null; }
}
const GBG_STOPS = ["svingeln", "polhemsplatsen", "åkareplatsen", "heden"]; // Svingeln first: both X3 and GRÅS pass it
function arrivalIn(callsList) {
  for (const name of GBG_STOPS) {
    const hit = (callsList ?? []).find((k) => (k.stopPoint?.name ?? "").toLowerCase().startsWith(name));
    const t = hit && (hit.estimatedArrivalTime || hit.plannedArrivalTime || hit.estimatedDepartureTime || hit.plannedDepartureTime);
    if (t) return { time: Date.parse(t), stop: hit.stopPoint.name.split(",")[0] };
  }
  return null;
}

// the weather in Gråbo (the town, as in weather-gb), from MET Norway / Yr
const WX = { lat: 57.835, lon: 12.3 };
const UA = "trmnl-plugins-hikmek/1.0 github.com/hikmek/trmnl_plugins";
async function weather(nowMs) {
  if (process.env.BUSSEN_MOCK) return ["cloudy", "lightrain", "rain", "partlycloudy_night", "lightsnow"].map((sym, k) => ({ time: Math.floor(nowMs / 3600000) * 3600000 + k * 3600000, temp: 2 - k * 0.7, sym }));
  try {
    const res = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${WX.lat}&lon=${WX.lon}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return [];
    const j = await res.json(), from = Math.floor(nowMs / 3600000) * 3600000;
    return (j.properties?.timeseries ?? []).map((e) => ({ time: Date.parse(e.time), temp: e.data?.instant?.details?.air_temperature, sym: e.data?.next_1_hours?.summary?.symbol_code ?? e.data?.next_6_hours?.summary?.symbol_code ?? "" })).filter((e) => e.time >= from).slice(0, 5);
  } catch { return []; }
}

// made-up departures in the API's shape, for testing
function mock(nowMs) {
  const at = (min) => new Date(Math.floor(nowMs / 60000) * 60000 + min * 60000).toISOString();
  const dep = (gid, line, dir, min, delay = 0, cancelled = false) => ({ serviceJourney: { gid, direction: dir, line: { shortName: line } }, detailsReference: `${gid}|${min + delay}`, plannedTime: at(min), estimatedTime: at(min + delay), isCancelled: cancelled });
  const m = [], g = [];
  for (let k = 0; k < 5; k++) {
    m.push(dep(`j525-${k}`, "525", "Lerum station", 14 + k * 60, k === 0 ? 3 : 0));
    m.push(dep(`s525-${k}`, "525", "Sjövik", 31 + k * 60));
    g.push(dep(`j525-${k}`, "525", "Lerum station", 21 + k * 60, k === 0 ? 3 : 0));
  }
  for (let k = 0; k < 4; k++) { m.push(dep(`gras-${k}`, "GRÅS", "Göteborg Åkareplatsen", 41 + k * 60)); g.push(dep(`gras-${k}`, "GRÅS", "Göteborg Åkareplatsen", 47 + k * 60)); }
  for (let k = 0; k < 10; k++) g.push(dep(`x3-${k}`, "X3", "Särö via Göteborg", 4 + k * 20, k === 1 ? 2 : 0));
  return [m, g];
}

// ---------------------------------------------------------------------------
// The departures we care about

const hm = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(ms);
const dirOf = (d) => (d.serviceJourney?.directionDetails?.shortDirection ?? d.serviceJourney?.direction ?? "").toString();
function shape(d, nowMs) {
  const p = Date.parse(d.plannedTime), e = Date.parse(d.estimatedTime || d.plannedTime);
  return { ref: d.detailsReference ?? null, gid: d.serviceJourney?.gid ?? null, line: d.serviceJourney?.line?.shortName ?? "?", dir: dirOf(d), planned: p, time: e, delay: Math.round((e - p) / 60000), cancelled: !!d.isCancelled, min: Math.round((e - nowMs) / 60000) };
}
function plan(mjornRaw, graboRaw, nowMs) {
  const m = mjornRaw.filter((d) => isMjornLine(d) && !AWAY.some((a) => dirOf(d).toLowerCase().includes(a))).map((d) => shape(d, nowMs)).filter((d) => d.min >= 0).sort((a, b) => a.time - b.time);
  const g525 = graboRaw.filter(isMjornLine).map((d) => shape(d, nowMs));
  const x3 = graboRaw.filter((d) => d.serviceJourney?.line?.shortName === GRABO_LINE).map((d) => shape(d, nowMs)).filter((d) => d.min >= 0 && !d.cancelled).sort((a, b) => a.time - b.time);
  // the ride Mjörn -> Gråbo: from the same trip on both boards
  const rides = m.map((d) => { const hit = d.gid && g525.find((x) => x.gid === d.gid); return hit ? Math.round((hit.time - d.time) / 60000) : null; }).filter((v) => v != null && v > 0 && v < 30);
  const ride = rides.length ? rides.sort((a, b) => a - b)[Math.floor(rides.length / 2)] : DEFAULT_RIDE;
  for (const d of m) {
    const hit = d.gid && g525.find((x) => x.gid === d.gid);
    d.arrive = hit ? hit.time : d.time + ride * 60000;
    d.gras = /^gr[åa]/i.test(d.line);
    d.x3 = d.gras ? null : x3.find((x) => x.time >= d.arrive + MIN_CHANGE * 60000) ?? null;
  }
  return { m, x3, ride };
}
const X3_RIDE = 33; // Gråbo -> Polhemsplatsen when the API has no calls
async function addEta(p, getCalls) {
  const want = p.x3.slice(0, 8), gras = p.m.filter((d) => d.gras).slice(0, 5);
  const [res, gres] = await Promise.all([Promise.all(want.map((d) => (d.ref ? getCalls(GRABO_GID, d.ref) : null))), Promise.all(gras.map((d) => (d.ref ? getCalls(MJORN_GID, d.ref) : null)))]);
  gras.forEach((d, i) => { const a = arrivalIn(gres[i]); d.eta = a ? a.time : d.time + 40 * 60000; d.etaStop = a?.stop ?? null; d.etaGuess = !a; });
  want.forEach((d, i) => { const a = arrivalIn(res[i]); d.eta = a ? a.time : null; d.etaStop = a?.stop ?? null; });
  const known = want.filter((d) => d.eta).map((d) => Math.round((d.eta - d.time) / 60000));
  const ride = known.length ? known.sort((a, b) => a - b)[Math.floor(known.length / 2)] : X3_RIDE;
  for (const d of p.x3) if (!d.eta) { d.eta = d.time + ride * 60000; d.etaGuess = true; }
  // every departure from Mjörn: when it gets you to Göteborg (direct or via X3)
  for (const d of p.m) if (!d.gras) { d.eta = d.x3?.eta ?? null; d.etaStop = d.x3?.etaStop ?? null; d.etaGuess = !!d.x3?.etaGuess; }
}

// ---------------------------------------------------------------------------
// Drawing: 1 = ink

function fill(c, x, y, w, h, v = 1) {
  x = Math.round(x); y = Math.round(y);
  for (let yy = Math.max(0, y); yy < Math.min(H, y + Math.round(h)); yy++) for (let xx = Math.max(0, x); xx < Math.min(W, x + Math.round(w)); xx++) setPixel(c, xx, yy, v);
}
function text(c, n, x, y, t, { bold = false, v = 1 } = {}) {
  x = Math.round(x); y = Math.round(y);
  const w = textWidth(t, bold);
  if (n === 1) { drawText(c, x, y, t, { bold, v }); return w; }
  const tmp = createCanvas(w, LINE_H);
  drawText(tmp, 0, 0, t, { bold });
  if (Number.isInteger(n)) { for (let yy = 0; yy < LINE_H; yy++) for (let xx = 0; xx < w; xx++) if (tmp.px[yy * w + xx]) fill(c, x + xx * n, y + yy * n, n, n, v); }
  else for (let ty = 0; ty < Math.round(LINE_H * n); ty++) for (let tx = 0; tx < Math.round(w * n); tx++) if (tmp.px[Math.floor(ty / n) * w + Math.floor(tx / n)]) setPixel(c, x + tx, y + ty, v);
  return Math.round(w * n);
}
const tw = (n, t, bold = false) => textWidth(t, bold) * n;
const center = (c, n, cx, y, t, o = {}) => text(c, n, Math.round(cx - tw(n, t, o.bold) / 2), y, t, o);
// text with a thick outline in the other colour - poster lettering
function outlined(c, n, x, y, t, { v = 1, ring = 3 } = {}) {
  for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b++) if (a * a + b * b <= ring * ring + 1) text(c, n, x + a, y + b, t, { bold: true, v: 1 - v });
  text(c, n, x, y, t, { bold: true, v });
}
function poly(c, pts, test = () => true) { // scanline fill
  const ys = pts.map((p) => p[1]), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]; if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax)); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(W - 1, Math.floor(xs[k + 1])); x++) { const v = test(x, y); if (v !== false) setPixel(c, x, y, v === true ? 1 : v); }
  }
}
function star(c, cx, cy, r, v = 1) {
  const pts = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.42 : r; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
  poly(c, pts, () => v);
}
function disc(c, cx, cy, r, v = 1) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) setPixel(c, cx + x, cy + y, v); }
function box(c, x, y, w, h, t = 4) { fill(c, x, y, w, h, 0); fill(c, x, y, w, t); fill(c, x, y + h - t, w, t); fill(c, x, y, t, h); fill(c, x + w - t, y, t, h); }

// sunburst rays from (cx, cy): every other wedge hatched, like printed red
function sunburst(c, cx, cy, x0, y0, x1, y1, n = 28) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const a = Math.atan2(y - cy, x - cx) + Math.PI, k = Math.floor((a / (2 * Math.PI)) * n);
    if (k % 2 === 0 && (y % 2 === 0 || Math.hypot(x - cx, y - cy) < 120 ? (x + y) % 2 === 0 : false)) setPixel(c, x, y, 1);
  }
}
// a banner with folded, notched ends
function ribbon(c, x, y, w, h, t, n = 2) {
  const d = 14, tail = 34;
  for (const s of [-1, 1]) {
    const ex = s < 0 ? x : x + w;
    poly(c, [[ex, y + d], [ex + s * tail, y + d], [ex + s * (tail - 14), y + d + h / 2], [ex + s * tail, y + d + h], [ex, y + d + h]], () => 1);
    poly(c, [[ex, y + h], [ex - s * 0, y + h + d], [ex - s * d, y + h]], () => 1); // the fold
  }
  fill(c, x, y, w, h);
  fill(c, x + 4, y + 4, w - 8, 2, 0); fill(c, x + 4, y + h - 6, w - 8, 2, 0);
  while (n > 1 && tw(n, t, true) > w - 24) n -= 0.25; // long slogans get smaller letters, never cut
  center(c, n, x + w / 2, y + Math.round((h - 16 * n) / 2), t, { bold: true, v: 0 });
}
// a little cloud scroll (xiangyun), the classic Chinese ornament
function cloud(c, x, y, v = 1) {
  const pts = [[0, 4], [1, 2], [3, 1], [5, 1], [7, 2], [8, 4], [7, 6], [5, 6], [4, 4], [5, 3], [6, 4], [10, 4], [11, 2], [13, 1], [15, 2], [16, 4], [15, 6], [13, 6], [12, 5]];
  for (const [a, b] of pts) { setPixel(c, x + a, y + b, v); setPixel(c, x + a, y + b + 1, v); }
  for (let a = 0; a <= 18; a++) setPixel(c, x + a, y + 8, v);
}
// a hanging lantern
function lantern(c, x, y) {
  fill(c, x, y, 2, 8);
  poly(c, [[x - 7, y + 10], [x + 9, y + 10], [x + 12, y + 18], [x + 9, y + 26], [x - 7, y + 26], [x - 10, y + 18]], () => 1);
  fill(c, x - 5, y + 8, 12, 3); fill(c, x - 5, y + 26, 12, 3);
  for (let k = -4; k <= 6; k += 5) fill(c, x + k, y + 13, 1, 11, 0);
  for (let k = 0; k < 3; k++) fill(c, x - 2 + k * 2, y + 29, 1, 6);
}
// the big silk flower that decorates a celebration bus
function rosette(c, cx, cy) {
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; disc(c, Math.round(cx + Math.cos(a) * 11), Math.round(cy + Math.sin(a) * 11), 8, 1); }
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4 + 0.4; disc(c, Math.round(cx + Math.cos(a) * 9), Math.round(cy + Math.sin(a) * 9), 2, 0); }
  disc(c, cx, cy, 7, 0); disc(c, cx, cy, 4, 1);
  for (const s of [-1, 1]) poly(c, [[cx + s * 3, cy + 14], [cx + s * 9, cy + 14], [cx + s * 16, cy + 44], [cx + s * 11, cy + 40], [cx + s * 8, cy + 46]], () => 1);
}
// ---- 100 Chinese buses: every update shows the next one, all 100 before a repeat ----
function hashS(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngS(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const BUSES = (() => {
  const r = rngS(525), pick = (a) => a[Math.floor(r() * a.length)], out = [], seen = new Set();
  while (out.length < 100) {
    const deck = pick(["single", "single", "single", "double", "trolley"]);
    const v = {
      deck, r: pick([8, 18, 30, 42]), wins: pick([4, 5, 6]), win: pick(["round", "square", "arch"]),
      band: pick(["clouds", "waves", "diamonds", "stars", "lattice", "dots"]), lower: pick(["solid", "stripes", "dither"]),
      roof: deck === "single" ? pick(["luggage", "bikes", "crate", "speaker", "none"]) : "none",
      nose: pick(["star", "rosette", "both", "grille"]), lanterns: pick([0, 1, 2]), wheel: pick([4, 6, 8, 0]),
    };
    const key = JSON.stringify(v);
    if (!seen.has(key)) { seen.add(key); out.push(v); }
  }
  return out;
})();
const busOf = (nowMs) => BUSES[Math.floor(nowMs / 300000) % BUSES.length]; // a new bus every 5-minute update

function bandPattern(c, x0, y0, w, kind) {
  for (let k = 0; k * 25 < w - 20; k++) {
    const x = x0 + 8 + k * 25;
    if (kind === "clouds") cloud(c, x, y0);
    else if (kind === "waves") for (let t = 0; t < 25; t++) setPixel(c, x + t, y0 + 4 + Math.round(Math.sin((t / 25) * 2 * Math.PI) * 3), 1), setPixel(c, x + t, y0 + 5 + Math.round(Math.sin((t / 25) * 2 * Math.PI) * 3), 1);
    else if (kind === "diamonds") poly(c, [[x + 10, y0], [x + 18, y0 + 4], [x + 10, y0 + 9], [x + 2, y0 + 4]], () => 1);
    else if (kind === "stars") star(c, x + 10, y0 + 5, 5, 1);
    else if (kind === "lattice") { fill(c, x + 2, y0, 18, 2); fill(c, x + 2, y0 + 8, 18, 2); fill(c, x + 2, y0, 2, 10); fill(c, x + 18, y0, 2, 10); fill(c, x + 7, y0 + 4, 8, 2); }
    else disc(c, x + 10, y0 + 5, 3, 1);
  }
}
// the hero: one of the 100 buses
function bus(c, x, y, line, dest, v = BUSES[0]) {
  const w = 380, up = v.deck === "double" ? 64 : 0, top = y - up, h = 150 + up, r = v.r;
  for (let k = 0; k < 6; k++) fill(c, x - 96 + k * 8, y + 30 + k * 18, 74 - k * 5, 5); // speed lines
  const inBody = (px, py, m = 0) => {
    const X = px - x, Y = py - top;
    if (X < m || X > w - m || Y < m || Y > h - 10 - m) return false;
    const rr = r - m;
    if (X < r && Y < r && (X - r) ** 2 + (Y - r) ** 2 > rr * rr) return false;
    if (X > w - r && Y < r && (X - (w - r)) ** 2 + (Y - r) ** 2 > rr * rr) return false;
    return true;
  };
  for (let py = top; py < top + h; py++) for (let px = x; px < x + w; px++) if (inBody(px, py)) setPixel(c, px, py, inBody(px, py, 5) ? 0 : 1);
  // the dark lower half
  for (let py = y + 92; py < y + 136; py++) for (let px = x + 5; px < x + w - 5; px++) if (inBody(px, py, 5)) {
    const on = v.lower === "solid" || (v.lower === "stripes" ? (py - y) % 8 < 5 : (px + py) % 2 === 0);
    if (on) setPixel(c, px, py, 1);
  }
  fill(c, x + 5, y + 70, w - 10, 3); fill(c, x + 5, y + 88, w - 10, 3);
  bandPattern(c, x + 6, y + 76, w - 12, v.band);
  // windows (both decks on a double-decker)
  const ww = Math.floor((w - 120) / v.wins) - 8;
  for (const wy of up ? [y + 16, y + 16 - up] : [y + 16]) for (let k = 0; k < v.wins; k++) {
    const wx = x + 20 + k * (ww + 8);
    if (wy < y && wx + ww > x + w - 156) continue; // the destination board sits up front on the top deck
    if (v.win === "round") { fill(c, wx + 3, wy, ww - 6, 44); fill(c, wx, wy + 3, ww, 38); }
    else if (v.win === "arch") { fill(c, wx, wy + 10, ww, 34); disc(c, wx + Math.floor(ww / 2), wy + 12, Math.floor(ww / 2), 1); }
    else fill(c, wx, wy, ww, 44);
    for (let t = 0; t < 7; t++) fill(c, wx + 5 + t, wy + 36 - t * 3, 3, 3, 0);
  }
  // front: windscreen, destination board
  poly(c, [[x + w - 70, y + 14], [x + w - 34, y + 14], [x + w - 20, y + 56], [x + w - 70, y + 56]], () => 1);
  if (up) { fill(c, x + w - 150, top + 12, 130, 22); text(c, 1, x + w - 144, top + 15, `${line} ${dest}`.slice(0, 15), { bold: true, v: 0 }); }
  else { fill(c, x + 60, y - 58, 200, 22); text(c, 1, x + 70, y - 55, `${line}  ${dest}`, { bold: true, v: 0 }); fill(c, x + 80, y - 36, 3, 36); fill(c, x + 236, y - 36, 3, 36); }
  // the roof
  if (v.deck === "trolley") { for (const [px, ex] of [[x + 60, x - 40], [x + 80, x - 20]]) for (let t = 0; t <= 60; t++) fill(c, Math.round(px + ((ex - px) * t) / 60), Math.round(y - (66 * t) / 60), 3, 2); fill(c, x - 80, y - 68, w + 160, 2); fill(c, x - 80, y - 60, w + 160, 1); }
  if (v.roof !== "none") fill(c, x + 30, y - 12, w - 90, 3);
  if (v.roof === "luggage") { fill(c, x + 120, y - 30, 70, 18); fill(c, x + 124, y - 26, 62, 3, 0); fill(c, x + 200, y - 24, 44, 12); disc(c, x + 270, y - 20, 8, 1); disc(c, x + 270, y - 20, 4, 0); }
  if (v.roof === "bikes") for (const bx of [x + 110, x + 190]) { for (const wx2 of [bx, bx + 36]) { disc(c, wx2, y - 22, 9, 1); disc(c, wx2, y - 22, 7, 0); } fill(c, bx, y - 23, 36, 2); fill(c, bx + 14, y - 34, 2, 12); fill(c, bx + 10, y - 35, 10, 2); }
  if (v.roof === "crate") { box(c, x + 120, y - 40, 60, 28, 3); for (let k = 1; k < 4; k++) fill(c, x + 120 + k * 15, y - 40, 2, 28); box(c, x + 196, y - 34, 44, 22, 3); }
  if (v.roof === "speaker") { poly(c, [[x + 150, y - 22], [x + 170, y - 32], [x + 170, y - 12], [x + 150, y - 16]], () => 1); fill(c, x + 144, y - 22, 6, 8); for (let k = 0; k < 3; k++) for (let t = -3 - k * 3; t <= 3 + k * 3; t++) setPixel(c, x + 176 + k * 6, y - 22 + t, 1); }
  // the nose
  if (v.nose === "star" || v.nose === "both") { star(c, x + w - 40, y + 76, 12, 0); star(c, x + w - 40, y + 76, 6, 1); }
  if (v.nose === "rosette" || v.nose === "both") rosette(c, x + w - 60, y + 112);
  if (v.nose === "grille") { fill(c, x + w - 56, y + 100, 40, 26, 0); for (let k = 0; k < 5; k++) fill(c, x + w - 54, y + 102 + k * 5, 36, 2); }
  disc(c, x + w - 16, y + h - up - 46, 8, 1); disc(c, x + w - 16, y + h - up - 46, 4, 0);
  for (const dy of [-30, -15, 0, 15, 30]) for (let t = 0; t < 54; t++) fill(c, x + w + 6 + t, y + 104 + Math.round((dy * t) / 54), 2, 2, t % 8 < 5 ? 1 : 0);
  if (v.lanterns >= 1) lantern(c, x - 22, top - 4), fill(c, x - 26, top - 6, 30, 3);
  if (v.lanterns >= 2) lantern(c, x + w + 14, top - 4), fill(c, x + w - 4, top - 6, 30, 3);
  // line number plate and door
  fill(c, x + 112, y + 98, tw(3, line, true) + 16, 40, 0);
  text(c, 3, x + 120, y + 96, line, { bold: true });
  fill(c, x + 220, y + 94, 34, 42, 0); fill(c, x + 236, y + 94, 2, 42);
  // wheels
  for (const wx of [x + 80, x + w - 100]) {
    disc(c, wx, y + 142, 26, 1); disc(c, wx, y + 142, 13, 0); disc(c, wx, y + 142, 6, 1);
    if (v.wheel) for (let k = 0; k < v.wheel; k++) { const a = (k * 2 * Math.PI) / v.wheel; fill(c, Math.round(wx + Math.cos(a) * 9), Math.round(y + 142 + Math.sin(a) * 9), 2, 2); }
    else disc(c, wx, y + 142, 10, 1);
  }
  fill(c, x - 50, y + 170, w + 130, 5); // the road
}

// weather icons, poster style (about 40 x 32)
function cloudShape(c, x, y, w = 1) {
  for (const v of [1, 0]) { const d = v ? 0 : 2; disc(c, x + 12, y + 16, 9 - d, v); disc(c, x + 22, y + 11, 11 - d, v); disc(c, x + 31, y + 17, 8 - d, v); fill(c, x + 6 + d, y + 16, 32 - 2 * d, 9 - d, v); }
  void w;
}
function wxIcon(c, x, y, sym) {
  const s2 = sym.replace(/_(day|night|polartwilight)$/, ""), night = /_night$/.test(sym);
  const sun = (sx, sy, r) => {
    if (night) { disc(c, sx, sy, r, 1); disc(c, sx + 4, sy - 3, r - 1, 0); return; }
    disc(c, sx, sy, r, 1);
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; for (let t = r + 3; t < r + 8; t++) fill(c, Math.round(sx + Math.cos(a) * t), Math.round(sy + Math.sin(a) * t), 2, 2); }
  };
  if (s2 === "clearsky") return sun(x + 20, y + 16, 8);
  if (s2 === "fair" || s2 === "partlycloudy") { sun(x + 13, y + 10, 6); cloudShape(c, x + 2, y + 6); return; }
  if (s2 === "fog") { for (let k = 0; k < 4; k++) fill(c, x + 2 + (k % 2) * 6, y + 6 + k * 7, 34, 3); return; }
  cloudShape(c, x, y);
  if (s2 === "cloudy") return;
  const rain = /rain|sleet/.test(s2), snow = /snow|sleet/.test(s2);
  for (let k = 0; k < 4; k++) {
    const dx = x + 8 + k * 8;
    if (rain && (!snow || k % 2 === 0)) for (let t = 0; t < 6; t++) fill(c, dx - Math.floor(t / 2), y + 28 + t, 2, 1);
    if (snow && (!rain || k % 2 === 1)) { fill(c, dx - 2, y + 30, 5, 1); fill(c, dx, y + 28, 1, 5); setPixel(c, dx - 1, y + 29); setPixel(c, dx + 1, y + 31); setPixel(c, dx + 1, y + 29); setPixel(c, dx - 1, y + 31); }
  }
  if (/thunder/.test(s2)) poly(c, [[x + 22, y + 18], [x + 16, y + 30], [x + 21, y + 30], [x + 17, y + 38], [x + 27, y + 26], [x + 22, y + 26], [x + 25, y + 18]], () => 1);
}

// 100 slogans of our own; a new one every update, all 100 before a repeat
const SLOGANS = [
  "PUNKTLIGHET ÄR EN DYGD!", "ALLA MAN TILL HÅLLPLATSEN!", "FRAMÅT MOT GÖTEBORG!", "BUSSEN VÄNTAR PÅ INGEN!", "STÅ INTE I DÖRREN, KAMRAT!",
  "KOLLEKTIVT ÄR EFFEKTIVT!", "MED 525 MOT EN LJUSARE MORGON!", "TRYCK PÅ STOPPKNAPPEN I TID!", "GE PLATS ÅT DEN SOM BEHÖVER!", "HÅLLPLATSEN ÄR VÅR MÖTESPLATS!",
  "TIDTABELLEN LEDER VÄGEN!", "EN BUSS, ETT MÅL, EN RIKTNING!", "MJÖRN OCH GRÅBO I SAMVERKAN!", "LÄNGE LEVE BAKRE DÖRREN!", "SPRING INTE - NÄSTA KOMMER!",
  "FRUKOST FÖRE BUSSEN, KAMRAT!", "VÄLKOMMEN OMBORD, KAMRAT!", "HÄLSA PÅ CHAUFFÖREN!", "FÖNSTERPLATS ÅT DE FLITIGA!", "BUSSEN ÄR FOLKETS LIMOUSIN!",
  "FRAMÅT, ALDRIG BAKÅT!", "VÄXLA TILL X3 MED GLÄDJE!", "GRÅS GÅR DIREKT - SOM PILEN!", "GÖTEBORG KALLAR!", "GRÅBO BUSSTATION - VÅR STOLTHET!",
  "KÖA I ORDNING, KAMRATER!", "EN BLIPP FÖR FRAMTIDEN!", "LADDA KORTET - LADDA MODET!", "HÅLL I DIG I KURVAN!", "RYGGSÄCKEN AV, KAMRAT!",
  "DÄMPA RÖSTEN, HÖJ MORALEN!", "HÖRLURAR ÄR EN RÄTTIGHET!", "VI ÅKER TILLSAMMANS!", "SOL ELLER SNÖ - BUSSEN GÅR!", "REGN STOPPAR INTE 525!",
  "VÄNTA BAKOM DEN GULA LINJEN!", "LÅT DEM STIGA AV FÖRST!", "MÖRKER? BUSSEN HAR STRÅLKASTARE!", "VAR I TID - VAR EN FÖREBILD!", "ÄNNU EN DAG, ÄNNU EN AVGÅNG!",
  "KAFFE I MUGG - INTE PÅ GOLVET!", "SÄTET ÄR TILL FÖR RUMPAN!", "FÖTTERNA PÅ GOLVET, KAMRAT!", "TACKA CHAUFFÖREN VID AVSTIGNING!", "EN HELT VANLIG HJÄLTEDAG!",
  "BUSSEN BÄR FOLKET FRAMÅT!", "VARJE HÅLLPLATS ÄR EN SEGER!", "LÅNG RESA? KORT KÖ!", "MORGONPIGG MOT MÅLET!", "RESAN ÄR OCKSÅ MÅLET!",
  "SVINGELN VÄNTAR PÅ OSS!", "POLHEMSPLATSEN, HÄR KOMMER VI!", "MJÖRN SOVER ALDRIG!", "LÄRA, ARBETA, ÅKA BUSS!", "FAMILJEN ÅKER KOLLEKTIVT!",
  "HÅLL KORTET REDO!", "ÖVA FÖRE PROVET - PÅ BUSSEN!", "LÄS EN BOK MOT GÖTEBORG!", "DAGDRÖMMA ÄR TILLÅTET!", "RÄKNA KOR FRÅN FÖNSTRET!",
  "TIO MINUTER - TUSEN TANKAR!", "GOD MORGON, BUSSKAMRATER!", "GOD KVÄLL, HEMÅT MED FLIT!", "SNABBARE ÄN EN SNIGEL!", "MER BUSS, MINDRE BILKÖ!",
  "MILJÖN TACKAR DIG, KAMRAT!", "EN BUSS FULL AV FRAMTID!", "VI SJUNGER INTE - VI ÅKER!", "NÄSTA HÅLLPLATS: FRAMGÅNG!", "STIG PÅ - VÄX UPP!",
  "TIDEN ÄR DIN - BUSSEN ÄR VÅR!", "VÄNLIGHET KOSTAR INGET!", "DELA ARMSTÖDET, DELA GLÄDJEN!", "PLATS FÖR BARNVAGNEN!", "CYKELN HEMMA, BUSSEN UTE!",
  "VÄDRET ÄR INGEN URSÄKT!", "FROST PÅ RUTAN, VÄRME I HJÄRTAT!", "VI KOMMER FRAM TILL SLUT!", "TÅLAMOD ÄR EN BUSSDYGD!", "FÖRSENAD? HÅLL HUMÖRET UPPE!",
  "HÅLLPLATSEN SOM ETT HEM!", "525 - SIFFRAN FÖR FRAMSTEG!", "X3 - EXPRESSEN MOT FRAMTIDEN!", "BLIPPA, LE, SÄTT DIG!", "UPPÅT OCH FRAMÅT I LIVET!",
  "STOLTA PENDLARE SEDAN LÄNGE!", "EN RESA I TAGET, KAMRAT!", "KLOCKAN TICKAR - BUSSEN TICKAR!", "MÅNDAG? BUSSEN ÄR REDO!", "FREDAG! BUSSEN HEM!",
  "SNÖSKOTTA FÖR HÅLLPLATSEN!", "VINKA TILL BUSSEN - DEN SER DIG!", "GLÖM INTE MÖSSAN PÅ SÄTET!", "TA MED PARAPLYET HEM IGEN!", "HITTEGODS ÄR OCKSÅ FOLKETS!",
  "BUSSENS MOTOR - VÅRT HJÄRTA!", "ALLA HJUL RULLAR FÖR OSS!", "VI ÄR MÅNGA - VI ÄR I TID!", "FRÅN LILLA GRÅBO TILL STORA STAN!", "KOMMER BUSS? JA, KAMRAT!",
];
const sloganOf = (nowMs) => { // a fixed shuffled order, stepped once per 5-minute update
  const k = Math.floor(nowMs / 300000), n = SLOGANS.length, round = Math.floor(k / n);
  const order = SLOGANS.map((_, i) => i).sort((a, b) => hashS(`${round}:${a}`) - hashS(`${round}:${b}`));
  return SLOGANS[order[k % n]];
};

// ---------------------------------------------------------------------------

const hourOf = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).format(ms);
const hh = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(ms);

function render(c, { m, x3 }, nowMs, wx = []) {
  fill(c, 0, 0, W, H, 0);
  sunburst(c, 270, 380, 0, 104, 548, 610);
  // title band
  fill(c, 0, 0, W, 96);
  fill(c, 0, 100, W, 4);
  const title = "KOMMER BUSS?";
  center(c, 4, W / 2, 6, title, { bold: true, v: 0 });
  center(c, 1.5, W / 2, 70, "BLIPPA KORTET, KAMRAT!", { bold: true, v: 0 });
  const half = tw(4, title, true) / 2;
  for (const s of [-1, 1]) { star(c, W / 2 + s * (half + 56), 48, 32, 0); star(c, W / 2 + s * (half + 56), 48, 14, 1); star(c, W / 2 + s * (half + 112), 48, 18, 0); }

  const next = m[0], soon = next && next.min <= 120;
  // the answer, on a plaque
  const ans = !next ? "NEJ!" : next.cancelled ? "INSTÄLLD!" : soon ? `JA! OM ${next.min} MIN` : "INTE ÄN!";
  const sub = !next ? "Ingen buss inom ett dygn" : next.cancelled ? `${next.line} ${hm(next.planned)} går inte` : `${next.line} från Mjörn kl ${hm(next.time)}`;
  const an = tw(4, ans, true) <= 480 ? 4 : 3, aw = Math.max(tw(an, ans, true), tw(2, sub, true)) + 44;
  box(c, 270 - aw / 2, 116, aw, 112, 5);
  center(c, an, 270, 124, ans, { bold: true });
  center(c, 2, 270, 190, sub, { bold: true });
  for (const s of [-1, 1]) { star(c, 270 + s * (aw / 2 - 2), 116, 16, 1); star(c, 270 + s * (aw / 2 - 2), 116, 8, 0); }

  bus(c, 64, 300, next?.line ?? MJORN_LINE, next?.gras ? "GÖTEBORG" : "GRÅBO", busOf(nowMs));

  // the journey to Göteborg: Mjörn -> Gråbo -> Göteborg, with the times
  const ry = 492, rx = 24, rw = 512;
  box(c, rx, ry, rw, 108, 4);
  // the next trip that gets you to Göteborg first: GRÅS direct, or 525 + X3
  const trip = m.filter((d) => !d.cancelled && d.eta).slice(0, 4).sort((a, b) => a.eta - b.eta)[0] ?? null;
  const head = "NÄSTA RESA MOT GÖTEBORG";
  fill(c, rx, ry, tw(1, head, true) + 16, 24); text(c, 1, rx + 8, ry + 4, head, { bold: true, v: 0 });
  const end = trip?.etaStop ? trip.etaStop.toUpperCase() : "GÖTEBORG";
  const st = [[rx + 60, "MJÖRN", trip ? `avg ${hm(trip.time)}` : "-"],
    [rx + rw / 2, "GRÅBO", !trip ? "-" : trip.gras ? `förbi ${hm(trip.arrive)}` : `${hm(trip.arrive)} byt ${hm(trip.x3.time)}`],
    [rx + rw - 70, end, trip ? `fram ${trip.etaGuess ? "ca " : ""}${hm(trip.eta)}` : "-"]];
  const ly = ry + 58;
  fill(c, st[0][0], ly - 2, st[2][0] - st[0][0], 5);
  const segs = trip?.gras ? [trip.line, trip.line] : [MJORN_LINE, GRABO_LINE];
  for (const [i, lbl] of [[0, segs[0]], [1, segs[1]]]) { const mx = (st[i][0] + st[i + 1][0]) / 2, bw = tw(1, lbl, true) + 14; box(c, mx - bw / 2, ly - 11, bw, 22, 2); text(c, 1, mx - bw / 2 + 7, ly - 8, lbl, { bold: true }); }
  if (!trip) center(c, 1, rx + rw / 2, ly + 30, "Ingen resa hittad", { bold: true });
  for (const [x, name, t] of st) {
    disc(c, x, ly, 9, 1); disc(c, x, ly, 5, 0);
    center(c, 1, x, ly - 30, name, { bold: true });
    center(c, 1, x, ly + 14, t, { bold: true });
  }
  ribbon(c, 60, 616, 440, 40, sloganOf(nowMs), 2);

  // ---- departures this hour and next hour ----
  const PX = 560, PW = W - 24 - PX;
  const now = hourOf(nowMs), nxt = hourOf(nowMs + 3600000);
  const panel = (y, h, head, line) => {
    box(c, PX, y, PW, h, 5);
    fill(c, PX, y, PW, 38);
    text(c, 2, PX + 14, y + 3, head, { bold: true, v: 0 });
    const lw = tw(2, line, true) + 16;
    fill(c, PX + PW - lw - 8, y + 5, lw, 28, 0);
    text(c, 2, PX + PW - lw, y + 3, line, { bold: true });
  };
  const flag = (d) => (d.cancelled ? "INST" : d.delay > 0 ? `+${d.delay}` : "");
  // rows of "dep > arrival", grouped by hour
  // Mjörn -> Gråbo -> Göteborg, this hour and next hour: three times per row
  // and a line under it saying how the trip goes
  const tri = (d) => [hm(d.time), d.gras ? hm(d.arrive) : d.x3 ? hm(d.x3.time) : "--:--", d.eta ? hm(d.eta) : "--:--"];
  const how = (d) => (d.cancelled ? `${d.line} är inställd` : d.gras ? `${d.line} direkt, inget byte` : d.x3 ? `${d.line} till Gråbo, byt till X3` : `${d.line} till Gråbo, ingen X3`);
  const groups = [[now, nowMs, "DENNA TIMME"], [nxt, nowMs + 3600000, "NÄSTA TIMME"]].map(([key, ms, lbl]) => [ms, lbl, m.filter((d) => hourOf(d.time) === key)]);
  const top = 116, room = 604 - top - 48 - 26 - 2 * 26;
  const rowsN = groups.reduce((a, g) => a + Math.max(1, g[2].length), 0);
  const big = rowsN * 74 <= room;
  const n = big ? Math.min(3, Math.floor(((PW - 36 - 2 * 18) / (3 * textWidth("00:00", true))) * 4) / 4) : 2;
  const rh = big ? Math.round(16 * n) + 26 : 34, cw = Math.round(textWidth("00:00", true) * n) + 18;
  const maxRows = Math.max(1, Math.floor(room / 2 / rh));
  panel(top, 604 - top, "MJÖRN > GÖTEBORG", "GBG");
  let y = top + 50;
  ["AVGÅR MJÖRN", "AVGÅR GRÅBO", "FRAMME GBG"].forEach((t, k) => text(c, 1, PX + 18 + k * cw, y, t, { bold: true }));
  y += 26;
  for (const [ms, lbl, rows] of groups) {
    fill(c, PX + 14, y + 8, PW - 28, 1);
    const t = ` ${lbl} ${hh(ms)}-${String((Number(hh(ms)) + 1) % 24).padStart(2, "0")} `;
    fill(c, PX + 22, y, tw(1, t, true), LINE_H, 0); text(c, 1, PX + 22, y, t, { bold: true });
    y += 26;
    if (!rows.length) { text(c, 1, PX + 24, y, "inga avgångar"); y += 30; continue; }
    for (const d of rows.slice(0, maxRows)) {
      tri(d).forEach((tt, k) => text(c, n, PX + 18 + k * cw, y, tt, { bold: !d.cancelled || k === 0 }));
      if (d.cancelled) fill(c, PX + 16, y + 8 * n, cw * 3 - 10, 3);
      if (big) {
        text(c, 1, PX + 18, y + Math.round(16 * n) + 2, how(d), { bold: true });
        const f = d.cancelled ? "INSTÄLLD" : d.delay > 0 ? `+${d.delay} MIN` : "";
        if (f) { const fw = tw(1, f, true) + 10; const fy = y + Math.round(16 * n) + 1; fill(c, PX + PW - 18 - fw, fy, fw, 19); text(c, 1, PX + PW - 13 - fw, fy + 1, f, { bold: true, v: 0 }); }
      }
      y += rh;
    }
  }

  // the weather now and the next four hours, under the timetable
  if (wx?.length) {
    const wy = Math.max(y + 2, 604 - 114);
    fill(c, PX + 14, wy + 8, PW - 28, 1);
    const t = " VÄDRET I GRÅBO ";
    fill(c, PX + 22, wy, tw(1, t, true), LINE_H, 0); text(c, 1, PX + 22, wy, t, { bold: true });
    const colW = Math.floor((PW - 20) / wx.length);
    wx.forEach((e, k) => {
      const cx = PX + 10 + k * colW + colW / 2;
      center(c, 1, cx, wy + 20, k === 0 ? "NU" : hh(e.time), { bold: true });
      wxIcon(c, Math.round(cx - 20), wy + 36, e.sym);
      if (Number.isFinite(e.temp)) center(c, 2, cx, wy + 74, `${Math.round(e.temp)}°`, { bold: true });
    });
  }

  // the seal stamp and the source
  const sx = W - 24 - 84, sy = 608;
  fill(c, sx, sy, 84, 64); fill(c, sx + 5, sy + 5, 74, 54, 0); fill(c, sx + 8, sy + 8, 68, 48);
  center(c, 1, sx + 42, sy + 13, "VÄST", { bold: true, v: 0 }); center(c, 1, sx + 42, sy + 33, "TRAFIK", { bold: true, v: 0 });
  text(c, 1, PX, 618, "Västtrafik realtid, väder Yr.", { bold: true });
  text(c, 1, PX, 640, `Uppdaterad kl ${hm(nowMs)}.`);
}

async function main() {
  const nowMs = process.env.BUSSEN_NOW ? Date.parse(process.env.BUSSEN_NOW) : Date.now();
  await loadFont();
  let mRaw, gRaw;
  let token = null;
  if (process.env.BUSSEN_MOCK) [mRaw, gRaw] = mock(nowMs);
  else { token = await getToken(); [mRaw, gRaw] = await Promise.all([departures(token, MJORN_GID), departures(token, GRABO_GID)]); }
  const p = plan(mRaw, gRaw, nowMs);
  await addEta(p, process.env.BUSSEN_MOCK ? async (gid, ref) => [{ stopPoint: { name: "Svingeln, Göteborg" }, plannedArrivalTime: new Date(Number(ref.split("|")[1]) * 60000 + Math.floor(nowMs / 60000) * 60000 + (gid === MJORN_GID ? 36 : 30) * 60000).toISOString() }] : (gid, ref) => calls(token, gid, ref));
  const c = createCanvas(W, H);
  render(c, p, nowMs, await weather(nowMs));
  const png = await toPng(c);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "bussen.png"), png);
  const n = p.m[0];
  if (process.env.BUSSEN_SHEET) { // a sheet of all 100 buses, for checking
    const sheet = createCanvas(W, H); fill(sheet, 0, 0, W, H, 0);
    for (let i = 0; i < 100; i++) { const t = createCanvas(W, H); fill(t, 0, 0, W, H, 0); bus(t, 160, 300, "525", "GRÅBO", BUSES[i]);
      for (let yy = 0; yy < 68; yy++) for (let xx = 0; xx < 98; xx++) { let on = 0; for (let b = 0; b < 4; b++) for (let a = 0; a < 6; a++) on += t.px[(150 + yy * 4 + b) * W + 60 + xx * 6 + a]; if (on > 7) setPixel(sheet, (i % 10) * 98 + xx, Math.floor(i / 10) * 68 + yy, 1); } }
    await writeFile(path.join(PUBLIC_DIR, "sheet.png"), await toPng(sheet));
  }
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify({
    plugin: "bussen",
    answer: !n ? "Nej, ingen buss" : n.cancelled ? "Inställd" : n.min <= 120 ? `Ja, om ${n.min} min` : `Inte än - ${hm(n.time)}`,
    next_525: n ? hm(n.time) : null,
    next_x3: n?.x3 ? hm(n.x3.time) : p.x3[0] ? hm(p.x3[0].time) : null,
    eta_grabo: n ? hm(n.arrive) : null,
    eta_goteborg: n?.x3?.eta ? hm(n.x3.eta) : null,
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/bussen.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  }));
  console.log(`bussen: 525 ${n ? hm(n.time) : "-"}, X3 ${n?.x3 ? hm(n.x3.time) : "-"}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
