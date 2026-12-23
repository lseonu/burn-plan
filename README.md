# Burn Plan

**Plan and track League of Legends Fearless Draft series with real professional match data.** Burn Plan
answers the coach's question for a Fearless Bo3/Bo5: *which champions do we use now, which do we save for the
deciding games, and which do we take away from the opponent?* It simulates how both teams' champion pools shrink over
the series (seeded Monte Carlo in a Web Worker), then an exact Hungarian assignment turns that into a game-by-game plan.

![Plan screen](docs/img/plan.png)

- **Live URL:** https://burn-plan-cloud9.vercel.app
- **Demo video:** https://youtu.be/ie0TyXo7g88
- Free, keyless and static: there is no server and no API key is needed at runtime.

## Quick start

```bash
nvm use            # Node 20+ (.nvmrc)
npm ci
npm run dev        # http://localhost:5173 (copies data/*.json into public/data first)
```

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Vitest unit tests (core models, pipeline, normalization fixtures, fetcher) |
| `npm run typecheck` | `tsc --noEmit` (strict, `noUncheckedIndexedAccess`) |
| `npm run build` / `npm run preview` | Static production build in `dist/` / serve it on :4173 |
| `npm run plan -- --teamA "T1" --teamB "Gen.G" --bo 5 --rule hard --seed 1` | End-to-end plan in the terminal |
| `npm run backtest [-- --cutoff 2026-06-01]` | Chronological backtest → `data/backtest.json` |
| `STL_DATA_DIR=… npm run grid` | Aggregate the official GRID hackathon data → `data/grid-aggregates.json` (needs Node 23+ and a local copy of the GRID repository) |
| `npm run e2e` | Playwright smoke test against `npm run preview` (optional; `PLAYWRIGHT_CHROMIUM_PATH` can point at a system Chromium) |

For GitHub Pages under a sub-path: `VITE_BASE=/burn-plan/ npm run build`. The app uses a HashRouter, so deep links work.

## Screens

- **Setup:** pick two real teams (searchable, with region and game counts; rosters as of the chosen date), Bo3/Bo5, and the Fearless rule. The rule defaults to the one *detected from the data* for the teams' most recent tournament, and the evidence is shown. One quick-start button loads the most recent real Bo5 in the dataset; **Cloud9 Kia prep** plans for Cloud9 against their most frequent recent opponent, as a Bo5 with the detected rule.
- **Plan:** a games × roles grid with Data Dragon icons and **spend / save / deny** badges, P(game played) per game, and "Computed in N ms (sims, seed)". Click a cell for the numeric reason, three backups, and the champion's **blind-pick rate (GRID)** — the share of its picks taken in the first pick rotation, with a *small sample* note under 10 picks. Sliders for the proficiency weights and the denial weight rerun the worker (200 ms debounce).
- **Pool Erosion chart:** a hand-rolled SVG with 10 lines (one per player) showing expected pool health from G1 to G3/G5, drop annotations (>25 % in one game), hover crosshair, legend and a table view.
- **Live Ledger:** enter each game's picks (type-ahead pickers; burned champions are greyed out, struck through and unselectable), bans and winner. The score, burned tray, low-option warnings (e.g. `JUNGLE: 1 option left above threshold`), undo and the remaining plan update after each game. Saved in `localStorage`.
- **Historical Replay:** pick any real series from a detected-Fearless tournament. The model is **refit using only games before that series' date**. Step G1 → final game to see predicted top-5 vs actual per role (hits highlighted), the burned champions accumulating, pool health dropping, and a running hit tally against the most-played baseline.
- **Scouting Sheet:** per-player champion pools (games, shrunk WR, last played, score) and a Fearless pool-depth score, plus expected G5 pool health from the simulator. A **Cloud9 Kia** section shows their GRID ban targets and first-rotation priorities with counts, next to the same for their most frequent recent opponent.
- **Model Card:** the held-out backtest read directly from `data/backtest.json`, data provenance, the rule-detection table, a **Verified against GRID** block with the Leaguepedia-vs-GRID pick agreement, and known limitations.

## Data pipeline (real data only, no key)

```bash
npm run fetch && npm run normalize && npm run backtest
```

