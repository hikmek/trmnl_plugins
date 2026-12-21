# nobel

Ett år med Nobelpriset i veckan. Måndag-lördag en kategori om dagen (fysik,
kemi, medicin, litteratur, fred, ekonomi) med pristagarna och fakta om dem
(född, ålder, död, andel av priset, var de verkade), kommitténs motivering och
fakta om priset (prissumma, i dagens pengar, utdelningsdatum). Söndag: hela
året på en sida. Börjar med 1901 och tar nästa år varje måndag, runt igen
efter senaste utdelade år.

Varje kategoridag har en egen pixelbild av det som belönades - ett trettiotal
egna motiv (svart hål, atom, DNA, virus, duva, vetekorn ...) som väljs efter
orden i kommitténs motivering (`motifs.mjs`), och fakta om priset: summa, värde
i dag, utdelningsdatum, nummer i ordningen, antal pristagare och år utan pris.

Varannan vecka (vit bakgrund): Ig Nobelpriset - forskning som först får en att
skratta och sedan att tänka. Egen räknare från 1991 och framåt (36 år, 361
priser i `ignobel.mjs`, sammanställda från Wikipedias lista - beskrivningarna
är egna korta sammanfattningar på svenska). Måndag-lördag ett eller två priser
om dagen med egen bild, söndag hela året. Nobel och Ig Nobel varvas, så varje
Nobelår visas en vecka av två.

Stil: tidiga 90-talets förstapersonsskjutare - tunga metallbokstäver, nitade
metallpaneler på en stenvägg och en statusrad längst ner (år, priser,
pristagare, vecka, nästa år). Egna ritningar, inget från något spel.

Data: Nobelstiftelsens öppna API, https://api.nobelprize.org/2.1/nobelPrizes
(ingen nyckel). Hämtas när året byts, annars återanvänds `prizes.json`.

Polling URL: https://hikmek.github.io/trmnl_plugins/nobel/data.json

Test: `NOBEL_YEAR=1921 NOBEL_DAY=0..6 node plugins/nobel/fetch.mjs` (6 = hela året),
`NOBEL_IG=2000 NOBEL_DAY=0..6 ...` för en Ig Nobel-vecka.
