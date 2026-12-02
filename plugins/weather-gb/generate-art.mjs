// Cuts your hand-drawn weather pictures AND their handwritten names out of
// the scanned sheets and turns them into Game Boy pixel art.
//
// Run manually (NOT part of the recurring workflow), only when the sheets
// or the settings below change:
//
//   node plugins/weather-gb/generate-art.mjs
//
// Input:  plugins/weather-gb/art/source/sheet1.png ... sheet5.png
// Output: plugins/weather-gb/art/icons/<status>.png   (the picture)
//         plugins/weather-gb/art/labels/<status>.png  (the handwritten name)
//         plugins/weather-gb/art/statuses.json        (status -> name, sizes)
//         plugins/weather-gb/art/glyphs/              (clock/temperature digits)
//         plugins/weather-gb/art/headings/nu.png, kommande.png
//
// The headings "nu" and "kommande" are put together from YOUR handwritten
// letters on the label sheets (see HEADINGS) - you never wrote those words,
// but every letter is there.
//
// The glyphs are the handwritten clock digits from the pictures plugin
// (plugins/pictures/digits, made by generate-digits.mjs) plus a minus sign
// and a degree sign drawn here in the same pixel style and height.
//
// All pictures share one pixel size and all labels share another (see ICON
// and LABEL below), blown up x SCALE into crisp Game Boy blocks - the same
// look as the birds and the clock digits in the pictures plugin.

