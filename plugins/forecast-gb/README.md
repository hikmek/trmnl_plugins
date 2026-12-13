# forecast-gb

Today + the next 5 days for Gråbo on TRMNL, laid out like SMHI's app, in
Game Boy pixel style with your own weather drawings (from weather-gb's
`art/`) and handwritten digits. Sized for TRMNL X: one 980x680 1-bit picture.

## Top: today

- "Gråbo" and the date.
- Now: your drawing (the chunky `icons-week` set at 3x3 blocks), "Kl. 19",
  the temperature in your handwritten digits and "Känns som".
- Four periods from the current one (Kväll 18-24, Natt 0-6, Fm 6-12,
  Em 12-18): drawing, temperature, känns som, a pixel wind arrow (pointing
  where the wind blows, like SMHI's), wind (gusts) in m/s and mm. The
  drawing is the wettest weather in the period, else the one mid-period.
- Today's electricity price (SE3, öre/kWh excl. VAT): lowest, average, highest.

## Below: the next 5 days

Day and date, drawing (the coarse `icons-small` set at 2x2), lowest / highest
temperature, wind direction + arrow + max wind (gusts), precipitation risk,
mm range (lowest-highest of ECMWF, ICON, GFS, MET and DMI), sunrise / sunset
and the electricity price (lowest-highest, average). Nord Pool publishes
tomorrow's prices around 13:00 - later days have none yet ("–").

## Data

Open-Meteo (best match - MET Nordic for Sweden) for the weather, its
multi-model daily precipitation for the mm range, elprisetjustnu.se for the
prices. Fetched at most every ~15 min; the picture is redrawn every run (so
the hour and periods stay right). All raw data is kept in `data.json`.

## TRMNL setup

New Private Plugin, strategy Polling, Polling URL
`https://hikmek.github.io/trmnl_plugins/forecast-gb/data.json`, Full markup
from `template.liquid`.
