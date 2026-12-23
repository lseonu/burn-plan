# Fearless Ledger: Workflow Story

How AI tools built Fearless Ledger, and what each one did.

## 1. Summary

Fearless Ledger was built in two phases:

1. **Core build: an autonomous coding agent (Claude).** An agentic hackathon harness ran Claude unattended in a
   container from a written project spec. It wrote the repository scaffold, the Leaguepedia data pipeline, the core
   models, 92 tests, the React web app, CI and the docs. It also generated the committed dataset snapshot from the
   live Leaguepedia Cargo API.
2. **Reserved tasks: JetBrains Junie.** Four well-scoped tasks were deliberately left unimplemented and written up
   in [`JUNIE_TASKS.md`](../JUNIE_TASKS.md) with a prompt and acceptance checks each. Junie implemented all four. Each
   change was reviewed against its acceptance checks before it was committed, and two went back to Junie with review
   findings.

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
  total equals the chosen cells, equals a brute-force optimum up to 6×6, transpose invariant) and
  `rules.property.test.ts` (none is empty, hard ⊇ soft, final-game reset, monotone burns, `availableFor`), each with
  200 runs and seed 42.
- **Review found a real problem: the tests could not fail.** The plan was to disable the final-game-reset line in
  `burnedFor` and confirm a property fails. The existing hand-written test failed, but all property tests stayed green.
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

## 4. JetBrains tools used

| Tool | Used for |
|---|---|
| Junie (CLI) | All four tasks in `JUNIE_TASKS.md`, plus the two review follow-ups |
| WebStorm / IntelliJ IDEA | Not used to run the Junie tasks. Shared run configurations (`.run/`) are committed for anyone opening the project in a JetBrains IDE. |
| AI Assistant | Not used |

## 5. Honest notes

- The data pipeline, models, UI and the measured backtest were produced by the autonomous coding agent. The
  numbers come from `data/backtest.json`.
- The original plan was to run Junie inside WebStorm. It was run from the Junie CLI instead, so there are no IDE
  screenshots. The commit messages and this document are the record.
- The lesson from task 2: a green test run doesn't prove the tests test anything. A one-line mutation found that
  every new property test was vacuous.
