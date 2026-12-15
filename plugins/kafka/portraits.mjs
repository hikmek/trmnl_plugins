// kafka: 12 Game Boy style portraits of characters from Franz Kafka's
// stories (all public domain - Kafka died 1924). Own drawings from how the
// texts describe them; nothing copied from films or illustrations, and no
// portrait of Kafka himself.
//
// Each draw(c) paints on a coarse 1-bit grid of GW x GH Game Boy pixels
// (fetch.mjs blows every one up to 3x3 screen pixels).

export const GW = 200;
export const GH = 210;

// --- helpers --------------------------------------------------------------
const set = (c, x, y, v = 1) => {
  x = Math.round(x);
  y = Math.round(y);
  if (x >= 0 && y >= 0 && x < GW && y < GH) c.px[y * GW + x] = v;
};
const rect = (c, x, y, w, h, v = 1) => {
  for (let yy = Math.round(y); yy < Math.round(y + h); yy++) for (let xx = Math.round(x); xx < Math.round(x + w); xx++) set(c, xx, yy, v);
};
const frameR = (c, x, y, w, h, t = 1) => {
  rect(c, x, y, w, t); rect(c, x, y + h - t, w, t); rect(c, x, y, t, h); rect(c, x + w - t, y, t, h);
};
const ell = (c, cx, cy, rx, ry, v = 1) => {
  for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) set(c, cx + x, cy + y, v);
};
const ring = (c, cx, cy, rx, ry, t = 2) => {
  ell(c, cx, cy, rx, ry, 1);
  ell(c, cx, cy, rx - t, ry - t, 0);
};
const line = (c, x0, y0, x1, y1, t = 1, v = 1) => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let k = 0; k <= n; k++) rect(c, x0 + ((x1 - x0) * k) / n - (t - 1) / 2, y0 + ((y1 - y0) * k) / n - (t - 1) / 2, t, t, v);
};
const poly = (c, pts, v = 1) => {
  const ys = pts.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
    const xs = [];
    for (let k = 0; k < pts.length; k++) {
      const [a, b] = [pts[k], pts[(k + 1) % pts.length]];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) set(c, x, y, v);
  }
};
const dither = (c, x, y, w, h, every = 2, v = 1) => {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if ((xx + yy) % every === 0) set(c, xx, yy, v);
};
const hatch = (c, x, y, w, h, step = 3) => {
  for (let yy = y; yy < y + h; yy += step) rect(c, x, yy, w, 1);
};

