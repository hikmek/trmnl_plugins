# solsystem

Solen eller en planet om dagen, i Game Boy-pixelstil: Solen, Merkurius, Venus,
Jorden, Mars, Jupiter, Saturnus, Uranus, Neptunus - sedan runt igen (byter vid
midnatt, svensk tid).

Bredvid bilden: diameter, avstånd, år, dygn, månar, temperatur, storlek jämfört
med jorden och "Visste du?" om vad som krävs för att människor ska kunna bo där.

- `planets.mjs` - fakta och pixelritningar (egen tolkning, ingen nedladdad bild)
- `fetch.mjs` - ritar `public/solsystem/planet.png` (980x680, 1-bit) och `data.json`
- `template.liquid` - TRMNL-markup (Full)

Polling URL: https://hikmek.github.io/trmnl_plugins/solsystem/data.json

Test: `PLANET_INDEX=5 node plugins/solsystem/fetch.mjs` (0 = Solen).
