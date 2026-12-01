# Plugin #7 - Game Boy weather (Gråbo)

TRMNL private plugin (Polling strategy), all Game Boy pixel art:

- **Left - "nu":** the clock (your handwritten digits), the current weather for
  the next 0-120 minutes as your hand-drawn picture, your handwritten name for
  it underneath, and the temperature in handwritten digits.
- **Middle:** a random drawing by the kids, changing every 15 minutes, never the
  same drawing twice in a row.
- **Right - "kommande":** the coming weather - the first hour within +3..+8 h
  where the kind of weather changes (dry / rain / sleet / snow / fog), e.g.
  "23:00, Lätt regn, 1°". If nothing changes, it shows +8 h.
- The headings "nu" and "kommande" are put together from your own handwritten
  letters on the label sheets (see `HEADINGS` in `generate-art.mjs`).
- **Food band (bottom):** "Idag" and "Imorgon" - the school's vegetarian
  lunch on school days, the family's hemmamat on weekend days:
  Mon-Thu skolmat + skolmat, Fri skolmat + hemmamat (lördag), Sat hemmamat +
  hemmamat, Sun hemmamat + skolmat (måndag). Data from the lunch-lerum
  ("Matn") plugin, incl. its per-word food icons. Drawn by `food.mjs` as two
  ready-made pixel images in a bitmap pixel font (GNU Unifont 8x16, SIL OFL,
  subset in `font/unifont-8x16.json`), rebuilt on every run.
- **Title bar:** Gråbo, how many weather sources answered, and when the data was
  last updated.

Quadrant view: "nu" on the left, "kommande" on the right (no kids' drawing,
no food band - too little room).

## Weather sources (voted)

Every source that answers is used; any of them can fail without breaking the
plugin:

| Source | What |
|---|---|
| MET Norway nowcast | radar-based, right now |
| MET Norway locationforecast (Yr) | hourly |
| SMHI snow1g | hourly |
| Open-Meteo ECMWF, DWD ICON, NOAA GFS, MET Nordic, DMI HARMONIE | hourly, one request per model |

Each source's forecast is mapped to your 26 statuses, then voted feature by
feature: precipitation needs a majority, its type is the most common one,
intensity is the median, thunder needs a third of the sources, cloud cover is
the median. Temperature is the median of all sources.

The weather is fetched at most every 15 minutes; runs in between republish the
last data.

### Every 15 minutes, 24/7

GitHub's own schedule (`*/5` in the workflow) is best effort - runs can be
delayed or skipped for hours. So an external "alarm clock" triggers the
workflow every 15 minutes through GitHub's API (`repository_dispatch`,
event type `tick`):

- Service: cron-job.org (free), every 15 minutes
- `POST https://api.github.com/repos/hikmek/trmnl_plugins/dispatches`
- Headers: `Accept: application/vnd.github+json`,
  `Authorization: Bearer <token>`, `X-GitHub-Api-Version: 2022-11-28`
- Body: `{"event_type":"tick"}`
- Token: a fine-grained personal access token for **only** this repository,
  permission **Contents: Read and write** (nothing else).

## TRMNL setup

Create a **Private Plugin**:

- Strategy: **Polling**
- Polling URL (exactly like this, Liquid included):
  `https://hikmek.github.io/trmnl_plugins/weather-gb/slots/{{ "now" | date: "%H%M" }}.json`
- Refresh rate: **15 minutes**
- Markup, Full tab: `template.liquid`; Quadrant tab: `template.quadrant.liquid`

The time in the polling URL makes every poll fetch a different file, so TRMNL
redraws (and the clock updates) on every refresh even when GitHub's scheduled
workflow is late - same trick as the pictures plugin.

## The art

| Script | Makes | From |
|---|---|---|
| `generate-art.mjs` | `art/icons/*`, `art/labels/*`, `art/glyphs/*`, `art/headings/*`, `art/statuses.json` | your sheets in `art/source/` + the clock digits from `plugins/pictures/digits` |
| `generate-kids.mjs` | `kids/kid-1.png` ... | phone photos in `kids/source/` (not in git) |

Run them by hand when the drawings change:

```powershell
node plugins/weather-gb/generate-art.mjs
node plugins/weather-gb/generate-kids.mjs
```

**Adding a kids' drawing:** put the photo in `kids/source/` and add a line to
`DRAWINGS` in `generate-kids.mjs` with a crop box (just the drawing), `turn` if
it was drawn sideways, `erase` boxes for anything to blank out (names,
writing), and `mode`: `"line"` for pen/marker drawings, `"tone"` for coloured
pictures. Everything comes out pure black and white.

## Data (`slots/HHMM.json`)

```jsonc
{
  "generated_at": "2026-11-28T19:55:00.000Z",
  "location": "Gråbo",
  "sources": ["MET nowcast", "MET (Yr)", "SMHI", "Open-Meteo ECMWF", ...],
  "source_count": 8,
  "digits_url": ".../weather-gb/glyphs",
  "now":   { "status": "halvklart", "text": "Halvklart", "icon_url": "...", "label_url": "...", "temp": -1, "temp_glyphs": ["...minus.png", "...1.png", "...degree.png"] },
  "later": { "status": "latt-regn", "text": "Lätt regn", "time": "23:00", "time_glyphs": [...], "temp": 1, ... },
  "slot": "1955",
  "kid_side": "left",           // left | right | none
  "kid_url": ".../weather-gb/kids/kid-2.png"
}
```

## Local test

```powershell
node plugins/weather-gb/fetch.mjs
```
