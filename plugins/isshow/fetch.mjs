// isshow: this year's Christmas card - "Lilla Gråboli on Eyes", the family's
// own ice show on the frozen lake, with a troll and many eyes in the forest
// and a flying cat. The lake is pixelated from the user's own
// photo (scene.mjs, no people in it) and turned into a night scene with pine
// trees, stars, falling snow and spotlights; the family skates on it as five
// small Game Boy figures drawn from their clothes (skaters.mjs). One picture,
// the card's text beside it.
//
// No network needed. Output (GitHub Pages):
//   public/isshow/data.json  <- TRMNL polls this (Polling URL)
//   public/isshow/show.png   <- the picture, ?v=<md5> in data.json

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { loadFont, hasGlyph, createCanvas, drawText, fillRect, setPixel, textWidth, wrap, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";
import { GW, GH, SCENE } from "./scene.mjs";
import { SKATERS, POSES, stamp } from "./skaters.mjs";
import { drawTitle, titleWidth } from "./title.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "isshow");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/isshow";
const TIMEZONE = "Europe/Stockholm";

// Sized for TRMNL X (plugin area about 990x700): the picture as big as the
// height allows (6x6 blocks, 600x630), the text small in a column beside it.
const W = 980, H = 680;
const PX = 6; // screen pixels per Game Boy pixel in the picture
const PIC_Y = Math.floor((H - GH * PX) / 2);
const TX = GW * PX + 28, TW = W - TX;

function textN(c, n, x, y, s, { bold = false, v = 1 } = {}) {
  const w = textWidth(s, bold);
  const t = createCanvas(w, LINE_H);
  drawText(t, 0, 0, s, { bold });
  for (let yy = 0; yy < LINE_H; yy++)
    for (let xx = 0; xx < w; xx++)
      if (t.px[yy * w + xx]) for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) setPixel(c, x + xx * n + dx, y + yy * n + dy, v);
  return w * n;
}
const forFont = (s) =>
  [...s].map((ch) => (hasGlyph(ch) ? ch : ch.normalize("NFD").replace(/[̀-ͯ]/g, ""))).filter((ch) => [...ch].every(hasGlyph)).join("");


const dayKey = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE }).format(new Date(ms));