1. `scripts/fetch-leaguepedia.ts` pages through the **Leaguepedia Cargo API** (`lol.fandom.com/api.php?action=cargoquery`), tables `ScoreboardGames`, `ScoreboardPlayers` and `MatchSchedule`, for the tournaments in `scripts/tournaments.ts`: 2025–2026 LCK, LPL, LEC, LTA (North/South/cross-region), LCS 2026, LCP, First Stand, MSI and Worlds. It waits **≥ 1.5 s between requests** (set `FETCH_INTERVAL_MS` to slow down further), retries 429/5xx/`ratelimited` errors with exponential backoff and jitter (6 attempts), and **caches every page** in `data/raw/<table>/<sha1(url)>.json` (gitignored). Re-running only reads the cache ("cache hit"), so an interrupted fetch resumes where it stopped. Pass 1 fetches schedule and games, which carry role-ordered player and pick lists. Pass 2 fetches `ScoreboardPlayers` (explicit roles), which override the positional roles where present.
2. `scripts/normalize.ts` groups games into series by `MatchId`, attaches `BestOf` from `MatchSchedule`, normalizes roles to TOP/JUNGLE/MID/BOT/SUPPORT, dedupes, maps every champion name to a Data Dragon id (`src/core/champions.ts`; **it exits non-zero and lists any unmapped name**), runs Fearless rule detection, and writes the compact `data/dataset.json` (picks and bans as tuples, with a sha256 `datasetHash` and CC BY-SA attribution in `meta`) plus `data/champions.json`.
3. `scripts/backtest.ts` writes `data/backtest.json`.
4. `scripts/grid-aggregate.ts` (`npm run grid`, optional) streams the official **GRID** hackathon League of Legends feed and writes `data/grid-aggregates.json`: per champion, picks in the first vs second pick rotation and bans in ban phase 1 vs 2 (the blind-pick rate); per team, for Cloud9 Kia and every team they faced, ban targets and first-rotation priorities with sample sizes; and a cross-check of `data/dataset.json` against GRID's own rosters. Parsing and aggregation live in `scripts/grid-lib.ts` and are unit-tested on a handwritten synthetic event list in `tests/fixtures/synthetic-grid-events.ts`.

The dataset snapshot is committed so builds are reproducible and CI never calls Leaguepedia. **Synthetic files exist
only as test fixtures** (`tests/fixtures/synthetic-*`, labelled `SYNTHETIC`). The app's loader rejects them, and if
no valid real dataset is present the UI shows a full-page "No real dataset loaded" screen with these commands
instead of falling back to anything.

### GRID data (`STL_DATA_DIR`)

The GRID data is **proprietary and licensed for the hackathon only**, so it lives *outside* this repository and is
never committed — not the `.zst` feeds, not decompressed `.jsonl`, not `meta/*.csv`, and no per-game or per-player
row derived from them (`.gitignore` blocks them). Point `STL_DATA_DIR` at your local clone (default
`../../../grid-data/stl-hackathon-2026-grid-starter`, or pass `--data <dir>`):

```bash
STL_DATA_DIR=/path/to/stl-hackathon-2026-grid-starter npm run grid
```

Each series is streamed once, line by line, with `zlib.createZstdDecompress` (Node 23+), so no file is ever loaded
whole. Only the **aggregate** file is committed: counts and rates, each with its sample size. `scripts/copy-data.ts`
copies it into `public/data/` like the other snapshots, and every GRID feature in the app is optional — if
`data/grid-aggregates.json` is missing, the app loads and works exactly as before.

## Data status

<!-- DATA-STATUS:START -->
- **Source:** Leaguepedia Cargo API (real data, `meta.synthetic: false`), fetched 2026-12-22 21:26 UTC
- **Coverage:** 4,905 games in 1,929 series, 73 of 73 scoped tournaments, 2025-01-12 to 2026-11-14
- **Rule detection:** 66 hard, 7 insufficient
- **Roles:** 13,950 picks from `ScoreboardPlayers` (explicit IngameRole) and 35,100 from the role-ordered `Team1Players/Team1Picks` lists. Where both exist they agree on 13950/13950 player-role-champion triples. 0 games have incomplete pick data and are excluded from replay, training and detection.
- **Backtest:** cutoff 2026-06-01, 338 held-out series; datasetHash matches the dataset
- **datasetHash:** `b50f59c9804e243e6ea446bd33399e2965a57f37b5592d92eef315b38a80e04c`
<!-- DATA-STATUS:END -->

See also [`DATA_STATUS.md`](DATA_STATUS.md).

## Architecture

```
scripts/                      (Node, tsx)
  cargo.ts ─ fetch-leaguepedia.ts ──► data/raw/            (cached Cargo pages, gitignored)
  normalize-lib.ts ─ normalize.ts ──► data/dataset.json, data/champions.json
  backtest-lib.ts ─ backtest.ts ────► data/backtest.json
  grid-lib.ts ─ grid-aggregate.ts ──► data/grid-aggregates.json   (from $STL_DATA_DIR, outside the repo)
  plan-cli.ts                         (terminal plan)

src/core/   (pure TypeScript, no DOM/React; shared by scripts and the browser)
  schema.ts      dataset types + validateDataset()
  champions.ts   Leaguepedia name → Data Dragon id
  rules.ts       hard/soft/none + final-game reset, burned sets, detectRules()
  features.ts    proficiency features with strict asOf cutoff
  elo.ts         game-level Elo
  logit.ts       per-role conditional logit + ban approximation
  simulate.ts    seeded Monte Carlo series simulator
  hungarian.ts   rectangular Kuhn–Munkres
  plan.ts        slot weights, denial, labels, backups, reasons
  ledger.ts      Live Ledger state machine
  pipeline.ts    buildContext / runPlan / runReplay / runScout

src/web/    (React 18 + Vite + Tailwind)
  data.ts ── loads public/data/*.json, validates; no fallback
  worker.ts ◄─ workerClient.ts (typed {type:'run'} → {type:'result'|'error', ms})
  pages/ Setup · Plan · Ledger · Replay · Scouting · ModelCard   components/ ErosionChart (SVG) · PlanGrid · ChampionPicker
```

