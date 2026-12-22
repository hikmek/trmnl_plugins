# flyghistorik - Flyghistorik

Spin-off of flyg: how the air traffic changes over time, in the same Game Boy +
glam rock look.

- Table: landings per month at Göteborg Landvetter, the last three years, with
  the change against the year before (Transportstyrelsen, "Landningsfrekvens
  per flygplats", all traffic). Built-in figures 2024 - Nov 2026; each run also
  reads newer Excel files from Transportstyrelsen's statistics page.
- Trend curve: every month since January 2024 plus a 12-month average.
- The house's own count per week this year, from the flyg plugin (planes within
  25 km, seen on the runs about every 5 minutes). Starts 2026-12-22; the days
  are kept in public/flyghistorik/history.json. Must run after flyg.

Polling URL: https://hikmek.github.io/trmnl_plugins/flyghistorik/data.json
Markup: template.liquid

Test: FLYGH_OFFLINE=1 FLYGH_HISTORY=history.json FLYGH_STATE=state.json node plugins/flyghistorik/fetch.mjs
