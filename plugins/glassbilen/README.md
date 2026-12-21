# glassbilen - Kommer glassbilen?

Kommer glassbilen i dag, när är den vid vårt närmaste stopp, och var är den
just nu? I pixelstil som ett tidigt 90-talsspel med en dos glamrock: tunga
metallbokstäver, nitade paneler på stenvägg, statusrad - och blixtar, stjärnor
och glitter. Egen pixelglassbil, ingen logga.

- Svaret: JA, I DAG! / JUST NU! / VAR HÄR I DAG / NEJ, INTE I DAG / INSTÄLLT /
  VINTERUPPEHÅLL
- Ditt stopp (gatan), avstånd hemifrån, nästa besök, besöket därefter,
  beräknad ankomst, hur långt turen kommit, närmaste bil
- En liten karta: hemma, stoppet, glassbilen och dagens rutt

Data: tjänsten Hitta glassbilen (hitta.hemglass.se) och API:t som dess karta
använder. Inget officiellt öppet API - kan ändras. Säljarens namn visas aldrig.

Hemmets position läses från GitHub-hemligheterna GLASS_LAT och GLASS_LON, så
adressen finns inte i det här öppna repot. Utan dem används Gråbo centrum.

Polling URL: https://hikmek.github.io/trmnl_plugins/glassbilen/data.json

Test: `GLASS_SAMPLE=prov.json GLASS_NOW=2027-06-15T14:20:00Z node plugins/glassbilen/fetch.mjs`
