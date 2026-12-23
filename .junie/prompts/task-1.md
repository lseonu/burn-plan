In this Vite + React + TypeScript repo, add CSV export and a print stylesheet to the Scouting Sheet
(src/web/pages/Scouting.tsx). Create src/web/csv.ts exporting toCsv(rows: Record<string, string|number|null>[], columns: string[]): string
with RFC 4180 quoting, plus src/web/csv.test.ts (Vitest) covering commas, quotes and null values. Add a "Download CSV"
button that builds rows from the ScoutResult already in the page (columns: role, player, champion, games, wins,
shrunk_wr, last_played, score, above_threshold) and downloads scouting-<team>-<asOf>.csv via a Blob URL.
Add a "Print" button calling window.print() and @media print rules in src/web/index.css that hide header/nav/footer
and buttons and render tables black-on-white. Do not change anything in src/core. Keep Tailwind classes consistent.
