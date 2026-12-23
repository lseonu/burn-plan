/** npm run backtest [-- --cutoff 2026-06-01] -> data/backtest.json */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { arg, loadDataset } from './load-dataset';
import { runBacktest } from './backtest-lib';
import { ROLES } from '../src/core/schema';

const cutoff = arg('cutoff') ?? '2026-06-01';
const d = loadDataset();
const t0 = performance.now();
const r = runBacktest(d, cutoff);
if (r.nSeries === 0) { console.error(`No held-out Fearless series on/after ${cutoff}.`); process.exit(1); }
writeFileSync(join(process.cwd(), 'data', 'backtest.json'), JSON.stringify(r, null, 1));
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
console.log(`Backtest cutoff ${cutoff}: train ${r.trainRange.from}..${r.trainRange.to}, test ${r.testRange.from}..${r.testRange.to}`);
console.log(`${r.nSeries} held-out series, ${r.nGames} games, ${r.nPicks} picks (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
console.table(Object.fromEntries([...ROLES.map((role) => [role, r.perRole[role]] as const), ['OVERALL', { n: r.nPicks, ...r.overall }] as const].map(([k, v]) => [k, {
  n: v.n, 'model top1': pct(v.model.top1), 'base top1': pct(v.baseline.top1), 'model top3': pct(v.model.top3), 'base top3': pct(v.baseline.top3), 'model top5': pct(v.model.top5), 'base top5': pct(v.baseline.top5),
}])));
console.log('wrote data/backtest.json');
