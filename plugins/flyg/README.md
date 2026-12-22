# flyg - Kommer flygplan?

Planes flying over the house, in Game Boy pixels with a dash of glam rock.

- The plane nearest the house: a big pixel picture of its kind (airliner,
  widebody, regional jet, turboprop, business jet, small plane, helicopter),
  flight, airline, route, height, speed, distance and direction.
- Facts about the type: maker, seats, range (typical, rounded figures).
- VAR ÄR PLANET? a radar map, 50 km around the house, with each plane's course.
- Statistics for today and in total: every plane within 50 km, and those that
  were "nära över huset" - within 5 km and under 3 000 m, close enough to see
  and hear. Today counts from midnight: each completed half hour is read from
  adsb.lol's heatmap history (every plane's position every 10 seconds), so
  planes passing between runs are counted too. The picture is made at most
  every 15 minutes (runs in between keep the published files).

Data: adsb.lol (open ADS-B network, ODbL; fallback opendata.adsb.fi), routes
from adsb.lol routeset. No key. Home from the GitHub secrets GLASS_LAT /
GLASS_LON (or FLYG_LAT / FLYG_LON).

Polling URL: https://hikmek.github.io/trmnl_plugins/flyg/data.json
Markup: template.liquid

Test: FLYG_SAMPLE=sample.json FLYG_STATE=state.json FLYG_NOW=2026-12-22T07:30:00Z node plugins/flyg/fetch.mjs
