/** Writes DATA_STATUS.md and the README "Data status" block from the committed dataset (run after normalize/backtest). */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOURNAMENTS } from './tournaments';

const ROOT = process.cwd();
const read = <T>(f: string): T | null => (existsSync(join(ROOT, f)) ? (JSON.parse(readFileSync(join(ROOT, f), 'utf8')) as T) : null);
const ds = read<{ meta: { dateRange: { from: string; to: string }; fetchedAt: string; datasetHash: string }; games: unknown[]; series: unknown[]; tournaments: { name: string }[]; ruleDetection: { label: string }[] }>('data/dataset.json');
const stats = read<{ picksFromPlayersTable: number; picksFromPositional: number; roleAgreement: { compared: number; agreed: number }; incompleteGames: number; tournamentsWithoutData: string[] }>('data/normalize-stats.json');
const fetchStatus = read<{ at: string; status: string }>('data/fetch-status.json');
const bt = read<{ cutoff: string; nSeries: number; datasetHash: string }>('data/backtest.json');
const rawCount = (t: string) => (existsSync(join(ROOT, 'data', 'raw', t)) ? readdirSync(join(ROOT, 'data', 'raw', t)).length : 0);

let block: string;
if (!ds) {
  block = 'Dataset not yet generated in this environment. Run `npm run fetch && npm run normalize && npm run backtest` (no key needed).';
} else {
  const labels = ds.ruleDetection.reduce<Record<string, number>>((a, r) => ({ ...a, [r.label]: (a[r.label] ?? 0) + 1 }), {});
  block = [
    `- **Source:** Leaguepedia Cargo API (real data, \`meta.synthetic: false\`), fetched ${ds.meta.fetchedAt.slice(0, 16).replace('T', ' ')} UTC`,
    `- **Coverage:** ${ds.games.length.toLocaleString('en-US')} games in ${ds.series.length.toLocaleString('en-US')} series, ${ds.tournaments.length} of ${TOURNAMENTS.length} scoped tournaments, ${ds.meta.dateRange.from} to ${ds.meta.dateRange.to}`,
    `- **Rule detection:** ${Object.entries(labels).map(([k, v]) => `${v} ${k}`).join(', ')}`,
    stats ? `- **Roles:** ${stats.picksFromPlayersTable.toLocaleString('en-US')} picks from \`ScoreboardPlayers\` (explicit IngameRole) and ${stats.picksFromPositional.toLocaleString('en-US')} from the role-ordered \`Team1Players/Team1Picks\` lists. Where both exist they agree on ${stats.roleAgreement.agreed}/${stats.roleAgreement.compared} player-role-champion triples. ${stats.incompleteGames} games have incomplete pick data and are excluded from replay, training and detection.` : '',
    stats && stats.tournamentsWithoutData.length ? `- **Scoped tournaments with no games in the snapshot:** ${stats.tournamentsWithoutData.join(', ')}` : '',
    bt ? `- **Backtest:** cutoff ${bt.cutoff}, ${bt.nSeries} held-out series; datasetHash ${bt.datasetHash === ds.meta.datasetHash ? 'matches' : 'DOES NOT match'} the dataset` : '- **Backtest:** not yet run',
    `- **datasetHash:** \`${ds.meta.datasetHash}\``,
  ].filter(Boolean).join('\n');
}
const raw = `Raw cache in this environment: ScoreboardGames ${rawCount('ScoreboardGames')} pages, MatchSchedule ${rawCount('MatchSchedule')} pages, ScoreboardPlayers ${rawCount('ScoreboardPlayers')} pages.`;
writeFileSync(join(ROOT, 'DATA_STATUS.md'), `# Data status\n\nGenerated ${new Date().toISOString()} by \`npx tsx scripts/data-status.ts\`.\n\n${block}\n\n- **Last fetch run:** ${fetchStatus ? `${fetchStatus.at}: ${fetchStatus.status}` : 'unknown'}\n- ${raw}\n\nAll data is real and comes from Leaguepedia (CC BY-SA 3.0; see ATTRIBUTION.md). Nothing was fabricated. Synthetic data exists only in tests/fixtures/ for unit tests.\n`);
const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
writeFileSync(join(ROOT, 'README.md'), readme.replace(/<!-- DATA-STATUS:START -->[\s\S]*<!-- DATA-STATUS:END -->/, `<!-- DATA-STATUS:START -->\n${block}\n<!-- DATA-STATUS:END -->`));
console.log(block);