import sharp from "sharp";
import { mkdir, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ART_DIR = path.join(__dirname, "art");
const SOURCE_DIR = path.join(ART_DIR, "source");

const SCALE = 3; // Game Boy pixel -> 3x3 screen pixels (same as the birds)
const INK = 128; // sheet pixel darker than this = pen
// Sheet pixels per Game Boy pixel, pen coverage needed, and 1-pixel thinning
// - separately for pictures and handwriting (letters need finer pixels to
// stay readable, and thinning eats small letters and snowflakes).
const ICON = { cell: 5, coverage: 0.3, thin: false };
const LABEL = { cell: 4, coverage: 0.25, thin: false };
const HEADING = { cell: 3, coverage: 0.3, thin: false }; // "nu" / "kommande": bigger than the labels
// Week screen: the same pictures pixelated coarser (fewer, bigger Game Boy
// pixels) so they fit its rows at 2x2 blocks. `node generate-art.mjs --week`
// makes only these (art/icons-week/).
const WEEK_ICON = { cell: 8, coverage: 0.3, thin: false };
const PAD = 1; // white Game Boy pixels around each cut-out

// Where everything is on the sheets: [x0, x1, y0, y1] in sheet pixels.
//   erase: boxes blanked before cutting (stray marks from a neighbour)
//   paste: borrow a piece from another spot ({ sheet, box, at: [left, bottom] })
const STATUSES = [
  // sheet 1
  { slug: "klart", text: "Klart", sheet: 1, pic: [0, 451, 52, 304], label: [0, 451, 355, 420] },
  { slug: "mest-klart", text: "Mest klart", sheet: 1, pic: [451, 968, 56, 260], label: [451, 968, 318, 375] },
  { slug: "halvklart", text: "Halvklart", sheet: 1, pic: [0, 451, 557, 766], label: [0, 451, 785, 860] },
  { slug: "mycket-moln-sol", text: "Mycket moln", sheet: 1, pic: [451, 968, 513, 751], label: [451, 968, 765, 866] },
  { slug: "mycket-moln", text: "Mycket moln", sheet: 1, pic: [0, 451, 925, 1120], label: [0, 451, 1140, 1210] },
  { slug: "dimma", text: "Dimma", sheet: 1, pic: [451, 968, 890, 1071], label: [451, 968, 1105, 1160] },
  // sheet 2
  { slug: "latt-regnskur", text: "Lätt regnskur", sheet: 2, pic: [0, 498, 32, 331], label: [0, 498, 334, 422] },
  { slug: "regnskur", text: "Regnskur", sheet: 2, pic: [498, 930, 25, 273], label: [498, 930, 300, 395] },
  { slug: "kraftig-regnskur", text: "Kraftig regnskur", sheet: 2, pic: [0, 498, 431, 644], label: [0, 498, 669, 756] },
  { slug: "askskur", text: "Åskskur", sheet: 2, pic: [498, 930, 423, 709], label: [498, 930, 713, 788] },
  {
    slug: "latt-by-regn-sno", text: "Lätt by av regn och snö", sheet: 2,
    pic: [0, 498, 821, 1119], label: [0, 498, 1120, 1244],
    // line 2 starts with a crossed-out word: blank it and borrow "av"
    // from "By av regn och snö" next to it
    erase: [[55, 150, 1188, 1236]],
    paste: [{ sheet: 2, box: [675, 728, 1165, 1215], at: [92, 1236] }],
  },
  { slug: "by-regn-sno", text: "By av regn och snö", sheet: 2, pic: [498, 930, 861, 1109], label: [498, 930, 1148, 1275] },
  // sheet 3
  { slug: "kraftig-by-sno-regn", text: "Kraftig by av snö och regn", sheet: 3, pic: [0, 496, 17, 298], label: [0, 496, 328, 476] },
  {
    slug: "latt-snoby", text: "Lätt snöby", sheet: 3,
    pic: [496, 800, 19, 310], label: [496, 962, 299, 373],
    labelErase: [[710, 742, 255, 311]], // the snowflake hangs into the label rows
  },
  { slug: "snoby", text: "Snöby", sheet: 3, pic: [0, 496, 492, 750], label: [0, 496, 761, 833] },
  { slug: "kraftig-snoby", text: "Kraftig snöby", sheet: 3, pic: [496, 962, 460, 729], label: [496, 962, 735, 820] },
  { slug: "latt-regn", text: "Lätt regn", sheet: 3, pic: [0, 496, 919, 1127], label: [0, 496, 1151, 1228] },
  { slug: "regn", text: "Regn", sheet: 3, pic: [496, 962, 898, 1152], label: [496, 962, 1183, 1269] },
  // sheet 4
  { slug: "kraftigt-regn", text: "Kraftigt regn", sheet: 4, pic: [0, 653, 7, 254], label: [0, 653, 277, 369] },
  { slug: "regn-med-aska", text: "Regn med åska", sheet: 4, pic: [653, 1140, 32, 366], label: [653, 1140, 373, 536] },
  { slug: "latt-snoblandat-regn", text: "Lätt snöblandat regn", sheet: 4, pic: [0, 653, 520, 782], label: [0, 653, 799, 974] },
  { slug: "snoblandat-regn", text: "Snöblandat regn", sheet: 4, pic: [653, 1140, 593, 856], label: [653, 1140, 861, 1032] },
  { slug: "kraftigt-snoblandat-regn", text: "Kraftigt snöblandat regn", sheet: 4, pic: [0, 653, 993, 1267], label: [0, 653, 1284, 1445] },
  { slug: "latt-snofall", text: "Lätt snöfall", sheet: 4, pic: [653, 1140, 1064, 1278], label: [653, 1140, 1283, 1366] },
  // sheet 5
  { slug: "snofall", text: "Snöfall", sheet: 5, pic: [0, 422, 21, 259], label: [0, 422, 277, 343] },
  { slug: "ymnigt-snofall", text: "Ymnigt snöfall", sheet: 5, pic: [422, 974, 22, 283], label: [422, 974, 289, 384] },
];

// Headings built letter by letter: [sheet, [x0, x1, y0, y1]] per piece,
// pasted left to right with their bottoms on one baseline.
const HEADINGS = {
  nu: [
    [2, [715, 743, 328, 354]], // n  (from "Regnskur")
    [2, [804, 832, 310, 336]], // u  (from "Regnskur")
  ],
  kommande: [
    [2, [770, 797, 311, 346]], // k  (from "Regnskur")
    [3, [192, 219, 424, 472]], // o  (from "och" in "Kraftig by av snö och regn")
    [1, [294, 336, 1153, 1179]], // m  (from "Mycket moln")
    [1, [294, 336, 1153, 1179]], // m
    [4, [831, 931, 866, 922]], // and (from "Snöblandat")
    [1, [576, 597, 345, 372]], // e  (from "Mest klart")
  ],
};
const LETTER_GAP = 6; // sheet pixels between pasted pieces

// Compose a heading into an in-memory "sheet" so cutOut() can pixelate it
// exactly like the labels.
async function composeHeading(name, pieces) {
  const parts = [];
  for (const [sheetNo, [x0, x1, y0, y1]] of pieces) {
    const sh = await loadSheet(sheetNo);
    let minX = x1, maxX = x0, minY = y1, maxY = y0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      if (!sh.ink[y * sh.w + x]) continue;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    parts.push({ sh, minX, maxX, minY, maxY });
  }
  const tallest = Math.max(...parts.map((p) => p.maxY - p.minY + 1));
  const w = parts.reduce((s, p) => s + (p.maxX - p.minX + 1) + LETTER_GAP, LETTER_GAP);
  const h = tallest + LETTER_GAP * 2;
  const ink = new Uint8Array(w * h);
  let left = LETTER_GAP;
  for (const p of parts) {
    const pw = p.maxX - p.minX + 1;
    const top = h - LETTER_GAP - (p.maxY - p.minY + 1); // bottoms on the baseline
    for (let y = p.minY; y <= p.maxY; y++) for (let x = p.minX; x <= p.maxX; x++) {
      if (p.sh.ink[y * p.sh.w + x]) ink[(top + y - p.minY) * w + left + x - p.minX] = 1;
    }
    left += pw + LETTER_GAP;
  }
  sheets[`heading-${name}`] = { ink, w, h };
  return { w, h };
}

// Zhang-Suen thinning on a 0/1 grid -> 1-pixel strokes (same as the digits).
function thin(grid, w, h) {
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : grid[y * w + x]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const pass of [0, 1]) {
      const remove = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!at(x, y)) continue;
          const p = [at(x, y - 1), at(x + 1, y - 1), at(x + 1, y), at(x + 1, y + 1),
            at(x, y + 1), at(x - 1, y + 1), at(x - 1, y), at(x - 1, y - 1)];
          const b = p.reduce((s, v) => s + v, 0);
          if (b < 2 || b > 6) continue;
          let a = 0;
          for (let i = 0; i < 8; i++) if (!p[i] && p[(i + 1) % 8]) a++;
          if (a !== 1) continue;
          const [p2, , p4, , p6, , p8] = p;
          if (pass === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8) continue;
          remove.push(y * w + x);
        }
      }
      for (const i of remove) grid[i] = 0;
      if (remove.length) changed = true;
    }
  }
}

