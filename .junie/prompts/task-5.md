Add official GRID esports data to the app, focused on Cloud9 Kia. Follow .junie/AGENTS.md (especially rule 2: GRID data is licensed for the hackathon only).

Context: the official Cloud9 x JetBrains hackathon GRID data is checked out OUTSIDE this repo at the path in env var STL_DATA_DIR (default ../../../grid-data/stl-hackathon-2026-grid-starter relative to this repo; absolute: ~/grid-data/stl-hackathon-2026-grid-starter). Read its README.md and AGENTS.md first. Index: lol/series.csv; metadata: meta/*.csv (games.csv, rosters.csv, teams.csv). Each series is lol/events_<id>_grid.jsonl.zst (zstd JSON Lines). Drafts are `team-picked-character` / `team-banned-character` events and also `draftActions` in full seriesState. Node 23 here has zlib.createZstdDecompress; stream line by line, never load a whole file.

Build:
1. scripts/grid-aggregate.ts (+ `npm run grid` script). Streams every LoL series once and writes data/grid-aggregates.json containing ONLY aggregates, never per-game rows:
   a. Per champion (keyed by the app's Data Dragon id via src/core/champions.ts): games picked, picks in the first pick rotation (B1,R1,R2,B2,B3,R3) vs second rotation (R4,B4,B5,R5), bans in ban phase 1 vs 2. These give a "blind-pick rate" = first-rotation picks / picks.
   b. Per team for Cloud9 Kia and each team Cloud9 Kia faced in the data: series and games counted, top ban targets they ban against others (champion, count), their first-rotation priority picks (champion, count), all with sample sizes.
   c. A cross-check of the app's existing Leaguepedia dataset (data/dataset.json) against GRID meta/rosters.csv: for games that appear in both (match by date within 24h + team names normalized + game number), the share of player-champion picks that agree, and how many games were compared. Report agreement honestly, including mismatches count.
   d. meta: source "GRID official hackathon data", generatedAt, series processed, and a license note.
   Keep the script testable: put parsing/aggregation in scripts/grid-lib.ts with unit tests on a tiny hand-written synthetic event list in tests/fixtures (label it SYNTHETIC).
2. Run `npm run grid` to produce data/grid-aggregates.json (this aggregate file may be committed). Make scripts/copy-data.ts copy it to public/data like the others; the app must still work if the file is missing.
3. UI:
   a. Plan cell detail panel: show "Blind-pick rate (GRID): X% of N picks" for the champion, with a "small sample" note when N < 10.
   b. Setup: add a second quick-start button "Prep vs Cloud9 Kia" that picks Cloud9 (our dataset names them "Cloud9") vs their most frequent recent opponent in our dataset, Bo5, detected rule.
   c. New "Cloud9 Kia" section on the Scouting page (or a new route "GRID" linked in the nav, your call, keep the existing design language): Cloud9 Kia's and the chosen opponent's GRID ban targets and first-rotation priorities, each with counts, and a one-line source note.
   d. Model Card: a "Verified against GRID" block showing the cross-check numbers from 1c.
4. Tests: unit tests for grid-lib, and a Playwright test that the Cloud9 Kia quick start loads a plan and the blind-pick line appears in the cell detail.
5. Update README (Data pipeline + Screens) to describe the GRID step, STL_DATA_DIR, and that raw GRID data is never committed.

Then run npm test, npm run typecheck, npm run build and npm run e2e and make sure all pass. Before finishing, run `git status --porcelain` and confirm no .zst/.jsonl or other raw GRID file is in the working tree. Do not commit.
