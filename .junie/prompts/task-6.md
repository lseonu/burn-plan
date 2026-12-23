WebStorm's headless code inspection (inspect.sh with the shared profile in .idea/inspectionProfiles/Project_Default.xml) reported 34 findings, listed in docs/webstorm-inspections/before.txt. Follow .junie/AGENTS.md.

Triage every finding:
- Real problems: fix them. Remove genuinely unused exports and functions (check with grep that nothing imports them, including tests and scripts), simplify the trivial if, fix the grammar in comments and docs, deduplicate the duplicated code if it is a real duplicate, and restructure the locally caught throws in scripts/cargo.ts so control flow does not use throw-inside-try for retries (keep the retry and backoff behaviour identical and keep its tests passing).
- Vulnerable libraries: upgrade vite to a version >= 6.4.6 and vitest to a version >= 4.1.11 (and @vitest/* or plugin peers as needed). Fix any config or API changes the upgrades require.
- False positives (for example GitHub Actions `with:` parameters WebStorm cannot resolve offline, the HashRouter `#/` anchor, favicon.svg served from public/, a JSDoc `@loc`-like tag inside a string): suppress each one narrowly with a `// noinspection <InspectionId>` comment (or the YAML/HTML equivalent) and a short reason on the same or previous line. Do not disable inspections in the profile.

Write docs/webstorm-inspections/triage.md: a table with one row per finding (inspection, file:line, verdict fixed/suppressed, one-line reason).

Then run npm test, npm run typecheck, npm run build and npm run e2e and make sure all pass. Do not commit.
