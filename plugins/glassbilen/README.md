# glassbilen - Kommer glassbilen?

Kommer glassbilen i dag, när är den vid vårt närmaste stopp, och var är den
just nu? I söt japansk glasspixelstil (kawaii): runda stickade paneler på
prickig bakgrund, pösiga bokstäver, アイス (aisu, glass) på katakana, en egen
leende glassbil med mjukglass på taket (ingen logga), små glassvänner som blir
glada eller ledsna med svaret, hjärtan, gnistor och en kaomoji.

- Svaret: JA, I DAG! / JUST NU! / VAR HÄR I DAG / NEJ, INTE I DAG / INSTÄLLT /
  VINTERUPPEHÅLL
- Ditt stopp (gatan), avstånd hemifrån, nästa besök, besöket därefter,
  beräknad ankomst, hur långt turen kommit, närmaste bil
- En liten karta: hemma, stoppet, glassbilen och dagens rutt

Vid vinteruppehåll hos oss: svaret blir NEJ, och pluginen visar det närmaste
stoppet som fortfarande körs - gata, avstånd hemifrån och nästa besök - med en
streckad linje dit på kartan. API:t ger stopp nära mitten av rutan man frågar
om, så pluginen söker i små rutor i en spiral utåt; den stora sökningen görs
en gång per dag och sparas i `state.json`.

Data: tjänsten Hitta glassbilen (hitta.hemglass.se) och API:t som dess karta
använder. Inget officiellt öppet API - kan ändras. Säljarens namn visas aldrig.

Hemmets position läses från GitHub-hemligheterna GLASS_LAT och GLASS_LON, så
adressen finns inte i det här öppna repot. Utan dem används Gråbo centrum.

Polling URL: https://hikmek.github.io/trmnl_plugins/glassbilen/data.json

Test: `GLASS_SAMPLE=prov.json GLASS_NOW=2027-06-15T14:20:00Z node plugins/glassbilen/fetch.mjs`
