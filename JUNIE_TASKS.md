# Reserved tasks for Junie (JetBrains) — run by the entrant in WebStorm

These four tasks were **deliberately left unimplemented** by the autonomous coding agent that built the rest of
the project. They are reserved for the entrant to run with **Junie inside WebStorm** (or IntelliJ IDEA Ultimate),
review with the IDE, and commit. Do not mark a task done in the README or `docs/WORKFLOW_STORY.md` until Junie's
change is reviewed and merged.

General workflow for every task:

1. Open the project in WebStorm and run the shared run configuration **test (Vitest, all)** (`.run/test.run.xml`) to confirm everything is green first.
2. Open the Junie tool window, paste the *Junie prompt* below, and let Junie propose the change.
3. Review every file in WebStorm's **diff viewer** (Junie's changes or VCS ▸ Local Changes). Reject anything outside the task scope.
4. Run **Code ▸ Inspect Code** on the changed files and fix any new warnings.
5. Run the Vitest run configurations and the **dev (Vite)** configuration, and check the acceptance criteria by hand.
6. Take before/after screenshots for `docs/WORKFLOW_STORY.md`.
7. Commit with a message that names Junie, e.g. `feat(scouting): CSV export and print stylesheet (implemented with Junie, reviewed in WebStorm)`.

Status: all four are **done** (commits `85b7719`, `fb24f6f`, `73cb70e`, `cad1b36`). Two more Junie tasks followed (GRID data and Cloud9 Kia views; the WebStorm inspection fix pass); every prompt is in `.junie/prompts/` and every transcript in `.junie/sessions/`. See `docs/WORKFLOW_STORY.md`.

---

## Task 1: CSV export and print stylesheet for the Scouting Sheet

**Scope:** `src/web/pages/Scouting.tsx`, a new `src/web/csv.ts` helper and its Vitest test, and print CSS in `src/web/index.css`.

**Acceptance checks**
- A "Download CSV" button on the Scouting Sheet downloads `scouting-<team>-<asOf>.csv` with columns
  `role,player,champion,games,wins,shrunk_wr,last_played,score,above_threshold`, one row per player-champion.
- Champion names containing commas or quotes are escaped correctly (covered by a unit test of the CSV helper).
- A "Print" button calls `window.print()`. In print preview the header nav, footer links and buttons are hidden, the
  five player tables use a white background with black text, and no table is split across pages where avoidable.
- `npm test` and `npm run typecheck` pass. Before this task, `grep -rni "csv" src/web` prints nothing. Afterward it finds the new code.

**Junie prompt**
```
In this Vite + React + TypeScript repo, add CSV export and a print stylesheet to the Scouting Sheet
(src/web/pages/Scouting.tsx). Create src/web/csv.ts exporting toCsv(rows: Record<string, string|number|null>[], columns: string[]): string
with RFC 4180 quoting, plus src/web/csv.test.ts (Vitest) covering commas, quotes and null values. Add a "Download CSV"
button that builds rows from the ScoutResult already in the page (columns: role, player, champion, games, wins,
shrunk_wr, last_played, score, above_threshold) and downloads scouting-<team>-<asOf>.csv via a Blob URL.
Add a "Print" button calling window.print() and @media print rules in src/web/index.css that hide header/nav/footer
and buttons and render tables black-on-white. Do not change anything in src/core. Keep Tailwind classes consistent.
```

**How to verify in WebStorm**
- Diff viewer: only `Scouting.tsx`, `csv.ts`, `csv.test.ts` and `index.css` should change.
- Run the Vitest gutter icon on `csv.test.ts` and check it passes.
- Run **dev (Vite)**, open Scouting, download the CSV and open it in the IDE's CSV viewer. Check print preview in the browser.
- Inspect Code on the changed files: no new warnings.

---

## Task 2: Property-style edge-case tests for `hungarian.ts` and `rules.ts`

**Scope:** new test files only (`src/core/hungarian.property.test.ts`, `src/core/rules.property.test.ts`) plus the
`fast-check` dev dependency. No production code changes unless a test finds a real bug, in which case fix it in a separate commit.

**Acceptance checks**
- `fast-check` properties for `solveAssignment`: the assignment is injective, never uses `-Infinity` cells, its total
  equals the sum of chosen cells, it matches a brute-force solver for n,m ≤ 6, and it is invariant (up to the
  objective) under transposition and under adding a constant to every allowed cell of a square matrix.
- Properties for `burnedFor` / `availableFor`: the hard burned set is a superset of the soft one; soft for team A never
  contains champions picked only by team B; `none` is always empty; final-game reset gives an empty set exactly in game `bestOf`;
  burns are monotone non-decreasing in game number (except at the reset game).
- At least 200 runs per property with a fixed seed. `npm test` passes.

