// glassbilen: "Kommer glassbilen?" - is the ice cream van coming today, when
// is it at our nearest stop, and where is it right now - in the pixel style of
// an early-90s shooter with a dash of glam rock: heavy metal letters, riveted
// panels on a stone wall, a status bar - and lightning bolts, stars and
// glitter - in a light version: white panels with black text. A pixel van of
// our own (no logo), a small map with home, the stop and the nearest van, and
// the answer in big letters.
//
// Data: the public tracking service "Hitta glassbilen" (hitta.hemglass.se)
// and the API its map uses - stops near a point, the next visits, today's
// route and live van positions. Not an official open API: it may change.
// The salesperson's name in the data is never shown.
//
// Home: from the GitHub secrets GLASS_LAT and GLASS_LON (so the address is not
// in this public repo); without them, the middle of Gråbo.
//
// Output (GitHub Pages):
//   public/glassbilen/data.json   <- TRMNL polls this (Polling URL)
//   public/glassbilen/glass.png   <- the picture, ?v=<md5> in data.json
//   public/glassbilen/state.json  <- the day's winter search, read back by the next run

import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { loadFont, createCanvas, drawText, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";
import { bigText, bigWidth, panel } from "./doom.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "glassbilen");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/glassbilen";
const API = "https://hg-be-iceman-prod-cmb0g2c9g6fqadgs.swedencentral-01.azurewebsites.net/api/tracker";
const TIMEZONE = "Europe/Stockholm";
const HOME = { lat: Number(process.env.GLASS_LAT) || 57.835, lon: Number(process.env.GLASS_LON) || 12.3 };
const MAX_KM = 6; // further than this is not "our" stop - then it's our winter break

const W = 980;
const H = 680;

// ---------------------------------------------------------------------------
// Data

async function api(pathAndQuery, opts = {}) {
  const res = await fetch(`${API}/${pathAndQuery}`, { ...opts, headers: { Accept: "application/json", ...(opts.headers ?? {}) }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${pathAndQuery}`);
  return (await res.json()).data;
}
const km = (a, b) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(x));
};
const box = (c, dLat, dLon) => `minLong=${c.lon - dLon}&minLat=${c.lat - dLat}&maxLong=${c.lon + dLon}&maxLat=${c.lat + dLat}`;
// the van positions come with latitude and longitude swapped; put them right
const fixPos = (v) => {
  let lat = Number(v.latitude), lon = Number(v.longitude);
  if (lat < 30 && lon > 30) [lat, lon] = [lon, lat];
  return { lat, lon, plate: v.licenseNumber, speed: v.speed ?? 0 };
};
const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(ms);
const localNoZ = (s) => s?.replace(/\.\d+$/, ""); // "2027-01-19T14:33:00" is local Swedish time

let newState = null;
async function gather(nowMs) {
  // the nearest stop: look close by first, then a little wider
  // The API gives the stops near the middle of the box asked for, so we ask
  // with small boxes: first around home, then in rings further out (in
  // winter the nearest stop that still has visits can be 20 km away). The
  // wide search is done once a day; the stop it found is kept in state.json.
  const cell = (c) => `minLong=${c.lon - 0.05}&minLat=${c.lat - 0.05}&maxLong=${c.lon + 0.05}&maxLat=${c.lat + 0.05}&limit=500`;
  const nearestOf = (list) => list.map((s) => ({ ...s, km: km(HOME, { lat: s.latitude, lon: s.longitude }) })).sort((a, b) => a.km - b.km)[0] ?? null;
  let stop = nearestOf((await api(`getNearestStops?${cell(HOME)}`)) ?? []);
  if (!stop || stop.km > MAX_KM) {
    let cached = null;
    try {
      const res = await fetch(`${BASE_URL}/state.json`, { signal: AbortSignal.timeout(10000) });
      if (res.ok) cached = await res.json();
    } catch {}
    if (cached?.date === dayKey(nowMs) && cached.stop?.stopId) {
      stop = cached.stop;
      console.log(`glassbilen: winter - nearest stop from today's search (${stop.km.toFixed(1)} km)`);
    } else {
      const SL = 0.08, SO = 0.14;
      let found = null, foundRing = -1;
      for (let ring = 1; ring <= 6; ring++) {
        for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
          const best = nearestOf((await api(`getNearestStops?${cell({ lat: HOME.lat + i * SL, lon: HOME.lon + j * SO })}`)) ?? []);
          if (best && (!found || best.km < found.km)) found = best;
        }
        if (found && foundRing < 0) foundRing = ring;
        if (found && ring >= foundRing + 1) break; // one more ring, in case a corner was closer
      }
      if (found) stop = found;
      console.log(`glassbilen: winter - searched out to ring ${foundRing + 1}`);
    }
    if (stop) newState = { date: dayKey(nowMs), stop: { stopId: stop.stopId, routeId: stop.routeId, latitude: stop.latitude, longitude: stop.longitude, km: stop.km, nextDate: stop.nextDate, nextTime: stop.nextTime } };
  }
  if (!stop) return { stop: null };
  // further away than MAX_KM: our own stop has a winter break
  const winter = stop.km > MAX_KM;

  const out = { winter, stop: { id: stop.stopId, route: stop.routeId, lat: stop.latitude, lon: stop.longitude, km: stop.km, nextDate: localNoZ(stop.nextDate), nextTime: stop.nextTime } };
  try {
    const info = await api(`getSalesInfoByStop?stopId=${stop.stopId}`);
    Object.assign(out.stop, { street: info?.streetAddress ?? "", city: info?.city ?? "", cancelled: !!info?.cancelled, cancelledMessage: info?.cancelledMessage ?? null, depot: info?.depotName ?? "" });
  } catch (err) { console.error(`glassbilen: stop info: ${err.message}`); }
  try {
    if (out.stop.nextDate) {
      const d = new Date(`${out.stop.nextDate.slice(0, 10)}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      const after = await api(`getnexttimes?stopId=${stop.stopId}&fromTime=${d.toISOString().slice(0, 10)}&limit=2`);
      out.stop.after = localNoZ(after?.[0]?.nextDate ?? null);
    }
  } catch (err) { console.error(`glassbilen: next times: ${err.message}`); }

  // today's visit: where the route is, the estimated arrival, the nearest van
  if (!winter && out.stop.nextDate?.slice(0, 10) === dayKey(nowMs)) {
    try {
      const route = (await api(`getroutebystop?stopId=${stop.stopId}`)) ?? [];
      out.route = route.map((r) => ({ id: r.stopId, lat: r.latitude, lon: r.longitude, time: r.nextTime, street: r.streetAddress }));
    } catch (err) { console.error(`glassbilen: route: ${err.message}`); }
    try {
      const eta = await api(`stopsEta?stopId=${stop.stopId}&routeId=${stop.routeId}`);
      out.eta = typeof eta === "string" ? eta : eta?.eta ?? eta?.estimatedTime ?? eta?.time ?? null;
    } catch (err) { console.error(`glassbilen: eta: ${err.message}`); }
    try {
      const visited = await api(`getVisitedStops/?lastTimeCalled=`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ routeIds: [stop.routeId] }) });
      out.visited = (visited ?? []).map((v) => (typeof v === "object" ? v.stopId ?? v.id : v)).filter(Boolean);
    } catch (err) { console.error(`glassbilen: visited: ${err.message}`); }
  }
  try {
    const center = { lat: out.stop.lat, lon: out.stop.lon };
    const vans = ((await api(`liveVehiclePositions?${box(center, 0.12, 0.2)}`)) ?? []).map(fixPos).map((v) => ({ ...v, km: km(center, v) })).sort((a, b) => a.km - b.km);
    out.van = vans[0] ?? null;
    out.vansOut = vans.filter((v) => v.km < 15).length;
  } catch (err) { console.error(`glassbilen: vans: ${err.message}`); }
  return out;
}

// ---------------------------------------------------------------------------
// Words

const WEEKDAYS = ["söndag", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag"];
const MONTHS = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];
const niceDay = (iso, todayKey) => {
  if (!iso) return "-";
  const key = iso.slice(0, 10);
  const d = new Date(`${key}T12:00:00Z`);
  const tomorrow = new Date(`${todayKey}T12:00:00Z`); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const name = key === todayKey ? "i dag" : key === tomorrow.toISOString().slice(0, 10) ? "i morgon" : WEEKDAYS[d.getUTCDay()];
  return `${name} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
const hm = (iso) => (iso ? iso.slice(11, 16) : "");
const kmText = (k) => (k < 1 ? `${Math.round((k * 1000) / 10) * 10} m` : `${k.toFixed(1).replace(".", ",")} km`);

function answer(d, nowMs) {
  const today = dayKey(nowMs);
  if (!d.stop) return { big: "VINTERUPPEHÅLL", small: "Inga glasstopp i närheten just nu. Glassbilen tar vinterledigt i området - vi ses i vår!" };
  const s = d.stop;
  if (d.winter) return { big: "NEJ", small: `Vinteruppehåll hos oss. Närmaste glassbil stannar ${kmText(s.km)} bort, ${niceDay(s.nextDate, today)} kl ${(s.nextTime ?? hm(s.nextDate)).split(/\s*-\s*/)[0]}.` };
  if (s.cancelled) return { big: "INSTÄLLT", small: s.cancelledMessage || "Dagens tur är inställd." };
  if (s.nextDate?.slice(0, 10) === today) {
    // the time window, e.g. "17:42 - 18:12"
    const [from, to] = (s.nextTime ?? hm(s.nextDate)).split(/\s*-\s*/);
    const nowHm = new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(nowMs);
    if (from && to && nowHm >= from && nowHm <= to) return { big: "JUST NU!", small: `Glassbilen är väntad vid stoppet mellan ${from} och ${to}. Spring!` };
    if (to && nowHm > to) return { big: "VAR HÄR I DAG", small: `Den kom mellan ${from} och ${to}. Nästa gång: ${niceDay(s.after, today)}.` };
    return { big: "JA, I DAG!", small: `Väntas vid stoppet ${s.nextTime ?? hm(s.nextDate)}.` };
  }
  return { big: "NEJ, INTE I DAG", small: `Nästa besök: ${niceDay(s.nextDate, today)} kl ${s.nextTime ?? hm(s.nextDate)}.` };
}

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
const dotted = (c, x0, x1, y) => { for (let x = x0; x < x1; x += 4) fill(c, x, y, 2, 2); };

// our own ice cream van, side view, on a chunky grid; sprites: # ink, + light dither, . nothing
const VAN = [
  "....................#######...............",
  "...................#+++++++#..............",
  "..................#+#######+#.............",
  "..................#+#.....#+#.............",
  "..........#########+#######+#########.....",
  ".........#++++++++++++++++++++++++++##....",
  "........#+++++++++++++++++++++++++++#.#...",
  "........#+###########+###########++#...#..",
  "........#+#.........#+#.........#++#....#.",
  "........#+#.........#+#.........#++######.",
  "........#+###########+###########++++++++#",
  "........#++++++++++++++++++++++++++++++++#",
  "........#+##############+++++++++++++++++#",
  "........#+#+#+#+#+#+#+##++++++++++++++++#.",
  "........#+##############++++++++++++++++#.",
  "........##########################++###...",
  ".......#..#####..........#####..##########",
  "..........#...#..........#...#............",
  "...........###............###.............",
];
// a cone on the roof sign is drawn separately so it can change
function drawVan(c, x0, y0, s, { snow = false } = {}) {
  VAN.forEach((row, r) => [...row].forEach((ch, k) => {
    const x = x0 + k * s, y = y0 + r * s;
    if (ch === "#") fill(c, x, y, s, s, 1);
    else if (ch === "+") for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) if ((x + xx + y + yy) % 4 === 0) setPixel(c, x + xx, y + yy, 1);
  }));
  // an ice cream cone on the roof sign
  const cx = x0 + 23 * s, cy = y0 + 1 * s;
  for (let k = 0; k < 3; k++) fill(c, cx - (2 - k) * s / 2, cy - (3 - k) * s / 2, (5 - 2 * k) * s / 2, s / 2);
  // music notes from the speaker
  for (const [nx, ny] of [[x0 + 2 * s, y0 + 5 * s], [x0 + 5 * s, y0 + 2 * s]]) {
    fill(c, nx, ny, s, s); fill(c, nx + s - 2, ny - 3 * s, 2, 3 * s); fill(c, nx + s - 2, ny - 3 * s, s, 2);
  }
  if (snow) for (let k = 0; k < 40; k++) fill(c, x0 + ((k * 53) % (VAN[0].length * s)), y0 - 3 * s + ((k * 37) % (VAN.length * s)), 3, 3, 0);
}
const house = (c, x, y) => { for (let k = 0; k < 8; k++) fill(c, x - k, y + k, 2 * k + 1, 1); fill(c, x - 6, y + 8, 13, 9); fill(c, x - 1, y + 11, 3, 6, 0); };
const cone = (c, x, y) => { fill(c, x - 5, y - 6, 11, 6); for (let k = 0; k < 9; k++) fill(c, x - 4 + Math.floor(k / 2), y + k, 9 - k, 1); };
const miniVan = (c, x, y) => { fill(c, x - 9, y - 5, 18, 8); fill(c, x + 5, y - 2, 5, 5); fill(c, x - 6, y + 3, 4, 3); fill(c, x + 3, y + 3, 4, 3); fill(c, x - 7, y - 3, 10, 3, 0); };

// glam rock: lightning bolts, five-pointed stars and sparkles
function bolt(c, x, y, s, v = 0) {
  const pts = [[2, 0], [6, 0], [4, 4], [7, 4], [1, 12], [3, 6], [0, 6]];
  for (let yy = 0; yy <= 12 * s; yy++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
      const a = y1 * s, b = y2 * s;
      if ((yy >= Math.min(a, b)) && (yy < Math.max(a, b))) xs.push(x1 * s + ((yy - a) * (x2 - x1) * s) / (b - a));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) fill(c, Math.round(x + xs[k]), y + yy, Math.round(xs[k + 1] - xs[k]) + 1, 1, v);
  }
}
function star(c, x, y, r, v = 0) {
  for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) {
    const a = Math.atan2(yy, xx), d = Math.hypot(xx, yy);
    const lim = r * (0.45 + 0.55 * Math.pow(Math.abs(Math.cos(((a + Math.PI / 2) * 5) / 2)), 6));
    if (d <= lim) setPixel(c, x + xx, y + yy, v);
  }
}
const sparkle = (c, x, y, v = 0) => { fill(c, x - 4, y, 9, 1, v); fill(c, x, y - 4, 1, 9, v); fill(c, x - 1, y - 1, 3, 3, v); };
function glitter(c, x0, y0, w, h, n, seed, v = 0) {
  let sd = seed;
  const r = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < n; k++) { const x = x0 + Math.floor(r() * w), y = y0 + Math.floor(r() * h); if (k % 9 === 0) sparkle(c, x, y, v); else setPixel(c, x, y, v); }
}

