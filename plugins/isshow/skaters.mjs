// isshow: the family as five small Game Boy skaters, drawn from their
// clothes in the photo (no faces, no names), for the Christmas card.
//
// Everything is drawn on the 100 x 105 grid of scene.mjs; 1 = ink, 0 = paper.

const BAYER = [
  [0.1, 0.6],
  [0.85, 0.35],
];
// q: 1 = white, 0.7 light, 0.5 checker, 0.25 dark, 0 black, "stripe" = rows
const inkAt = (q, x, y) => (q === "stripe" ? (y % 2 === 0 ? 1 : 0) : q > BAYER[((y % 2) + 2) % 2][((x % 2) + 2) % 2] ? 0 : 1);

// the five skaters, left to right as in the photo
export const SKATERS = [
  { who: "Blå tröjan", h: 30, torso: 0.25, legs: 0, boots: 0, hair: "short", glasses: true, beard: true, w: 9 },
  { who: "Gula overallen", h: 19, torso: 0.7, legs: 0.7, boots: 0, hair: "hat", hat: 0.5, gloves: 0.25, w: 8 },
  { who: "Lila jackan", h: 24, torso: 0.25, legs: 0.5, boots: 0, hair: "long", w: 8 },
  { who: "Bruna jackan", h: 27, torso: 0.5, legs: "stripe", boots: 0.25, hair: "dark", scarf: 0.25, w: 9 },
  { who: "Grå luvan", h: 31, torso: 0.7, legs: 0.5, boots: 0, hair: "swoop", scarf: 0.5, w: 9 },
];

