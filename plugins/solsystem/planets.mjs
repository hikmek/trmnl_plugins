// solsystem: the Sun and the 8 planets, one a day, Game Boy style - a shaded pixel
// sphere (ordered dither, light from the left) with each planet's typical
// features, a star field, and facts in Swedish.
//
// Each draw paints on a coarse 1-bit grid of GW x GH Game Boy pixels
// (fetch.mjs blows every one up to 3x3 screen pixels).

// Drawing coordinates are in a 200 x 210 space, but every pixel lands on a
// chunkier 100 x 105 Game Boy grid (fetch.mjs blows each up to 6x6).
export const GW = 100;
export const GH = 105;
const S = 2; // drawing units per Game Boy pixel

// 2x2 ordered pattern on the chunky grid: only 5 flat tones (white, light,
// checker, dark, black) - like the few shades of a Game Boy screen
const BAYER = [
  [0.1, 0.6],
  [0.85, 0.35],
];
const tone = (b, x, y) => {
  const q = b > 0.8 ? 1 : b > 0.55 ? 0.7 : b > 0.32 ? 0.5 : b > 0.12 ? 0.25 : 0;
  return q > BAYER[((y % 2) + 2) % 2][((x % 2) + 2) % 2];
};

const set = (c, x, y, v = 1) => {
  x = Math.floor(x / S);
  y = Math.floor(y / S);
  if (x >= 0 && y >= 0 && x < GW && y < GH) c.px[y * GW + x] = v;
};

// stars: deterministic sprinkle, a few bigger ones
function stars(c, seed) {
  let s = seed;
  const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < 45; k++) set(c, r() * 200, r() * 210);
  for (let k = 0; k < 5; k++) {
    const x = r() * 200, y = r() * 210;
    set(c, x, y); set(c, x - S, y); set(c, x + S, y); set(c, x, y - S); set(c, x, y + S);
  }
}

// Draw a lit sphere. albedo(u, v) -> 0..1 surface brightness, where u is
// longitude (-1..1 across the visible face) and v latitude (-1..1).
// tilt rotates the surface pattern (for Uranus).
function sphere(c, cx, cy, R, albedo, { tilt = 0, light = [-0.75, -0.35, 0.56] } = {}) {
  const L = Math.hypot(...light);
  const [lx, ly, lz] = light.map((v) => v / L);
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  for (let y = -R; y <= R; y++)
    for (let x = -R; x <= R; x++) {
      const d2 = x * x + y * y;
      if (d2 > R * R) continue;
      const nx = x / R, ny = y / R, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      // shading: diffuse + a little ambient
      const lit = Math.max(0, nx * lx + ny * ly + nz * lz);
      // surface coordinates (rotated for tilt)
      const u = nx * ct - ny * st, v = nx * st + ny * ct;
      const a = albedo(u, v, nz);
      const b = Math.min(1, lit * 1.15) * a;
      const px = cx + x, py = cy + y;
      // lit pixel = paper (0), dark pixel = ink (1)
      set(c, px, py, tone(b, Math.floor(px / S), Math.floor(py / S)) ? 0 : 1);
    }
  // solid black outline, the classic sprite look
  for (let k = 0; k < 720; k++) {
    const a = (k * Math.PI) / 360;
    set(c, cx + Math.cos(a) * (R + 1), cy + Math.sin(a) * (R + 1));
  }
}

