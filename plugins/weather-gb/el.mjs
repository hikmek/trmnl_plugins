// Weather + electricity rows for weather-gb, drawn as one image so the two
// curves share exactly the same time axis (00-24, one step per 15 minutes):
//
//   [ temperature (line) + wind (dotted) for today ] [ weather box ]
//   [ spot price per 15 minutes for today (bars)    ] [ price box   ]
//
// Prices: Nord Pool day-ahead for SE3 (Gråbo / Lerum - the area Lerum
// Energi's "rörligt kvartspris" follows), from elprisetjustnu.se's free API
// (96 quarter prices per day, SEK/kWh excl. VAT; tomorrow's come ~13:00).
// Weather: hourly temperature and wind for Gråbo from Open-Meteo (fetched in
// fetch.mjs, past hours kept between runs).
//
// The current quarter is marked in both curves; past quarters are dotted in
// the price bars. One image per quarter of the next 24 h, so every slot file
// can point at the right one.

import { loadFont, createCanvas, drawText, fillRect, setPixel, textWidth, toPng, LINE_H } from "./pixeltext.mjs";

export const EL_W = 776;
const TEMP_H = 82;
const ROW_GAP = 8;
const PRICE_H = 120;
export const EL_H = TEMP_H + ROW_GAP + PRICE_H;
const BOX_W = 250;
const CHART_W = EL_W - BOX_W - 14;
const AREA = "SE3";
const API = (date) => `https://www.elprisetjustnu.se/api/v1/prices/${date.slice(0, 4)}/${date.slice(5, 7)}-${date.slice(8, 10)}_${AREA}.json`;
const HEADER_H = 20;
const Q = 900000;

// dates = ["YYYY-MM-DD", ...] (local). Returns { area, fetched_at, prices: [{ start, end, ore }] } or null.
export async function fetchEl(dates) {
  const prices = [];
  for (const date of dates) {
    try {
      const res = await fetch(API(date), { signal: AbortSignal.timeout(15000) });
      if (!res.ok) {
        console.log(`  elpris ${date}: ${res.status} (not published yet?)`);
        continue;
      }
      for (const p of await res.json()) {
        prices.push({ start: Date.parse(p.time_start), end: Date.parse(p.time_end), ore: p.SEK_per_kWh * 100 });
      }
    } catch (err) {
      console.log(`  elpris ${date} failed: ${err.message}`);
    }
  }
  return prices.length ? { area: AREA, fetched_at: new Date().toISOString(), prices } : null;
}

const fmtOre = (ore) => `${Math.round(ore)} öre`;
const fmtDeg = (t) => `${Math.round(t)}°`;

function localParts(ms, timeZone) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  );
}

// A "nice" grid step giving about 3-4 lines.
function gridStep(range, steps = [5, 10, 20, 25, 50, 100, 200, 250, 500]) {
  for (const s of steps) if (range / s <= 4) return s;
  return steps[steps.length - 1] * 2;
}

