// news-gb: Swedish news headlines in Game Boy pixel style for TRMNL.
//
// Collects the latest headlines from the RSS/Atom feeds of Sveriges Radio
// (Ekot), SVT, GP, SvD, Dagens industri, Västerbottens-Kuriren, Dala-
// Demokraten, DN and Aftonbladet, mixes them (the newest from each source
// in turn, so every source gets a turn before any repeats) and draws them
// as one 1-bit picture with the pixel font from weather-gb: a black source
// tag + the time on the left, the headline in chunky 2x2-block text.
// Only headlines (titles) are shown - no article text.
//
// Output (GitHub Pages):
//   public/news-gb/data.json   <- TRMNL polls this (Polling URL)
//   public/news-gb/news.png    <- the picture, ?v=<md5> in data.json
//
// A feed that fails keeps its headlines from the last run (up to 6 h old).

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { fetchWithRetry } from "../../lib/http.mjs";
import { loadFont, hasGlyph, createCanvas, drawText, fillRect, setPixel, textWidth, toPng, LINE_H } from "../weather-gb/pixeltext.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "..", "public", "news-gb");
const BASE_URL = "https://hikmek.github.io/trmnl_plugins/news-gb";
const TIMEZONE = "Europe/Stockholm";
const USER_AGENT = "trmnl-plugins-hikmek/1.0 (+https://github.com/hikmek/trmnl_plugins)";
const KEEP_OLD_MS = 6 * 3600000;
const PER_SOURCE = 6;

// In display priority order (the round-robin starts here).
const SOURCES = [
  { key: "sr", tag: "SR", name: "Sveriges Radio Ekot", url: "https://api.sr.se/api/rss/program/83" },
  { key: "svt", tag: "SVT", name: "SVT Nyheter", url: "https://www.svt.se/nyheter/rss.xml" },
  { key: "gp", tag: "GP", name: "Göteborgs-Posten", url: "https://www.gp.se/rss" },
  { key: "svd", tag: "SvD", name: "Svenska Dagbladet", url: "https://www.svd.se/feed/articles.rss" },
  { key: "di", tag: "DI", name: "Dagens industri", url: "https://www.di.se/rss" },
  { key: "vk", tag: "VK", name: "Västerbottens-Kuriren", url: "https://www.vk.se/feed?VK-Ignore-Redirect=true" },
  { key: "dd", tag: "DD", name: "Dala-Demokraten", url: "https://www.dalademokraten.se/feeds/feed.xml" },
  { key: "dn", tag: "DN", name: "Dagens Nyheter", url: "https://www.dn.se/rss/" },
  { key: "ab", tag: "AB", name: "Aftonbladet", url: "https://rss.aftonbladet.se/rss2/small/pages/sections/senastenytt/" },
];

// ---------------------------------------------------------------------------
// Feed parsing (RSS 2.0 <item> or Atom <entry>) without dependencies.

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}
const tag = (block, name) => block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"))?.[1];

export function parseFeed(xml) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  return blocks
    .map((b) => {
      const title = decode(tag(b, "title") ?? "");
      const when = tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? tag(b, "dc:date");
      const t = when ? Date.parse(decode(when)) : NaN;
      return { title, t: Number.isFinite(t) ? t : null };
    })
    .filter((x) => x.title.length > 3);
}

