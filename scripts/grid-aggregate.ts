/**
 * npm run grid -> data/grid-aggregates.json
 *
 * Streams every League of Legends series in the official GRID hackathon data
 * once and writes aggregates only (counts and rates, each with its sample
 * size). No per-game row and no raw GRID file ever leaves the source tree:
 * the data is licensed for the hackathon only.
 *
 * The data lives OUTSIDE this repository; point STL_DATA_DIR at it.
 */
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join, resolve } from 'node:path';
import * as zlib from 'node:zlib';
import type { Transform } from 'node:stream';
import { ChampionResolver, type DDragonChampion } from '../src/core/champions';
import { arg, loadDataset } from './load-dataset';
import {
  CLOUD9_GRID_NAME, DraftCollector, GridAggregator, crossCheck, normalizeTeamName, parseCsv, teamsMatch,
  type ComparableGame, type GridAggregates,
} from './grid-lib';

const LICENSE_NOTE =
  'Aggregated from official GRID esports data provided for the Sky\'s The Limit 2026 Cloud9 x JetBrains hackathon. ' +
  'The underlying data is proprietary and licensed for the hackathon only: no raw GRID file, per-game row or player row is stored in this repository, only the counts below.';

const DEFAULT_DIR = '../../../grid-data/stl-hackathon-2026-grid-starter';

/** Node 23+ ships zstd in zlib; @types/node 20 does not describe it yet. */
const zstd = (zlib as unknown as { createZstdDecompress?: () => Transform }).createZstdDecompress;
if (!zstd) {
  console.error(`This script needs Node 23+ for zlib.createZstdDecompress (running ${process.version}).`);
  process.exit(1);
}
const createZstdDecompress = zstd;

const dataDir = resolve(process.cwd(), arg('data') ?? process.env.STL_DATA_DIR ?? DEFAULT_DIR);
const topN = Number(arg('top') ?? 10);
const limit = Number(arg('limit') ?? 0);

if (!existsSync(join(dataDir, 'lol', 'series.csv'))) {
  // noinspection HtmlDeprecatedTag,XmlDeprecatedElement - "<dir>" is a CLI usage placeholder in a string, not markup
  console.error(`No GRID data at ${dataDir}. Set STL_DATA_DIR (or --data <dir>) to your local clone of the hackathon data repository.`);
  process.exit(1);
}

const ddragon = (JSON.parse(readFileSync(join(process.cwd(), 'data', 'ddragon-champions.json'), 'utf8')) as { champions: DDragonChampion[] }).champions;
const resolver = new ChampionResolver(ddragon);
const aggregator = new GridAggregator(resolver);

/** lol/series.csv: series_id,event,stage,scheduled_start,teams,file */
const seriesIndex = parseCsv(readFileSync(join(dataDir, 'lol', 'series.csv'), 'utf8'));
const rows = limit > 0 ? seriesIndex.slice(0, limit) : seriesIndex;

/** "A vs B" -> ["A", "B"] */
const splitTeams = (s: string): string[] => s.split(/\s+vs\.?\s+/i).map((x) => x.trim()).filter(Boolean);

const cloud9Opponents = new Map<string, string>();
for (const r of seriesIndex) {
  const teams = splitTeams(r.teams ?? '');
  if (!teams.some((t) => teamsMatch(t, CLOUD9_GRID_NAME))) continue;
  for (const t of teams) {
    if (!teamsMatch(t, CLOUD9_GRID_NAME)) cloud9Opponents.set(normalizeTeamName(t), t);
  }
}

async function readSeries(file: string, seriesId: string): Promise<ReturnType<DraftCollector['result']>> {
  const collector = new DraftCollector(seriesId);
  const stream = createReadStream(file).pipe(createZstdDecompress());
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of rl) collector.push(line);
  return collector.result();
}

