# Attribution

## Leaguepedia (match data) — CC BY-SA 3.0

The professional match data in `data/dataset.json` (and the raw cache `data/raw/`, which is not committed) comes from
[Leaguepedia](https://lol.fandom.com/), written by the contributors of the Leaguepedia wiki. It was retrieved
through the public Cargo API (`https://lol.fandom.com/api.php?action=cargoquery`, tables `ScoreboardGames`,
`ScoreboardPlayers` and `MatchSchedule`).

Leaguepedia content is licensed under the
[Creative Commons Attribution-ShareAlike 3.0 Unported License (CC BY-SA 3.0)](https://creativecommons.org/licenses/by-sa/3.0/).

`data/dataset.json` is a **derived work**: rows were normalized (ids instead of repeated strings, canonical roles,
Data Dragon champion keys) and a rule-detection table was computed from them. It is distributed under the same
CC BY-SA 3.0 license. `data/backtest.json` is computed from it and is distributed under the same terms.

## Riot Games Data Dragon (champion list and icons)

`data/ddragon-champions.json` is a snapshot of the public champion list (ids and display names only) from
Riot's Data Dragon (`https://ddragon.leagueoflegends.com`). It is used to map Leaguepedia champion names to Data
Dragon ids.

Champion **icons are not redistributed** in this repository. The browser loads them at runtime from the Data
Dragon CDN; if that fails, the app shows initials instead.

## Riot Games disclaimer

Burn Plan isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone
officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are
trademarks or registered trademarks of Riot Games, Inc.

## GRID (official esports data) — hackathon licence, aggregates only

`data/grid-aggregates.json` is computed locally by `npm run grid` from the official **GRID** match data provided for
the Sky's The Limit 2026 Cloud9 x JetBrains hackathon. That data is proprietary and licensed **only for building
this hackathon project, during the hackathon**: no redistribution and no commercial use.

The data itself is kept **outside** this repository (see `STL_DATA_DIR` in the README) and is **never committed**:
not the `.zst` feeds, not decompressed `.jsonl`, not `meta/*.csv`, and no per-game, per-player or any other row
derived from them. `data/grid-aggregates.json` holds **aggregates only** — champion pick/ban counts by draft phase,
per-team ban and first-rotation counts, and the summary of a cross-check against the Leaguepedia dataset — each with
its sample size.

## Code

The source code is MIT-licensed (see `LICENSE`).
