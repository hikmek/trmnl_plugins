// Tiny 1-bit "canvas" + bitmap pixel font (GNU Unifont 8x16, SIL OFL,
// subset in font/unifont-8x16.json). Used for the food band and the
// daily math riddle panel: everything is drawn at 1:1 screen pixels and saved
// as a black-and-white PNG.

import sharp from "sharp";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT_PATH = path.join(__dirname, "font", "unifont-8x16.json");
export const LINE_H = 16;

let font;
export async function loadFont() {
  font ??= JSON.parse(await readFile(FONT_PATH, "utf8"));
  return font;
}

const glyph = (ch) => font.glyphs[ch] ?? font.glyphs["?"];
// True if the font has this character (call after loadFont()).
export const hasGlyph = (ch) => Boolean(font?.glyphs[ch]);

export function textWidth(text, bold = false) {
  let w = 0;
  for (const ch of text) w += glyph(ch).w + (bold ? 1 : 0);
  return w;
}

export function createCanvas(w, h) {
  return { w, h, px: new Uint8Array(w * h) }; // 1 = black
}

export function setPixel(c, x, y, v = 1) {
  if (x >= 0 && y >= 0 && x < c.w && y < c.h) c.px[y * c.w + x] = v;
}

export function fillRect(c, x, y, w, h, v = 1) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) setPixel(c, xx, yy, v);
}

// Draws text with its top-left at (x, y); returns the x after the text.
// bold = drawn twice 1 px apart; v = 0 draws white (for text on black).
export function drawText(c, x, y, text, { bold = false, v = 1 } = {}) {
  for (const ch of text) {
    const g = glyph(ch);
    g.rows.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        if (row[rx] !== "1") continue;
        setPixel(c, x + rx, y + ry, v);
        if (bold) setPixel(c, x + rx + 1, y + ry, v);
      }
    });
    x += g.w + (bold ? 1 : 0);
  }
  return x;
}

// Word-wrap into at most maxLines lines of maxWidth px; "…" if cut short.
export function wrap(text, maxWidth, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  let used = 0;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (textWidth(next) <= maxWidth) {
      line = next;
      used++;
      continue;
    }
    if (line) lines.push(line);
    if (lines.length === maxLines) {
      line = "";
      break;
    }
    line = word;
    used++;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (used < words.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last && textWidth(`${last}…`) > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last.trimEnd()}…`;
  }
  return lines;
}

// Paste a 0/1 bitmap (w x h) at (x, y).
export function blit(c, bmp, w, h, x, y) {
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (bmp[yy * w + xx]) setPixel(c, x + xx, y + yy, 1);
}

export function toPng(c) {
  const out = Buffer.alloc(c.w * c.h);
  for (let i = 0; i < out.length; i++) out[i] = c.px[i] ? 0 : 255;
  return sharp(out, { raw: { width: c.w, height: c.h, channels: 1 } })
    .png({ palette: true, colours: 2, compressionLevel: 9 })
    .toBuffer();
}