const t0 = performance.now();
let skipped = 0;
let done = 0;
for (const row of rows) {
  const seriesId = row.series_id ?? '';
  const file = join(dataDir, row.file ?? '');
  if (!seriesId || !existsSync(file)) { skipped++; continue; }
  try {
    const draft = await readSeries(file, seriesId);
    if (draft.games.length === 0) { skipped++; continue; }
    aggregator.add(draft);
  } catch (e) {
    skipped++;
    console.warn(`series ${seriesId}: ${(e as Error).message}`);
  }
  done++;
  if (done % 50 === 0) console.log(`  ${done}/${rows.length} series (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
}

// --- cross-check against the committed Leaguepedia dataset -----------------

const metaGames = parseCsv(readFileSync(join(dataDir, 'meta', 'games.csv'), 'utf8')).filter((g) => g.title === 'lol' && g.session_valid === 'True');
const rosters = parseCsv(readFileSync(join(dataDir, 'meta', 'rosters.csv'), 'utf8')).filter((r) => r.title === 'lol' && r.participation_status === 'active');

const picksByGame = new Map<string, { player: string; champion: string }[]>();
for (const r of rosters) {
  const key = r.game_id ?? '';
  const champion = resolver.resolve(r.character_name ?? '');
  if (!key || !champion || !r.player_name) continue;
  const list = picksByGame.get(key);
  const pick = { player: r.player_name, champion };
  if (list) list.push(pick); else picksByGame.set(key, [pick]);
}

const gridGames: ComparableGame[] = [];
for (const g of metaGames) {
  const picks = picksByGame.get(g.game_id ?? '');
  const date = g.started_at ?? '';
  if (!picks || !date || !g.team1_name || !g.team2_name) continue;
  gridGames.push({ date, gameNumber: Number(g.game_number), teams: [g.team1_name, g.team2_name], picks });
}

const dataset = loadDataset();
const teamName = new Map(dataset.teams.map((t) => [t.id, t.name]));
const playerName = new Map(dataset.players.map((p) => [p.id, p.name]));
const championKey = new Map(dataset.champions.map((c) => [c.id, c.key]));
const datasetPicks = new Map<number, { player: string; champion: string }[]>();
for (const p of dataset.picks) {
  const player = playerName.get(p.player);
  const champion = championKey.get(p.championId);
  if (!player || !champion) continue;
  const list = datasetPicks.get(p.gameId);
  const row = { player, champion };
  if (list) list.push(row); else datasetPicks.set(p.gameId, [row]);
}
const datasetGames: ComparableGame[] = [];
for (const g of dataset.games) {
  const blue = teamName.get(g.blueTeam);
  const red = teamName.get(g.redTeam);
  const picks = datasetPicks.get(g.id);
  if (!blue || !red || !picks) continue;
  datasetGames.push({ date: g.date, gameNumber: g.gameNumber, teams: [blue, red], picks });
}

const check = crossCheck(gridGames, datasetGames);

// --- write ------------------------------------------------------------------

const teamNames = [CLOUD9_GRID_NAME, ...cloud9Opponents.values()];
const out: GridAggregates = {
  meta: {
    source: 'GRID official hackathon data',
    generatedAt: new Date().toISOString(),
    seriesProcessed: aggregator.seriesProcessed,
    gamesProcessed: aggregator.gamesProcessed,
    seriesSkipped: skipped,
    license: LICENSE_NOTE,
  },
  champions: aggregator.championAggregates(),
  teams: aggregator.teamAggregates(teamNames, topN),
  crossCheck: check,
};
writeFileSync(join(process.cwd(), 'data', 'grid-aggregates.json'), JSON.stringify(out, null, 1));

const unresolved = aggregator.unresolvedChampionNames();
if (unresolved.length) console.warn(`unmapped champion names: ${unresolved.join(', ')}`);
console.log(`GRID: ${aggregator.seriesProcessed} series, ${aggregator.gamesProcessed} games, ${out.champions.length} champions (${((performance.now() - t0) / 1000).toFixed(0)} s, ${skipped} skipped)`);
console.log(`Teams reported: ${out.teams.length} (Cloud9 Kia and its ${cloud9Opponents.size} opponents)`);
console.log(`Cross-check vs Leaguepedia: ${check.gamesCompared} games, ${check.picksCompared} picks, ${check.mismatches} mismatches, agreement ${check.agreement === null ? 'n/a' : `${(100 * check.agreement).toFixed(2)}%`}`);
console.log('wrote data/grid-aggregates.json (aggregates only, no raw GRID data)');
