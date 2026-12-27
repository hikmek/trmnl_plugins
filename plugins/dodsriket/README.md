# dodsriket - Dödsrikets väder

Vädret i Lilla Gråboli som en noir-väderrapport från de dödas land, i Game
Boy-pixelstil med Day of the Dead, art deco och film noir som förebild (egna
figurer, inga figurer från något spel).

- Överst: "DÖDSRIKETS VÄDER" i egna art deco-bokstäver med solfjäder bakom.
- Vänster: dagens reporter - sju egna skelettfigurer som turas om, en per dag
  (Don Huesos, La Catrina, Pepe Taxi, Kapten Revben, Maestro Tangent,
  Nattvakten Knota, Lilla Skallen). Rekvisitan följer vädret: paraply (regn,
  skurar, åska), halsduk (snö), solglasögon (klart), lykta (dimma),
  kvällstidning (mulet). Sol eller måne efter solens verkliga läge.
- Höger: nu, känns som, väderikonen och bredvid den månens fas i kväll
  (räknas fram ur datumet: nymåne, ny skära, halvmåne, växande, fullmåne,
  avtagande, nedan). Vid fullmåne pratar reportern om månen i stället för
  vädret (14 egna fullmånerepliker i `fetch.mjs`). Sedan väder, en noir-replik (112 egna i `lines.mjs`, 14 per
  vädertyp, byter var tredje timme), kväll/natt/fm/em och 5 dagar.

Under figuren: elpriset i SE3 i dag (låg, snitt, hög), i morgon när det är
publicerat, och en replik med mörk humor efter prisnivån - minuspris,
billigt, normalt, dyrt, skyhögt - 12 per nivå (60 i `lines.mjs`).

Väderikonerna är egna, i art deco-noir (`icons.mjs`): solfjädersol, måne
med stjärnor på natten, tunga moln med randig skuggning, snedregn, sexuddiga
snöflingor, sicksackblixt och dimband.

Data: prognosen från forecast-gb (8 källor), som skriver
`public/forecast-gb/model.json` - därför körs dodsriket efter forecast-gb.

Polling URL: https://hikmek.github.io/trmnl_plugins/dodsriket/data.json

Test: `DODSRIKET_SAMPLE=prov.json DODSRIKET_CAST=0..6 DODSRIKET_NOW=2027-01-22T20:00:00Z node plugins/dodsriket/fetch.mjs`
(`DODSRIKET_NOW` sätter klockan, till exempel för att se en fullmåne)