**Junie prompt**
```
Add property-based tests with fast-check (install as a devDependency) for src/core/hungarian.ts (solveAssignment)
and src/core/rules.ts (burnedFor, availableFor). Create src/core/hungarian.property.test.ts and
src/core/rules.property.test.ts using Vitest. Properties: assignment injective, never uses -Infinity cells, total equals
sum of chosen cells, equals a brute-force optimum for matrices up to 6x6 (lexicographic: maximize number of allowed
matches, then weight), invariance under transpose. For rules: hard ⊇ soft burned sets, soft excludes opponent-only
picks, mode 'none' is empty, finalGameReset empties burns only in game === bestOf, burns monotone in game number.
Use fc.assert with { numRuns: 200, seed: 42 }. Do not modify production code; if a property fails, report it.
```

**How to verify in WebStorm**
- Run both new files with the Vitest runner (gutter icons) and check the run count in the test tree.
- Deliberately break `burnedFor` locally (e.g. ignore `finalGameReset`) and confirm a property fails, then revert using Local History.
- Diff viewer: only the two test files, `package.json` and `package-lock.json` should change.

---

## Task 3: Accessibility and keyboard-navigation pass on the Live Ledger pickers

**Scope:** `src/web/components/ChampionPicker.tsx`, `src/web/pages/Ledger.tsx`.

**Acceptance checks**
- The picker follows the WAI-ARIA combobox pattern: `role="combobox"`, `aria-expanded`, `aria-controls`,
  `aria-activedescendant`, and options with `role="option"` and `aria-disabled` for burned champions.
- Arrow Up/Down move the active option and skip disabled (burned or in-use) options. Enter selects, Escape closes,
  and Tab moves to the next picker in role order (Team A TOP→SUPPORT, then Team B).
- Validation errors are linked to their picker with `aria-describedby` and announced through an `aria-live="polite"` region.
- The whole game can be recorded with the keyboard only, and focus is visible on every control.
- `npm test`, `npm run typecheck` and `npm run e2e` (if Chromium is available) pass.

**Junie prompt**
```
Improve accessibility of the champion type-ahead in src/web/components/ChampionPicker.tsx and the Live Ledger
form in src/web/pages/Ledger.tsx. Implement the WAI-ARIA combobox pattern (role=combobox, aria-expanded,
aria-controls, aria-activedescendant, listbox options with role=option and aria-disabled for burned/in-use
champions). Add ArrowUp/ArrowDown navigation that skips disabled options, Enter to select, Escape to close, and keep
Tab order TOP→SUPPORT for Team A then Team B. Connect per-picker validation errors with aria-describedby and add an
aria-live="polite" region that announces errors after "Record game". Keep the current visual design and do not
change src/core.
```

**How to verify in WebStorm**
- Diff viewer: changes limited to the two files.
- Run **dev (Vite)** and record a whole game using only the keyboard. Check with a screen reader or the browser's accessibility tree.
- Inspect Code ▸ HTML/JSX accessibility inspections on the changed files.
- Run **test (Vitest, all)** and the Playwright smoke test (`npm run e2e`).

---

## Task 4: Shareable Live Ledger URLs

**Scope:** a new `src/web/share.ts` (encode/decode plus a Vitest test), and small changes in `src/web/state.tsx` and `src/web/pages/Ledger.tsx`.

**Acceptance checks**
- `encodeState` / `decodeState` turn `{teamA, teamB, bestOf, rule, seed, games}` into compact base64url and back
  (round-trip unit test, including an invalid-input test that returns `null` instead of throwing).
- A "Copy link" button on the Live Ledger copies `<site>#/ledger?s=<payload>`.
- Opening that URL in a private window restores the same score, burned champions and remaining plan. Invalid payloads
  show a dismissible notice and fall back to the saved local state.
- `npm test` and `npm run typecheck` pass.

**Junie prompt**
```
Add shareable URLs for the Live Ledger. Create src/web/share.ts with encodeState(state) and decodeState(s) that
serialize { teamA, teamB, bestOf, rule, seed, games } (LedgerGame[] from src/core/ledger.ts) to compact base64url JSON
and back, returning null on invalid input; add src/web/share.test.ts (Vitest) with round-trip and invalid-input
tests. In src/web/pages/Ledger.tsx add a "Copy link" button that writes `${location.origin}${location.pathname}#/ledger?s=<payload>`
to the clipboard. In src/web/state.tsx, on startup, if the hash contains ?s=, decode it and initialise setup +
ledger from it (validate with recordGame replay so invalid games are rejected), otherwise keep localStorage behaviour.
Do not change src/core.
```

**How to verify in WebStorm**
- Run `share.test.ts` with the Vitest runner.
- Run **dev (Vite)**, record one game, click Copy link, and open the URL in a private window: the score and burned tray should match.
- Diff viewer: only the listed files should change.
