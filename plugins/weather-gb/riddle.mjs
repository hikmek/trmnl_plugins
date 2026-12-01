// Dagens mattegåta for weather-gb: two Swedish math riddles per day for
// kids 8-12 - "Lätt" (about 8-10 years) and "Klurig" (about 10-12) - mixing
// addition, subtraction, multiplication, division and simple equations.
// The riddles are the same all day (seeded by the date) and change at
// midnight; yesterday's answers are shown at the bottom of the panel.
//
// Notation as in Swedish schools: · for multiplication, / for division.
// Every riddle has a whole-number answer (checked by the generator).

import { loadFont, createCanvas, drawText, fillRect, wrap, textWidth, toPng, LINE_H } from "./pixeltext.mjs";

export const RIDDLE_W = 300;
export const RIDDLE_H = 336;

// --- deterministic randomness per date --------------------------------
function seedFrom(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
function rng(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];

const KIDS = [
  ["Elsa", "hon"], ["Liam", "han"], ["Maja", "hon"], ["Noah", "han"], ["Alva", "hon"], ["Hugo", "han"],
  ["Saga", "hon"], ["Leo", "han"], ["Ella", "hon"], ["Oscar", "han"], ["Wilma", "hon"], ["Elias", "han"],
  ["Nora", "hon"], ["Ali", "han"], ["Selma", "hon"], ["Melvin", "han"],
];
const THINGS = ["kulor", "klistermärken", "pokémonkort", "pärlor", "russin", "kottar", "stenar", "frimärken"];
const SHOP = [["glass", "glassar"], ["bulle", "bullar"], ["serietidning", "serietidningar"], ["penna", "pennor"], ["boll", "bollar"]];
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// --- riddle types: each returns { text, answer } ------------------------
const EASY = [
  // + and -
  (r) => {
    const [n, p] = pick(r, KIDS);
    const t = pick(r, THINGS);
    const a = int(r, 18, 75), b = int(r, 6, 35), c = int(r, 5, a + b - 6);
    return { text: `${n} har ${a} ${t}. ${cap(p)} får ${b} till och ger bort ${c}. Hur många ${t} har ${p} nu?`, answer: `${a + b - c}` };
  },
  // multiplication
  (r) => {
    const [n, p] = pick(r, KIDS);
    const t = pick(r, THINGS);
    const a = int(r, 3, 9), b = int(r, 4, 10);
    return { text: `${n} köper ${a} påsar med ${b} ${t} i varje. Hur många ${t} får ${p}?`, answer: `${a * b}` };
  },
  // division
  (r) => {
    const t = pick(r, THINGS);
    const k = int(r, 3, 8), each = int(r, 3, 9);
    return { text: `${k * each} ${t} ska delas lika mellan ${k} barn. Hur många får varje barn?`, answer: `${each}` };
  },
  // money
  (r) => {
    const [n, p] = pick(r, KIDS);
    const [one, many] = pick(r, SHOP);
    const price = int(r, 4, 15), k = int(r, 2, 4);
    const bill = [20, 50, 100].find((b) => b > price * k);
    return { text: `En ${one} kostar ${price} kr. ${n} köper ${k} ${many} och betalar med ${bill} kr. Hur mycket får ${p} tillbaka?`, answer: `${bill - price * k} kr` };
  },
  // groups
  (r) => {
    const g = int(r, 3, 6), groups = int(r, 3, 8);
    return { text: `I en klass går ${g * groups} elever. De ska arbeta i grupper med ${g} i varje. Hur många grupper blir det?`, answer: `${groups}` };
  },
  // one-step equation
  (r) => {
    const kind = int(r, 0, 2);
    if (kind === 0) {
      const x = int(r, 5, 40), a = int(r, 5, 40);
      return { text: `Lös ekvationen: x + ${a} = ${x + a}. Vad är x?`, answer: `x = ${x}` };
    }
    if (kind === 1) {
      const x = int(r, 12, 60), a = int(r, 3, x - 2);
      return { text: `Lös ekvationen: x - ${a} = ${x - a}. Vad är x?`, answer: `x = ${x}` };
    }
    const x = int(r, 2, 10), a = int(r, 2, 9);
    return { text: `Lös ekvationen: ${a} · x = ${a * x}. Vad är x?`, answer: `x = ${x}` };
  },
  // order of operations (small)
  (r) => {
    const a = int(r, 2, 20), b = int(r, 2, 6), c = int(r, 2, 6);
    return { text: `Räkna ut: ${a} + ${b} · ${c}. Tänk på vilket räknesätt du gör först!`, answer: `${a + b * c}` };
  },
];

const HARD = [
  // think of a number (two steps)
  (r) => {
    const x = int(r, 3, 15), m = int(r, 2, 6), a = int(r, 3, 25);
    return { text: `Jag tänker på ett tal. Om jag multiplicerar det med ${m} och sedan lägger till ${a} får jag ${x * m + a}. Vilket tal tänker jag på?`, answer: `${x}` };
  },
  // two-step equation
  (r) => {
    const x = int(r, 2, 12), a = int(r, 2, 9), b = int(r, 2, 30);
    return int(r, 0, 1)
      ? { text: `Lös ekvationen: ${a}x + ${b} = ${a * x + b}. Vad är x?`, answer: `x = ${x}` }
      : { text: `Lös ekvationen: ${a}x - ${b} = ${a * x - b}. Vad är x?`, answer: `x = ${x}` };
  },
  // pizzas (· and -)
  (r) => {
    const pizzas = int(r, 2, 5), slices = pick(r, [6, 8]), kids = int(r, 3, 8);
    const each = int(r, 1, Math.floor((pizzas * slices) / kids));
    return { text: `${pizzas} pizzor skärs i ${slices} bitar var. ${kids} barn äter ${each} bitar var. Hur många bitar blir kvar?`, answer: `${pizzas * slices - kids * each}` };
  },
  // money, several items
  (r) => {
    const [n, p] = pick(r, KIDS);
    const [one1, many1] = pick(r, SHOP.slice(0, 3));
    const [, many2] = pick(r, SHOP.slice(3));
    const p1 = int(r, 8, 25), k1 = int(r, 2, 5), p2 = int(r, 5, 15), k2 = int(r, 2, 6);
    const cost = p1 * k1 + p2 * k2;
    const bill = [100, 200, 500].find((b) => b > cost);
    return { text: `${n} köper ${k1} ${many1} för ${p1} kr styck och ${k2} ${many2} för ${p2} kr styck. ${cap(p)} betalar med ${bill} kr. Hur mycket får ${p} tillbaka?`, answer: `${bill - cost} kr`, one1 };
  },
  // parentheses and division
  (r) => {
    const c = int(r, 2, 6), q = int(r, 3, 12), a = int(r, 2, c * q - 2);
    const b = c * q - a;
    const d = int(r, 1, 20);
    return { text: `Räkna ut: (${a} + ${b}) / ${c} + ${d}`, answer: `${q + d}` };
  },
  // all four operations in a story
  (r) => {
    const [n, p] = pick(r, KIDS);
    const boxes = int(r, 3, 6), per = int(r, 6, 12), eaten = int(r, 2, 10);
    const rest = boxes * per - eaten;
    const friends = [2, 3, 4, 5, 6].filter((f) => rest % f === 0 && rest / f >= 2);
    if (!friends.length) return null; // retry with other numbers
    const f = pick(r, friends);
    return { text: `${n} har ${boxes} askar med ${per} kakor i varje. ${cap(p)} äter upp ${eaten} kakor och delar resten lika mellan ${f} kompisar. Hur många kakor får varje kompis?`, answer: `${rest / f}` };
  },
  // missing number with a twist
  (r) => {
    const x = int(r, 2, 9), a = int(r, 2, 9), b = int(r, 2, 12);
    return { text: `Vilket tal ska stå i rutan? ${a} · [ ] - ${b} = ${a * x - b}`, answer: `${x}` };
  },
];

function makeRiddle(types, seedKey) {
  const r = rng(seedFrom(seedKey));
  // Rotate through the types so consecutive days differ, then randomise numbers.
  const dayNum = Math.floor(Date.parse(`${seedKey.slice(0, 10)}T12:00:00Z`) / 86400000);
  for (let attempt = 0; attempt < 20; attempt++) {
    const type = types[(dayNum + attempt) % types.length];
    const res = type(r);
    if (res) return res;
  }
  throw new Error("could not make a riddle");
}

// date = "YYYY-MM-DD" (Europe/Stockholm)
export function riddlesFor(date) {
  return { easy: makeRiddle(EASY, `${date}:easy`), hard: makeRiddle(HARD, `${date}:hard`) };
}

export async function renderRiddles(today, yesterday, headerRight) {
  await loadFont();
  const c = createCanvas(RIDDLE_W, RIDDLE_H);

  fillRect(c, 0, 0, RIDDLE_W, 20);
  drawText(c, 4, 2, "DAGENS MATTEGÅTA", { bold: true, v: 0 });
  if (headerRight) drawText(c, RIDDLE_W - 4 - textWidth(headerRight), 2, headerRight, { v: 0 });

  let y = 28;
  for (const [label, rid] of [["Lätt:", today.easy], ["Klurig:", today.hard]]) {
    drawText(c, 0, y, label, { bold: true });
    y += LINE_H + 2;
    for (const line of wrap(rid.text, RIDDLE_W, 6)) {
      drawText(c, 0, y, line);
      y += LINE_H;
    }
    y += 10;
  }

  // Yesterday's answers, anchored to the bottom.
  if (yesterday) {
    const lines = [`Lätt: ${yesterday.easy.answer}`, `Klurig: ${yesterday.hard.answer}`];
    let by = RIDDLE_H - lines.length * LINE_H - LINE_H - 4;
    for (let x = 0; x < RIDDLE_W; x += 2) c.px[(by - 4) * RIDDLE_W + x] = 1; // dotted rule
    drawText(c, 0, by, "Svar på gårdagens gåtor", { bold: true });
    by += LINE_H + 2;
    for (const l of lines) {
      drawText(c, 0, by, l);
      by += LINE_H;
    }
  }
  return toPng(c);
}
