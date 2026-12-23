# Data status

Generated 2026-12-22T21:28:22.139Z by `npx tsx scripts/data-status.ts`.

- **Source:** Leaguepedia Cargo API (real data, `meta.synthetic: false`), fetched 2026-12-22 21:26 UTC
- **Coverage:** 4,905 games in 1,929 series, 73 of 73 scoped tournaments, 2025-01-12 to 2026-11-14
- **Rule detection:** 66 hard, 7 insufficient
- **Roles:** 13,950 picks from `ScoreboardPlayers` (explicit IngameRole) and 35,100 from the role-ordered `Team1Players/Team1Picks` lists. Where both exist they agree on 13950/13950 player-role-champion triples. 0 games have incomplete pick data and are excluded from replay, training and detection.
- **Backtest:** cutoff 2026-06-01, 338 held-out series; datasetHash matches the dataset
- **datasetHash:** `b50f59c9804e243e6ea446bd33399e2965a57f37b5592d92eef315b38a80e04c`

- **Last fetch run:** 2026-12-22T21:26:30Z: PARTIAL - pass 1 (MatchSchedule + ScoreboardGames, all 73 tournaments) completed; pass 2 (ScoreboardPlayers) was stopped part-way by the build agent because Leaguepedia rate limiting made it take ~2 pages/min. Re-run npm run fetch to resume pass 2 from the cache; normalize uses ScoreboardPlayers roles wherever they are cached and the role-ordered Team1Players/Team1Picks lists otherwise.
- Raw cache in this environment: ScoreboardGames 80 pages, MatchSchedule 73 pages, ScoreboardPlayers 35 pages.

All data is real and comes from Leaguepedia (CC BY-SA 3.0; see ATTRIBUTION.md). Nothing was fabricated. Synthetic data exists only in tests/fixtures/ for unit tests.
