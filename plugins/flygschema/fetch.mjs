// flygschema: Landvetter's landings for the next day, and which of them will
// probably pass over the house - a spin-off of flyg, same Game Boy + glam look.
//
// The flyg plugin fetches the arrivals from Swedavia's FlightInfo API (secret
// SWEDAVIA_KEY) and keeps them in public/flyg/state.json; this plugin draws
// them. "Över huset?" is a guess from today: how many of the planes that
// landed in the last three hours came close over the house (it depends on the
// wind, which decides from which side they land). Earlier landings today show
// whether they actually did. Must run after flyg in the workflow.
//
// Output (GitHub Pages):
//   public/flygschema/data.json   <- TRMNL polls this (Polling URL)
//   public/flygschema/flygschema.png

import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { loadFont, createCanvas, drawText, setPixel, textWidth, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..", "..");
const PUBLIC_DIR = path.join(ROOT, "public", "flygschema");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/flygschema";
const FLYG_URL = "https://hikmek.github.io/trmnl_plugins/flyg";
const TIMEZONE = "Europe/Stockholm";
const W = 980;
const H = 680;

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

const hm = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(ms);
const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(ms);
const normCs = (cs) => String(cs ?? "").replace(/\s+/g, "").toUpperCase();
const arrTime = (a) => a.act ?? a.est ?? a.sch;
const STATUS = { SCH: "enl. plan", DEL: "försenad", LAN: "landat", CAN: "inställt", EXP: "väntas", AIR: "i luften", DEP: "har lyft", FIR: "på väg", DIV: "omdirigerad", ONB: "på väg" };
const city = (s) => String(s).replace(/\s*\(.*\)$/, "").replace(/ (Arlanda|Landvetter|Kastrup|Schiphol|Gardermoen|Vantaa|Heathrow|Gatwick|Stansted|Charles de Gaulle|Orly|Brussels)$/i, "");

function render(st, nowMs) {
  const c = createCanvas(W, H);
  fill(c, 0, 0, W, H, 0);
  const arr = st?.arr?.list ?? [];
  const log = st?.day?.log ?? {}, byCs = new Map(Object.values(log).map((e) => [normCs(e.f), e]));
  const today = dayKey(nowMs);

  // ---- title band ----
  frame(c, 6, 6, W - 12, 70);
  const title = "LANDNINGAR LANDVETTER";
  const tw = widthN(3, title, true), tx = Math.round((W - tw) / 2);
  textN(c, 3, tx, 18, title, { bold: true });
  bolt(c, tx - 50, 14, 4); bolt(c, tx + tw + 22, 14, 4);
  let seed = 5;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < 30; k++) { const x = Math.round(16 + rnd() * (W - 32)), y = Math.round(14 + rnd() * 54); if (x > tx - 64 && x < tx + tw + 64) continue; k % 5 === 0 ? sparkle(c, x, y) : fill(c, x, y, 2, 2); }

  // ---- the guess: do they land over us now? ----
  const landed3 = arr.filter((a) => { const t = arrTime(a); return t <= nowMs && t > nowMs - 3 * 3600e3 && a.status !== "CAN"; });
  const seen3 = landed3.filter((a) => a.cs && byCs.has(a.cs)), over3 = seen3.filter((a) => byCs.get(a.cs).c);
  const likely = seen3.length >= 2 ? over3.length / seen3.length >= 0.5 : null;
  const landedToday = arr.filter((a) => arrTime(a) <= nowMs && dayKey(arrTime(a)) === today && a.status !== "CAN");
  const overToday = landedToday.filter((a) => a.cs && byCs.get(a.cs)?.c);
  const TOP = 84;
  frame(c, 6, TOP, W - 12, 84);
  const verdict = likely === null ? "VET INTE ÄN" : likely ? "JA, ÖVER HUSET" : "NEJ, ANDRA HÅLLET";
  textN(c, 1, 22, TOP + 14, "KOMMER LANDNINGARNA ÖVER OSS NU?", { bold: true });
  textN(c, 2, 22, TOP + 36, verdict, { bold: true });
  star(c, 22 + widthN(2, verdict, true) + 22, TOP + 50, 10);
  const info = [
    likely === null ? "För få landningar senaste 3 h för att gissa." : `Senaste 3 h: ${over3.length} av ${seen3.length} landande plan kom nära över huset.`,
    `I dag: ${landedToday.length} har landat, ${overToday.length} av dem kom nära över huset.`,
    "Vilket håll de landar från beror på vinden.",
  ];
  info.forEach((t, i) => textN(c, 1, 470, TOP + 14 + i * (LINE_H + 4), t));

  // ---- the list: a few landed (did they come over?), then the coming day ----
  const LY = TOP + 92;
  frame(c, 6, LY, W - 12, H - LY - 6);
  const past = arr.filter((a) => arrTime(a) <= nowMs && a.status !== "CAN").slice(-4);
  const coming = arr.filter((a) => arrTime(a) > nowMs && arrTime(a) < nowMs + 24 * 3600e3);
  const rows = [...past.map((a) => ({ a, past: true })), ...coming.map((a) => ({ a, past: false }))];
  const COLW = Math.floor((W - 12 - 32) / 2), RH = LINE_H + 2;
  const perCol = Math.floor((H - LY - 6 - 66) / RH);
  const head = (x, y) => {
    textN(c, 1, x, y, "Tid", { bold: true }); textN(c, 1, x + 62, y, "Flyg", { bold: true }); textN(c, 1, x + 138, y, "Från", { bold: true });
    textN(c, 1, x + 296, y, "Status", { bold: true }); textN(c, 1, x + 380, y, "Över oss", { bold: true });
  };
  if (!arr.length) {
    textN(c, 2, 24, LY + 30, "Ingen tidtabell ännu.", { bold: true });
    textN(c, 1, 24, LY + 70, st?.arrErr ? `Swedavia svarade: ${st.arrErr.slice(25, 100)}` : "Väntar på första hämtningen från Swedavia (nyckeln SWEDAVIA_KEY).");
  } else {
    for (let col = 0; col < 2; col++) head(22 + col * (COLW + 8), LY + 12);
    for (let col = 0; col < 2; col++) dotted(c, 22 + col * (COLW + 8), 22 + col * (COLW + 8) + COLW - 16, LY + 12 + LINE_H + 1);
    rows.slice(0, perCol * 2).forEach(({ a, past: was }, i) => {
      const col = Math.floor(i / perCol), x = 22 + col * (COLW + 8), y = LY + 12 + LINE_H + 6 + (i % perCol) * RH;
      const t = arrTime(a), late = a.est && a.est - a.sch > 5 * 60000;
      textN(c, 1, x, y, hm(t), { bold: !was });
      if (late && !was) fill(c, x, y + LINE_H - 2, textWidth(hm(t), true), 1);
      textN(c, 1, x + 62, y, String(a.id).replace(/\s+/g, "").slice(0, 8), { bold: !was });
      textN(c, 1, x + 138, y, city(a.from).slice(0, 18));
      textN(c, 1, x + 296, y, (STATUS[a.status] ?? (a.statusSv || "-")).slice(0, 10));
      let mark = "";
      if (was) mark = a.cs && byCs.has(a.cs) ? (byCs.get(a.cs).c ? "JA, sågs" : "nej") : "-";
      else mark = likely === null ? "?" : likely ? "trol. ja" : "trol. nej";
      textN(c, 1, x + 380, y, mark, { bold: was && mark.startsWith("JA") });
      if (was) for (let xx = x; xx < x + COLW - 20; xx += 3) setPixel(c, xx, y + LINE_H - 1, 1);
      if (i === past.length - 1 && past.length) dotted(c, x, x + COLW - 16, y + RH - 1);
    });
    const more = rows.length - perCol * 2;
    if (more > 0) textN(c, 1, W - 26 - textWidth(`+${more} till`), H - 6 - 22, `+${more} till`);
  }
  textN(c, 1, 22, H - 6 - 22, `Tidtabell: Swedavia, hämtad ${st?.arr?.at ? hm(st.arr.at) : "-"}. Understruken tid = försenad.`);
  return toPng(c);
}

async function main() {
  const nowMs = process.env.FLYGS_NOW ? Date.parse(process.env.FLYGS_NOW) : Date.now();
  await loadFont();
  let st = null;
  try { st = JSON.parse(await readFile(process.env.FLYGS_STATE ?? path.join(ROOT, "public", "flyg", "state.json"), "utf8")); }
  catch { const res = await fetch(`${FLYG_URL}/state.json`, { signal: AbortSignal.timeout(15000) }); if (res.ok) st = await res.json(); }
  const png = await render(st, nowMs);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "flygschema.png"), png);
  const next = (st?.arr?.list ?? []).find((a) => arrTime(a) > nowMs && a.status !== "CAN");
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify({
    plugin: "flygschema",
    next: next ? `Nästa: ${hm(arrTime(next))} ${String(next.id).replace(/\s+/g, "")} från ${city(next.from)}` : "",
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/flygschema.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  }));
  console.log(`flygschema: ${(st?.arr?.list ?? []).length} arrivals`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
