# kafka

One Game Boy style portrait a day of a character from Franz Kafka's stories,
sized for TRMNL X: the portrait big (3x3 blocks, 600x630), beside it in small
pixel text the character, the work (Swedish title, year and German original
title) and a short line about them. The TRMNL title bar shows when the data
was last updated.

12 portraits (`portraits.mjs`): Gregor Samsa and Grete Samsa (Förvandlingen),
Josef K. (Processen), the doorkeeper (Inför lagen), K. the land surveyor
(Slottet), Karl Rossmann (Amerika), the hunger artist, Red Peter (En rapport
till en akademi), Odradek (Husfaderns bekymmer), the officer (I
straffkolonin), Josefine the singer and the animal in the burrow (Lyan).

Kafka died in 1924 and his work is public domain. The portraits are own
drawings from how the texts describe the characters - nothing copied from
films or illustrations, and no portrait of Kafka himself. The lines are
written in own words.

Shuffled order (fixed seed 1883), a new one at midnight Stockholm time from
2026-12-16, round again after 12 days. Preview one:
`KAFKA_INDEX=3 node plugins/kafka/fetch.mjs`.

## TRMNL setup

New Private Plugin, strategy Polling, Polling URL
`https://hikmek.github.io/trmnl_plugins/kafka/data.json`, Full markup from
`template.liquid`.
