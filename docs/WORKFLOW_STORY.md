# Fearless Ledger — Workflow Story

> **Template.** Sections marked **[ENTRANT TO COMPLETE]** must be filled in by the entrant with what actually
> happened, with real screenshots. The pre-filled sections describe the part of the work that is already done, and
> they are accurate as written. Do not add claims about Junie beyond the tasks Junie actually performed.

## 1. Summary

Fearless Ledger was built in two phases:

1. **Scaffolding and core build: an autonomous coding agent.** An autonomous coding agent (not Junie) ran
   unattended in a container from the project specification. It wrote the repository scaffold, the Leaguepedia data
   pipeline, the core models, the tests, the React web app, CI and the docs, and generated the committed dataset
   snapshot from the live Leaguepedia Cargo API.
2. **Reserved tasks: Junie in WebStorm.** Four well-scoped tasks were deliberately left unimplemented and written
   up in [`JUNIE_TASKS.md`](../JUNIE_TASKS.md). The entrant ran them with Junie inside WebStorm and verified them with
   the IDE (diff viewer, inspections, Vitest runner, run configurations).

## 2. What the autonomous coding agent built (phase 1)

| Area | Files |
|---|---|
| Repo scaffold, tooling, CI | `package.json`, `tsconfig.json` (strict, `noUncheckedIndexedAccess`), `vite.config.ts`, `vitest.config.ts`, Tailwind config, `.github/workflows/ci.yml`, `.run/*.run.xml` |
| Data pipeline | `scripts/cargo.ts` (throttled, cached, resumable Cargo client), `scripts/fetch-leaguepedia.ts`, `scripts/tournaments.ts`, `scripts/normalize-lib.ts`, `scripts/normalize.ts`, `scripts/ddragon.ts` |
| Core models (`src/core/`) | `schema.ts` (dataset schema and validator), `champions.ts` (name → Data Dragon id), `rules.ts` (Fearless variants, burned sets, rule detection), `hungarian.ts` (rectangular Kuhn–Munkres), `features.ts` (proficiency features with strict date cutoffs), `elo.ts`, `logit.ts` (conditional logit and ban approximation), `rng.ts`, `simulate.ts` (seeded Monte Carlo), `plan.ts` (series planner), `ledger.ts` (Live Ledger state machine), `pipeline.ts`, `teams.ts` |
| Evaluation | `scripts/backtest-lib.ts`, `scripts/backtest.ts` → `data/backtest.json`, `scripts/plan-cli.ts` |
| Tests | `src/core/*.test.ts`, `scripts/*.test.ts`, synthetic fixtures in `tests/fixtures/` (test-only), Playwright smoke test `tests/e2e/smoke.spec.ts` |
| Web app (`src/web/`) | Web Worker compute (`worker.ts`, `workerClient.ts`, `protocol.ts`), screens Setup, Plan, Live Ledger, Replay, Scouting Sheet, Model Card, the hand-rolled SVG Pool Erosion chart, error and empty states |
| Docs | `README.md`, `ATTRIBUTION.md`, `DATA_STATUS.md`, `JUNIE_TASKS.md`, this template |

Junie did **not** build any of the above.

## 3. What Junie did (phase 2) — only the tasks in JUNIE_TASKS.md

For each task, record what actually happened. If a task was not done, write "not done" and leave it out of the Devpost description.

### Task 1 — CSV export and print stylesheet (Scouting Sheet)
- Prompt used: [ENTRANT TO COMPLETE]
- What Junie changed (files, short description): [ENTRANT TO COMPLETE]
- What you corrected or rejected in review: [ENTRANT TO COMPLETE]
- Before screenshot: [ENTRANT TO COMPLETE — `docs/img/task1-before.png`]
- After screenshot: [ENTRANT TO COMPLETE — `docs/img/task1-after.png`]
- Commit: [ENTRANT TO COMPLETE — hash and message naming Junie]

### Task 2 — Property-style tests for hungarian.ts and rules.ts
- Prompt used: [ENTRANT TO COMPLETE]
- What Junie changed: [ENTRANT TO COMPLETE]
- Did any property find a real bug? [ENTRANT TO COMPLETE]
- Before/after (Vitest runner test tree screenshots): [ENTRANT TO COMPLETE]
- Commit: [ENTRANT TO COMPLETE]

### Task 3 — Accessibility and keyboard pass on Live Ledger pickers
- Prompt used: [ENTRANT TO COMPLETE]
- What Junie changed: [ENTRANT TO COMPLETE]
- Keyboard-only recording of a game verified? [ENTRANT TO COMPLETE]
- Before/after screenshots (focus rings, accessibility tree): [ENTRANT TO COMPLETE]
- Commit: [ENTRANT TO COMPLETE]

### Task 4 — Shareable Live Ledger URLs
- Prompt used: [ENTRANT TO COMPLETE]
- What Junie changed: [ENTRANT TO COMPLETE]
- Private-window restore verified? [ENTRANT TO COMPLETE]
- Before/after screenshots: [ENTRANT TO COMPLETE]
- Commit: [ENTRANT TO COMPLETE]

## 4. How the IDE was used to verify the work

Pre-filled with the intended checks. Edit it to match what you actually did.

- **Shared run configurations** (`.run/`): `dev (Vite)`, `test (Vitest, all)`, `test: Vitest src/core only`,
  `backtest`, `fetch Leaguepedia`, `normalize dataset`, `build`, `plan CLI (T1 vs Gen.G)`.
- **Vitest runner**: run the core suites (Hungarian vs brute force, hard/soft burned sets, simulator determinism,
  logit vs uniform, champion-map coverage, leakage tests) from the gutter and the test tree.
- **Diff viewer**: review every Junie change before accepting it.
- **Inspections**: Code ▸ Inspect Code on changed files, TypeScript strict errors.
- Screenshots of the above: [ENTRANT TO COMPLETE]

## 5. JetBrains tools used

| Tool | Used for |
|---|---|
| WebStorm / IntelliJ IDEA Ultimate | [ENTRANT TO COMPLETE — e.g. running the .run configs, reviewing diffs, inspections, Vitest runner] |
| Junie | Only the four tasks in JUNIE_TASKS.md: [ENTRANT TO COMPLETE — list which were completed] |
| AI Assistant | [ENTRANT TO COMPLETE — or "not used"] |

## 6. Honest notes

- The data pipeline, models, UI and the measured backtest were produced by the autonomous coding agent, and the
  numbers come from `data/backtest.json`.
- [ENTRANT TO COMPLETE — anything that went wrong, was redone, or was left out]
