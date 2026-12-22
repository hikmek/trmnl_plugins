// glassbilen: "Kommer glassbilen?" - is the ice cream van coming today, when
// is it at our nearest stop, and where is it right now - in a cute Japanese
// ice cream pixel style: round stitched panels on polka dots, puffy letters,
// アイス in katakana, our own smiling van with a soft serve on the roof (no
// logo), little ice cream friends that are happy or sad with the answer,
// hearts, sparkles and a kaomoji. A small map with home, the stop and the van.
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
import { fill, polka, cutePanel, puffy, puffyWidth, kana, heart, sparkle, tinyStar, vanGrid, friendGrid, blitGrid } from "./kawaii.mjs";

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

const house = (c, x, y) => { for (let k = 0; k < 8; k++) fill(c, x - k, y + k, 2 * k + 1, 1); fill(c, x - 6, y + 8, 13, 9); fill(c, x - 1, y + 11, 3, 6, 0); };
const miniVan = (c, x, y) => { const g = vanGrid(); blitGrid(c, g, x - 30, y - 26, 1); };
const KAOMOJI = { yes: "\\(^o^)/", now: "(*^o^*)!!", was: "(^_^)v", no: "(._.)", winter: "(T_T)", off: "(>_<)" };

function render(d, nowMs, updatedAt) {
  const c = createCanvas(W, H);
  const today = dayKey(nowMs);
  const a = answer(d, nowMs);
  const sad = !d.stop || d.winter || /NEJ|INSTÄLLT|VINTER/.test(a.big);
  const mood = /JUST NU/.test(a.big) ? "now" : /JA/.test(a.big) ? "yes" : /VAR HÄR/.test(a.big) ? "was" : /INSTÄLLT/.test(a.big) ? "off" : d.winter || !d.stop ? "winter" : "no";
  fill(c, 0, 0, W, H, 0);
  polka(c);

  // ---- title band: puffy letters, アイス, hearts and sparkles ----
  const TB = 84;
  cutePanel(c, 6, 6, W - 12, TB - 6, 22);
  const title = "KOMMER GLASSBILEN?", n = 3;
  const tw = puffyWidth(title, n, false), kw = 3 * 10 * 4 - 8, gap = 26;
  const tx = Math.round((W - tw - kw - gap) / 2);
  puffy(c, tx, 21, title, n, { bold: false, line: 3 });
  // アイス in a little round badge
  const kx = tx + tw + gap;
  cutePanel(c, kx - 12, 16, kw + 24, 50, 16);
  kana(c, kx, 25, "アイス", 4);
  heart(c, 24, 30, 3); heart(c, W - 50, 30, 3);
  for (const [x, y] of [[70, 24], [92, 56], [W - 86, 22], [W - 104, 58]]) sparkle(c, x, y, 5);

  const GY = TB + 8, bottom = 590;
  // ---- left top: the van on a little stage with friends ----
  const LX = 8, LW = 404, VH = 250;
  cutePanel(c, LX, GY, LW, VH);
  const vg = vanGrid({ sad, snow: !d.stop || d.winter });
  blitGrid(c, vg, LX + 52, GY + 10, 5);
  // the road: a dotted line, and the friends cheering
  for (let x = LX + 16; x < LX + LW - 16; x += 6) fill(c, x, GY + VH - 22, 3, 2);
  blitGrid(c, friendGrid("popsicle", { sad }), LX + 18, GY + VH - 70, 2);
  blitGrid(c, friendGrid("cup", { sad }), LX + LW - 50, GY + VH - 56, 2);
  heart(c, LX + LW - 40, GY + 20, 2); sparkle(c, LX + 30, GY + 26, 5); tinyStar(c, LX + LW - 74, GY + 40);
  if (d.stop && !d.winter && mood !== "no") for (const [x, y] of [[LX + 300, GY + 30], [LX + 330, GY + 60]]) { fill(c, x, y, 5, 5); fill(c, x + 4, y - 14, 2, 14); fill(c, x + 4, y - 14, 6, 2); } // a jingle

  // ---- left bottom: VAR ÄR DEN? - a small map ----
  const MY = GY + VH + 8, MH = bottom - MY;
  cutePanel(c, LX, MY, LW, MH);
  textN(c, 1, LX + 20, MY + 14, "VAR ÄR DEN?", { bold: true });
  heart(c, LX + 126, MY + 16, 2);
  const pts = [{ ...HOME, kind: "home" }];
  if (d.stop) pts.push({ lat: d.stop.lat, lon: d.stop.lon, kind: "stop" });
  if (d.van && d.van.km < 25) pts.push({ lat: d.van.lat, lon: d.van.lon, kind: "van" });
  const route = (d.route ?? []).slice(0, 200);
  const all = [...pts, ...route.map((r) => ({ lat: r.lat, lon: r.lon }))];
  const minLat = Math.min(...all.map((p) => p.lat)), maxLat = Math.max(...all.map((p) => p.lat));
  const minLon = Math.min(...all.map((p) => p.lon)), maxLon = Math.max(...all.map((p) => p.lon));
  const kxm = Math.cos((HOME.lat * Math.PI) / 180);
  const spanX = Math.max((maxLon - minLon) * kxm, 0.004), spanY = Math.max(maxLat - minLat, 0.004);
  const iw = LW - 90, ih = MH - 100, sc = Math.min(iw / spanX, ih / spanY);
  const cxm = (minLon + maxLon) / 2, cym = (minLat + maxLat) / 2;
  const P = (p) => [Math.round(LX + LW / 2 + (p.lon - cxm) * kxm * sc), Math.round(MY + 46 + ih / 2 - (p.lat - cym) * sc)];
  const visited = new Set(d.visited ?? []);
  for (const r of route) { const [x, y] = P(r); if (visited.has(r.id)) heart(c, x - 3, y - 3, 1); else fill(c, x - 1, y - 1, 3, 3); }
  if (d.winter && d.stop) {
    const [x1, y1] = P(HOME), [x2, y2] = P({ lat: d.stop.lat, lon: d.stop.lon });
    const nn = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
    for (let k = 0; k <= nn; k++) if (Math.floor(k / 5) % 2 === 0) fill(c, Math.round(x1 + ((x2 - x1) * k) / nn), Math.round(y1 + ((y2 - y1) * k) / nn), 2, 2);
    const lbl = kmText(d.stop.km), mx2 = Math.round((x1 + x2) / 2) + 12, my2 = Math.round((y1 + y2) / 2) - 10;
    fill(c, mx2 - 4, my2 - 3, textWidth(lbl, true) + 8, LINE_H + 6, 0);
    textN(c, 1, mx2, my2, lbl, { bold: true });
  }
  const coneIcon = (x, y) => blitGrid(c, friendGrid("cone", { sad }), x - 15, y - 34, 2);
  for (const p of pts) { const [x, y] = P(p); p.kind === "home" ? house(c, x, y - 12) : p.kind === "stop" ? coneIcon(x, y) : miniVan(c, x, y); }
  if (pts.length === 1) textN(c, 1, LX + 20, MY + MH / 2 + 28, "Ingen glassbil eller hållplats i närheten.");
  const ly = MY + MH - 34;
  house(c, LX + 30, ly - 2); textN(c, 1, LX + 44, ly + 4, "Hemma");
  blitGrid(c, friendGrid("cone"), LX + 116, ly - 4, 1); textN(c, 1, LX + 136, ly + 4, "Stoppet");
  blitGrid(c, vanGrid(), LX + 218, ly - 18, 1); textN(c, 1, LX + 284, ly + 4, d.van && d.van.km < 25 ? "Glassbilen" : "Ingen ute");

  // ---- right: the answer, puffy, with a kaomoji ----
  const RX = LX + LW + 8, RW = W - RX - 8;
  cutePanel(c, RX, GY, RW, bottom - GY);
  let y = GY + 26;
  const bigN = puffyWidth(a.big, 4) <= RW - 100 ? 4 : 3;
  const aw = puffyWidth(a.big, bigN), ax = RX + Math.round((RW - aw) / 2);
  puffy(c, ax, y, a.big, bigN, { line: 4 });
  heart(c, ax - 34, y + 18, 3); heart(c, ax + aw + 14, y + 18, 3);
  y += 16 * bigN + 14;
  const km = KAOMOJI[mood];
  textN(c, 2, RX + Math.round((RW - widthN(2, km, true)) / 2), y, km, { bold: true });
  y += 40;
  for (const t of wrap(a.small, Math.floor((RW - 40) / 2), 3)) { textN(c, 2, RX + 20, y, t); y += 32; }
  y += 4;
  for (let x = RX + 20; x < RX + RW - 20; x += 14) heart(c, x, y, 1);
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
    if (y + LINE_H > bottom - 44) break;
    tinyStar(c, RX + 20, y + 3);
    textN(c, 1, RX + 36, y, k, { bold: true });
    const lines = wrap(v, RW - 192, 2);
    lines.forEach((t, i) => textN(c, 1, RX + 172, y + i * LINE_H, t));
    y += LINE_H * lines.length + 8;
  }
  const upd = new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(updatedAt);
  wrap(`Från Hitta glassbilen kl ${upd}. Planerade tider - avvikelser kan förekomma.`, RW - 120, 2).forEach((t, i) => textN(c, 1, RX + 20, bottom - 48 + i * LINE_H, t));
  blitGrid(c, friendGrid("cone", { sad }), RX + RW - 52, bottom - 62, 2);

  // ---- the bottom row: round little boxes ----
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
    cutePanel(c, x, SY, bw, SH, 14);
    if (b.emblem) { blitGrid(c, friendGrid("popsicle", { sad }), x + Math.round(bw / 2) - 13, SY + 16, 2); heart(c, x + 16, SY + 18, 2); sparkle(c, x + bw - 22, SY + 26, 5); return; }
    const nn = widthN(3, b.word, true) <= bw - 20 ? 3 : 2;
    textN(c, nn, x + Math.round((bw - widthN(nn, b.word, true)) / 2), SY + 12, b.word, { bold: true });
    textN(c, 1, x + Math.round((bw - textWidth(b.label, true)) / 2), SY + SH - 24, b.label, { bold: true });
  });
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