// A bust: shoulders in a coat, neck, head with simple features.
// o: { cx, top (head top), headW, headH, coat: "suit"|"fur"|"uniform"|"plain"|"dress",
//      hair: "short"|"long"|"bald"|"bun", hat: null|"bowler"|"cap"|"fur", beard: null|"thin"|"full",
//      nose: "small"|"pointed", thin: bool, eyes: "open"|"sad"|"closed" }
function bust(c, o) {
  const cx = o.cx ?? 100, top = o.top ?? 34, hw = o.headW ?? 30, hh = o.headH ?? 38;
  const neckY = top + hh * 2 - 6;
  // shoulders / coat
  const sh = o.thin ? 58 : 70;
  poly(c, [[cx - sh, GH], [cx - sh + 6, neckY + 30], [cx - 18, neckY + 6], [cx + 18, neckY + 6], [cx + sh - 6, neckY + 30], [cx + sh, GH]]);
  if (o.coat === "suit" || o.coat === "uniform") {
    poly(c, [[cx - 14, neckY + 8], [cx, neckY + 40], [cx + 14, neckY + 8]], 0); // shirt
    line(c, cx - 14, neckY + 8, cx, neckY + 40, 2);
    line(c, cx + 14, neckY + 8, cx, neckY + 40, 2);
    if (o.coat === "suit") poly(c, [[cx - 3, neckY + 12], [cx + 3, neckY + 12], [cx + 4, neckY + 36], [cx, neckY + 42], [cx - 4, neckY + 36]]); // tie
    // lapels as white lines
    line(c, cx - 16, neckY + 10, cx - 30, neckY + 60, 2, 0);
    line(c, cx + 16, neckY + 10, cx + 30, neckY + 60, 2, 0);
  }
  if (o.coat === "uniform") {
    rect(c, cx - sh + 8, neckY + 26, 34, 8, 0); rect(c, cx + sh - 42, neckY + 26, 34, 8, 0); // epaulettes
    hatch(c, cx - sh + 10, neckY + 27, 30, 6, 2); hatch(c, cx + sh - 40, neckY + 27, 30, 6, 2);
    for (let k = 0; k < 4; k++) { ring(c, cx - 22, neckY + 54 + k * 14, 3, 3, 1); ring(c, cx + 22, neckY + 54 + k * 14, 3, 3, 1); }
  }
  if (o.coat === "fur") {
    for (let k = 0; k < 60; k++) {
      const a = Math.PI + (k / 60) * Math.PI;
      ell(c, cx + Math.cos(a) * 40, neckY + 22 - Math.sin(a) * 10, 9, 7);
    }
    dither(c, cx - sh + 6, neckY + 40, sh * 2 - 12, GH - neckY - 40, 3, 0);
  }
  if (o.coat === "dress") {
    poly(c, [[cx - 20, neckY + 6], [cx, neckY + 26], [cx + 20, neckY + 6]], 0);
    ring(c, cx, neckY + 16, 22, 12, 2);
    rect(c, cx - 40, neckY + 6, 80, 3, 0);
  }
  // neck
  rect(c, cx - 9, neckY - 8, 18, 18);
  rect(c, cx - 7, neckY - 8, 14, 16, 0);
  // head
  ell(c, cx, top + hh, hw, hh);
  ell(c, cx, top + hh, hw - 2, hh - 2, 0);
  if (o.thin) { line(c, cx - hw + 6, top + hh + 10, cx - hw + 12, top + hh + 26, 1); line(c, cx + hw - 6, top + hh + 10, cx + hw - 12, top + hh + 26, 1); }
  // ears
  ring(c, cx - hw - 2, top + hh + 2, 5, 8, 2); ring(c, cx + hw + 2, top + hh + 2, 5, 8, 2);
  ell(c, cx, top + hh, hw - 2, hh - 2, 0);
  // hair
  if (o.hair === "short" || o.hair === "long" || o.hair === "bun") {
    poly(c, [[cx - hw, top + hh - 2], [cx - hw + 2, top + 10], [cx - 10, top - 2], [cx + 12, top - 2], [cx + hw - 2, top + 10], [cx + hw, top + hh - 2], [cx + hw - 6, top + 16], [cx - 4, top + 12], [cx - hw + 6, top + 18]]);
    if (o.hair === "long") { rect(c, cx - hw - 4, top + 16, 8, hh + 34); rect(c, cx + hw - 4, top + 16, 8, hh + 34); }
    if (o.hair === "bun") ell(c, cx, top - 6, 12, 9);
  }
  // hats
  if (o.hat === "bowler") { ell(c, cx, top + 6, hw - 2, 20); rect(c, cx - hw - 10, top + 18, hw * 2 + 20, 5); rect(c, cx - hw + 2, top + 12, hw * 2 - 4, 3, 0); }
  if (o.hat === "cap") { rect(c, cx - hw, top - 4, hw * 2, 18); rect(c, cx - hw - 2, top + 12, hw * 2 + 22, 5); rect(c, cx - 6, top, 12, 6, 0); }
  if (o.hat === "fur") { ell(c, cx, top + 4, hw + 6, 18); dither(c, cx - hw - 4, top - 10, hw * 2 + 8, 26, 3, 0); }
  // eyes, brows
  const ey = top + hh - 2;
  for (const s of [-1, 1]) {
    const ex = cx + s * 11;
    if (o.eyes === "closed") rect(c, ex - 5, ey, 10, 2);
    else {
      ell(c, ex, ey, 5, 3); ell(c, ex, ey, 4, 2, 0); ell(c, ex, ey, 2, 2);
      if (o.eyes === "sad") line(c, ex - 6, ey - 5 - (s > 0 ? 0 : 3), ex + 6, ey - 5 - (s > 0 ? 3 : 0), 2);
      else rect(c, ex - 6, ey - 7, 12, 2);
    }
    if (o.thin) rect(c, ex - 5, ey + 5, 10, 1); // hollow under the eyes
  }
  // nose
  if (o.nose === "pointed") poly(c, [[cx - 2, ey + 2], [cx + 2, ey + 2], [cx + 10, ey + 22], [cx, ey + 22]]);
  else { line(c, cx, ey + 4, cx + 3, ey + 16, 2); rect(c, cx - 3, ey + 16, 8, 2); }
  // mouth
  rect(c, cx - 8, ey + 26, 16, 2);
  if (o.eyes === "sad") { set(c, cx - 9, ey + 28); set(c, cx + 9, ey + 28); }
  // beards
  if (o.beard === "thin") {
    // long thin black beard, with a white edge so it shows against a dark coat
    poly(c, [[cx - 10, ey + 28], [cx + 10, ey + 28], [cx + 5, ey + 96], [cx - 5, ey + 96]], 0);
    poly(c, [[cx - 6, ey + 30], [cx + 6, ey + 30], [cx + 2, ey + 92], [cx - 2, ey + 92]]);
  }
  if (o.beard === "full") { poly(c, [[cx - hw + 2, ey + 10], [cx + hw - 2, ey + 10], [cx + 10, ey + 48], [cx - 10, ey + 48]]); rect(c, cx - 8, ey + 24, 16, 4, 0); }
  // moustache for uniform
  if (o.moustache) { poly(c, [[cx - 14, ey + 22], [cx, ey + 19], [cx + 14, ey + 22], [cx + 12, ey + 25], [cx, ey + 23], [cx - 12, ey + 25]]); }
}