// git info for the terminal box, styled like the output of "git push": the
// latest commit and the one before (the workflow checks out 2 commits) and
// how many files and lines it changed. Falls back to the Actions env.
function gitInfo() {
  const env = process.env;
  const git = (args) => {
    try { return execSync(`git ${args}`, { cwd: __dirname, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; }
  };
  const head = git("rev-parse --short HEAD") || (env.GITHUB_SHA || "").slice(0, 7);
  const prev = git("rev-parse --short HEAD~1");
  const stat = git("diff --shortstat HEAD~1 HEAD");
  const num = (re) => Number((stat.match(re) || [])[1] || 0);
  return {
    head, prev,
    files: num(/(\d+) files? changed/),
    ins: num(/(\d+) insertions?/),
    del: num(/(\d+) deletions?/),
    subject: git("log -1 --format=%s"),
    branch: env.GITHUB_REF_NAME || "main",
    repo: env.GITHUB_REPOSITORY || "hikmek/trmnl_plugins",
    run: env.GITHUB_RUN_NUMBER || "",
  };
}

function drawScene() {
  const px = new Uint8Array(GW * GH);
  // the photo sits 12 rows lower than it was taken, for more night sky
  const DROP = 12;
  px.fill(1, 0, DROP * GW);
  SCENE.forEach((h, y) => {
    if (y + DROP >= GH) return;
    const bits = BigInt("0x" + h).toString(2).padStart(GW, "0");
    for (let x = 0; x < GW; x++) px[(y + DROP) * GW + x] = bits[x] === "1" ? 1 : 0;
  });
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < GW && y < GH) px[y * GW + x] = v; };
  // fixed pseudo-random numbers, so the scene is the same every day
  let seed = 4711;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  // the troll in the forest, kept subtle: a dark shaggy shape behind the low
  // pines in the middle, only a faint dotted rim of moonlight and two small
  // glowing eyes - drawn before the pines so they stand in front of it
  {
    const cx = 55, cy = 44;
    const inside = (x, y) => {
      const rr = y < 0 ? 10 : 10 + y * 0.6;
      const shag = y < 2 && ((x + 20) * 5 + (y + 20) * 3) % 4 === 0 ? 1 : 0; // shaggy fur
      return y < 0 ? Math.hypot(x, y) <= rr + shag : Math.abs(x) <= rr + shag;
    };
    for (let y = -12; y <= 16; y++)
      for (let x = -22; x <= 22; x++) {
        if (inside(x, y)) set(cx + x, cy + y, 1);
        else if (y < 6 && (x + y) % 3 === 0 && (inside(x - 1, y) || inside(x + 1, y) || inside(x, y + 1))) set(cx + x, cy + y, 0); // faint moonlight
      }
    for (const ex of [-4, 3]) { set(cx + ex, cy - 3, 0); set(cx + ex + 1, cy - 3, 0); } // two small glowing eyes
  }
  // pines along the far shore: tall on the left, low in the middle, as in the photo
  for (let x = -2; x < GW + 2; x += 3 + Math.floor(rnd() * 3)) {
    const tall = x < 35 ? 13 + rnd() * 6 : x < 72 ? 4 + rnd() * 4 : 8 + rnd() * 5;
    const h = Math.round(tall), base = 59;
    for (let k = 0; k <= h; k++) {
      const hw = Math.floor((k + 1) / 2.4) + (k % 3 === 2 ? 1 : 0);
      for (let dx = -hw; dx <= hw; dx++) set(x + dx, base - h + k, 1);
      // snow on the branch tips, so the trees show against the night
      if (k % 2 === 0) { set(x - hw - 1, base - h + k, 0); set(x + hw + 1, base - h + k, 0); }
    }
    set(x, base - h - 1, 0);
  }
  // the title band across the top, in the thorny letters
  for (let y = 0; y <= 23; y++) for (let x = 0; x < GW; x++) set(x, y, 1);
  const lit = (x, y) => set(x, y, 0);
  for (const [line, ty] of [["LILLA GRÅBOLI", 4], ["ON EYES", 14]]) drawTitle(lit, line, Math.round((GW - titleWidth(line)) / 2), ty);
  // a few small curls under the title
  for (const x of [20, 79]) { set(x, 19, 0); set(x + 1, 20, 0); set(x + 2, 20, 0); set(x + 3, 19, 0); }
  // stars, falling snow and a moon in the night sky
  for (const [x, y] of [[33, 27], [74, 26], [44, 33], [85, 40], [27, 39], [66, 31]]) {
    set(x, y, 0); set(x - 1, y, 0); set(x + 1, y, 0); set(x, y - 1, 0); set(x, y + 1, 0);
  }
  for (let k = 0; k < 30; k++) {
    const x = 1 + Math.floor(rnd() * (GW - 2)), y = 25 + Math.floor(rnd() * 32);
    const i = y * GW + x;
    if (px[i] && px[i - 1] && px[i + 1] && px[i - GW] && px[i + GW]) set(x, y, 0);
  }
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) {
    if (x * x + y * y <= 25) set(90 + x, 31 + y, (x - 2) * (x - 2) + (y + 1) * (y + 1) <= 16 ? 1 : 0);
  }
  // the flying cat: white, wings spread, sailing over the forest
  {
    const cat = [
      "..##.......................",
      "..###......................",
      "...####....................",
      "...######..............#.#.",
      "....#######............###.",
      ".....########.........#####",
      "......########........#.#.#",
      "#......#######.......######",
      "##......######.....######..",
      ".##..##############.###....",
      "..####################.....",
      "......###############......",
      ".......##.......##.##......",
      "......##.........#..#......",
    ];
    const ox = 4, oy = 28;
    cat.forEach((row, y) => [...row].forEach((v, x) => { if (v === "#") set(ox + x, oy + y, 0); }));
    // ink details: the eyes, wing feathers, the line between wing and body
    for (const [x, y] of [[24, 5], [26, 5], [25, 7]]) set(ox + x, oy + y, 1);
    for (const [x, y] of [[4, 2], [6, 4], [8, 6], [10, 8], [5, 4], [7, 6], [9, 8]]) set(ox + x, oy + y, 1);
  }
  // everyone in a row on the ice, as in the photo, in a pool of light
  const places = SKATERS.map((_, i) => [i, [12, 31, 50, 69, 88][i], [91, 94, 90, 93, 95][i]]);
  const [tx, ty] = [50, 94];
  const [rx, ry] = [47, 5];
  for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++)
    if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) set(tx + x, ty - 1 + y, 0);
  // the skaters, back row first
  for (const [i, x, y] of places) stamp(px, GW, GH, SKATERS[i], POSES[i], x, y);
  return px;
}

