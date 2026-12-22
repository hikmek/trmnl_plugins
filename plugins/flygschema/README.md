# flygschema - Landningar Landvetter

Spin-off of flyg: Landvetter's landings for the next 24 hours (Swedavia
FlightInfo API, GitHub secret SWEDAVIA_KEY, fetched by flyg at most every 30
minutes into public/flyg/state.json), and whether they will probably pass over
the house.

- KOMMER LANDNINGARNA ÖVER OSS NU? A guess from the last three hours: how many
  of the planes that landed came close over the house (within 5 km, under
  3 000 m). Which side they land from follows the wind, so it can change.
- The last four landings (did they come over us: "JA, sågs" / "nej"), then the
  coming landings: time (underlined if delayed), flight, from, status.

Must run after flyg in the workflow.
Polling URL: https://hikmek.github.io/trmnl_plugins/flygschema/data.json