// --- the 12 portraits -----------------------------------------------------
export const PORTRAITS = [
  { who: "Gregor Samsa", work: "Förvandlingen", orig: "Die Verwandlung", year: "1915",
    fact: "Handelsresanden som en morgon vaknar och har förvandlats till en jättelik insekt. Hans första oro: att han kommer för sent till tåget.",
    draw: (c) => {
      // the beetle on its back-ish in a bed, a window behind
      frameR(c, 20, 10, 60, 70, 3); rect(c, 50, 10, 3, 70); rect(c, 20, 44, 60, 3);
      rect(c, 0, 150, GW, 6); rect(c, 0, 156, 6, 54); rect(c, GW - 6, 120, 6, 90);
      ell(c, 104, 128, 72, 44); ell(c, 104, 128, 68, 40, 0);
      for (let k = -3; k <= 3; k++) line(c, 104 + k * 18, 90, 104 + k * 22, 166, 2); // segments
      ell(c, 104, 128, 66, 38, 1); for (let k = -3; k <= 3; k++) line(c, 104 + k * 18, 92, 104 + k * 22, 164, 2, 0);
      dither(c, 40, 92, 130, 72, 3, 0);
      ell(c, 30, 120, 16, 14); ell(c, 26, 116, 3, 3, 0); // head
      line(c, 18, 108, 4, 86, 2); line(c, 24, 106, 16, 84, 2); // antennae
      for (let k = 0; k < 6; k++) { const x = 60 + k * 18; line(c, x, 168, x - 8 + (k % 2) * 16, 188, 2); line(c, x - 8 + (k % 2) * 16, 188, x - 2 + (k % 2) * 4, 198, 2); }
    } },
  { who: "Grete Samsa", work: "Förvandlingen", orig: "Die Verwandlung", year: "1915",
    fact: "Gregors syster, som tar hand om honom först av alla. Hon spelar fiol - och drömmer om musikkonservatoriet.",
    draw: (c) => {
      bust(c, { cx: 92, top: 30, headW: 28, headH: 34, coat: "dress", hair: "bun", eyes: "open", nose: "small" });
      // violin
      ell(c, 162, 150, 22, 30); ell(c, 162, 150, 19, 27, 0); ell(c, 162, 150, 22, 30, 1); ell(c, 162, 150, 18, 26, 0);
      ell(c, 162, 136, 14, 10, 0); rect(c, 140, 140, 44, 3, 0);
      rect(c, 160, 70, 5, 66); rect(c, 156, 62, 13, 10);
      for (const x of [158, 162, 166]) line(c, x, 70, x, 176, 1);
      line(c, 120, 110, 196, 186, 2); // bow
    } },
  { who: "Josef K.", work: "Processen", orig: "Der Process", year: "1925",
    fact: "Bankkamreren som grips en morgon på sin trettioårsdag - utan att ha gjort något ont, och utan att någonsin få veta varför.",
    draw: (c) => {
      // tall office windows behind, files
      for (let k = 0; k < 3; k++) { frameR(c, 8 + k * 64, 8, 52, 80, 2); rect(c, 33 + k * 64, 8, 2, 80); }
      bust(c, { cx: 100, top: 40, headW: 28, headH: 34, coat: "suit", hair: "short", eyes: "sad", nose: "small" });
    } },
  { who: "Dörrväktaren", work: "Inför lagen", orig: "Vor dem Gesetz", year: "1915",
    fact: "Han vaktar porten till lagen. Mannen från landet väntar i hela sitt liv på att få gå in - men porten var bara till för honom.",
    draw: (c) => {
      // an open door behind with light
      rect(c, 130, 4, 64, 170); rect(c, 136, 10, 52, 164, 0); dither(c, 136, 10, 52, 164, 4);
      bust(c, { cx: 84, top: 32, headW: 28, headH: 34, coat: "fur", hat: "fur", hair: "bald", beard: "thin", eyes: "open", nose: "pointed" });
    } },
  { who: "K., lantmätaren", work: "Slottet", orig: "Das Schloss", year: "1926",
    fact: "Han kommer till byn en vinterkväll för att arbeta åt slottet - men når aldrig fram. Slottet syns på kullen, men vägen leder aldrig dit.",
    draw: (c) => {
      // snow, castle on a hill
      for (let k = 0; k < 90; k++) set(c, (k * 53) % GW, (k * 31) % 110);
      poly(c, [[0, 120], [60, 70], [120, 60], [200, 95], [200, 130], [0, 130]], 1); poly(c, [[0, 124], [60, 74], [120, 64], [200, 99], [200, 130], [0, 130]], 0);
      for (let k = 0; k < 6; k++) rect(c, 70 + k * 12, 40 - (k % 2) * 8, 8, 30 + (k % 2) * 8);
      for (let k = 0; k < 6; k++) set(c, 73 + k * 12, 50);
      bust(c, { cx: 100, top: 92, headW: 22, headH: 26, coat: "plain", hat: "cap", hair: "short", eyes: "open", nose: "small" });
    } },
  { who: "Karl Rossmann", work: "Amerika (Den försvunne)", orig: "Der Verschollene", year: "1927",
    fact: "Sexton år och skickad till Amerika av sina föräldrar. När båten kommer in till New York ser han Frihetsgudinnan - med ett svärd i handen.",
    draw: (c) => {
      // the statue with a sword in the background, water
      rect(c, 150, 60, 20, 90); ell(c, 160, 52, 9, 10); line(c, 168, 70, 182, 18, 3); line(c, 178, 30, 188, 26, 2);
      for (let k = 0; k < 5; k++) line(c, 152 + k * 4, 42, 150 + k * 5, 34, 1);
      for (let y = 150; y < 210; y += 6) for (let x = 0; x < GW; x += 14) rect(c, x + (y % 12 ? 7 : 0), y, 8, 1);
      bust(c, { cx: 76, top: 48, headW: 24, headH: 30, coat: "suit", hair: "short", eyes: "open", nose: "small" });
    } },
  { who: "Hungerkonstnären", work: "En hungerkonstnär", orig: "Ein Hungerkünstler", year: "1922",
    fact: "Han svälter sig i en bur inför publik. När ingen längre bryr sig fortsätter han ändå - han har aldrig hittat någon mat han tyckte om.",
    draw: (c) => {
      bust(c, { cx: 100, top: 30, headW: 24, headH: 36, coat: "plain", hair: "bald", eyes: "sad", nose: "small", thin: true, beard: "full" });
      dither(c, 0, 186, GW, 24, 2); // straw
      for (let x = 6; x < GW; x += 22) rect(c, x, 0, 4, GH); // cage bars
      rect(c, 0, 0, GW, 5);
    } },
  { who: "Den röde Peter", work: "En rapport till en akademi", orig: "Ein Bericht für eine Akademie", year: "1917",
    fact: "En apa fångad i Afrika som lärde sig tala och uppträda som en människa - det var den enda vägen ut ur buren.",
    draw: (c) => {
      // an ape in a jacket at a lectern
      ell(c, 100, 72, 40, 40); ell(c, 100, 84, 26, 22, 0); ring(c, 100, 84, 26, 22, 2);
      ell(c, 88, 70, 5, 4, 0); ell(c, 112, 70, 5, 4, 0); ell(c, 88, 70, 2, 2); ell(c, 112, 70, 2, 2);
      ell(c, 94, 88, 2, 2); ell(c, 106, 88, 2, 2); rect(c, 88, 98, 24, 2);
      ring(c, 58, 74, 10, 12, 3); ring(c, 142, 74, 10, 12, 3);
      dither(c, 64, 34, 72, 20, 2, 0);
      bust(c, { cx: 100, top: 200, headW: 1, headH: 1, coat: "suit" }); // shoulders only - drawn below the head
      poly(c, [[30, GH], [36, 124], [80, 110], [120, 110], [164, 124], [170, GH]]);
      poly(c, [[86, 112], [100, 150], [114, 112]], 0); line(c, 86, 112, 100, 150, 2); line(c, 114, 112, 100, 150, 2);
      rect(c, 40, 170, 120, 40); rect(c, 44, 174, 112, 36, 0); hatch(c, 50, 182, 100, 26, 6); // lectern
    } },
  { who: "Odradek", work: "Husfaderns bekymmer", orig: "Die Sorge des Hausvaters", year: "1920",
    fact: "Ett platt, stjärnformat trådrulle-väsen som bor i trappor och vindar. Var bor du? \"Obestämd bostad\", svarar det - och skrattar.",
    draw: (c) => {
      // a staircase, and the star-shaped spool standing on its little rod
      for (let k = 0; k < 8; k++) rect(c, 0 + k * 25, 170 - k * 20, 200 - k * 25, 4);
      for (let k = 0; k < 8; k++) rect(c, k * 25, 170 - k * 20, 4, 20);
      const cx = 100, cy = 100;
      for (let k = 0; k < 5; k++) { const a = (k * 2 * Math.PI) / 5 - Math.PI / 2; line(c, cx, cy, cx + Math.cos(a) * 44, cy + Math.sin(a) * 44, 6); }
      ell(c, cx, cy, 12, 12);
      for (let k = 0; k < 14; k++) { const a = k * 0.45; line(c, cx + Math.cos(a) * 14, cy + Math.sin(a) * 14, cx + Math.cos(a + 1.5) * 36, cy + Math.sin(a + 1.5) * 36, 1); }
      line(c, cx - 4, cy + 8, cx - 4, cy + 64, 3); line(c, cx - 4, cy + 30, cx + 22, cy + 30, 3); // the little rods it stands on
      ell(c, cx - 4, cy + 66, 4, 2);
    } },
  { who: "Officeren", work: "I straffkolonin", orig: "In der Strafkolonie", year: "1919",
    fact: "Han visar stolt upp en avrättningsmaskin för en resande besökare - och är den ende som fortfarande tror på den.",
    draw: (c) => {
      // the frame of a large machine behind
      rect(c, 4, 6, 6, 120); rect(c, 190, 6, 6, 120); rect(c, 4, 6, 192, 6);
      for (let x = 20; x < 186; x += 10) line(c, x, 12, x + 4, 30, 1);
      rect(c, 16, 30, 168, 3);
      bust(c, { cx: 100, top: 46, headW: 26, headH: 32, coat: "uniform", hat: "cap", hair: "short", eyes: "open", nose: "small", moustache: true });
    } },
  { who: "Josefine", work: "Sångerskan Josefine eller Råttfolket", orig: "Josefine, die Sängerin oder Das Volk der Mäuse", year: "1924",
    fact: "Musfolkets stora sångerska. Ingen är riktigt säker på om hon sjunger - eller bara piper som alla andra.",
    draw: (c) => {
      // a mouse singing, musical notes
      ell(c, 100, 120, 44, 50); ell(c, 100, 120, 40, 46, 0); dither(c, 62, 80, 76, 86, 3);
      ell(c, 100, 92, 34, 32); ell(c, 100, 92, 30, 28, 0);
      ring(c, 66, 58, 18, 18, 3); ring(c, 134, 58, 18, 18, 3); ell(c, 66, 58, 10, 10); ell(c, 134, 58, 10, 10); dither(c, 56, 48, 20, 20, 2, 0); dither(c, 124, 48, 20, 20, 2, 0);
      ell(c, 88, 86, 4, 5); ell(c, 112, 86, 4, 5); ell(c, 100, 102, 5, 4);
      ell(c, 100, 114, 8, 6); ell(c, 100, 114, 6, 4, 0); // singing mouth
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) line(c, 100 + s * 10, 104 + k * 3, 100 + s * 36, 98 + k * 6, 1);
      for (const [x, y] of [[150, 40], [170, 70], [30, 36]]) { ell(c, x, y + 16, 6, 5); rect(c, x + 4, y, 3, 16); line(c, x + 6, y, x + 14, y + 6, 2); }
      line(c, 140, 160, 190, 200, 3); // tail
    } },
  { who: "Djuret i lyan", work: "Lyan", orig: "Der Bau", year: "1931",
    fact: "Ett grävande djur som byggt sig ett perfekt underjordiskt hem - och ändå aldrig kan sluta oroa sig för ljudet det hör i väggarna.",
    draw: (c) => {
      // earth with tunnels, the animal in a chamber
      dither(c, 0, 0, GW, GH, 2);
      ell(c, 100, 120, 70, 50, 0);
      for (const [x0, y0, x1, y1] of [[30, 120, 0, 60], [170, 120, 200, 170], [100, 70, 120, 0], [60, 160, 20, 210]]) line(c, x0, y0, x1, y1, 16, 0);
      // the animal: badger-like body
      ell(c, 100, 136, 44, 24); ell(c, 136, 124, 20, 16);
      rect(c, 126, 110, 22, 6, 0); rect(c, 126, 118, 22, 3, 0); // face stripes
      ell(c, 140, 118, 3, 3, 0); ell(c, 154, 128, 4, 3); // eye, nose
      ring(c, 126, 106, 5, 5, 2);
      for (const x of [70, 90, 112, 128]) rect(c, x, 154, 8, 12);
      for (let k = 0; k < 4; k++) line(c, 30 + k * 10, 60 + k * 8, 42 + k * 10, 66 + k * 8, 1, 0); // "noise" marks
    } },
];