// Characters the pixel font lacks: typographic ones mapped, accents dropped
// (é, ü and åäö are in the font), anything else left out.
const MAP = { "„": "”", "«": "”", "»": "”", "′": "’", "´": "’", "`": "’", "‐": "-", "‑": "-", "‒": "–", "•": "·", " ": " ", " ": " " };
function forFont(s) {
  let out = "";
  for (const ch of s) {
    if (hasGlyph(ch)) out += ch;
    else if (MAP[ch]) out += MAP[ch];
    else {
      const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (base && [...base].every(hasGlyph)) out += base;
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

async function fetchSource(src) {
  const res = await fetchWithRetry(src.url, { headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" } }, { retries: 2, timeoutMs: 15000 });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  const items = parseFeed(await res.text());
  if (!items.length) throw new Error("no items");
  return items
    .sort((a, b) => (b.t ?? 0) - (a.t ?? 0))
    .slice(0, PER_SOURCE)
    .map((x) => ({ source: src.key, title: forFont(x.title), t: x.t }));
}

async function getLiveData() {
  try {
    const res = await fetch(`${BASE_URL}/data.json`, { signal: AbortSignal.timeout(10000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Drawing - sized for TRMNL X (1040x780 screen; plugin area about 990x700).

const W = 980;
const H = 680;
const HEADER_H = 38;
const TAG_W = 84; // source tag column
const TEXT_X = TAG_W + 12;
const TEXT_W = W - TEXT_X;
const ITEM_GAP = 12;

function drawTextN(c, n, x, y, text, { bold = false, v = 1 } = {}) {
  const w = textWidth(text, bold);
  const tmp = createCanvas(w, LINE_H);
  drawText(tmp, 0, 0, text, { bold });
  for (let yy = 0; yy < LINE_H; yy++)
    for (let xx = 0; xx < w; xx++)
      if (tmp.px[yy * w + xx]) for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) setPixel(c, x + xx * n + dx, y + yy * n + dy, v);
  return w * n;
}

// Word-wrap for 2x text (maxWidth in screen px).
function wrap2(text, maxWidth, maxLines) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (textWidth(next) * 2 <= maxWidth) {
      line = next;
      continue;
    }
    if (lines.length === maxLines - 1) {
      let cut = line;
      while (cut && textWidth(`${cut}…`) * 2 > maxWidth) cut = cut.slice(0, -1);
      lines.push(`${cut.trimEnd()}…`);
      return lines;
    }
    if (line) lines.push(line);
    line = words[i];
  }
  if (line) lines.push(line);
  return lines;
}

const hm = (t) => new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(new Date(t));

async function render(items, nowMs) {
  await loadFont();
  const c = createCanvas(W, H);
  fillRect(c, 0, 0, W, HEADER_H);
  drawTextN(c, 2, 6, 3, "NYHETER", { bold: true, v: 0 });
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, weekday: "long", day: "numeric", month: "long" }).format(new Date(nowMs));
  const right = `${today} kl ${hm(nowMs)}`;
  drawTextN(c, 2, W - 6 - textWidth(right) * 2, 3, right, { v: 0 });

  const tags = Object.fromEntries(SOURCES.map((s) => [s.key, s.tag]));
  let y = HEADER_H + 10;
  let shown = 0;
  for (const it of items) {
    const lines = wrap2(it.title, TEXT_W, 2);
    const h = Math.max(lines.length * 32, 32 + 4 + LINE_H);
    if (y + h > H) break;
    // source tag: white bold 2x text on black, then the time under it
    const t = tags[it.source] ?? "?";
    fillRect(c, 0, y, TAG_W, 34);
    drawTextN(c, 2, Math.floor((TAG_W - textWidth(t, true) * 2) / 2), y + 1, t, { bold: true, v: 0 });
    if (it.t) drawText(c, Math.floor((TAG_W - textWidth(hm(it.t))) / 2), y + 36, hm(it.t));
    lines.forEach((l, i) => drawTextN(c, 2, TEXT_X, y + i * 32, l));
    y += h + ITEM_GAP;
    shown++;
    // dotted 2x2 separator
    if (y - ITEM_GAP / 2 < H - 4) for (let x = 0; x < W; x += 4) for (let d = 0; d < 4; d++) setPixel(c, x + (d & 1), y - ITEM_GAP / 2 - 1 + (d >> 1));
  }
  if (!shown) drawTextN(c, 2, 8, HEADER_H + 40, "Inga nyheter kunde hämtas just nu");
  return { png: await toPng(c), shown };
}

// Newest from each source in turn: round 1 = each source's newest, etc.
function mix(bySource) {
  const out = [];
  for (let round = 0; round < PER_SOURCE; round++)
    for (const s of SOURCES) {
      const it = bySource[s.key]?.[round];
      if (it) out.push(it);
    }
  return out;
}

async function main() {
  const nowMs = Date.now();
  await loadFont();
  const live = await getLiveData();
  const results = await Promise.allSettled(SOURCES.map(fetchSource));
  const bySource = {};
  const status = [];
  results.forEach((r, k) => {
    const s = SOURCES[k];
    if (r.status === "fulfilled") {
      bySource[s.key] = r.value;
      status.push({ key: s.key, name: s.name, ok: true, count: r.value.length });
    } else {
      const old = (live?.items ?? []).filter((x) => x.source === s.key);
      const fresh = live?.generated_at && nowMs - Date.parse(live.generated_at) < KEEP_OLD_MS;
      if (fresh && old.length) bySource[s.key] = old;
      status.push({ key: s.key, name: s.name, ok: false, kept: fresh ? old.length : 0, error: String(r.reason?.message ?? r.reason) });
      console.error(`news-gb: ${s.name} failed - ${fresh && old.length ? `keeping ${old.length} from the last run` : "leaving it out"}: ${r.reason?.message ?? r.reason}`);
    }
  });
  const items = mix(bySource);
  const { png, shown } = await render(items, nowMs);
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, "news.png"), png);
  const data = {
    plugin: "news-gb",
    generated_at: new Date(nowMs).toISOString(),
    image_url: `${BASE_URL}/news.png?v=${createHash("md5").update(png).digest("hex").slice(0, 8)}`,
    shown,
    source_count: status.filter((s) => s.ok).length,
    sources: status,
    items: Object.values(bySource).flat(),
  };
  await writeFile(path.join(PUBLIC_DIR, "data.json"), JSON.stringify(data, null, 2));
  console.log(`news-gb: ${data.source_count}/${SOURCES.length} feeds answered, ${items.length} headlines, ${shown} shown`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
