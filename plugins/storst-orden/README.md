# storst-orden

Störst Orden: one Game Boy style picture a day from Torgny Lindgren's world,
sized for TRMNL X - the picture big (3x3 blocks, 600x630), beside it in small
pixel text the book the motif comes from, its year and a short fact.

30 motifs (`motifs.mjs`) from his books - the snake on the rock slab and the
croft in Kyllmyrliden (Ormens väg på hälleberget), the bumblebee and the honey
jar (Hummelhonung), the pölsa pan (Pölsan), crown and harp (Bat Seba), the
picture frame (Till sanningens lov), the open Bible (Dorés bibel), the easel
(Klingsor) and more. Shown in a fixed shuffled order (seed 1938), a new one at
midnight Stockholm time from 2026-12-15, round again after 30 days.

The pictures are own simple drawings of motifs - no portraits, book covers or
text from the books; the facts are written in own words from sources (titles
and years from his bibliography). His books are under copyright until 2087,
so the plugin quotes nothing.

Preview one: `STORST_INDEX=4 node plugins/storst-orden/fetch.mjs`.

## TRMNL setup

New Private Plugin, strategy Polling, Polling URL
`https://hikmek.github.io/trmnl_plugins/storst-orden/data.json`, Full markup
from `template.liquid`. The title bar shows the book and when the data was
last updated.
