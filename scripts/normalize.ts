/** Read data/raw/, build data/dataset.json + data/champions.json, run rule detection. */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CargoRow } from './cargo';
import { TOURNAMENTS } from './tournaments';
import { loadOrFetchDDragon } from './ddragon';
import { normalize, type RawTables } from './normalize-lib';
import { validateDataset } from '../src/core/schema';

const ROOT = process.cwd();
const RAW = join(ROOT, 'data', 'raw');

function readTable(table: string): { rows: CargoRow[]; fetchedAt: string } {
  const dir = join(RAW, table);
  if (!existsSync(dir)) return { rows: [], fetchedAt: '' };
  const rows: CargoRow[] = [];
  let fetchedAt = '';
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const j = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { rows: CargoRow[]; fetchedAt?: string };
    rows.push(...j.rows);
    if (j.fetchedAt && j.fetchedAt > fetchedAt) fetchedAt = j.fetchedAt;
  }
  return { rows, fetchedAt };
}

async function main(): Promise<void> {
  const g = readTable('ScoreboardGames'), p = readTable('ScoreboardPlayers'), m = readTable('MatchSchedule');
  if (!g.rows.length) {
    console.error('No raw ScoreboardGames pages in data/raw/. Run `npm run fetch` first (no key needed).');
    process.exit(1);
  }
  const dd = await loadOrFetchDDragon();
  const raw: RawTables = { ScoreboardGames: g.rows, ScoreboardPlayers: p.rows, MatchSchedule: m.rows };
  const fetchedAt = [g.fetchedAt, p.fetchedAt, m.fetchedAt].sort().pop() ?? new Date().toISOString();
  const { dataset, raw: out, stats } = normalize(raw, TOURNAMENTS, dd.champions, fetchedAt, dd.version);
  if (stats.unmapped.length) {
    console.error(`Unmapped champion names (${stats.unmapped.length}): ${stats.unmapped.join(', ')}`);
    console.error('Add them to CHAMPION_OVERRIDES in src/core/champions.ts.');
    process.exit(1);
  }
  const v = validateDataset(JSON.parse(JSON.stringify(out)));
  if (!v.ok) { console.error('Validation failed:', v.errors.slice(0, 10)); process.exit(1); }
  const json = JSON.stringify(out);
  writeFileSync(join(ROOT, 'data', 'dataset.json'), json);
  writeFileSync(join(ROOT, 'data', 'champions.json'), JSON.stringify({ ddragonVersion: dd.version, champions: dataset.champions }, null, 1));
  console.log(`dataset.json: ${dataset.games.length} games, ${dataset.series.length} series, ${dataset.picks.length} picks, ${dataset.bans.length} bans, ${dataset.teams.length} teams, ${dataset.players.length} players, ${dataset.champions.length} champions (${(json.length / 1e6).toFixed(2)} MB)`);
  console.log(`date range ${dataset.meta.dateRange.from} .. ${dataset.meta.dateRange.to}; hash ${dataset.meta.datasetHash.slice(0, 12)}`);
  console.log('stats', JSON.stringify(stats));
  console.table(dataset.ruleDetection.map((r) => ({ tournament: r.tournamentName, series: r.multiGameSeries, within: r.withinRepeats, cross: r.crossRepeats, decider: r.deciderOnlyRepeats, reset: r.finalGameReset, label: r.label })));
  const covered = new Set(dataset.tournaments.map((t) => t.name));
  const missing = TOURNAMENTS.filter((t) => !covered.has(t.overviewPage)).map((t) => t.overviewPage);
  writeFileSync(join(ROOT, 'data', 'normalize-stats.json'), JSON.stringify({ ...stats, tournamentsWithData: covered.size, tournamentsWithoutData: missing }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