const sheets = {};
async function loadSheet(n) {
  if (!sheets[n]) {
    const { data, info } = await sharp(path.join(SOURCE_DIR, `sheet${n}.png`))
      .flatten({ background: "#ffffff" })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const ink = new Uint8Array(info.width * info.height);
    for (let i = 0; i < ink.length; i++) ink[i] = data[i] < INK ? 1 : 0;
    sheets[n] = { ink, w: info.width, h: info.height };
  }
  return sheets[n];
}

// Cut [x0,x1,y0,y1] from a sheet (with erase/paste fixes), trim to the pen
// strokes, pixelate, thin, and save. Returns the size in Game Boy pixels.
async function cutOut(sheetNo, [x0, x1, y0, y1], erase, paste, outFile, { cell: CELL, coverage: COVERAGE, thin: doThin }) {
  const sheet = await loadSheet(sheetNo);
  const w = x1 - x0;
  const h = y1 - y0;
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ink[y * w + x] = sheet.ink[(y + y0) * sheet.w + x + x0];

  for (const [ex0, ex1, ey0, ey1] of erase) {
    for (let y = Math.max(ey0, y0); y < Math.min(ey1, y1); y++)
      for (let x = Math.max(ex0, x0); x < Math.min(ex1, x1); x++) ink[(y - y0) * w + x - x0] = 0;
  }
  for (const p of paste) {
    const src = await loadSheet(p.sheet);
    const [px0, px1, py0, py1] = p.box;
    const [left, bottom] = p.at;
    for (let y = py0; y < py1; y++) {
      for (let x = px0; x < px1; x++) {
        if (!src.ink[y * src.w + x]) continue;
        const tx = left + (x - px0) - x0;
        const ty = bottom - (py1 - y) - y0;
        if (tx >= 0 && ty >= 0 && tx < w && ty < h) ink[ty * w + tx] = 1;
      }
    }
  }

  // Trim to the strokes.
  let minX = w, maxX = -1, minY = h, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!ink[y * w + x]) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (maxX < 0) throw new Error(`nothing drawn in ${outFile}`);

  // Pixelate on a CELL grid.
  const gw = Math.ceil((maxX - minX + 1) / CELL) + PAD * 2;
  const gh = Math.ceil((maxY - minY + 1) / CELL) + PAD * 2;
  const grid = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh - PAD * 2; gy++) {
    for (let gx = 0; gx < gw - PAD * 2; gx++) {
      let n = 0;
      let total = 0;
      // (floored, so CELL may be fractional)
      for (let y = Math.floor(minY + gy * CELL); y < Math.min(Math.floor(minY + (gy + 1) * CELL), maxY + 1); y++)
        for (let x = Math.floor(minX + gx * CELL); x < Math.min(Math.floor(minX + (gx + 1) * CELL), maxX + 1); x++) {
          n += ink[y * w + x];
          total++;
        }
      if (total && n / total >= COVERAGE) grid[(gy + PAD) * gw + gx + PAD] = 1;
    }
  }
  if (doThin) thin(grid, gw, gh);

  const px = Buffer.alloc(gw * gh);
  for (let i = 0; i < px.length; i++) px[i] = grid[i] ? 0 : 255;
  await sharp(px, { raw: { width: gw, height: gh, channels: 1 } })
    .resize(gw * SCALE, gh * SCALE, { kernel: sharp.kernel.nearest })
    .png({ palette: true, colours: 2, dither: 0, compressionLevel: 9 })
    .toFile(outFile);
  return { width: gw * SCALE, height: gh * SCALE };
}