async function render() {
  await loadFont();
  const c = createCanvas(W, H);
  const px = drawScene();
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++)
      if (px[y * GW + x]) fillRect(c, x * PX, PIC_Y + y * PX, PX, PX);

  // the text column, laid out like solsystem: black bar, big title, rows
  let y = PIC_Y;
  const dotted = () => { for (let x = TX; x < W; x += 4) fillRect(c, x, y, 2, 1); };
  fillRect(c, TX, y, TW, 20);
  textN(c, 1, TX + 4, y + 2, forFont("LILLA GRÅBOLI ON EYES"), { bold: true, v: 0 });
  textN(c, 1, W - 4 - textWidth("Nr 13/13"), y + 2, "Nr 13/13", { v: 0 });
  y += 28;
  textN(c, 2, TX, y, forFont("ÅRETS JULKORT"), { bold: true });
  y += 36;
  textN(c, 1, TX, y, "2026 - från isen i Lilla Gråboli");
  y += LINE_H + 8;
  dotted();
  y += 10;
  textN(c, 1, TX, y, "Fakta:", { bold: true });
  y += LINE_H + 6;
  for (const [k, v] of [["Julkort", "2026"], ["Nr", "13/13"], ["Plats", "Lilla Gråboli"], ["Ort", "Lerum, Sweden"], ["P(jul)", "= 100%"]]) {
    textN(c, 1, TX, y, forFont(k), { bold: true });
    textN(c, 1, TX + 96, y, forFont(v));
    y += LINE_H + 4;
  }
  y += 4;
  dotted();
  // filler at the bottom: a little black terminal with the git info
  y += 14;
  const g = gitInfo();
  const bottom = PIC_Y + GH * PX;
  fillRect(c, TX, y, TW, bottom - y);
  const tx = TX + 8, maxW = TW - 16;
  let ty = y + 8;
  const term = (line, bold = false) => {
    for (const l of wrap(forFont(line), maxW, 3)) {
      if (ty + LINE_H > bottom - 6) return;
      textN(c, 1, tx, ty, l, { bold, v: 0 });
      ty += LINE_H;
    }
  };
  const stamp = (iso) =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const prompt = `${g.repo.split("/")[1]}>`;
  term(`${prompt}git push`, true);
  if (g.files) {
    term(`Enumerating objects: ${g.files}, done.`);
    term(`Counting objects: 100% (${g.files}/${g.files}), done.`);
    term(`Writing objects: 100% (${g.files}/${g.files}), done.`);
    term(`${g.files} files changed, ${g.ins}(+), ${g.del}(-)`);
  }
  term(`To github.com/${g.repo}.git`);
  term(g.head ? `   ${g.prev ? g.prev + ".." : ""}${g.head}  ${g.branch} -> ${g.branch}` : `   ${g.branch} -> ${g.branch}`);
  if (g.subject) term(`   "${g.subject}"`);
  ty += 6;
  term(`${prompt}bygg`, true);
  term(g.run ? `GitHub Actions bygge #${g.run}` : "Byggd lokalt");
  term(`Ritad ${stamp(new Date().toISOString())}`);
  ty += 6;
  if (ty + LINE_H <= bottom - 6) {
    const pr = prompt;
    textN(c, 1, tx, ty, forFont(pr), { bold: true, v: 0 });
    // a blinking-style cursor block
    for (let yy = ty + 2; yy < ty + LINE_H - 2; yy++) for (let xx = 0; xx < 8; xx++) setPixel(c, tx + textWidth(pr, true) + 2 + xx, yy, 0);
  }
  return toPng(c);
}

async function main() {
  const nowMs = Date.now();
  const png = await render();
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "show.png"), png);
  const data = {
    plugin: "isshow",
    date: dayKey(nowMs),
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/show.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
  };
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify(data));
  console.log("isshow: julkortet ritat");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
