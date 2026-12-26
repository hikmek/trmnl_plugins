// nobelig: fictional pixel portraits. They are NOT likenesses of the laureates:
// a face is put together from a seed (the name), the era (birth year sets the
// clothes and how likely a beard is) and the age at the prize (grey hair).
// 1 = ink, 0 = paper. 32 x 40 cells, drawn at scale 2 on the screen.

export const PW = 32, PH = 40;

function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export { hash, rng };

const FEMALE = /^(marie|maria|bertha|selma|jane|grazia|sigrid|pearl|gabriela|gerty|emily|irène|irene|nelly|barbara|dorothy|rosalyn|rita|gertrude|christiane|wangari|shirin|elinor|elizabeth|carol|françoise|francoise|may-britt|malala|ellen|leymah|tawakkol|donna|frances|jennifer|emmanuelle|andrea|esther|nadia|toni|nadine|wisława|wislawa|doris|herta|alice|svetlana|olga|louise|annie|claudia|katalin|anne|narges|mother|moder|mairead|betty|alva|aung|rigoberta|jody|ada|tu|linda|elfriede|nathalie|anna|ann|susan|margaret|mary|helen|sarah|laura|lisa|julia|karin|eva|kerstin|ingrid|birgitta)$/i;

// "f", "m" or null from the motivation (hans/hennes, his/her) and the first name
export function sexOf(name, motivation = "") {
  const first = String(name ?? "").trim().split(/\s+/)[0] ?? "";
  if (FEMALE.test(first)) return "f";
  const m = ` ${String(motivation).toLowerCase()} `;
  if (/\b(hennes|her)\b/.test(m)) return "f";
  if (/\b(hans|his)\b/.test(m)) return "m";
  return null;
}