function line(c, x0, y0, x1, y1, { dotted = false, thick = false } = {}) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, n = 0;
  for (;;) {
    if (!dotted || n % 2 === 0) {
      setPixel(c, x0, y0);
      if (thick) setPixel(c, x0, y0 + 1);
    }
    n++;
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

// wx = { hours: [{ t, temp, wind }] } (t = ms, hourly). Draw for the quarter starting at qMs.
export async function renderEl(el, wx, qMs, timeZone) {
  await loadFont();
  const c = createCanvas(EL_W, EL_H);
  const L = (ms) => localParts(ms, timeZone);
  const hm = (ms) => `${L(ms).hour}:${L(ms).minute}`;
  const dayOf = (ms) => {
    const l = L(ms);
    return `${l.year}-${l.month}-${l.day}`;
  };
  const day = dayOf(qMs);
  const lq = L(qMs);
  const dayStart = qMs - (Number(lq.hour) * 60 + Number(lq.minute)) * 60000; // local midnight
  const nQ = 96;

  // Shared time axis.
  const AXIS_W = textWidth("000") + 4;
  const plotX = AXIS_W + 2;
  const pitch = Math.floor((CHART_W - plotX) / nQ); // 5 px per quarter
  const barW = pitch - 1;
  const plotW = pitch * nQ;
  const xOf = (ms) => plotX + Math.round(((ms - dayStart) / Q) * pitch);
  const curX = xOf(Math.floor(qMs / Q) * Q) + Math.floor(barW / 2);

  const box = (y0, title, right) => {
    const bx = EL_W - BOX_W;
    fillRect(c, bx, y0, BOX_W, HEADER_H);
    drawText(c, bx + 4, y0 + 2, title, { bold: true, v: 0 });
    drawText(c, EL_W - 4 - textWidth(right), y0 + 2, right, { v: 0 });
    return (i, left, val, bold = false) => {
      const y = y0 + HEADER_H + 3 + i * LINE_H;
      drawText(c, bx, y, left, { bold });
      drawText(c, EL_W - textWidth(val, bold), y, val, { bold });
    };
  };

  // ================= weather (top) =================
  const hours = (wx?.hours ?? []).filter((h) => h.t >= dayStart - 3600000 && h.t <= dayStart + 25 * 3600000).sort((a, b) => a.t - b.t);
  const todayH = hours.filter((h) => dayOf(h.t) === day);
  const wrow = box(0, "VÄDER GRÅBO", "idag");
  const nowH = hours.reduce((best, h) => (Math.abs(h.t - qMs) < Math.abs((best?.t ?? Infinity) - qMs) ? h : best), null);
  if (!todayH.length || !nowH) {
    wrow(0, "Inga väderdata just nu", "");
  } else {
    const lo = todayH.reduce((a, b) => (b.temp < a.temp ? b : a));
    const hi = todayH.reduce((a, b) => (b.temp > a.temp ? b : a));
    wrow(0, "— Temp nu", fmtDeg(nowH.temp), true);
    wrow(1, `Lägst ${hm(lo.t)} / högst ${hm(hi.t)}`.replace(/:00/g, ""), `${fmtDeg(lo.temp)}/${fmtDeg(hi.temp)}`);
    const maxWind = Math.max(...todayH.map((h) => h.wind));
    wrow(2, "··· Vind nu / max idag", `${Math.round(nowH.wind)}/${Math.round(maxWind)} m/s`);

    // temperature scale
    const tTop = 6, tBottom = TEMP_H - 4;
    const temps = todayH.map((h) => h.temp);
    const tStep = gridStep(Math.max(...temps) - Math.min(...temps), [1, 2, 5, 10]);
    let tlo = Math.floor(Math.min(...temps) / tStep) * tStep;
    let thi = Math.ceil(Math.max(...temps) / tStep) * tStep;
    if (thi === tlo) thi = tlo + tStep;
    const yT = (v) => Math.round(tBottom - ((v - tlo) / (thi - tlo)) * (tBottom - tTop));
    for (let v = tlo; v <= thi; v += tStep) {
      const y = yT(v);
      for (let x = plotX; x < plotX + plotW; x += v === 0 ? 1 : 3) setPixel(c, x, y);
      const label = String(v);
      drawText(c, AXIS_W - textWidth(label), Math.max(0, Math.min(y - 8, tBottom - LINE_H)), label);
    }
    for (let y = tTop; y <= tBottom; y++) setPixel(c, plotX - 1, y);
    // every-3-hours guides, aligned with the price chart's labels
    for (let h = 3; h < 24; h += 3) for (let y = tTop; y <= tBottom; y += 4) setPixel(c, xOf(dayStart + h * 3600000), y);
    // wind: dotted line, own scale 0..max (at least 10 m/s)
    const wMax = Math.max(10, Math.ceil(Math.max(...hours.map((h) => h.wind)) / 5) * 5);
    const yW = (w) => Math.round(tBottom - (w / wMax) * (tBottom - tTop));
    const cl = (x) => Math.max(plotX, Math.min(plotX + plotW - 1, x));
    for (let i = 1; i < hours.length; i++) {
      const [a, b] = [hours[i - 1], hours[i]];
      line(c, cl(xOf(a.t)), yW(a.wind), cl(xOf(b.t)), yW(b.wind), { dotted: true });
    }
    for (let i = 1; i < hours.length; i++) {
      const [a, b] = [hours[i - 1], hours[i]];
      line(c, cl(xOf(a.t)), yT(a.temp), cl(xOf(b.t)), yT(b.temp), { thick: true });
    }
    // current time: dotted vertical line
    for (let y = tTop; y <= tBottom; y += 2) setPixel(c, curX, y);
    // wind scale note at the top right of the plot
    const note = `°C · vind 0-${wMax} m/s`;
    fillRect(c, plotX + plotW - textWidth(note) - 2, 0, textWidth(note) + 2, LINE_H, 0);
    drawText(c, plotX + plotW - textWidth(note), 0, note);
  }

  // ================= price (bottom) =================
  const P0 = TEMP_H + ROW_GAP;
  const prices = el?.prices ?? [];
  const cur = prices.find((p) => p.start <= qMs && qMs < p.end);
  const today = prices.filter((p) => dayOf(p.start) === day).sort((a, b) => a.start - b.start);
  const prow = box(P0, `ELPRIS ${el?.area ?? AREA}`, "exkl moms");
  if (!cur) {
    prow(0, "Inga elpriser just nu", "");
  } else {
    const hourStart = Math.floor(qMs / 3600000) * 3600000; // Stockholm is a whole-hour offset
    const hour = prices.filter((p) => p.start >= hourStart && p.start < hourStart + 3600000);
    prow(0, `15 min ${hm(cur.start)}-${hm(cur.end)}`, fmtOre(cur.ore), true);
    prow(1, `Spotpris ${L(hourStart).hour}-${L(hourStart + 3600000).hour}`, fmtOre(hour.reduce((s, p) => s + p.ore, 0) / hour.length));
    if (today.length) {
      const lo = today.reduce((a, b) => (b.ore < a.ore ? b : a));
      const hi = today.reduce((a, b) => (b.ore > a.ore ? b : a));
      prow(2, "Snitt idag", fmtOre(today.reduce((s, p) => s + p.ore, 0) / today.length));
      prow(3, `Lägst ${hm(lo.start)}`, fmtOre(lo.ore));
      prow(4, `Högst ${hm(hi.start)}`, fmtOre(hi.ore));
    }
    const tomorrow = prices.filter((p) => dayOf(p.start) > day);
    prow(5, "Imorgon snitt", tomorrow.length ? fmtOre(tomorrow.reduce((s, p) => s + p.ore, 0) / tomorrow.length) : "kommer kl 13");
  }

  if (!today.length) {
    drawText(c, plotX, P0 + 40, "Inga elpriser för idag");
    return toPng(c);
  }
  const plotTop = P0 + 8;
  const plotBottom = EL_H - LINE_H - 6; // room for the hour labels
  const vals = today.map((p) => p.ore);
  const step = gridStep(Math.max(...vals) - Math.min(0, ...vals));
  const lo = Math.min(0, Math.floor(Math.min(...vals) / step) * step);
  const hi = Math.max(step, Math.ceil(Math.max(...vals) / step) * step);
  const yOf = (v) => Math.round(plotBottom - ((v - lo) / (hi - lo)) * (plotBottom - plotTop));

  for (let v = lo; v <= hi; v += step) {
    const y = yOf(v);
    for (let x = plotX; x < plotX + plotW; x += v === 0 ? 1 : 3) setPixel(c, x, y);
    const label = String(v);
    drawText(c, AXIS_W - textWidth(label), Math.max(P0, Math.min(y - 8, plotBottom - LINE_H)), label);
  }
  for (let y = plotTop; y <= plotBottom; y++) setPixel(c, plotX - 1, y);
  for (let x = plotX - 1; x < plotX + plotW; x++) setPixel(c, x, plotBottom);

  const zeroY = yOf(0);
  for (const p of today) {
    const x = xOf(p.start);
    const [y0, y1] = [Math.min(yOf(p.ore), zeroY), Math.max(yOf(p.ore), zeroY)];
    const past = p.end <= qMs;
    for (let y = y0; y <= y1; y++)
      for (let dx = 0; dx < barW; dx++) if (!past || (x + dx + y) % 2 === 0 || y === y0) setPixel(c, x + dx, y);
    if (cur && p.start === cur.start) {
      for (let y = plotTop; y < y0 - 6; y += 2) setPixel(c, x + Math.floor(barW / 2), y);
      for (let k = 0; k < 4; k++) for (let dx = -3 + k; dx <= barW + 2 - k; dx++) setPixel(c, x + dx, y0 - 6 + k);
    }
  }

  // hour ticks (every hour) and labels (every 3 hours)
  for (let h = 0; h < 24; h++) {
    const x = xOf(dayStart + h * 3600000);
    const long = h % 3 === 0;
    for (let y = plotBottom + 1; y <= plotBottom + (long ? 4 : 2); y++) setPixel(c, x, y);
    if (long) {
      const label = String(h).padStart(2, "0");
      const lx = Math.max(plotX - 1, Math.min(x - textWidth(label) / 2, plotX + plotW - textWidth(label)));
      drawText(c, Math.round(lx), plotBottom + 5, label);
    }
  }
  return toPng(c);
}
