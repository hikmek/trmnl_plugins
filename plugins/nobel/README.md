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

Stil: filmiska Amiga-äventyr från tidigt 90-tal med platta polygoner - ett
grovpixlat främmande landskap med klippspiror, en jätteplanet med ring och
två månar, svarta paneler med tunna ljusa ramar och avfasade hörn, och raka
pixelbokstäver. Bildrutan visar motivet framför ett eget landskap
(`style.mjs`, delas med ignobel). Egna ritningar, inget från något spel.

Data: Nobelstiftelsens öppna API, https://api.nobelprize.org/2.1/nobelPrizes
(ingen nyckel). Hämtas när året byts, annars återanvänds `prizes.json`.

Polling URL: https://hikmek.github.io/trmnl_plugins/nobel/data.json

Test: `NOBEL_YEAR=1921 NOBEL_DAY=0..6 node plugins/nobel/fetch.mjs` (6 = hela året),
Ig Nobelpriset har en egen plugin: ignobel.
