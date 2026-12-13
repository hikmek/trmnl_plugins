# forecast-gb

Today + the next 5 days for Gråbo on TRMNL, laid out like SMHI's app, in
Game Boy pixel style with your own weather drawings (from weather-gb's
`art/`) and chunky digital pixel digits for the big temperature. Sized for TRMNL X: one 980x680 1-bit picture.

## Top: today

- "Gråbo" and the date.
- Now: your drawing (the chunky `icons-week` set at 3x3 blocks), "Kl. 19",
  the temperature in digital Game Boy digits, "Känns som" and the weather name.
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

Up to 8 sources vote, hour by hour: SMHI, MET/Yr (locationforecast) and five
Open-Meteo models (ECMWF, ICON, GFS, MET Nordic, DMI - the last two reach
about 2.5 days), plus MET's radar nowcast for "now".

- Weather (drawing + name): majority; ties go to the source listed first.
  A period or day shows the wettest weather if it's wet for a good part of
  it (a third of the period, 3+ daytime hours), else the most common.
- Temperature, wind, gusts and mm: the middle value. "Känns som": wind chill
  from the voted temperature and wind (as SMHI) when it's cold and windy.
- Risk: the share of sources with at least 0.3 mm that day.
- MM: the lowest-highest day total among the sources.
- Electricity: Nord Pool SE3 via elprisetjustnu.se (today; tomorrow from ~13:00).

Fetched at most every ~15 min; a source that fails keeps its last data for up
to 6 hours. The picture is redrawn every run. The title bar shows how many
sources answered.

## TRMNL setup

New Private Plugin, strategy Polling, Polling URL
`https://hikmek.github.io/trmnl_plugins/forecast-gb/data.json`, Full markup
from `template.liquid`.
