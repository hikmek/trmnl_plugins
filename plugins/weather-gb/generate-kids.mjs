// Turns photos of the kids' drawings into Game Boy pixel art for the side
// panel of the weather plugin.
//
// Run manually (NOT part of the recurring workflow) when drawings change:
//
//   node plugins/weather-gb/generate-kids.mjs
//
// Input:  plugins/weather-gb/kids/source/<file>   (phone photos)
// Output: plugins/weather-gb/kids/kid-<n>.png
//
// Each photo is cropped to just the drawing (CROPS below - the photos
// include desk, laptop, a stick, a thumb...), then:
//
//   "line" - pen/marker drawings: a pixel is ink if it's clearly darker
//            than the paper AROUND it (so shadows, folds, cardboard and
//            faint dotted paper don't count). `channel` picks the colour
//            channel where the ink stands out most (red = best for blue
//            and green markers on light paper).
//   "tone" - coloured pictures: black and white with the Game Boy
//            checkerboard (Bayer) dither for the shading, paper pushed to
//            white.
//
// Everything comes out pure black and white (no greys).
//
// Everything fits inside MAX_W x MAX_H Game Boy pixels, blown up x SCALE.

import sharp from "sharp";
import { mkdir, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KIDS_DIR = path.join(__dirname, "kids");
const SOURCE_DIR = path.join(KIDS_DIR, "source");

const MAX_W = 120; // Game Boy pixels (x3 = 360 px file, shown at 2/3 = 240 px)
const MAX_H = 190;
const SCALE = 3;
const LINE_WORK = 4; // line mode works at 4x the final grid before pooling
const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

// crop: [left, top, width, height] in the photo (as the phone shows it).
// turn: degrees to turn the drawing the right way up (some were drawn
//       sideways on the paper - the writing runs down the edge).
// erase: [left, top, right, bottom] boxes in the photo painted white first
//        (e.g. a name written on the drawing).
// channel: 0/1/2 = red/green/blue, "grey", or "min" (darkest of R,G,B -
//          catches every colour of marker).
const DRAWINGS = [
  {
    file: "IMG_0001.jpeg", crop: [1150, 40, 3800, 4060], turn: 270, mode: "line", channel: 0, k: 0.62, // bus full of faces
    erase: [[4044, 0, 5011, 933], [4600, 889, 5011, 1211], [4400, 889, 4600, 1056]], // the writing in the corner
  },
  {
    file: "IMG_0002.jpeg", crop: [630, 860, 1160, 1990], mode: "tone", channel: "min", white: 0.55, // dinosaur
    erase: [[1470, 560, 2100, 1240]], // the speech bubble coming out of its mouth
  },
  {
    file: "IMG_0003.jpeg", crop: [880, 420, 4250, 3250], turn: 270, mode: "line", channel: 0, k: 0.62, // stick figure
    erase: [[4860, 860, 5320, 1856], [5170, 1850, 5320, 1984], [4630, 1350, 4960, 1648]], // the name + its arrow
  },
  { file: "IMG_0005.jpeg", crop: [450, 1250, 3450, 1900], mode: "line", channel: 0, k: 0.7 }, // fish on cardboard
];

function fitGrid(w, h) {
  const s = Math.min(MAX_W / w, MAX_H / h);
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
}

async function loadChannel(file, crop, width, height, channel, turn = 0, erase = []) {
  // Photo as the phone shows it, erase boxes painted white, crop, turn the
  // drawing the right way up, resize.
  let photo = await sharp(path.join(SOURCE_DIR, file)).rotate().toBuffer();
  if (erase.length) {
    const { width: pw, height: ph } = await sharp(photo).metadata();
    const rects = erase.map(([l, t, r, b]) => `<rect x="${l}" y="${t}" width="${r - l}" height="${b - t}" fill="#fff"/>`);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${ph}">${rects.join("")}</svg>`;
    photo = await sharp(photo).composite([{ input: Buffer.from(svg) }]).toBuffer();
  }
  const cropped = await sharp(photo)
    .extract({ left: crop[0], top: crop[1], width: crop[2], height: crop[3] })
    .toBuffer();
  let img = sharp(cropped)
    .rotate(turn)
    .resize(width, height, { fit: "fill", kernel: sharp.kernel.lanczos3 });
  if (channel === "grey") img = img.greyscale();
  else if (typeof channel === "number") img = img.extractChannel(channel);
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  if (channel !== "min") return data;
  // "min": the darkest of R, G, B - any coloured ink is dark in at least one
  // channel, while white paper is bright in all three.
  const out = Buffer.alloc(width * height);
  for (let i = 0; i < out.length; i++) {
    const j = i * info.channels;
    out[i] = Math.min(data[j], data[j + 1], data[j + 2]);
  }
  return out;
}

async function lineArt(d, gw, gh) {
  const ww = gw * LINE_WORK;
  const wh = gh * LINE_WORK;
  const v = await loadChannel(d.file, d.crop, ww, wh, d.channel, d.turn, d.erase);
  // Local paper brightness: a big blur of the same image.
  const bg = await sharp(Buffer.from(v), { raw: { width: ww, height: wh, channels: 1 } })
    .blur(LINE_WORK * 6)
    .raw()
    .toBuffer();
  const grid = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let ink = 0;
      for (let y = gy * LINE_WORK; y < (gy + 1) * LINE_WORK; y++)
        for (let x = gx * LINE_WORK; x < (gx + 1) * LINE_WORK; x++) {
          const i = y * ww + x;
          if (v[i] < bg[i] * d.k) ink++;
        }
      grid[gy * gw + gx] = ink / (LINE_WORK * LINE_WORK) >= 0.25 ? 0 : 255;
    }
  }
  return grid;
}

async function toneArt(d, gw, gh) {
  const v = await loadChannel(d.file, d.crop, gw, gh, d.channel, d.turn, d.erase);
  // Stretch so the darkest 2% -> black and the brightest part (paper) ->
  // white: everything above the `white` quantile (default 0.9 = top 10%).
  const sorted = [...v].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.floor(sorted.length * (d.white ?? 0.9))];
  const grid = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const t = Math.min(1, Math.max(0, (v[y * gw + x] - lo) / Math.max(1, hi - lo)));
      // 1-bit ordered dither: white where brighter than the Bayer threshold.
      grid[y * gw + x] = t > (BAYER4[y % 4][x % 4] + 0.5) / 16 ? 255 : 0;
    }
  }
  return grid;
}

async function main() {
  await mkdir(KIDS_DIR, { recursive: true });
  for (const f of await readdir(KIDS_DIR)) if (/^kid-\d+\.png$/.test(f)) await unlink(path.join(KIDS_DIR, f));

  let n = 0;
  for (const d of DRAWINGS) {
    n++;
    const sideways = d.turn === 90 || d.turn === 270;
    const [gw, gh] = sideways ? fitGrid(d.crop[3], d.crop[2]) : fitGrid(d.crop[2], d.crop[3]);
    const grid = d.mode === "line" ? await lineArt(d, gw, gh) : await toneArt(d, gw, gh);
    const out = path.join(KIDS_DIR, `kid-${n}.png`);
    await sharp(Buffer.from(grid), { raw: { width: gw, height: gh, channels: 1 } })
      .resize(gw * SCALE, gh * SCALE, { kernel: sharp.kernel.nearest })
      .png({ palette: true, colours: 2, dither: 0, compressionLevel: 9 })
      .toFile(out);
    console.log(`  kids/kid-${n}.png  ${d.file}  ${d.mode}  ${gw}x${gh}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
