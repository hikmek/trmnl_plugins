# ignobel - Ig Nobelpriset

Ig Nobelpriset - forskning som först får en att skratta och sedan att tänka.
Ett år i veckan från 1991 och framåt. Måndag-lördag ett eller två priser om
dagen, stort, med en egen pixelbild; söndag hela året på en sida. Fakta:
ceremonidatum, vilken ceremoni i ordningen, antal priser.

Data: `data.mjs` - alla priser 1991-2026, sammanställda från Wikipedias
"List of Ig Nobel Prize winners" (CC BY-SA). Beskrivningarna är egna korta
sammanfattningar på svenska, inte de officiella motiveringarna. Ingen
nätverkshämtning.

Stil och bilder delas med nobel: `../nobel/style.mjs` (filmisk Amiga-stil
med platta polygoner och pixlar) och `../nobel/motifs.mjs`.

Polling URL: https://hikmek.github.io/trmnl_plugins/ignobel/data.json

Test: `IGNOBEL_YEAR=2000 IGNOBEL_DAY=0..6 node plugins/ignobel/fetch.mjs` (6 = hela året)
