# news-gb

Swedish news headlines on TRMNL in Game Boy pixel style (sized for TRMNL X).

## What it shows

One picture with the latest headlines, one per row:

- a black tag with the source, and the time it was published under it
- the headline in chunky 2x2-block pixel text (Unifont, from weather-gb's
  `pixeltext.mjs`), up to two lines

The headlines are mixed so every source gets a turn: first the newest from
each source, then the second newest from each, and so on, as many as fit.
Only headlines (titles) are shown - no article text.

| Tag | Source | Feed |
| --- | --- | --- |
| SR | Sveriges Radio Ekot | https://api.sr.se/api/rss/program/83 (Atom) |
| SVT | SVT Nyheter | https://www.svt.se/nyheter/rss.xml |
| GP | Göteborgs-Posten | https://www.gp.se/rss |
| SvD | Svenska Dagbladet | https://www.svd.se/feed/articles.rss |
| DI | Dagens industri | https://www.di.se/rss |
| VK | Västerbottens-Kuriren | https://www.vk.se/feed?VK-Ignore-Redirect=true |
| DD | Dala-Demokraten | https://www.dalademokraten.se/feeds/feed.xml |
| DN | Dagens Nyheter | https://www.dn.se/rss/ |
| AB | Aftonbladet | https://rss.aftonbladet.se/rss2/small/pages/sections/senastenytt/ |

Add or remove a source in the `SOURCES` list in `fetch.mjs` (the order is
the order of the round-robin).

A feed that fails keeps its headlines from the last run for up to 6 hours;
`data.json` lists which feeds answered (`sources`).

## Files

- `fetch.mjs` - fetches the feeds, draws `public/news-gb/news.png` and
  writes `public/news-gb/data.json` (runs on every workflow run).
- `template.liquid` - TRMNL markup (Full).

## TRMNL setup

New Private Plugin, strategy Polling, Polling URL
`https://hikmek.github.io/trmnl_plugins/news-gb/data.json`, Full markup from
`template.liquid`.
