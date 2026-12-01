// Electricity panel for weather-gb: Nord Pool spot prices for SE3 (Gråbo /
// Lerum - the area Lerum Energi's "rörligt kvartspris" follows), from
// elprisetjustnu.se's free API (96 quarter prices per day, SEK/kWh excl.
// VAT). Tomorrow's prices are published around 13:00.
//
// Shows the price for the current 15 minutes, the spot price for the
// current hour (mean of its four quarters) and a little bar chart of the day
// with the current quarter marked. One image per quarter of the next 24 h,
// so every slot file can point at the right one.

import { loadFont, createCanvas, drawText, fillRect, setPixel, textWidth, toPng, LINE_H } from "./pixeltext.mjs";

export const EL_W = 250;
export const EL_H = 112;
const AREA = "SE3";
const API = (date) => `https://www.elprisetjustnu.se/api/v1/prices/${date.slice(0, 4)}/${date.slice(5, 7)}-${date.slice(8, 10)}_${AREA}.json`;
const HEADER_H = 20;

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

// Draw the panel for the quarter starting at qMs.
export async function renderEl(el, qMs, timeZone) {
  await loadFont();
  const c = createCanvas(EL_W, EL_H);
  const local = (ms) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date(ms))
        .map((p) => [p.type, p.value]),
    );
  const hm = (ms) => {
    const l = local(ms);
    return `${l.hour}:${l.minute}`;
  };
  const dayOf = (ms) => {
    const l = local(ms);
    return `${l.year}-${l.month}-${l.day}`;
  };

  fillRect(c, 0, 0, EL_W, HEADER_H);
  drawText(c, 4, 2, `ELPRIS ${el?.area ?? AREA}`, { bold: true, v: 0 });
  const unit = "exkl moms";
  drawText(c, EL_W - 4 - textWidth(unit), 2, unit, { v: 0 });

  const prices = el?.prices ?? [];
  const cur = prices.find((p) => p.start <= qMs && qMs < p.end);
  if (!cur) {
    drawText(c, 0, HEADER_H + 6, "Inga elpriser just nu");
    return toPng(c);
  }

  // Rows: 15-min price (bold) and the hour's spot price.
  const hourStart = Math.floor(qMs / 3600000) * 3600000; // Stockholm is a whole-hour offset
  const hour = prices.filter((p) => p.start >= hourStart && p.start < hourStart + 3600000);
  const hourMean = hour.reduce((s, p) => s + p.ore, 0) / hour.length;
  const row = (y, left, right, bold) => {
    drawText(c, 0, y, left, { bold });
    drawText(c, EL_W - textWidth(right, bold), y, right, { bold });
  };
  row(HEADER_H + 4, `15 min ${hm(cur.start)}-${hm(cur.end)}`, fmtOre(cur.ore), true);
  row(HEADER_H + 4 + LINE_H + 2, `Spotpris ${hm(hourStart).slice(0, 2)}-${hm(hourStart + 3600000).slice(0, 2)}`, fmtOre(hourMean), false);

  // Bar chart of the quarter's day: 2 px per quarter; past quarters dotted,
  // current and coming solid, a marker over the current one.
  const day = dayOf(qMs);
  const today = prices.filter((p) => dayOf(p.start) === day).sort((a, b) => a.start - b.start);
  const chartTop = HEADER_H + 4 + 2 * LINE_H + 8;
  const chartBottom = EL_H - 2;
  const lo = Math.min(0, ...today.map((p) => p.ore));
  const hi = Math.max(1, ...today.map((p) => p.ore));
  const yOf = (v) => Math.round(chartBottom - ((v - lo) / (hi - lo)) * (chartBottom - chartTop - 5));
  const zeroY = yOf(0);
  for (let i = 0; i < today.length; i++) {
    const p = today[i];
    const x = i * 2;
    const [y0, y1] = [Math.min(yOf(p.ore), zeroY), Math.max(yOf(p.ore), zeroY)];
    const past = p.end <= qMs;
    for (let y = y0; y <= y1; y++) for (let dx = 0; dx < 2; dx++) if (!past || (x + dx + y) % 2 === 0) setPixel(c, x + dx, y);
    if (p.start === cur.start) {
      // small triangle above the bar
      const ty = y0 - 5;
      for (let k = 0; k < 3; k++) for (let dx = -2 + k; dx <= 3 - k; dx++) setPixel(c, x + dx, ty + k);
    }
  }
  // min / max next to the chart
  const max = String(Math.round(Math.max(...today.map((p) => p.ore))));
  const min = String(Math.round(Math.min(...today.map((p) => p.ore))));
  drawText(c, EL_W - textWidth(max), chartTop - 2, max);
  drawText(c, EL_W - textWidth(min), chartBottom - LINE_H + 1, min);
  return toPng(c);
}