// helpers for surface patterns
const noise = (x, y) => {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = (x, y, f = 4) => {
  const X = Math.floor(x * f), Y = Math.floor(y * f), fx = x * f - X, fy = y * f - Y;
  const a = noise(X, Y), b = noise(X + 1, Y), c2 = noise(X, Y + 1), d = noise(X + 1, Y + 1);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * sx + (c2 - a) * sy + (a - b - c2 + d) * sx * sy;
};
const fbm = (x, y) => (smooth(x, y, 3) * 0.55 + smooth(x, y, 7) * 0.3 + smooth(x, y, 15) * 0.15);

// rings (front and back halves) for Saturn / Uranus
function rings(c, cx, cy, rx, ry, bands, { back }) {
  for (let y = -ry * 1.2; y <= ry * 1.2; y++)
    for (let x = -rx * 1.2; x <= rx * 1.2; x++) {
      const d = Math.hypot(x / rx, y / ry);
      const isBack = y < 0;
      if (isBack !== back) continue;
      for (const [r0, r1, density] of bands) {
        if (d >= r0 && d <= r1) {
          const px = cx + x, py = cy + y;
          set(c, px, py, tone(density, Math.floor(px / S), Math.floor(py / S)) ? 0 : 1);
        }
      }
    }
}

// Planet size relative to Earth for the small comparison
export const PLANETS = [
  {
    name: "Solen", star: true, nr: 0, diameter: "1 392 700 km", earths: 109, distance: "150 miljoner km från jorden",
    year: "ca 230 miljoner år (ett varv runt Vintergatan)", day: "ca 25 dygn vid ekvatorn", moons: "8 planeter", temp: "ca 5 500 °C på ytan, 15 miljoner °C i kärnan",
    fact: "Ingen kan bo på en stjärna - men utan den kan ingen bo någonstans. Solens ljus och värme ger oss mat, väder och liv, och den kommer att lysa i ungefär fem miljarder år till.",
    draw: (c) => {
      stars(c, 99);
      const cx = 100, cy = 105, R = 78;
      // rays
      for (let k = 0; k < 24; k++) {
        const a = (k * Math.PI) / 12;
        const r1 = R + 8, r2 = R + (k % 2 ? 18 : 26);
        for (let t = r1; t <= r2; t++) for (let w = -1; w <= 1; w++) set(c, cx + Math.cos(a) * t - Math.sin(a) * w, cy + Math.sin(a) * t + Math.cos(a) * w);
      }
      sphere(c, cx, cy, R, (u, v) => {
        let a = 0.9 + (fbm(u * 3 + 2, v * 3) - 0.5) * 0.35; // granulation
        for (const [x, y, r] of [[0.2, -0.1, 0.09], [0.28, -0.05, 0.05], [-0.35, 0.3, 0.07]]) if (Math.hypot(u - x, v - y) < r) a = 0.1; // sunspots
        return a;
      }, { light: [0, 0, 1] });
    },
  },
  {
    name: "Merkurius", nr: 1, diameter: "4 879 km", earths: 0.38, distance: "58 miljoner km (0,39 AE)",
    year: "88 dygn", day: "176 dygn (soldygn)", moons: "Inga", temp: "-180 till +430 °C",
    fact: "Ingen luft att andas och ingen atmosfär som skyddar mot solens strålning. En bas skulle behöva ligga under marken eller i kratrar vid polerna, där det är ständig skugga - och där det finns is.",
    draw: (c) => {
      stars(c, 11);
      const cx = 100, cy = 100, R = 62;
      sphere(c, cx, cy, R, (u, v) => {
        let a = 0.62 + (fbm(u + 3, v + 1) - 0.5) * 0.5;
        for (const [x, y, r] of [[-0.3, -0.2, 0.18], [0.25, 0.3, 0.13], [-0.05, 0.5, 0.1], [0.4, -0.35, 0.09], [-0.55, 0.25, 0.08]]) {
          const d = Math.hypot(u - x, v - y);
          if (d < r) a -= 0.35;
          else if (d < r + 0.04) a += 0.25;
        }
        return a;
      });
    },
  },
  {
    name: "Venus", nr: 2, diameter: "12 104 km", earths: 0.95, distance: "108 miljoner km (0,72 AE)",
    year: "225 dygn", day: "243 dygn (snurrar baklänges)", moons: "Inga", temp: "ca +465 °C",
    fact: "Marken är hetare än en pizzaugn och trycket som 900 meter under havet. Men 50 km upp i molnen är tryck och temperatur nästan som här - forskare har skissat på svävande städer där.",
    draw: (c) => {
      stars(c, 22);
      sphere(c, 100, 100, 74, (u, v) => 0.8 + Math.sin(v * 9 + Math.sin(u * 4) * 1.6) * 0.15 + (fbm(u * 2, v) - 0.5) * 0.2);
    },
  },
  {
    name: "Jorden", nr: 3, diameter: "12 742 km", earths: 1, distance: "150 miljoner km (1 AE)",
    year: "365,25 dygn", day: "24 timmar", moons: "1 - Månen", temp: "ca +15 °C i snitt",
    fact: "Precis lagom: flytande vatten, luft med syre och ett magnetfält och ozonlager som skyddar mot strålning. Allt det som måste byggas på konstgjord väg överallt annars.",
    draw: (c) => {
      stars(c, 33);
      sphere(c, 100, 100, 76, (u, v) => {
        const land = fbm(u * 1.3 + 5, v * 1.3 + 2) > 0.56;
        const cloud = Math.sin(v * 7 + u * 3 + fbm(u, v) * 6) > 0.86;
        const ice = Math.abs(v) > 0.86;
        if (cloud || ice) return 1;
        return land ? 0.95 : 0.4;
      });
      // the Moon, small, top right
      sphere(c, 172, 32, 14, (u, v) => 0.75 - (fbm(u + 9, v) > 0.6 ? 0.3 : 0));
    },
  },
  {
    name: "Mars", nr: 4, diameter: "6 779 km", earths: 0.53, distance: "228 miljoner km (1,52 AE)",
    year: "687 dygn", day: "24 timmar 37 minuter", moons: "2 - Phobos och Deimos", temp: "ca -60 °C i snitt",
    fact: "Luften är tunn koldioxid - under en procent av jordens tryck. Här krävs rymddräkt, täta hus, växthus för mat och skydd mot strålning, gärna under jord. Det finns is att göra vatten av. Resan tar omkring ett halvår.",
    draw: (c) => {
      stars(c, 44);
      sphere(c, 100, 100, 66, (u, v) => {
        if (v < -0.82) return 1; // polar cap
        let a = 0.66 + (fbm(u + 1, v + 7) - 0.5) * 0.7;
        if (Math.abs(v - 0.05) < 0.06 && u > -0.4 && u < 0.5) a -= 0.35; // Valles Marineris-like canyon
        return a;
      });
    },
  },
  {
    name: "Jupiter", nr: 5, diameter: "139 820 km", earths: 11.0, distance: "778 miljoner km (5,2 AE)",
    year: "11,9 år", day: "9 timmar 56 minuter", moons: "Över 90", temp: "ca -110 °C vid molntopparna",
    fact: "Ingen fast mark att stå på, och strålningen runt planeten skulle döda en människa på kort tid. Bästa chansen är månen Callisto, som ligger utanför de värsta strålningsbältena.",
    draw: (c) => {
      stars(c, 55);
      sphere(c, 100, 104, 84, (u, v) => {
        const band = Math.sin(v * 13 + Math.sin(u * 5 + v * 3) * 0.6);
        let a = band > 0.25 ? 0.95 : band > -0.35 ? 0.6 : 0.35;
        const spot = Math.hypot((u - 0.25) / 0.22, (v - 0.32) / 0.11);
        if (spot < 1) a = 0.25;
        else if (spot < 1.35) a = 1;
        return a;
      });
    },
  },
  {
    name: "Saturnus", nr: 6, diameter: "116 460 km", earths: 9.1, distance: "1,43 miljarder km (9,5 AE)",
    year: "29,4 år", day: "10 timmar 33 minuter", moons: "Flest av alla planeter", temp: "ca -140 °C vid molntopparna",
    fact: "Ingen yta att bo på. Men månen Titan har tjock luft - där skulle du klara dig utan tryckdräkt, bara med syrgas och mycket varma kläder. Kallt: runt -180 °C, med sjöar av flytande metan.",
    draw: (c) => {
      stars(c, 66);
      const cx = 100, cy = 105, rx = 96, ry = 26;
      const bands = [[0.62, 0.74, 0.55], [0.76, 0.92, 0.9], [0.95, 1.0, 0.6]];
      rings(c, cx, cy, rx, ry, bands, { back: true });
      sphere(c, cx, cy, 52, (u, v) => 0.85 + Math.sin(v * 11) * 0.12);
      // shadow of the planet on the rings, then the front half of the rings
      rings(c, cx, cy, rx, ry, bands, { back: false });
      for (let x = 30; x < 52; x++) for (let y = 0; y < 8; y++) set(c, cx + x, cy + y + 2);
    },
  },
  {
    name: "Uranus", nr: 7, diameter: "50 724 km", earths: 4.0, distance: "2,87 miljarder km (19,2 AE)",
    year: "84 år", day: "17 timmar 14 minuter (baklänges)", moons: "Fler än 25", temp: "ca -195 °C",
    fact: "Ingen fast yta, och kallt som få platser i solsystemet. Eftersom planeten ligger på sidan blir det årstider på 21 år med ständigt ljus - eller mörker. Radiosignaler hem tar över 2,5 timmar.",
    draw: (c) => {
      stars(c, 77);
      const cx = 100, cy = 100;
      // thin, nearly vertical rings (the planet lies on its side)
      for (let k = 0; k < 360 * 2; k++) {
        const a = (k * Math.PI) / 360;
        for (const r of [74, 80]) {
          const x = Math.cos(a) * r * 0.32, y = Math.sin(a) * r;
          if (!(x > 0 && Math.hypot(x, y) < 56)) set(c, cx + x, cy + y);
        }
      }
      sphere(c, cx, cy, 56, (u, v) => 0.82 + Math.sin(u * 8) * 0.06, { tilt: Math.PI / 2 });
    },
  },
  {
    name: "Neptunus", nr: 8, diameter: "49 244 km", earths: 3.9, distance: "4,5 miljarder km (30,1 AE)",
    year: "164,8 år", day: "16 timmar 6 minuter", moons: "Fler än 15", temp: "ca -200 °C",
    fact: "Ingen yta, och vindar på över 2 000 km/h. Månen Triton är omkring -235 °C med gejsrar av kväve. Ett meddelande hem tar över fyra timmar - och ett svar lika länge till.",
    draw: (c) => {
      stars(c, 88);
      sphere(c, 100, 100, 70, (u, v) => {
        let a = 0.62 + Math.sin(v * 8 + u) * 0.1;
        if (Math.hypot((u + 0.2) / 0.2, (v - 0.2) / 0.11) < 1) a = 0.2; // a dark storm
        if (Math.abs(v + 0.35 - u * 0.1) < 0.03 && u > -0.3 && u < 0.4) a = 1; // white cloud streak
        return a;
      });
    },
  },
];