// Build one skater as a list of cells {x, y, v} relative to the feet (x = 0
// is the middle, y = 0 the blades). arms: up | out | hips; legs: stand |
// glide | spin; dir flips the gliding leg.
const K = "K", WT = 1; // K = ink outline, numbers are tones (1 = white)
function figure(s, { arms = "up", legs = "stand", dir = 1 }) {
  const cells = new Map();
  const put = (x, y, v) => cells.set(`${x},${y}`, { x, y, v });
  const rect = (x0, y0, x1, y1, q) => {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) put(x, y, x === x0 || x === x1 || y === y0 || y === y1 ? K : q);
  };
  const thick = (x0, y0, x1, y1, q) => {
    // a 3-wide limb: ink outline, tone in the middle
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    const pts = [];
    for (let k = 0; k <= n; k++) pts.push([Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n)]);
    for (const [x, y] of pts) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!cells.has(`${x + dx},${y + dy}`) || cells.get(`${x + dx},${y + dy}`).v === K) put(x + dx, y + dy, K);
    for (const [x, y] of pts) put(x, y, q);
    return pts[pts.length - 1];
  };
  const head = 7, legH = Math.round(s.h * 0.4), torsoH = s.h - head - legH - 1;
  const hip = -legH, sh = hip - torsoH + 1, top = sh - head;
  const half = Math.floor(s.w / 2);

  // arms behind the body first
  const armQ = s.torso;
  const hand = (x, y) => put(x, y, s.gloves ?? 1);
  const shY = sh + 2;
  const armTo = {
    up: [[-half - 4, sh - 6], [half + 4, sh - 6]],
    out: [[-half - 6, shY], [half + 6, shY]],
    hips: [[-half - 2, hip - 1], [half + 2, hip - 1]],
    spin: [[-1, top - 5], [1, top - 5]],
  }[legs === "spin" ? "spin" : arms];
  const [l, r] = armTo;
  const e1 = thick(-half + 1, shY, l[0], l[1], armQ);
  const e2 = thick(half - 1, shY, r[0], r[1], armQ);

  // legs and skates
  const bootQ = s.boots;
  if (legs === "glide") {
    thick(-1 * dir, hip, -1 * dir, -2, s.legs);
    thick(2 * dir, hip, 8 * dir, hip + 5 > -3 ? -4 : hip + 5, s.legs);
    for (let x = -4; x <= 2; x++) put(x * dir, 0, K); // standing blade
    put(-4 * dir, -1, K);
    const fx = 8 * dir, fy = hip + 5 > -3 ? -4 : hip + 5;
    for (let k = -1; k <= 3; k++) put(fx + k * dir, fy + 1, K); // lifted blade
  } else {
    const spread = legs === "spin" ? 1 : 2;
    thick(-spread, hip, -spread, -2, s.legs);
    thick(spread, hip, spread, -2, s.legs);
    put(-spread, -2, bootQ); put(spread, -2, bootQ);
    for (let x = -spread - 3; x <= -spread + 2; x++) put(x, 0, K);
    for (let x = spread - 2; x <= spread + 3; x++) put(x, 0, K);
    put(-spread - 3, -1, K); put(spread + 3, -1, K);
  }

  // torso (a scarf hangs down the front)
  rect(-half, sh, half, hip, s.torso);
  if (s.scarf !== undefined) {
    for (let x = -half + 1; x <= half - 1; x++) put(x, sh + 1, s.scarf === 0.5 ? (x % 2 ? K : WT) : 1);
    for (let y = sh + 2; y <= sh + 6; y++) { put(1, y, y % 2 ? K : WT); put(2, y, K); }
  }
  for (let x = -half + 1; x <= half - 1; x++) put(x, hip, K); // belt line

  // head
  rect(-3, top, 3, sh - 1, WT);
  put(-1, top + 3, K); put(1, top + 3, K); // eyes
  if (s.glasses) { put(-2, top + 2, K); put(2, top + 2, K); } // glasses rims beside the eyes
  if (s.beard) {
    // a full beard: cheeks and chin dark, a small gap for the mouth, and the
    // beard reaching down over the collar
    for (let x = -3; x <= 3; x++) { put(x, top + 5, K); put(x, top + 6, K); }
    put(-2, top + 4, K); put(2, top + 4, K); // sideburns down the cheeks
    put(-2, top + 5, WT); put(-1, top + 6, WT); put(0, top + 6, WT); put(1, top + 6, WT); put(2, top + 5, WT); // a big grin
    for (let x = -2; x <= 2; x++) put(x, sh, K);
    for (let x = -1; x <= 1; x++) put(x, sh + 1, K);
  }
  else { put(-2, top + 4, K); put(2, top + 4, K); put(-1, top + 5, K); put(0, top + 5, K); put(1, top + 5, K); } // a happy smile
  if (s.hair === "short") for (let x = -3; x <= 3; x++) put(x, top, K);
  if (s.hair === "dark") { for (let x = -3; x <= 3; x++) { put(x, top, K); put(x, top + 1, K); } put(-3, top + 2, K); put(3, top + 2, K); put(-4, top + 2, K); put(4, top + 2, K); }
  if (s.hair === "swoop") { for (let x = -4; x <= 3; x++) { put(x, top - 1, K); put(x, top, K); } put(-4, top + 1, K); put(-3, top + 1, K); put(-2, top + 1, K); }
  if (s.hair === "long") {
    // fair hair: white with an ink edge, down past the shoulders
    for (let x = -4; x <= 4; x++) put(x, top - 1, K);
    for (let y = top; y <= sh + 3; y++) { put(-4, y, K); put(4, y, K); put(-5, y, y > sh ? K : WT); put(5, y, y > sh ? K : WT); }
    for (let x = -3; x <= 3; x++) put(x, top, WT);
    put(-5, sh + 4, K); put(5, sh + 4, K);
  }
  if (s.hair === "hat") {
    // knitted hat
    for (let y = top - 3; y <= top + 1; y++) for (let x = -4; x <= 4; x++) put(x, y, x === -4 || x === 4 || y === top - 3 || y === top + 1 ? K : s.hat);
    put(0, top - 4, K); put(-1, top - 4, K); put(1, top - 4, K);
  }
  hand(e1[0], e1[1]); hand(e2[0], e2[1]);
  return [...cells.values()];
}

// stamp a skater on the grid with a 1 px paper halo so it reads on the
// black trees and the frosty beach alike
export function stamp(px, GW, GH, s, pose, fx, fy) {
  const cells = figure(s, pose);
  const at = (x, y) => (x >= 0 && y >= 0 && x < GW && y < GH ? y * GW + x : -1);
  const own = new Set(cells.map((c) => `${c.x},${c.y}`));
  for (const c of cells)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (own.has(`${c.x + dx},${c.y + dy}`)) continue;
        const i = at(fx + c.x + dx, fy + c.y + dy);
        if (i >= 0) px[i] = 0;
      }
  for (const c of cells) {
    const x = fx + c.x, y = fy + c.y, i = at(x, y);
    if (i < 0) continue;
    px[i] = c.v === K ? 1 : inkAt(c.v, x, y);
  }
}

// The card: everyone on the ice, posing roughly as in the family photo -
// arms up and waving, the tallest with his hands in his pockets.
const P = (arms, legs, dir = 1) => ({ arms, legs, dir });
export const POSES = [P("up", "stand"), P("up", "glide"), P("out", "stand"), P("up", "stand"), P("hips", "stand")];
