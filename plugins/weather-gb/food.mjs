// Food band for weather-gb: two slots, "idag" and "imorgon". Each slot is
// the school's vegetarian lunch on a school day, or the family's hemmamat
// on a weekend day - so:
//
//   Mon-Thu: skolmat idag + skolmat imorgon
//   Fri:     skolmat idag + hemmamat (lördag)
//   Sat:     hemmamat idag + hemmamat (söndag)
//   Sun:     hemmamat idag + skolmat (måndag)
//
// Data comes from the lunch-lerum ("Matn") plugin's data.json (skolmat
// incl. its per-word food icons, and the hemmamat Google Sheet).
//
// Each slot is drawn as ONE ready-made pixel image (heading, food icons,
// dish text) in a bitmap pixel font (GNU Unifont 8x16, font/unifont-8x16.json),
// at 1:1 screen pixels - the template just shows two <img>s.

import sharp from "sharp";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT_PATH = path.join(__dirname, "font", "unifont-8x16.json");
const LUNCH_ICONS_DIR = path.join(__dirname, "..", "lunch-lerum", "icons");

export const SLOT_W = 380; // px on screen (two slots side by side in 800 px)
export const SLOT_H = 54;
const ICON = 32; // food icons: lunch-lerum's 32x32 pixel icons (stored at 4x)
const MAX_ICONS = 2;
const GAP = 6;

const WEEKDAYS = ["Söndag", "Måndag", "Tisdag", "Onsdag", "Torsdag", "Fredag", "Lördag"];

let font;
async function loadFont() {
  font ??= JSON.parse(await readFile(FONT_PATH, "utf8"));
  return font;
}

function textWidth(text) {
  let w = 0;
  for (const ch of text) w += font.glyphs[ch]?.w ?? font.glyphs["?"].w;
  return w;
}

// Draw text into a 0/1 bitmap; bold = draw twice, 1 px apart.
function drawText(bmp, W, x, y, text, bold = false) {
  for (const ch of text) {
    const g = font.glyphs[ch] ?? font.glyphs["?"];
    g.rows.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        if (row[rx] !== "1") continue;
        for (const dx of bold ? [0, 1] : [0]) {
          const px = x + rx + dx;
          const py = y + ry;
          if (px >= 0 && px < W && py >= 0 && py < SLOT_H) bmp[py * W + px] = 1;
        }
      }
    });
    x += g.w + (bold ? 1 : 0);
  }
  return x;
}

// Word-wrap into at most maxLines lines of maxWidth px; "…" if cut short.
function wrap(text, maxWidth, maxLines) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (textWidth(next) <= maxWidth) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = words[i];
    if (lines.length === maxLines) {
      line = "";
      break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  const used = lines.join(" ").split(/\s+/).length;
  if (used < words.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last && textWidth(`${last}…`) > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last.trimEnd()}…`;
  }
  return lines;
}

// lunch-lerum icon URL ".../icons/pasta.png?v=..." -> 32x32 0/1 bitmap.
async function loadIcon(url) {
  const name = String(url).split("/").pop().split("?")[0];
  try {
    const { data, info } = await sharp(path.join(LUNCH_ICONS_DIR, name))
      .flatten({ background: "#ffffff" })
      .greyscale()
      .resize(ICON, ICON, { kernel: sharp.kernel.nearest })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const bmp = new Uint8Array(ICON * ICON);
    for (let i = 0; i < bmp.length; i++) bmp[i] = data[i * info.channels] < 128 ? 1 : 0;
    return bmp;
  } catch {
    return null; // unknown icon - just skip it
  }
}

async function renderSlot({ heading, icons, text, lines: fixedLines }) {
  await loadFont();
  const W = SLOT_W;
  const bmp = new Uint8Array(W * SLOT_H);

  // Heading, bold, with a pixel underline.
  const hx = drawText(bmp, W, 0, 0, heading, true);
  for (let x = 0; x < hx; x++) bmp[17 * W + x] = 1;

  // Icons on the left of the body.
  let x = 0;
  const bodyY = 21;
  for (const icon of icons.slice(0, MAX_ICONS)) {
    if (!icon) continue;
    for (let y = 0; y < ICON; y++) for (let ix = 0; ix < ICON; ix++) if (icon[y * ICON + ix]) bmp[(bodyY + y) * W + x + ix] = 1;
    x += ICON + 4;
  }
  if (x) x += GAP - 4;

  // Text, up to 2 lines, vertically centred on the icons.
  const lines = fixedLines ?? wrap(text, W - x, 2);
  const top = bodyY + (lines.length === 1 ? 8 : 0);
  lines.forEach((line, i) => drawText(bmp, W, x, top + i * 16, line));

  const px = Buffer.alloc(W * SLOT_H);
  for (let i = 0; i < px.length; i++) px[i] = bmp[i] ? 0 : 255;
  return sharp(px, { raw: { width: W, height: SLOT_H, channels: 1 } })
    .png({ palette: true, colours: 2, compressionLevel: 9 })
    .toBuffer();
}

function stockholmDate(ms) {
  // "YYYY-MM-DD" in Europe/Stockholm
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

// Builds the two slots. lunch = lunch-lerum data.json (or null).
// Returns [{ date, kind: "skolmat"|"hemmamat"|"none", heading, png }].
export async function buildFood(lunch, nowMs) {
  const byDate = new Map();
  for (const d of [lunch?.today, ...(lunch?.upcoming ?? []), ...(lunch?.school_days ?? [])]) {
    if (d?.date && d.dish) byDate.set(d.date, d);
  }
  const hemmamat = lunch?.today?.hemmamat ?? null; // { lordag: {lunch, middag}, sondag: {...} } for this ISO week

  const slots = [];
  for (const offset of [0, 1]) {
    const ms = nowMs + offset * 24 * 3600 * 1000;
    const date = stockholmDate(ms);
    const weekday = WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
    const weekend = weekday === "Lördag" || weekday === "Söndag";
    const dayName = offset === 0 ? "Idag" : `Imorgon, ${weekday.toLowerCase()}`;

    if (weekend) {
      const day = weekday === "Lördag" ? hemmamat?.lordag : hemmamat?.sondag;
      const lines = [];
      if (day?.lunch) lines.push(`Lunch: ${day.lunch}`);
      if (day?.middag) lines.push(`Middag: ${day.middag}`);
      const houseIcon = await loadIcon("house.png");
      const fitted = lines.length
        ? lines.slice(0, 2).map((l) => wrap(l, SLOT_W - ICON - GAP, 1)[0])
        : ["Inget inlagt i hemmamat-arket"];
      slots.push({
        date, kind: "hemmamat", heading: `${dayName} - hemmamat`,
        png: await renderSlot({ heading: `${dayName} - hemmamat`, icons: [houseIcon], lines: fitted }),
      });
      continue;
    }

    const school = byDate.get(date);
    if (school) {
      const icons = await Promise.all((school.dish_icon_urls ?? []).slice(0, MAX_ICONS).map(loadIcon));
      const text = school.dish_is_vegetarian ? school.dish : `Ingen vegetarisk - ${school.dish}`;
      slots.push({
        date, kind: "skolmat", heading: `${dayName} - skolmat`,
        png: await renderSlot({ heading: `${dayName} - skolmat`, icons, text }),
      });
    } else {
      slots.push({
        date, kind: "none", heading: `${dayName} - skolmat`,
        png: await renderSlot({ heading: `${dayName} - skolmat`, icons: [], text: "Ingen skolmat publicerad" }),
      });
    }
  }
  return slots;
}
