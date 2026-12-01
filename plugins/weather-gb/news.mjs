// SVT Text-TV news for weather-gb: headlines from page 100 (front page),
// topped up with the inrikes (101) and utrikes (104) index pages, drawn as
// one Game Boy-style pixel image: a black teletext header bar, then each
// headline with its Text-TV page number on the right.
//
// Source: texttv.nu's public API (SVT Text-TV pages as data). Each page's
// lines are read the way you'd read them on the TV: text followed by a
// page number ("... 151", "... 106-108") is one headline.

import { fetchWithRetry } from "../../lib/http.mjs";
import { loadFont, createCanvas, drawText, fillRect, wrap, textWidth, toPng, LINE_H } from "./pixeltext.mjs";

const PAGES = [100, 101, 104];
const API = (page) => `https://api.texttv.nu/api/get/${page}?app=trmnl-weather-gb`;
const USER_AGENT = "trmnl-plugins-hikmek/1.0 github.com/hikmek/trmnl_plugins";

export const NEWS_W = 250;
export const NEWS_H = 232;
const HEADER_H = 20;
const ITEM_GAP = 7;
const MAX_LINES = 2;

const decode = (s) =>
  s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const PAGE_REF = /(?:^|[\s.])(\d{3})(?:\s*-\s*(?:\d{3})?)?\s*$/;
const hasWords = (s) => (s.match(/[A-Za-zÅÄÖåäöÉé]/g) ?? []).length >= 3;

// One Text-TV page (HTML) -> [{ text, page }]
export function parseHeadlines(html) {
  const lines = decode(html)
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l, i, a) => l !== a[i - 1]); // double-height rows can repeat
  const items = [];
  let pending = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^\d{3}\s+SVT Text/i.test(line)) continue; // page header row
    if (/Inrikes\s+10\d/i.test(line) || /Innehåll\s+\d{3}/i.test(line)) continue; // footer index row
    const m = line.match(PAGE_REF);
    if (m) {
      const before = line.slice(0, m.index + (m[0].startsWith(m[1]) ? 0 : 1)).replace(/[\s.:]+$/, "").trim();
      const parts = [...pending, before].filter((p) => p && hasWords(p));
      pending = [];
      if (!parts.length) continue;
      // A line starting in lowercase continues the line before it (a
      // headline wrapped over two rows); a capital starts a new sentence.
      const text = parts.reduce((acc, p) => (!acc ? p : /^[a-zåäöé]/.test(p) ? `${acc} ${p}` : `${acc} – ${p}`), "");
      items.push({ text: text.replace(/\s+/g, " "), page: Number(m[1]) });
    } else if (hasWords(line)) {
      pending.push(line);
      if (pending.length > 3) pending.shift();
    }
  }
  return items;
}

// Fetch all PAGES -> { items: [{ text, page }], fetched_at }. Never throws;
// returns null if nothing at all could be read.
export async function fetchNews() {
  const items = [];
  const seen = new Set();
  for (const page of PAGES) {
    try {
      const res = await fetchWithRetry(API(page), { headers: { "User-Agent": USER_AGENT } }, { retries: 2 });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const [p] = await res.json();
      let found = (p?.content ?? []).flatMap((html) => parseHeadlines(html));
      if (!found.length && p?.title) found = [{ text: p.title, page }]; // at least the main headline
      for (const it of found) {
        if (PAGES.includes(it.page) || seen.has(it.page)) continue;
        seen.add(it.page);
        items.push(it);
      }
    } catch (err) {
      console.error(`weather-gb: Text-TV page ${page} failed - skipping: ${err.message}`);
    }
  }
  return items.length ? { items, fetched_at: new Date().toISOString() } : null;
}

// Draw the news panel. headerRight = e.g. "tis 1 dec 20:10".
export async function renderNews(news, headerRight) {
  await loadFont();
  const c = createCanvas(NEWS_W, NEWS_H);

  // Teletext-style header: white bold text on a black bar.
  fillRect(c, 0, 0, NEWS_W, HEADER_H);
  drawText(c, 4, 2, "SVT TEXT 100", { bold: true, v: 0 });
  if (headerRight) drawText(c, NEWS_W - 4 - textWidth(headerRight), 2, headerRight, { v: 0 });

  let y = HEADER_H + 6;
  const numW = textWidth("000", true) + 8;
  for (const it of news?.items ?? []) {
    const lines = wrap(it.text, NEWS_W - numW, MAX_LINES);
    if (y + lines.length * LINE_H > NEWS_H) break;
    lines.forEach((line, i) => drawText(c, 0, y + i * LINE_H, line));
    const num = String(it.page);
    drawText(c, NEWS_W - textWidth(num, true), y, num, { bold: true });
    y += lines.length * LINE_H + ITEM_GAP;
  }
  if (!news?.items?.length) drawText(c, 0, y, "Text-TV kunde inte hämtas just nu");
  return toPng(c);
}
