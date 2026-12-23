# WebStorm inspection triage

Source: `docs/webstorm-inspections/before.txt` (34 findings, WebStorm 2026.3.2 headless `inspect.sh`,
profile `.idea/inspectionProfiles/Project_Default.xml`, run 2026-12-23).

No inspection was disabled in the shared profile. False positives are suppressed one by one with a
`noinspection` comment (JS/TS, YAML) or `<!--suppress -->` (HTML) and a short reason.

| Inspection | File:line (before) | Verdict | Reason |
|---|---|---|---|
| DuplicatedCode | scripts/backtest-lib.ts:21 | fixed | Real duplicate; both sites now call the new `groupBy` helper in `src/core/group.ts` (unit-tested in `group.test.ts`). |
| DuplicatedCode | src/core/logit.ts:44 | fixed | Same duplicate pair; replaced by `groupBy`. |
| ExceptionCaughtLocallyJS | scripts/cargo.ts:77 | fixed | One attempt is now `CargoClient.attempt()`, which returns `{ ok: false, error }` instead of throwing into its own `try`. |
| ExceptionCaughtLocallyJS | scripts/cargo.ts:78 | fixed | Same restructuring; retry count, backoff and jitter are unchanged and the cargo tests still pass. |
| ExceptionCaughtLocallyJS | scripts/cargo.ts:84 | fixed | Non-JSON response is returned as a retryable error value, not thrown. |
| ExceptionCaughtLocallyJS | scripts/cargo.ts:89 | fixed | Cargo API error is returned as an error value, not thrown. |
| GrazieInspection | src/core/plan.ts:4 | fixed | Rewrote the formula comment to avoid the unpaired `g'` apostrophes. |
| GrazieInspection | docs/WORKFLOW_STORY.md:50 | fixed | "hand-written" → "handwritten". |
| GrazieInspection | docs/WORKFLOW_STORY.md:89 | fixed | "the tests test anything" → "the tests check anything". |
| GrazieInspection | JUNIE_TASKS.md:32 | fixed | "Afterwards" → "Afterward" (American English). |
| GrazieInspection | src/core/logit.ts:206 | fixed | Replaced the `predict(player, available):` doc prefix with a plain sentence. |
| GrazieInspection | README.md:55 | fixed | "hand-written" → "handwritten". |
| GrazieInspection | tests/fixtures/synthetic-grid-events.ts:2 | fixed | "hand-written" → "handwritten"; the file keeps its SYNTHETIC label. |
| GrazieInspection | tests/e2e/smoke.spec.ts:89 | fixed | Reworded the JSDoc so "Fill" is not followed by "both". |
| HtmlDeprecatedTag | scripts/grid-aggregate.ts:42 | suppressed | False positive: `<dir>` is a CLI usage placeholder inside a template string, not markup. |
| XmlDeprecatedElement | scripts/grid-aggregate.ts:42 | suppressed | Same `<dir>` placeholder; suppressed on the same `noinspection` line. |
| HtmlUnknownAnchorTarget | src/web/components/Layout.tsx:14 | suppressed | False positive: `#/` is the HashRouter home route, not an in-page anchor. |
| HtmlUnknownTarget | index.html:5 | suppressed | False positive: `favicon.svg` is served from `public/` by Vite. |
| JSUnusedGlobalSymbols | tests/e2e/playwright.config.ts:4 | suppressed | False positive: Playwright loads this default export from the config file. |
| JSUnusedGlobalSymbols | src/core/rng.ts:14 | fixed | `sampleIndex` had no importer anywhere (src, scripts, tests); removed. |
| JSUnusedGlobalSymbols | src/web/components/ui.tsx:76 | fixed | `TeamDot` was never rendered; removed. |
| JSUnusedGlobalSymbols | src/core/features.ts:226 | fixed | `mainRole` had no caller; removed. |
| JSUnusedGlobalSymbols | tests/fixtures/synthetic-grid-events.ts:9 | fixed | Unused `SYNTHETIC` constant removed; the fixture is still labelled synthetic in its header comment. |
| JSUnusedGlobalSymbols | src/core/pipeline.ts:252 | fixed | `isSeriesComplete` had no caller (Replay.tsx computes its own); removed. |
| JSUnusedGlobalSymbols | src/web/lib.ts:48 | fixed | `championMaps` had no caller; removed. |
| JSUnusedLocalSymbols | src/web/pages/Replay.tsx:80 | fixed | Dropped the unused `n` from the destructuring in the list render (`n` is still used by the filter). |
| TrivialIfJS | src/core/plan.ts:78 | fixed | `if (…) return true; return false;` → `return !isResetGame(g) && input.burned.has(c);`. |
| UndefinedParamsPresent | .github/workflows/ci.yml:22 | suppressed | False positive: `actions/setup-node` inputs cannot be resolved offline. |
| UndefinedParamsPresent | .github/workflows/ci.yml:23 | suppressed | Same `with:` block as line 22, covered by the same YAML `noinspection` comment. |
| UndefinedParamsPresent | .github/workflows/ci.yml:34 | suppressed | False positive: `actions/upload-pages-artifact` input, not resolvable offline. |
| UndefinedParamsPresent | .github/workflows/ci.yml:45 | suppressed | False positive: `actions/setup-node` inputs in the e2e job. |
| UndefinedParamsPresent | .github/workflows/ci.yml:46 | suppressed | Same `with:` block as line 45, covered by the same comment. |
| VulnerableLibrariesLocal | package.json:43 | fixed | vite 5.4.21 → ^7.3.8 (above the 6.4.6 safe version); `@vitejs/plugin-react` bumped to ^5.1.2 for peer compatibility. |
| VulnerableLibrariesLocal | package.json:44 | fixed | vitest 2.1.9 → ^4.1.12 (above the 4.1.11 safe version); no config or API change was needed. |

## Notes

- `npm install` on npm 10 hits an arborist bug (`Cannot read properties of null (reading 'edgesOut')`) while
  resolving vitest 4's optional peers; `npm install --legacy-peer-deps` works and regenerated `package-lock.json`.
- Gates after the pass: `npm test`, `npm run typecheck`, `npm run build` and `npm run e2e` all pass.
