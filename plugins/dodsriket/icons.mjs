// dodsriket: our own weather icons in an art deco / noir pixel style - a
// sunburst sun, a crescent moon with deco stars, heavy clouds with striped
// shading, slanted rain, six-pointed snowflakes, a zigzag bolt, fog bands.
// Every icon is 32 x 32 Game Boy pixels; lit pixels are drawn (white on the
// black tiles, black on paper).

export const IW = 32, IH = 32;

function canvas() {
  const bmp = new Uint8Array(IW * IH);
  const set = (x, y, v = 1) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < IW && y < IH) bmp[y * IW + x] = v; };
  return { bmp, set };
}
const disc = (set, cx, cy, r, f = () => 1) => {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) set(cx + x, cy + y, f(cx + x, cy + y));
};

function sun(set, cx, cy, r = 5) {
  disc(set, cx, cy, r);
  // stepped deco rays: 8 thick wedges, the diagonals shorter
  for (let a = 0; a < 8; a++) {
    const t = (a * Math.PI) / 4, len = a % 2 ? 2 : 4;
    for (let d = r + 2; d <= r + 1 + len; d++) {
      const w = d < r + 3 ? 1 : 0;
      for (let s = -w; s <= w; s++) set(cx + Math.cos(t) * d - Math.sin(t) * s, cy + Math.sin(t) * d + Math.cos(t) * s);
    }
  }
}
function moon(set, cx, cy, r = 6) {
  disc(set, cx, cy, r);
  disc(set, cx + 3, cy - 2, r - 1, () => 0); // bite out of it: a crescent
  for (const [x, y] of [[cx + 9, cy - 3], [cx + 6, cy + 6]]) { set(x, y); set(x - 1, y); set(x + 1, y); set(x, y - 1); set(x, y + 1); }
}
// a heavy cloud with deco shading: solid top, stripes on the underside
function cloud(set, ox, oy, { back = false, scale = 1 } = {}) {
  const inside0 = (x, y) =>
    (x - 9) ** 2 + (y - 9) ** 2 <= 30 || (x - 16) ** 2 + (y - 6) ** 2 <= 42 || (x - 22) ** 2 + (y - 10) ** 2 <= 22 || (y >= 9 && y <= 14 && x >= 5 && x <= 26);
  const inside = (x, y) => inside0(x / scale, y / scale);
  for (let y = 0; y <= Math.ceil(15 * scale); y++)
    for (let x = 0; x <= Math.ceil(28 * scale); x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      let v;
      if (back) v = edge ? 1 : (x + y) % 2 ? 1 : 0; // the cloud behind: a light checker
      else v = edge ? 1 : y >= 11 * scale ? (y % 2 ? 1 : 0) : 1; // solid with deco stripes below
      set(ox + x, oy + y, v);
    }
}
const clear = (set, x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, 0); };
function drops(set, n) {
  const spots = [[9, 23], [17, 24], [25, 23], [13, 27], [21, 28], [6, 28], [28, 28]];
  for (const [x, y] of spots.slice(0, n)) for (let k = 0; k < 4; k++) set(x - k * 0.5, y + k);
}
function flake(set, cx, cy, big = false) {
  const r = big ? 3 : 2;
  for (let a = 0; a < 6; a++) { const t = (a * Math.PI) / 3 + Math.PI / 6; for (let d = 0; d <= r; d++) set(cx + Math.cos(t) * d, cy + Math.sin(t) * d); }
  set(cx, cy - r - 1); set(cx, cy + r + 1);
}
function flakes(set, n) {
  const spots = [[9, 25], [21, 26], [15, 29], [27, 29], [4, 29], [26, 22]];
  spots.slice(0, n).forEach(([x, y], i) => flake(set, x, y, i === 1));
}
function bolt(set) {
  const pts = [[19, 17], [14, 24], [18, 24], [13, 31]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let k = 0; k <= n; k++) { const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n; set(x, y); set(x + 1, y); }
  }
}
function fog(set) {
  // stepped deco bands, like the lines on a cinema facade
  [[4, 27, 8], [2, 23, 13], [6, 29, 18], [3, 25, 23], [8, 27, 28]].forEach(([x0, x1, y]) => { for (let x = x0; x <= x1; x++) { set(x, y); if (x % 3) set(x, y + 1); } });
}

const amount = (s) => (/^latt/.test(s) ? 1 : /kraftig|ymnig/.test(s) ? 3 : 2);

// status (as forecast-gb names them) -> icon bitmap
export function drawIcon(status = "mycket-moln", night = false) {
  const { bmp, set } = canvas();
  const s = status;
  const sky = (x, y, r) => (night ? moon(set, x, y, r + 1) : sun(set, x, y, r));
  const n = amount(s);
  if (s === "klart") sky(15, 15, 7);
  else if (s === "mest-klart") { sky(13, 12, 6); clear(set, 13, 19, 31, 31); cloud(set, 13, 19, { scale: 0.62 }); }
  else if (s === "halvklart") { sky(10, 9, 5); clear(set, 4, 13, 31, 31); cloud(set, 3, 12); }
  else if (s === "mycket-moln-sol" || s === "mycket-moln") { cloud(set, 0, 4, { back: true }); clear(set, 3, 12, 31, 31); cloud(set, 3, 12); if (s === "mycket-moln-sol" && !night) sun(set, 26, 5, 2); }
  else if (s === "dimma") { cloud(set, 2, 0, { back: true }); fog(set); }
  else {
    // weather falling from a cloud
    const shower = /skur|by|askskur/.test(s);
    if (shower) sky(25, 6, 4); // a shower: the sun or moon peeks out behind the cloud
    cloud(set, 1, shower ? 7 : 5);
    if (/aska/.test(s)) { bolt(set); drops(set, 2); }
    else if (/snoblandat|regn-sno|sno-regn/.test(s)) { drops(set, n === 1 ? 1 : 2); flakes(set, n === 3 ? 3 : 2); }
    else if (/sno/.test(s)) flakes(set, n + 2);
    else drops(set, n === 1 ? 2 : n === 2 ? 4 : 7);
  }
  return { bmp, w: IW, h: IH };
}