function drawVanOn(c, x0, y0, s, v, { snow = false } = {}) {
  VAN.forEach((row, r) => [...row].forEach((ch, k) => {
    const x = x0 + k * s, y = y0 + r * s;
    if (ch === "#") fill(c, x, y, s, s, v);
    else if (ch === "+") for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) if ((x + xx + y + yy) % 4 === 0) setPixel(c, x + xx, y + yy, v);
  }));
  // a glam lightning stripe along the side, and a star on the door
  bolt(c, x0 + 12 * s, y0 + 10 * s, Math.max(1, Math.round(s / 2)), v);
  star(c, x0 + 29 * s, y0 + 12 * s, Math.round(s * 1.3), v);
  // the cone on the roof sign
  const cx = x0 + 23 * s, cy = y0 + 1 * s;
  for (let k = 0; k < 3; k++) fill(c, cx - ((2 - k) * s) / 2, cy - ((3 - k) * s) / 2, ((5 - 2 * k) * s) / 2, s / 2, v);
  // music notes
  for (const [nx, ny] of [[x0 + 2 * s, y0 + 5 * s], [x0 + 5 * s, y0 + 2 * s]]) {
    fill(c, nx, ny, s, s, v); fill(c, nx + s - 2, ny - 3 * s, 2, 3 * s, v); fill(c, nx + s - 2, ny - 3 * s, s, 2, v);
  }
  if (snow) for (let k = 0; k < 40; k++) fill(c, x0 + ((k * 53) % (VAN[0].length * s)), y0 - 3 * s + ((k * 37) % (VAN.length * s)), 3, 3, v);
}

