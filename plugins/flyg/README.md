# flyg - Kommer flygplan?

Planes flying over the house, in Game Boy pixels with a dash of glam rock.

- The plane nearest the house: a big pixel picture of its kind (airliner,
  widebody, regional jet, turboprop, business jet, small plane, helicopter),
  flight, airline, route, height, speed, distance and direction.
- Facts about the type: maker, seats, range (typical, rounded figures).
- VAR ÄR PLANET? a radar map, 25 km around the house, with each plane's heading.
- Statistics for today and in total (lowest, highest, fastest, closest, most
  common airline and type). They count the planes seen within 25 km on each
  run of the workflow (about every 5 minutes), so a plane that passes between
  two runs is not counted.

Data: adsb.lol (open ADS-B network, ODbL; fallback opendata.adsb.fi), routes
from adsb.lol routeset. No key. Home from the GitHub secrets GLASS_LAT /
GLASS_LON (or FLYG_LAT / FLYG_LON).

Polling URL: https://hikmek.github.io/trmnl_plugins/flyg/data.json
Markup: template.liquid

Test: FLYG_SAMPLE=sample.json FLYG_STATE=state.json FLYG_NOW=2026-12-22T07:30:00Z node plugins/flyg/fetch.mjs
