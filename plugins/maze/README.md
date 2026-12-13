# maze

Dagens labyrint: one famous or infamous maze a day on TRMNL, in Game Boy pixel
style, sized for TRMNL X (one 980x680 1-bit picture).

30 mazes (`mazes.mjs`) from myth, history, gardens, film and computer games -
Knossos, Chartres, Hampton Court, the Trojaborg in Visby, Longleat, the Peace
Maze, Labirinto della Masone, the Overlook Hotel maze, Pac-Man, Entombed,
Maze War, Rogue, 3D Monster Maze, Wolfenstein 3D, Claude Shannon's maze mouse
Theseus and more. A new one every day at midnight (Stockholm time); day 1 is
2026-12-14, then round again after 30 days.

Each picture is drawn by `draw.mjs` as an **own interpretation of the type of
maze** - a hedge maze in the place's shape, a one-path church labyrinth, an
arcade-style maze, a first-person 3D corridor, a text-mode dungeon ... - not a
copy of the real plan or game level (the picture says so). Beside it: name,
place or game, year and a short fact (in Swedish).

Add a maze: add an entry to `MAZES` (name, where, when, fact, style and its
options - see the styles in `draw.mjs`). Preview one with
`MAZE_INDEX=4 node plugins/maze/fetch.mjs` (writes public/maze/maze.png).

## TRMNL setup

New Private Plugin, strategy Polling, Polling URL
`https://hikmek.github.io/trmnl_plugins/maze/data.json`, Full markup from
`template.liquid`. The picture only changes once a day.