function render(d, nowMs, updatedAt) {
  const c = createCanvas(W, H);
  const today = dayKey(nowMs);
  const a = answer(d, nowMs);
  // light look: everything is laid out dark (white on black) and the panels
  // and the title band are turned white with black text at the end
  const dark = [];
  const box = (cc, x, y, w, h) => { panel(cc, x, y, w, h); dark.push([x, y, w, h]); };
  fill(c, 0, 0, W, H, 0); // white between the panels

  // ---- title band: heavy metal letters, bolts and glitter ----
  const TB = 80;
  fill(c, 0, 0, W, TB);
  dark.push([0, 0, W, TB]);
  glitter(c, 0, 0, W, TB, 140, 77);
  for (let x = 0; x < W; x += 2) { setPixel(c, x, TB - 4, 0); setPixel(c, x + 1, TB - 2, 0); }
  const title = "KOMMER GLASSBILEN?", n = 5;
  const tw = bigWidth(title, n), tx = Math.round((W - tw) / 2);
  fill(c, tx - 12, 6, tw + 24, 9 * n + 12, 1); // a black plate under the letters
  bigText(c, title, n, tx, 12);
  bolt(c, tx - 70, 8, 5); bolt(c, tx + tw + 30, 8, 5);

  const GY = TB + 8, bottom = 590;
  // ---- left top: the van on a stage, stars around it ----
  const LX = 8, LW = 404, VH = 230;
  box(c, LX, GY, LW, VH);
  drawVanOn(c, LX + 14, GY + 36, 9, 0, { snow: !d.stop || d.winter });
  for (const [x, y, r] of [[LX + 40, GY + 26, 9], [LX + 370, GY + 34, 7], [LX + 350, GY + 200, 10], [LX + 60, GY + 205, 6]]) star(c, x, y, r);
  glitter(c, LX + 10, GY + 10, LW - 20, VH - 20, 40, 5);
  // floor line of the stage
  for (let x = LX + 10; x < LX + LW - 10; x += 3) setPixel(c, x, GY + VH - 26, 0);

  // ---- left bottom: VAR ÄR DEN? - a small map ----
  const MY = GY + VH + 8, MH = bottom - MY;
  box(c, LX, MY, LW, MH);
  textN(c, 1, LX + 18, MY + 12, "VAR ÄR DEN?", { bold: true, v: 0 });
  const pts = [{ ...HOME, kind: "home" }];
  if (d.stop) pts.push({ lat: d.stop.lat, lon: d.stop.lon, kind: "stop" });
  if (d.van && d.van.km < 25) pts.push({ lat: d.van.lat, lon: d.van.lon, kind: "van" });
  const route = (d.route ?? []).slice(0, 200);
  const all = [...pts, ...route.map((r) => ({ lat: r.lat, lon: r.lon }))];
  const minLat = Math.min(...all.map((p) => p.lat)), maxLat = Math.max(...all.map((p) => p.lat));
  const minLon = Math.min(...all.map((p) => p.lon)), maxLon = Math.max(...all.map((p) => p.lon));
  const kx = Math.cos((HOME.lat * Math.PI) / 180);
  const spanX = Math.max((maxLon - minLon) * kx, 0.004), spanY = Math.max(maxLat - minLat, 0.004);
  const iw = LW - 80, ih = MH - 90, sc = Math.min(iw / spanX, ih / spanY);
  const cxm = (minLon + maxLon) / 2, cym = (minLat + maxLat) / 2;
  const P = (p) => [Math.round(LX + LW / 2 + (p.lon - cxm) * kx * sc), Math.round(MY + 40 + ih / 2 - (p.lat - cym) * sc)];
  const visited = new Set(d.visited ?? []);
  for (const r of route) { const [x, y] = P(r); fill(c, x - 1, y - 1, visited.has(r.id) ? 5 : 3, visited.has(r.id) ? 5 : 3, 0); }
  const inv = (fn) => (x, y) => { const t = createCanvas(40, 40); fn(t, 20, 20); for (let yy = 0; yy < 40; yy++) for (let xx = 0; xx < 40; xx++) if (t.px[yy * 40 + xx]) setPixel(c, x - 20 + xx, y - 20 + yy, 0); };
  const HOUSE = inv((t, x, y) => house(t, x, y - 8)), CONE = inv((t, x, y) => cone(t, x, y - 4)), VANI = inv((t, x, y) => miniVan(t, x, y));
  // in winter: a dashed line from home to the nearest stop, with the distance
  if (d.winter && d.stop) {
    const [x1, y1] = P(HOME), [x2, y2] = P({ lat: d.stop.lat, lon: d.stop.lon });
    const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
    for (let k = 0; k <= n; k++) if (Math.floor(k / 5) % 2 === 0) fill(c, Math.round(x1 + ((x2 - x1) * k) / n), Math.round(y1 + ((y2 - y1) * k) / n), 2, 2, 0);
    const lbl = kmText(d.stop.km), mx2 = Math.round((x1 + x2) / 2) + 10, my2 = Math.round((y1 + y2) / 2) - 8;
    fill(c, mx2 - 3, my2 - 2, textWidth(lbl, true) + 6, LINE_H + 4, 1);
    textN(c, 1, mx2, my2, lbl, { bold: true, v: 0 });
  }
  for (const p of pts) { const [x, y] = P(p); (p.kind === "home" ? HOUSE : p.kind === "stop" ? CONE : VANI)(x, y); }
  if (pts.length === 1) textN(c, 1, LX + 18, MY + MH / 2 + 28, "Ingen glassbil eller hållplats i närheten.", { v: 0 });
  const ly = MY + MH - 30;
  HOUSE(LX + 26, ly + 6); textN(c, 1, LX + 40, ly, "Hemma", { v: 0 });
  CONE(LX + 120, ly + 8); textN(c, 1, LX + 134, ly, "Stoppet", { v: 0 });
  VANI(LX + 228, ly + 7); textN(c, 1, LX + 244, ly, d.van && d.van.km < 25 ? "Glassbilen" : "Ingen bil ute", { v: 0 });

  // ---- right: the answer, big, between lightning bolts ----
  const RX = LX + LW + 8, RW = W - RX - 8;
  box(c, RX, GY, RW, bottom - GY);
  let y = GY + 22;
  const bigN = widthN(4, a.big, true) <= RW - 110 ? 4 : 3;
  const aw = widthN(bigN, a.big, true), ax = RX + Math.round((RW - aw) / 2);
  bolt(c, ax - 46, y - 4, 4); bolt(c, ax + aw + 16, y - 4, 4);
  textN(c, bigN, ax, y, a.big, { bold: true, v: 0 });
  y += 16 * bigN + 16;
  for (const t of wrap(a.small, Math.floor((RW - 40) / 2), 3)) { textN(c, 2, RX + 20, y, t, { v: 0 }); y += 32; }
  y += 6;
  for (let x = RX + 18; x < RX + RW - 18; x += 4) fill(c, x, y, 2, 2, 0);
  y += 14;
  const rows = [];
  if (d.stop) {
    const s = d.stop;
    rows.push([d.winter ? "Närmaste stopp" : "Ditt stopp", [s.street, s.city].filter(Boolean).join(", ") || "-"]);
    rows.push(["Avstånd", `${kmText(s.km)} hemifrån${d.winter ? " (vårt stopp har vinteruppehåll)" : ""}`]);
    rows.push(["Nästa besök", `${niceDay(s.nextDate, today)} kl ${s.nextTime ?? hm(s.nextDate)}`]);
    if (s.after) rows.push(["Därefter", `${niceDay(s.after, today)} kl ${hm(s.after)}`]);
    if (d.eta) rows.push(["Beräknas", `vid stoppet ${d.eta}`]);
    if (d.route?.length) {
      const idx = d.route.findIndex((r) => r.id === s.id);
      const done = d.route.filter((r) => visited.has(r.id)).length;
      if (idx >= 0) rows.push(["Turen", `${done} av ${d.route.length} stopp klara, ditt är nr ${idx + 1}`]);
    }
  } else rows.push(["Närmaste stopp", "inga glasstopp inom 60 km just nu"]);
  if (d.van && d.van.km < 25) rows.push(["Närmaste bil", `${kmText(d.van.km)} från stoppet${d.van.speed > 3 ? ", i rörelse" : ", står still"}`]);
  for (const [k, v] of rows) {
    if (y + LINE_H > bottom - 40) break;
    textN(c, 1, RX + 20, y, k, { bold: true, v: 0 });
    const lines = wrap(v, RW - 186, 2);
    lines.forEach((t, i) => textN(c, 1, RX + 166, y + i * LINE_H, t, { v: 0 }));
    y += LINE_H * lines.length + 8;
  }
  const upd = new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(updatedAt);
  wrap(`Från Hitta glassbilen kl ${upd}. Planerade tider - avvikelser kan förekomma.`, RW - 40, 2).forEach((t, i) => textN(c, 1, RX + 20, bottom - 46 + i * LINE_H, t, { v: 0 }));
  glitter(c, RX + 10, bottom - 76, RW - 20, 20, 25, 9);

  // ---- the status bar ----
  const SY = bottom + 6, SH = H - SY - 4, bw = Math.floor((W - 16 - 5 * 6) / 6);
  const nd = d.stop?.nextDate;
  const boxes = [
    { label: "NÄSTA", word: nd ? `${Number(nd.slice(8, 10))}/${Number(nd.slice(5, 7))}` : "-" },
    { label: "KLOCKAN", word: d.stop ? (d.stop.nextTime ?? hm(nd)).split(/\s*-\s*/)[0] : "-" },
    { label: "AVSTÅND", word: d.stop ? kmText(d.stop.km) : "-" },
    { emblem: true },
    { label: "BILAR UTE", word: String(d.vansOut ?? 0) },
    { label: d.winter ? "HOS OSS" : "I DAG", word: d.winter ? "VINTER" : nd?.slice(0, 10) === today ? "JA" : "NEJ" },
  ];
  boxes.forEach((b, i) => {
    const x = 8 + i * (bw + 6);
    box(c, x, SY, bw, SH);
    if (b.emblem) { bolt(c, x + bw / 2 - 18, SY + 10, 3); star(c, x + bw / 2 + 22, SY + 22, 10); star(c, x + bw / 2 - 30, SY + 50, 6); return; }
    const nn = widthN(3, b.word, true) <= bw - 16 ? 3 : 2;
    textN(c, nn, x + Math.round((bw - widthN(nn, b.word, true)) / 2), SY + 8, b.word, { bold: true, v: 0 });
    textN(c, 1, x + Math.round((bw - textWidth(b.label, true)) / 2), SY + SH - 22, b.label, { bold: true, v: 0 });
  });
  // turn the dark areas light: swap the colours inside
  for (const [x, y, w, h] of dark)
    for (let yy = Math.max(0, y); yy < Math.min(H, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) {
      const i = yy * c.w + xx;
      c.px[i] = c.px[i] ? 0 : 1;
    }
  // a short dark fade at the very top, above the title
  for (let y = 0; y < 8; y++) for (let x = 0; x < W; x++) if ((x + y) % (y + 2) === 0) setPixel(c, x, y, 1);
  return toPng(c);
}

// ---------------------------------------------------------------------------

async function main() {
  const nowMs = process.env.GLASS_NOW ? Date.parse(process.env.GLASS_NOW) : Date.now();
  await loadFont();
  const d = process.env.GLASS_SAMPLE ? JSON.parse(await readFile(process.env.GLASS_SAMPLE, "utf8")) : await gather(nowMs);
  const png = await render(d, nowMs, nowMs);
  const a = answer(d, nowMs);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "glass.png"), png);
  // the winter search result, reused for the rest of the day
  if (newState) await writeFile(path.join(PUBLIC_DIR, "state.json"), JSON.stringify(newState));
  else if (!process.env.GLASS_SAMPLE) {
    try { const res = await fetch(`${BASE_URL}/state.json`, { signal: AbortSignal.timeout(10000) }); if (res.ok) await writeFile(path.join(PUBLIC_DIR, "state.json"), await res.text()); } catch {}
  }
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify({
    plugin: "glassbilen",
    answer: a.big,
    next: d.stop?.nextDate ?? null,
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/glass.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  }));
  console.log(`glassbilen: ${a.big}${d.stop ? ` - stop ${d.stop.id}, ${d.stop.km.toFixed(2)} km` : ""}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
