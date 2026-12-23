# Project rules for Junie

Burn Plan is a static React + TypeScript app (Vite) that plans League of Legends Fearless Draft series.
There is no server and no API key at runtime.

## Layout

- `src/core/`: pure, framework-free model code (Elo, logit fit, Monte Carlo simulation, Hungarian
  assignment, Fearless rules, ledger). No DOM, no React. Every module has a `*.test.ts` next to it.
- `src/web/`: the React UI. Pages in `src/web/pages/`, shared state in `src/web/state.tsx`.
- `scripts/`: Node data pipeline run with `tsx` (fetch, normalize, backtest, GRID aggregation).
- `data/`: committed, reproducible JSON snapshots. `data/raw/` and any GRID source data are gitignored.
- `tests/e2e/`: Playwright tests against `npm run preview`.

## Commands (run them; never claim a result you did not see)

- `npm test`: Vitest unit and property tests. Must pass.
- `npm run typecheck`: strict `tsc` with `noUncheckedIndexedAccess`. Must be clean.
- `npm run build`: production build. Must succeed.
- `npm run e2e`: Playwright. Run it when you change anything a user can see.

## Rules

1. Real data only. Never add invented match data outside `tests/fixtures/`, and label fixtures as synthetic.
2. GRID data is licensed for this hackathon only: never commit raw GRID files or per-game rows derived from
   them. Ship aggregates only (counts, rates, timings), each with its sample size.
3. Keep `src/core` pure and deterministic: randomness goes through `src/core/rng.ts` with an explicit seed.
4. Every new core function gets unit tests; every new screen or control gets a Playwright check.
5. Accessibility: interactive controls are keyboard-reachable, have an accessible name, and respect
   `prefers-reduced-motion`.
6. fast-check v5: `fc.assert` returns a Promise. Always `await` it, or the property is never checked.
7. Do not commit. Leave the change in the working tree for review.
