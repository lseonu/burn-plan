/**
 * Fetch raw Leaguepedia Cargo data (ScoreboardGames, ScoreboardPlayers, MatchSchedule)
 * for the tournaments in scripts/tournaments.ts. Keyless. Throttled to >= 1.5 s between
 * requests, retries with backoff, caches each page under data/raw/<table>/<sha1>.json
 * and skips cached pages, so it is resumable.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CargoClient, FIELDS, ORDER_BY, overviewWhere } from './cargo';
import { TOURNAMENTS } from './tournaments';

const ROOT = process.cwd();
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  mkdirSync(join(ROOT, 'data'), { recursive: true });
  const client = new CargoClient({
    fetchImpl: (url, init) => fetch(url, init),
    sleep,
    now: () => Date.now(),
    random: Math.random,
    log: (m) => console.log(m),
    cacheDir: join(ROOT, 'data', 'raw'),
    minIntervalMs: Math.max(1500, Number(process.env.FETCH_INTERVAL_MS ?? 1500)),
    maxAttempts: 6,
  });
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
  const tours = only ? TOURNAMENTS.filter((t) => t.overviewPage.includes(only)) : TOURNAMENTS;
  const started = Date.now();
  // Pass 1: schedule + games (games carry role-ordered Team1Players/Team1Picks, enough to build the dataset).
  // Pass 2: ScoreboardPlayers (explicit IngameRole per player; used to confirm/override roles).
  const passes = [['MatchSchedule', 'ScoreboardGames'], ['ScoreboardPlayers']] as const;
  const skipPlayers = process.argv.includes('--skip-players');
  for (const [pi, tables] of passes.entries()) {
    if (pi === 1 && skipPlayers) { console.log('Skipping ScoreboardPlayers pass (--skip-players)'); continue; }
  let i = 0;
  for (const tour of tours) {
    i++;
    console.log(`[pass ${pi + 1}] [${i}/${tours.length}] ${tour.overviewPage}`);
    for (const table of tables) {
      const rows = await client.all(table, {
        tables: table,
        fields: [...FIELDS[table]],
        where: overviewWhere(table, tour.overviewPage),
        orderBy: ORDER_BY[table],
        limit: 500,
      });
      console.log(`  ${table}: ${rows.length} rows`);
    }
  }
  }
  const msg = `Fetch complete: ${tours.length} tournaments, ${client.networkRequests} network requests, ${client.cacheHits} cache hits, ${Math.round((Date.now() - started) / 1000)} s`;
  console.log(msg);
  writeStatus(`OK - ${msg}`);
}

function writeStatus(line: string): void {
  writeFileSync(join(ROOT, 'data', 'fetch-status.json'), JSON.stringify({ at: new Date().toISOString(), status: line }, null, 1));
  if (line.startsWith('FAILED')) {
    const body = `# Data status\n\nLast fetch run: ${new Date().toISOString()}\n\n${line}\n\nSource: Leaguepedia Cargo API (https://lol.fandom.com), CC BY-SA 3.0. See ATTRIBUTION.md.\n`;
    writeFileSync(join(ROOT, 'DATA_STATUS.md'), body);
  }
}

main().catch((e: unknown) => {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`\nFETCH FAILED: ${msg}`);
  console.error('The Leaguepedia API may be unreachable or blocking this IP. No data was fabricated.');
  console.error('Re-run `npm run fetch` later (it resumes from data/raw/), then `npm run normalize`.');
  writeStatus(`FAILED - ${msg}. The fetch could not complete in this environment; no data was fabricated. Run \`npm run fetch && npm run normalize && npm run backtest\` on a machine with network access (no key needed).`);
  process.exit(1);
});
