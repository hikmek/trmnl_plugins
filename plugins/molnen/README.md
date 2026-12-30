# molnen - Dödsrikets moln

Hur molnen rör sig över Gråbo och förbi vårt hus, i samma stil som
Dödsrikets väder: art deco, film noir och Day of the Dead i pixlar - svart
band med solfjäder och egna deco-bokstäver, deco-ramar, små dödskallar,
svarta deco-rutor och tunga moln med randig skuggning. Allt är egen grafik
(inga figurer, loggor eller bilder från något spel). Rapporten slutar med en
noir-replik ur Dödsrikets egna repliker (`../dodsriket/lines.mjs`).

- Stora kartan: ca 60 x 60 km runt Gråbo i 135 x 135 rutor (4 x 4 px), sjöar,
  stora vägar och järnväg från OpenStreetMap (`basemap.mjs`), och molnen just
  nu från satelliten. Tjocka/höga moln (kalla toppar i IR) har täta ränder, tunna
  låter kartan synas igenom.
- Banan: streck längs molnens rörelse genom huset, en romb var
  10:e minut från -60 till +60 min, och en pil åt det håll de drar. ETA:
  när nästa moln (eller nästa glugg) når huset, med en flagga på banan där
  den kanten är nu.
- Höger: senaste timmen (satellit, -60 / -30 min / senaste bilden) och
  prognos de tre kommande timmarna (MET Nordic), samt vad det betyder vid
  huset.

Huset visas bara ungefär: en ring på ca 500 m, flyttad 150-350 m från den
verkliga platsen, eftersom bilden är offentlig. Positionen kommer från
hemligheterna GLASS_LAT / GLASS_LON (samma som glassbilen) och skrivs aldrig ut.

Data (ingen nyckel):
- EUMETSAT EUMETView WMS: MTG-I FCI IR 10,5 µm var 10:e minut och MSG:s
  molnmask var 15:e minut.
- Rörelsen: satellitens två senaste IR-bilder (20 min isär) jämförs över ca
  200 x 200 km. Går det inte (jämnt molntäcke) används vinden på 850 hPa
  från Open-Meteo.
- Prognos: MET Nordic (MET Norway) via Open-Meteo, molnighet i 8 x 8 punkter.
  Vägrar Open-Meteo (de begränsar GitHubs delade servrar) hämtas den direkt
  från api.met.no i 5 x 5 punkter. Prognosen hämtas högst var 50:e minut och
  sparas i forecast.json mellan körningarna (ingen husposition i den).

Ritas högst var 9:e minut (exit 3 = hoppade över).

Polling URL: https://hikmek.github.io/trmnl_plugins/molnen/data.json

Test utan nät: `MOLNEN_MOCK=1 MOLNEN_NOW=2026-12-27T08:30:00Z node plugins/molnen/fetch.mjs`