// --- Glyphs: copy the handwritten digits, draw "-" and "°" to match ------
const DIGITS_SRC = path.join(__dirname, "..", "pictures", "digits");
const GLYPH_H = 24; // Game Boy pixels, same as the digits (20 + 2+2 padding)

async function drawGlyph(name, w, cells) {
  const px = Buffer.alloc(w * GLYPH_H, 255);
  for (const [x, y] of cells) px[y * w + x] = 0;
  await sharp(px, { raw: { width: w, height: GLYPH_H, channels: 1 } })
    .resize(w * SCALE, GLYPH_H * SCALE, { kernel: sharp.kernel.nearest })
    .png({ palette: true, colours: 2, dither: 0, compressionLevel: 9 })
    .toFile(path.join(ART_DIR, "glyphs", `${name}.png`));
}

async function makeGlyphs() {
  await mkdir(path.join(ART_DIR, "glyphs"), { recursive: true });
  for (const n of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "colon"]) {
    await copyFile(path.join(DIGITS_SRC, `${n}.png`), path.join(ART_DIR, "glyphs", `${n}.png`));
  }
  // Minus: a slightly wobbly pen stroke at mid height.
  await drawGlyph("minus", 10, [[1, 13], [2, 13], [3, 12], [4, 12], [5, 12], [6, 12], [7, 12], [8, 11]]);
  // Degree: a small hand-drawn ring up top.
  await drawGlyph("degree", 8, [
    [2, 2], [3, 2], [4, 2], [1, 3], [5, 3], [1, 4], [5, 4], [1, 5], [5, 5], [2, 6], [3, 6], [4, 6],
  ]);
  console.log("  glyphs: 0-9, colon, minus, degree");
}

async function main() {
  if (process.argv.includes("--week")) {
    await mkdir(path.join(ART_DIR, "icons-week"), { recursive: true });
    for (const s of STATUSES) {
      const icon = await cutOut(s.sheet, s.pic, s.erase ?? [], [], path.join(ART_DIR, "icons-week", `${s.slug}.png`), WEEK_ICON);
      console.log(`  ${s.slug.padEnd(26)} week icon ${icon.width}x${icon.height}`);
    }
    return;
  }
  await makeGlyphs();
  await mkdir(path.join(ART_DIR, "icons"), { recursive: true });
  await mkdir(path.join(ART_DIR, "labels"), { recursive: true });
  const index = {};
  for (const s of STATUSES) {
    const icon = await cutOut(s.sheet, s.pic, s.erase ?? [], [], path.join(ART_DIR, "icons", `${s.slug}.png`), ICON);
    const label = await cutOut(
      s.sheet, s.label, [...(s.erase ?? []), ...(s.labelErase ?? [])], s.paste ?? [],
      path.join(ART_DIR, "labels", `${s.slug}.png`), LABEL,
    );
    index[s.slug] = { text: s.text, icon, label };
    console.log(`  ${s.slug.padEnd(26)} icon ${icon.width}x${icon.height}  label ${label.width}x${label.height}`);
  }
  await mkdir(path.join(ART_DIR, "headings"), { recursive: true });
  for (const [name, pieces] of Object.entries(HEADINGS)) {
    const { w, h } = await composeHeading(name, pieces);
    const size = await cutOut(`heading-${name}`, [0, w, 0, h], [], [], path.join(ART_DIR, "headings", `${name}.png`), HEADING);
    console.log(`  heading ${name}: ${size.width}x${size.height}`);
  }
  await writeFile(path.join(ART_DIR, "statuses.json"), JSON.stringify(index, null, 2));
  console.log(`Wrote ${STATUSES.length} icons + labels and art/statuses.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