export function portrait({ seed, sex = null, born = null, age = null, fun = false, salt = 0 }) {
  const r = rng(hash(`${seed}#${salt}`));
  const g = new Uint8Array(PW * PH);
  const set = (x, y, v = 1) => { if (x >= 0 && y >= 0 && x < PW && y < PH) g[y * PW + x] = v; };
  const pick = (a) => a[Math.floor(r() * a.length)];
  const era = born ?? 1960, old = age ?? 35 + Math.floor(r() * 30);
  const gray = old >= 58 ? r() < 0.75 : old >= 48 ? r() < 0.3 : false;
  const ink = (x, y) => (gray ? (x + y) % 2 === 0 : true);
  const female = sex === "f", male = sex === "m";
  // face shape: narrow, oval, wide or square - Ig Nobel faces are round
  const shape = fun ? "round" : pick(["narrow", "oval", "wide", "square"]);
  const [rx, ry] = { narrow: [7.4, 11], oval: [8.4, 10.6], wide: [9.6, 10], square: [9, 10.4], round: [10.4, 10.2] }[shape];
  const cx = 15.5, cy = fun ? 16 : 17;
  const inE = (x, y, ex, ey, ox = cx, oy = cy) => ((x - ox) / ex) ** 2 + ((y - oy) / ey) ** 2 <= 1;
  const inHead = (x, y) => (shape === "square" ? Math.abs(x - cx) <= rx && Math.abs(y - cy) <= ry && !(Math.abs(x - cx) > rx - 2 && Math.abs(y - cy) > ry - 2) : inE(x, y, rx, ry));
  const L = Math.ceil(cx - rx), R = Math.floor(cx + rx), T = Math.ceil(cy - ry), B = Math.floor(cy + ry);
  const hair = fun ? pick(["wild", "tuft", "curly", "afro", "spikes", "bald"])
    : female ? pick(["long", "bob", "bun", "long", "bob", "curly"])
    : male ? (old >= 55 && r() < 0.4 ? "bald" : pick(["short", "part", "short", "curly", "crew"]))
    : pick(["short", "bob", "curly", "part", "crew"]);
  const beard = !fun && male && r() < (era < 1870 ? 0.6 : era < 1910 ? 0.25 : 0.08);
  const mous = male && !beard && r() < (fun ? 0.3 : era < 1920 ? 0.4 : 0.12);
  const glasses = fun ? r() < 0.6 : r() < (era < 1880 ? 0.2 : 0.4);
  const eyes = fun ? pick(["big", "big", "uneven", "cross"]) : pick(["dot", "dot", "wide", "line", "small"]);
  const hat = fun ? pick(["none", "none", "propeller", "goggles"]) : "none";
  const nose = pick(["hook", "button", "long", "wide"]);
  const mouth = fun ? pick(["grin", "o", "tongue", "smile"]) : pick(["flat", "smile", "smile", "small", "frown"]);
  const ey = cy - 2, my = cy + 5;

  if (hair === "long") for (let y = T + 1; y < 34; y++) for (let x = 3; x < 29; x++) if ((inE(x, y, rx + 2.6, ry + 2.4) || (y >= cy && Math.abs(x - cx) <= rx + 2)) && ink(x, y)) set(x, y);
  if (hair === "bob") for (let y = T - 1; y < cy + 9; y++) for (let x = 3; x < 29; x++) if (inE(x, y, rx + 2, ry + 1.4) && ink(x, y)) set(x, y);
  if (hair === "afro") for (let y = 0; y < cy + 6; y++) for (let x = 0; x < PW; x++) if (inE(x, y, rx + 4.5, ry + 3.5, cx, cy - 2) && (x * 5 + y * 3) % 3 !== 0) set(x, y);
  if (hair === "spikes") for (let k = 0; k < 7; k++) { const bx = Math.round(cx - rx + 1 + k * (2 * rx - 2) / 6); for (let t = 0; t < 6; t++) { set(bx - Math.floor(t / 3), T - t + 1); set(bx + 1 - Math.floor(t / 3), T - t + 1); } }
  if (hair === "wild") for (let k = 0; k < 13; k++) { const a = Math.PI * (0.95 + k / 12 * 1.1), len = 4 + Math.floor(r() * 5); for (let t = 0; t < rx + len; t += 0.5) { const x = Math.round(cx + Math.cos(a) * t * 1.05), y = Math.round(cy - 2 + Math.sin(a) * t); if (y < cy) set(x, y); } }

  // clothes, by era (Ig Nobel: a lab coat)
  for (let y = 30; y < PH; y++) { const hw = Math.min(15.6, 6 + (y - 30) * 1.7); for (let x = 0; x < PW; x++) if (Math.abs(x - cx) <= hw) set(x, y, fun ? (Math.abs(Math.abs(x - cx) - hw) < 1 || y === PH - 1 ? 1 : 0) : 1); }
  if (fun) { for (let y = 31; y < PH; y++) { set(Math.round(cx - 1 - (y - 31) * 0.5), y); set(Math.round(cx + 1 + (y - 31) * 0.5), y); } set(8, 35); set(9, 35); set(10, 35); set(8, 36); set(10, 36); /* pocket pen */ set(22, 33); set(22, 34); set(22, 35); }
  else if (female) {
    for (let y = 30; y < 33; y++) for (let x = 0; x < PW; x++) if (Math.abs(x - cx) <= 5.5 - (y - 30)) set(x, y, 0);
    if (r() < 0.6) for (const x of [11, 13, 15, 16, 18, 20]) set(x, x === 15 || x === 16 ? 35 : 34, 0);
  } else {
    for (let y = 30; y < 37; y++) for (let x = 0; x < PW; x++) if (Math.abs(x - cx) <= 3.6 - (y - 30) * 0.6) set(x, y, 0);
    if (era < 1880 && male) for (const [x, y] of [[12, 30], [12, 31], [12, 32], [13, 31], [14, 31], [15, 31], [16, 31], [17, 31], [18, 31], [19, 30], [19, 31], [19, 32]]) set(x, y);
    else if (male && (era < 1950 || r() < 0.5)) for (let y = 30; y < 38; y++) { set(15, y); set(16, y); }
  }
  for (let y = B - 2; y < 31; y++) for (let x = 12; x <= 19; x++) set(x, y, x === 12 || x === 19 ? 1 : 0);
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) if (inHead(x, y)) set(x, y, [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !inHead(x + a, y + b)) ? 1 : 0);
  if (hair !== "long" && hair !== "bob") for (const s2 of [-1, 1]) { const ex = s2 < 0 ? L - 1 : R + 1; set(ex, ey); set(ex + s2, ey + 1); set(ex + s2, ey + 2); set(ex + s2, ey + 3); set(ex, ey + 4); if (fun) { set(ex + 2 * s2, ey + 2); } }
  for (let y = 0; y < cy + 6; y++) for (let x = 0; x < PW; x++) {
    let on = false; const side = inHead(x, y) && Math.abs(x - cx) > rx - 2.4;
    if (hair === "bald") on = side && y >= ey - 4 && y <= ey + 1;
    else if (hair === "curly") on = inE(x, y, rx + 1.6, ry + 1.6) && y < T + 5 && (x * 3 + y * 5) % 4 !== 0;
    else if (hair === "crew") on = inE(x, y, rx + 0.6, ry + 0.6) && y < T + 3 && (x + y) % 2 === 0;
    else if (hair === "tuft") on = (inE(x, y, rx + 0.8, ry + 0.8) && y < T + 3) || (Math.abs(x - cx) < 2 && y >= T - 4 && y < T && (y + x) % 2 === 0) || (side && y < ey);
    else if (hair === "wild") on = side && y < ey;
    else if (hair === "long" || hair === "bob") on = (inE(x, y, rx + 1, ry + 1) && y < T + 4) || (side && y < cy + 5);
    else on = (inE(x, y, rx + 0.8, ry + 0.8) && y < T + 4) || (side && y < ey - 1);
    if (on && ink(x, y)) set(x, y);
  }
  if (hair === "part") for (let y = T - 1; y < T + 4; y++) set(Math.round(cx - rx / 2), y, 0);
  if (hair === "bun") for (let y = 0; y < T + 2; y++) for (let x = 11; x < 21; x++) if (inE(x, y, 3.4, 3, cx, T - 2) && ink(x, y)) set(x, y);
  // eyes and brows
  const exL = Math.round(cx - rx * 0.45), exR = Math.round(cx + rx * 0.45);
  for (const ex of [exL, exR]) {
    if (eyes === "uneven" && ex > cx) { for (let a = -1; a <= 1; a++) { set(ex + a, ey - 1); set(ex + a, ey + 1); } set(ex - 1, ey); set(ex + 1, ey); }
    else if (eyes === "uneven") { for (const [a, b] of [[-1, -2], [0, -2], [1, -2], [-2, -1], [2, -1], [-2, 0], [2, 0], [-2, 1], [2, 1], [-1, 2], [0, 2], [1, 2]]) set(ex + a, ey + b); set(ex, ey); }
    else if (eyes === "cross") { for (const [a, b] of [[-1, -2], [0, -2], [1, -2], [-2, -1], [2, -1], [-2, 0], [2, 0], [-2, 1], [2, 1], [-1, 2], [0, 2], [1, 2]]) set(ex + a, ey + b); set(ex < cx ? ex + 1 : ex - 1, ey); }
    else if (eyes === "big") { for (const [a, b] of [[-1, -2], [0, -2], [1, -2], [-2, -1], [2, -1], [-2, 0], [2, 0], [-2, 1], [2, 1], [-1, 2], [0, 2], [1, 2]]) set(ex + a, ey + b); set(ex, ey); set(ex + (r() < 0.5 ? 0 : 1), ey + 1); }
    else if (eyes === "wide") { set(ex - 1, ey); set(ex, ey); set(ex + 1, ey); set(ex, ey + 1); }
    else if (eyes === "line") { set(ex - 1, ey + 1); set(ex, ey); set(ex + 1, ey + 1); }
    else if (eyes === "small") set(ex, ey);
    else { set(ex, ey); set(ex + 1, ey); }
    const by = ey - (glasses || eyes === "big" ? 4 : 2), tilt = mouth === "frown" ? 1 : 0;
    for (let k = -2; k <= 1; k++) set(ex + k, by + (ex < cx ? (k > 0 ? tilt : 0) : (k < -1 ? tilt : 0)));
  }
  if (glasses && eyes !== "big") {
    const round = r() < 0.5 || fun;
    for (const ex of [exL, exR]) for (let a = -3; a <= 3; a++) for (let b = -2; b <= 2; b++) if ((Math.abs(a) === 3 || Math.abs(b) === 2) && !(round && Math.abs(a) === 3 && Math.abs(b) === 2)) set(ex + a, ey + b);
    for (let x = exL + 4; x <= exR - 4; x++) set(x, ey);
  }
  // nose
  const nx = Math.round(cx), ny = ey + 2;
  if (nose === "hook") { set(nx, ny); set(nx, ny + 1); set(nx, ny + 2); set(nx + 1, ny + 2); }
  else if (nose === "button") { set(nx - 1, ny + 2); set(nx + 1, ny + 2); }
  else if (nose === "long") { set(nx, ny); set(nx, ny + 1); set(nx, ny + 2); set(nx - 1, ny + 3); set(nx, ny + 3); set(nx + 1, ny + 3); }
  else { set(nx - 1, ny + 2); set(nx, ny + 2); set(nx + 1, ny + 2); set(nx - 2, ny + 1); set(nx + 2, ny + 1); }
  if (old >= 68) { set(L + 1, ey); set(R - 1, ey); }
  if (beard) for (let y = ey + 1; y < 30; y++) for (let x = 0; x < PW; x++) if (inHead(x, y) && (y >= my - 2 || Math.abs(x - cx) > rx - 2.4) && ink(x, y)) set(x, y);
  if (mous || beard) for (let x = nx - 4; x <= nx + 3; x++) { set(x, my - 2); if (!gray) set(x, my - 1); }
  // mouth
  const mw = fun ? 4 : mouth === "small" ? 1 : 3;
  if (beard) for (let x = nx - 2; x <= nx + 1; x++) set(x, my, 0);
  else if (mouth === "grin") { for (let x = nx - mw; x <= nx + mw - 1; x++) { set(x, my - 1); set(x, my + 2); } set(nx - mw - 1, my); set(nx - mw - 1, my + 1); set(nx + mw, my); set(nx + mw, my + 1); for (let x = nx - mw + 1; x < nx + mw - 1; x += 2) set(x, my); }
  else if (mouth === "tongue") { for (let x = nx - 3; x <= nx + 2; x++) set(x, my); set(nx - 4, my - 1); set(nx + 3, my - 1); set(nx - 1, my + 1); set(nx + 1, my + 1); set(nx - 1, my + 2); set(nx, my + 2); set(nx + 1, my + 2); }
  else if (mouth === "o") { set(nx - 1, my - 1); set(nx, my - 1); set(nx - 2, my); set(nx + 1, my); set(nx - 1, my + 1); set(nx, my + 1); }
  else { for (let x = nx - mw; x <= nx + mw - 1; x++) set(x, my); if (mouth === "smile") { set(nx - mw - 1, my - 1); set(nx + mw, my - 1); } if (mouth === "frown") { set(nx - mw - 1, my + 1); set(nx + mw, my + 1); } }
  if (hat === "propeller") { for (let y = T - 3; y <= T; y++) for (let x = 0; x < PW; x++) if (inE(x, y, 5, 3, cx, T) && y <= T) set(x, y, (y === T || !inE(x, y, 4, 2, cx, T)) ? 1 : 0); for (let y = T - 6; y < T - 3; y++) set(Math.round(cx), y); for (let x = Math.round(cx) - 5; x <= Math.round(cx) + 5; x++) set(x, T - 6); }
  if (hat === "goggles") { for (const ex of [exL, exR]) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 1; b++) if (Math.abs(a) === 2 || Math.abs(b) === 2 || b === 1) set(ex + a, T + 2 + b); for (let x = L; x <= R; x++) set(x, T + 2); }
  g.key = [sex, shape, hair, eyes, nose, mouth, glasses, beard, mous, hat, gray].join("|");
  return g;
}

