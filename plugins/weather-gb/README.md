# Plugin #7 - Game Boy weather (Gråbo)

TRMNL private plugin (Polling strategy), all Game Boy pixel art:

- **Top left - "nu":** the current weather for the next 0-120 minutes as your
  hand-drawn picture; next to it the heading, the clock and the temperature in
  your handwritten digits, and your handwritten name for the weather.
- **Under it - "kommande":** the coming weather - the first hour within
  +3..+8 h where the kind of weather changes (dry / rain / sleet / snow /
  fog), e.g. "23:00, Lätt regn, 1°". If nothing changes, it shows +8 h.
- The headings "nu" and "kommande" are put together from your own handwritten
  letters on the label sheets (see `HEADINGS` in `generate-art.mjs`).
- **Dagens mattegåta (not shown right now):** two Swedish math riddles a day for
  kids 8-12, made by `riddle.mjs`: "Lätt" (about 8-10: + and - stories,
  multiplication, sharing equally, change from a bill, x + 17 = 42, order
  of operations) and "Klurig" (about 10-12: think-of-a-number, 3x + 5 = 26,
  pizza slices, shopping with change, parentheses, a story with all four
  operations, a missing number in a box). The numbers are seeded by the date,
  so the riddles stay the same all day and change at midnight; the riddle
  types rotate so no two days in a row are alike. Every answer is checked to
  be a whole number. Yesterday's answers are shown at the bottom of the panel.
  Notation as in Swedish schools: · for times, / for division.
- **SVT Text-TV (not shown right now):** headlines from page 100, topped up with the
  inrikes (101) and utrikes (104) index pages, each with its page number -
  as many as fit, drawn by `news.mjs`. Source: texttv.nu's API, fetched with
  the weather (~every 15 min).
- **Nederbörd närmaste 90 min (right of the weather):** like Yr's graph, in
  Game Boy style (curve, grid and drop symbols in 2x2 blocks): MET Norway's
  radar nowcast, mm/h every 5 minutes, in three bands - svag (< 1 mm/h),
  måttlig (1-4), kraftig (> 4) - marked with an empty, half and full drop.
  Says "Ingen nederbörd" when it stays dry. `rain.mjs` draws one image per
  quarter for the next 2 hours, each from "Nu" = that quarter.
- **Temperature row (under the weather):** today's hourly temperature (solid
  line, °C scale on the left) and wind speed (dotted line, its own 0-N m/s
  scale noted top right) for Gråbo from Open-Meteo, with a box: temperature
  now, today's lowest/highest (with hours) and wind now / max. It shares the
  price curve's time axis exactly, so each hour lines up with its prices.
  Past hours are kept in data.json between runs, so a failed fetch doesn't
  blank the curve.
- **Electricity row (under the temperature):** a curve of the whole day, one bar
  per 15 minutes, with a price scale (öre/kWh), a tick every hour and a label
  every 3 hours, the current quarter marked with an arrow and past quarters
  dotted. Beside it a box with the price for the current 15 minutes, the
  spot price for the current hour (mean of its four quarters), today's
  average, lowest and highest (with times) and tomorrow's average once it's
  published (around 13:00; until then it says "kommer kl 13"). Nord Pool day-ahead prices for SE3, excl. VAT,
  from elprisetjustnu.se (free, no key); Lerum Energi's "rörligt kvartspris"
  follows these prices. `el.mjs` draws one image per quarter of the next
  24 h (`el/HHMM.png`) and every slot file points at the quarter it will be
  shown in, so the price ticks over every 15 minutes.
- The riddle and Text-TV panels are still drawn and published (`riddle_url`,
  `news_url`) but left out of the Full template for now.
- **Food band (bottom):** "Idag" and "Imorgon" - the school's vegetarian
  lunch on school days, the family's hemmamat on weekend days:
  Mon-Thu skolmat + skolmat, Fri skolmat + hemmamat (lördag), Sat hemmamat +
  hemmamat, Sun hemmamat + skolmat (måndag). Data from the lunch-lerum
  ("Matn") plugin, incl. its per-word food icons. Drawn by `food.mjs` as two
  ready-made pixel images, rebuilt on every run.
- Riddle, news, electricity and food text use a bitmap pixel font (GNU Unifont 8x16, SIL OFL,
  subset in `font/unifont-8x16.json`, drawn by `pixeltext.mjs`).
- **Title bar:** Gråbo, how many weather sources answered, and when the data was
  last updated.

Quadrant view: "nu" on the left, "kommande" on the right (no riddles or food
band - too little room).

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

Run them by hand when the drawings change:

```powershell
node plugins/weather-gb/generate-art.mjs
```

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
  "riddle_url": ".../weather-gb/riddle/riddle.png?v=...",   // drawn riddle panel
  "news_url":   ".../weather-gb/news/news.png?v=...",       // drawn Text-TV panel
  "el_url":     ".../weather-gb/el/2130.png?v=...",         // electricity panel for this slot's quarter
  "food_today":    { "url": ".../weather-gb/food/food-1.png?v=...", "kind": "skolmat", ... },
  "food_tomorrow": { "url": ".../weather-gb/food/food-2.png?v=...", "kind": "hemmamat", ... }
}
```

## Local test

```powershell
node plugins/weather-gb/fetch.mjs
```

## Week screen (weather-gb-week)

A second TRMNL private plugin shows the week's weather for Gråbo on its own
screen. It polls the same slot files as weather-gb (same Polling URL), with
`template.week.liquid` as its Full markup. The picture (`week/week.png`,
drawn by `week.mjs` every run) has one row per day for 7 days: Idag /
Imorgon / weekday + date, your weather drawing and handwritten name (1 Game
Boy pixel = 1 screen pixel), high / low in your handwritten digits (2x2
blocks), precipitation (mm) and max wind (m/s) in the doubled pixel font.
Data: Open-Meteo's daily forecast (weather code -> the hand-drawn statuses,
max/min temperature, precipitation sum, max wind).

