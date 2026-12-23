/**
 * End-to-end CLI: npm run plan -- --teamA "T1" --teamB "Gen.G" --bo 5 --rule hard --seed 1
 * Flags: --teamA --teamB --bo 3|5 --rule hard|soft|none --reset --seed --sims --asOf --denial
 */
import { arg, loadDataset } from './load-dataset';
import { buildContext, defaultAsOf, runPlan } from '../src/core/pipeline';
import { findTeam } from '../src/core/teams';
import { ROLES } from '../src/core/schema';
import type { RuleMode } from '../src/core/rules';

const t0 = performance.now();
const d = loadDataset();
const asOf = arg('asOf') ?? defaultAsOf(d);
const bo = Number(arg('bo') ?? 5);
const mode = (arg('rule') ?? 'hard') as RuleMode;
const seed = Number(arg('seed') ?? 1);
const sims = Number(arg('sims') ?? 2000);
const denialWeight = Number(arg('denial') ?? 0.7);
if (![1, 3, 5].includes(bo) || !['hard', 'soft', 'none'].includes(mode)) {
  console.error('Usage: npm run plan -- --teamA <name> --teamB <name> [--bo 3|5] [--rule hard|soft|none] [--seed N] [--sims N] [--asOf YYYY-MM-DD]');
  process.exit(1);
}
const teamGames = new Map<number, number>();
for (const g of d.games) for (const t of [g.blueTeam, g.redTeam]) teamGames.set(t, (teamGames.get(t) ?? 0) + 1);
const pick = (label: string, q: string | undefined) => {
  if (!q) { console.error(`Missing --${label}`); process.exit(1); }
  const r = findTeam(d.teams, q, teamGames);
  if (!r.team) {
    console.error(`Team not found: "${q}". Close matches: ${r.suggestions.map((t) => t.name).join(', ')}`);
    process.exit(1);
  }
  return r.team;
};
const A = pick('teamA', arg('teamA'));
const B = pick('teamB', arg('teamB'));
if (A.id === B.id) { console.error('teamA and teamB must differ'); process.exit(1); }

const ctx = buildContext(d, asOf, { maxTrainGames: 3000 });
const res = runPlan(d, ctx, { teamA: A.id, teamB: B.id, bestOf: bo, rule: { mode, finalGameReset: process.argv.includes('--reset') }, seed, sims, weights: { wWR: 2, wComfort: 1, wMeta: 1 }, denialWeight });
const name = new Map(d.champions.map((c) => [c.id, c.name]));
const champName = (idx: number | undefined) => (idx === undefined ? '-' : name.get(ctx.engine.champions[idx]!) ?? '?');

const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s + ' '.repeat(n - s.length));
console.log(`Fearless Ledger plan — ${A.name} vs ${B.name}, Bo${bo}, ${mode} Fearless${process.argv.includes('--reset') ? ' + final-game reset' : ''}`);
console.log(`Model as of ${asOf} (data before this date only; ${ctx.gamesBefore} games, logit trained on ${ctx.trainGames} Fearless games)`);
console.log(`Elo ${res.elo[0].toFixed(0)} vs ${res.elo[1].toFixed(0)}  P(${A.name} wins a game)=${res.pWinA.toFixed(2)}  P(series)=${res.pSeriesWin[0].toFixed(2)}`);
console.log(`Roster ${A.name}: ${ROLES.map((r) => `${r}=${res.teams[0].roster[r]?.name ?? '?'}`).join(' ')}`);
console.log(`Roster ${B.name}: ${ROLES.map((r) => `${r}=${res.teams[1].roster[r]?.name ?? '?'}`).join(' ')}`);
console.log('');
const W = 22;
console.log(pad('Game', 6) + pad('P(played)', 11) + ROLES.map((r) => pad(r, W)).join(''));
for (const row of res.plan.cells) {
  const g = row[0]!.game;
  console.log(pad(`G${g}`, 6) + pad(res.pGamePlayed[g]!.toFixed(2), 11) + row.map((c) => pad(c.champ === undefined ? '(none)' : `${champName(c.champ)} [${c.label}]`, W)).join(''));
}
console.log('');
console.log('P(played) row: ' + res.plan.games.map((g) => `G${g}=${res.pGamePlayed[g]!.toFixed(2)}`).join('  '));
const counts = { spend: 0, save: 0, deny: 0 };
for (const c of res.plan.cells.flat()) if (c.label) counts[c.label]++;
console.log(`Labels: spend ${counts.spend}, save ${counts.save}, deny ${counts.deny}`);
const ex = res.plan.cells.flat().find((c) => c.label === 'deny') ?? res.plan.cells.flat().find((c) => c.label === 'save') ?? res.plan.cells[0]?.[0];
if (ex) {
  console.log(`Example reason (G${ex.game} ${ex.role}): ${ex.reason}`);
  console.log(`  backups: ${ex.backups.map((b) => `${b.championName} (${b.weight.toFixed(2)})`).join(', ')}`);
}
console.log(`\n${sims} sims, seed ${seed}; fit ${ctx.fitMs.toFixed(0)} ms, simulate ${res.simMs.toFixed(0)} ms, plan ${res.planMs.toFixed(0)} ms, total ${(performance.now() - t0).toFixed(0)} ms`);
