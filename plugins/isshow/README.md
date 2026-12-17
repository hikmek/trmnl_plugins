# isshow - Årets julkort 2026

"Lilla Gråboli on Eyes": familjen som fem små Game Boy-figurer på den frusna
sjön en vinterkväll, med snöiga granar, stjärnor, månen, en flygande katt och
ett troll som diskret lurar bakom granarna. Titeln har ett eget taggigt
pixeltypsnitt (`title.mjs`). Bredvid står
kortets text i samma stil som Solsystemet.

- `scene.mjs` - sjön som 100x105 pixlar, gjord av vårt eget foto av sjön
  (inga personer på det). Själva fotot ligger inte i repot.
- `skaters.mjs` - figurerna, ritade efter kläderna på familjebilden (inga
  ansikten, inga namn) - inte själva fotot.
- `fetch.mjs` - ritar `public/isshow/show.png` (980x680, 1-bit) och `data.json`
- `template.liquid` - TRMNL-markup (Full)

Polling URL: https://hikmek.github.io/trmnl_plugins/isshow/data.json