## The model, briefly

- **Proficiency score** per player and champion = `wWR·shrunkWR + wComfort·comfort + wMeta·meta`, where `shrunkWR = (wins + α·p_c)/(games + α)` (p_c is the champion's recent pro win rate, α = 10), `comfort = log(1 + Σ exp(−Δdays/τ))` (τ = 90), and `meta` is pick+ban presence over the last two patches. Only games dated before `asOf` are used, and leakage tests enforce this.
- **Pick model:** a per-role conditional logit over the champions still available under the rule. Features are shrunkWR, comfort, meta, games in the last 60 days and role presence (standardized). It is fit by gradient ascent with L2 (λ = 0.01) on Fearless games before the cutoff, with features computed as of each training game. **Bans** are sampled from each team's recency-weighted ban history, smoothed with meta.
- **Simulator:** for N seeded series (mulberry32), each game samples bans, then picks per role from the logit over the remaining champions, applies burns under the rule, and draws the winner from Elo. It outputs P(game played), P(champion available to each team before each game), expected pool health (top-3 available scores) and win probabilities.
- **Planner:** a Hungarian assignment of (game ≥ next, role) slots to champions, with weight `P(g played) × P(available to us at g) × score + denialWeight × Σ_{g'>g} P(g' played) × P(available to them at g') × opponent edge` (hard Fearless only). The opponent edge is the opponent player's score advantage on that champion over an unplayed one. A cell is labelled **deny** if the denial part exceeds the own-value part, **spend** if it is in the next game, and **save** otherwise.

## Reading the backtest

`npm run backtest` fits everything on games **before the cutoff** (default 2026-06-01). For every pick in held-out
series after the cutoff (in tournaments detected as hard or soft Fearless), it ranks the champions available to that
player under the detected rule and the earlier games of that series, and records whether the actual pick is in the
top-1/3/5. The baseline ranks the player's most-played available champions before the cutoff. The Model Card shows
the per-role numbers exactly as written to `data/backtest.json`, including roles where the model loses to the
baseline. Pick prediction is a hard problem because drafts react to the opponent; the planner and simulator are the
main point of the tool.

## Testing

`npm test` runs the Vitest suites, including:
- Hungarian solver vs brute force on 300 seeded random rectangular matrices with forbidden cells, and a 25×170 timing test (< 50 ms)
- hard vs soft burned sets, final-game reset, and rule detection on synthetic series
- simulator determinism under a fixed seed, no champion reuse under hard rules, cross-team reuse under soft rules, and P(game played) properties
- logit log-likelihood beats the uniform model, probabilities sum to 1, and burned champions get exactly 0
- champion-ID map overrides, and coverage of every champion in `data/dataset.json`
- date-cutoff leakage tests for features, rosters and Elo
- planner (no duplicates, no deny in soft mode, burned champions never planned), ledger (typed errors, undo), fetcher (query builder, paging, retry, cache) and normalizer fixtures

## Built with JetBrains

| Tool | What it was used for | Evidence |
|---|---|---|
| **Junie** (JetBrains coding agent, CLI v26.9.7) | Six tasks under project rules in [`.junie/AGENTS.md`](.junie/AGENTS.md): Scouting CSV export and print; property-based tests; Live Ledger accessibility; shareable links; **the official GRID data integration and Cloud9 Kia views**; and the fix pass for WebStorm's inspection findings. Two were sent back after review and fixed. | Prompts in [`.junie/prompts/`](.junie/prompts/), full session transcripts in [`.junie/sessions/`](.junie/sessions/), and commits marked "with Junie" |
| **WebStorm 2026.3** | The inspection engine run headless over the whole project with a shared profile: 34 findings (dead code, a duplicated loop, throw-inside-try retries, vulnerable vite 5 and vitest 2), now down to 5 GitHub Actions inputs it cannot resolve offline. Shared run configurations for every pipeline step. | [`.idea/`](.idea/), [`.run/`](.run/), [`docs/webstorm-inspections/`](docs/webstorm-inspections/) (before, triage, after) |

The scaffolding and core build were done by an autonomous coding agent (Claude). The full account of who did what,
including both review findings, is in [`docs/WORKFLOW_STORY.md`](docs/WORKFLOW_STORY.md).

## License and attribution

- Code: **MIT** ([`LICENSE`](LICENSE)).
- Match data: [Leaguepedia](https://lol.fandom.com/) contributors, **CC BY-SA 3.0**. `data/dataset.json` is a derived work under the same license. See [`ATTRIBUTION.md`](ATTRIBUTION.md).
- Champion icons are loaded at runtime from Riot's Data Dragon CDN and are not redistributed. If they fail to load, initials are shown.
- GRID esports data: official data from the Sky's The Limit 2026 Cloud9 x JetBrains hackathon, **licensed for the hackathon only**. Only locally computed aggregates (`data/grid-aggregates.json`) are stored here; no raw GRID file, per-game row or player row is committed or redistributed.

Burn Plan isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone
officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are
trademarks or registered trademarks of Riot Games, Inc.
