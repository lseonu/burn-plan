# Burn Plan: Workflow Story

How AI tools built Burn Plan, and what each one did.

## 1. Summary

Burn Plan was built in two phases:

1. **Core build: an autonomous coding agent (Claude).** An agentic hackathon harness ran Claude unattended in a
   container from a written project spec. It wrote the repository scaffold, the Leaguepedia data pipeline, the core
   models, 92 tests, the React web app, CI and the docs. It also generated the committed dataset snapshot from the
   live Leaguepedia Cargo API.
2. **JetBrains phase: Junie and WebStorm.** Junie built six changes, including the official GRID data integration
   and the Cloud9 Kia views, under project rules in [`.junie/AGENTS.md`](../.junie/AGENTS.md). WebStorm's inspection
   engine reviewed the whole codebase (34 findings), and Junie triaged and fixed them. Every Junie change was reviewed
   before it was committed, and two went back to Junie with findings.

Evidence in the repo: every Junie prompt is in [`.junie/prompts/`](../.junie/prompts/), every Junie session
transcript is in [`.junie/sessions/`](../.junie/sessions/), the shared WebStorm project and inspection profile are in
[`.idea/`](../.idea/), and the inspection reports are in [`docs/webstorm-inspections/`](webstorm-inspections/).

## 2. What the autonomous coding agent built (phase 1)

| Area | Files |
|---|---|
| Repo scaffold, tooling, CI | `package.json`, `tsconfig.json` (strict, `noUncheckedIndexedAccess`), `vite.config.ts`, `vitest.config.ts`, Tailwind config, `.github/workflows/ci.yml`, `.run/*.run.xml` |
| Data pipeline | `scripts/cargo.ts` (throttled, cached, resumable Cargo client), `scripts/fetch-leaguepedia.ts`, `scripts/tournaments.ts`, `scripts/normalize-lib.ts`, `scripts/normalize.ts`, `scripts/ddragon.ts` |
| Core models (`src/core/`) | `schema.ts`, `champions.ts`, `rules.ts`, `hungarian.ts`, `features.ts`, `elo.ts`, `logit.ts`, `rng.ts`, `simulate.ts`, `plan.ts`, `ledger.ts`, `pipeline.ts`, `teams.ts` |
| Evaluation | `scripts/backtest-lib.ts`, `scripts/backtest.ts` → `data/backtest.json`, `scripts/plan-cli.ts` |
| Tests | `src/core/*.test.ts`, `scripts/*.test.ts`, synthetic fixtures in `tests/fixtures/` (test-only), Playwright smoke test `tests/e2e/smoke.spec.ts` |
| Web app (`src/web/`) | Web Worker compute, screens Setup, Plan, Live Ledger, Replay, Scouting Sheet, Model Card, the SVG Pool Erosion chart, error and empty states |

Junie did **not** build any of the above.

## 3. What Junie did (phase 2)

**Setup.** Junie CLI v26.9.7, signed in with a JetBrains account (All Products Pack and AI Ultimate from the
hackathon codes), with Claude Opus 5 as Junie's model. Each task ran headless (`junie --task "<prompt>"`) with
the prompt from `JUNIE_TASKS.md`, plus "run npm test and npm run typecheck; do not commit". Review was done outside
Junie: read the diff, check the files changed against the task's scope, rerun unit tests, typecheck, build and the
Playwright suite, and test the acceptance checks directly.

### Task 1: CSV export and print stylesheet (Scouting Sheet) · commit `85b7719`
- **Junie changed:** new `src/web/csv.ts` (RFC 4180 quoting) and `src/web/csv.test.ts` (commas, quotes, nulls);
  Download CSV and Print buttons in `Scouting.tsx`; `@media print` rules in `index.css`.
- **Review:** in scope (four files, nothing in `src/core`), 95 tests pass. Accepted as written.

### Task 2: Property-based tests for `hungarian.ts` and `rules.ts` · commit `fb24f6f`
- **Junie changed:** added `fast-check`; `hungarian.property.test.ts` (injective, never uses `-Infinity` cells,
  total equals the chosen cells, matches the brute-force optimum for matrices up to 6 by 6, unchanged by transposing) and
  `rules.property.test.ts` (none is empty, hard ⊇ soft, final-game reset, monotone burns, `availableFor`), each with
  200 runs and seed 42.
- **Review found a real problem: the tests could not fail.** The plan was to disable the final-game-reset line in
  `burnedFor` and confirm a property fails. The existing handwritten test failed, but all property tests stayed green.
  The cause: fast-check **v5** returns a Promise from `fc.assert`, and the tests never awaited it, so failures were
  never reported.
- **Sent back to Junie** with the finding and the reproduction. Junie made every property async and awaited
  `fc.assert`, then repeated the mutation check itself. Rerunning the check independently: the reset property now
  fails under the mutation, and all properties pass against the real code. No production bug was found.

### Task 3: Accessibility and keyboard pass on the Live Ledger pickers · commit `73cb70e`
- **Junie changed:** `ChampionPicker.tsx` now follows the WAI-ARIA combobox pattern (`role="combobox"`,
  `aria-expanded`, `aria-controls`, `aria-activedescendant`, options with `role="option"` and `aria-disabled` for
  burned or in-use champions). Arrow keys skip disabled options, Enter selects, Escape closes. Errors are linked with
  `aria-describedby`. `Ledger.tsx` got an `aria-live="polite"` error region and labelled team groups. Junie also
  updated one Playwright selector for the new markup.