// a face nobody else on the week's screens has
export function uniquePortrait(used, opts) {
  for (let salt = 0; salt < 200; salt++) { const g = portrait({ ...opts, salt }); if (!used.has(g.key)) { used.add(g.key); return g; } }
  return portrait(opts);
}

// an organisation gets a building instead of a face
export function building(seed) {
  const g = new Uint8Array(PW * PH), set = (x, y) => { if (x >= 0 && y >= 0 && x < PW && y < PH) g[y * PW + x] = 1; };
  for (let y = 5; y <= 13; y++) { const hw = (y - 5) * 1.75; for (let x = 0; x < PW; x++) { const d = Math.abs(x - 15.5); if (d <= hw && (d > hw - 1.2 || y === 13)) set(x, y); } }
  for (let x = 2; x < 30; x++) { set(x, 14); set(x, 16); }
  for (const cx of [5, 10, 15, 20, 25]) for (let y = 17; y < 33; y++) { set(cx, y); set(cx + 2, y); if (y === 17 || y === 32) set(cx + 1, y); }
  for (let x = 1; x < 31; x++) { set(x, 33); set(x, 35); } for (let x = 0; x < 32; x++) set(x, 37);
  if (hash(seed) % 2) { set(15, 9); set(16, 9); set(15, 10); set(16, 10); } // a round window
  return g;
}