- **Review:** Junie had not run the Playwright suite, so it was run in review: 6/6 pass. Accepted.

### Task 4: Shareable Live Ledger URLs · commit `cad1b36`
- **Junie changed:** `src/web/share.ts` (base64url encode/decode with strict validation, returns `null` on bad
  input) and `share.test.ts`. A Copy link button on the Live Ledger. On startup `state.tsx` reads `?s=`, checks the
  teams and replays every game through `recordGame`, so illegal shared games are rejected.
- **Review found a missing acceptance check:** an invalid link fell back to the saved series silently, but the task
  required a dismissible notice. There was also no browser test of the round trip.
- **Sent back to Junie.** It added the notice with a Dismiss button and two Playwright tests: copy the link,
  reopen it in a fresh browser context and check the score and all 10 burned champions; and an invalid payload shows
  the notice, keeps the saved series and can be dismissed. Final state: 113 unit tests and 8/8 Playwright tests pass.

### Task 5: Official GRID data and Cloud9 Kia views · prompt [`.junie/prompts/task-5.md`](../.junie/prompts/task-5.md)
- **Context given:** the official hackathon GRID repository checked out outside the project (`STL_DATA_DIR`), its
  `AGENTS.md`, and rule 2 of `.junie/AGENTS.md`: the data is licensed for the hackathon only, so ship aggregates only.
- **Junie built:** `scripts/grid-lib.ts` (envelope parsing, a streaming `DraftCollector` that de-duplicates replayed
  feed events, aggregation and a cross-check) and `scripts/grid-aggregate.ts` (`npm run grid`), which streams all
  743 League of Legends series with Node's built-in zstd and writes `data/grid-aggregates.json`. In the app: a
  "blind-pick rate" line in every plan cell (how often a champion is picked in the first rotation, with a small-sample
  flag), a "Cloud9 Kia prep" quick start (after review, changed to plan for Cloud9 rather than the opponent), Cloud9 Kia and opponent ban targets and first-rotation priorities on the
  Scouting page, and a "Verified against GRID" block on the Model Card. 22 unit tests on a labelled synthetic fixture
  and a Playwright test for the Cloud9 Kia flow.
- **Finding:** the cross-check matched 1,575 games present in both sources and compared 15,519 player
  picks; 15,511 agree (99.95%). So the free Leaguepedia data the model trains on agrees with the official feed.
- **Review:** checked that no raw GRID file or per-game row is in the working tree or in the aggregate file (no game
  IDs, player names or UUIDs), and read the draft-order logic. Accepted.

### Task 6: WebStorm inspections, triaged by Junie · prompt [`.junie/prompts/task-6.md`](../.junie/prompts/task-6.md)
- **WebStorm 2026.3.2** ran its full inspection engine headless (`inspect.sh`) against the shared profile in
  `.idea/inspectionProfiles/Project_Default.xml`: **34 findings** ([`before.txt`](webstorm-inspections/before.txt)),
  including six unused exports, a duplicated grouping loop, throw-inside-try retries in the Leaguepedia client, and
  vulnerable `vite` 5 and `vitest` 2.
- **Junie triaged every finding** ([`triage.md`](webstorm-inspections/triage.md)): 22 fixed, the rest suppressed one
  by one with a stated reason. It pulled the duplicate into a tested `src/core/group.ts`, rewrote the retry loop
  without changing its backoff (its tests still pass), and upgraded to `vite` 7 and `vitest` 4.
- **Review:** a clean `npm ci` failed on a peer-dependency conflict left by the upgrade, so `.npmrc` now sets
  `legacy-peer-deps`. A second inspection run showed some inline suppressions were ignored, so the logo link became a
  router `Link` (a real fix rather than a suppression). The re-run leaves **5 findings**, all GitHub Actions inputs that
  WebStorm cannot resolve offline ([`after.txt`](webstorm-inspections/after.txt)). Final state: 148 unit tests and 9/9
  Playwright tests pass.

## 4. JetBrains tools used

| Tool | Used for |
|---|---|
| Junie (CLI v26.9.7) | Six tasks plus two review follow-ups, under `.junie/AGENTS.md`. Prompts and transcripts are committed in `.junie/`. |
| WebStorm 2026.3.2 | The inspection engine run headless over the whole project with a shared, committed profile (`.idea/`); shared run configurations in `.run/`. |
| JetBrains Air | Installed, not used for this project. |

## 5. Honest notes

- The data pipeline, models, UI and the measured backtest were produced by the autonomous coding agent. The
  numbers come from `data/backtest.json`.
- Junie ran from its CLI, not inside the WebStorm window, and WebStorm's inspections ran headless. The committed
  prompts, transcripts, inspection reports and commit messages are the record.
- The lesson from task 2: a green test run doesn't prove the tests check anything. A one-line mutation found that
  every new property test was vacuous.
- The lesson from task 6: a second, different reviewer pays off. WebStorm's inspections found dead code and
  vulnerable dependencies that neither the coding agent nor the test suite had flagged.
