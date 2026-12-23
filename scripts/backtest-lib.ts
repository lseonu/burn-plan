/** Chronological backtest: fit before cutoff, evaluate top-k pick hit rates on held-out Fearless series. */
import { ROLES, type Dataset, type Role } from '../src/core/schema';
import { buildContext, baselineRank, rankPicks, ruleForTournamentFn } from '../src/core/pipeline';
import { burnedFor, type HistoryGame } from '../src/core/rules';

export interface TopK { top1: number; top3: number; top5: number }
export interface BacktestResult {
  cutoff: string;
  trainRange: { from: string; to: string };
  testRange: { from: string; to: string };
  nSeries: number; nGames: number; nPicks: number; nTrainGames: number;
  perRole: Record<Role, { n: number; model: TopK; baseline: TopK }>;
  overall: { model: TopK; baseline: TopK };
  datasetHash: string; generatedAt: string;
  method: string;
}

export function runBacktest(d: Dataset, cutoff: string, opts: { maxTrainGames?: number } = {}): BacktestResult {
  const ctx = buildContext(d, cutoff, { maxTrainGames: opts.maxTrainGames });
  const ruleFor = ruleForTournamentFn(d);
  const picksByGame = new Map<number, Dataset['picks']>();
  for (const p of d.picks) { const a = picksByGame.get(p.gameId) ?? []; a.push(p); picksByGame.set(p.gameId, a); }
  const gamesBySeries = new Map<number, Dataset['games']>();
  for (const g of d.games) { const a = gamesBySeries.get(g.seriesId) ?? []; a.push(g); gamesBySeries.set(g.seriesId, a); }

  const zero = (): { model: number[]; base: number[]; n: number } => ({ model: [0, 0, 0], base: [0, 0, 0], n: 0 });
  const acc = Object.fromEntries(ROLES.map((r) => [r, zero()])) as Record<Role, ReturnType<typeof zero>>;
  let nSeries = 0, nGames = 0, testFrom = '', testTo = '';
  const testSeries = d.series.filter((s) => s.date >= cutoff && ruleFor(s.tournament)).sort((a, b) => a.date.localeCompare(b.date));
  for (const s of testSeries) {
    const rule = ruleFor(s.tournament)!;
    const games = (gamesBySeries.get(s.id) ?? []).sort((a, b) => a.gameNumber - b.gameNumber);
    if (!games.length || games.some((g) => (picksByGame.get(g.id)?.length ?? 0) !== 10)) continue;
    nSeries++;
    if (!testFrom || s.date < testFrom) testFrom = s.date;
    const history: HistoryGame[] = [];
    for (const g of games) {
      nGames++;
      if (g.date > testTo) testTo = g.date;
      for (const p of picksByGame.get(g.id)!) {
        const burned = burnedFor(p.team, g.gameNumber, history, rule, s.bestOf);
        if (burned.has(p.championId)) continue;
        const { top } = rankPicks(ctx, p.player, p.role, burned, 5);
        const base = baselineRank(ctx, p.player, p.role, burned, 5);
        const mi = top.findIndex((t) => t.championId === p.championId);
        const bi = base.indexOf(p.championId);
        const a = acc[p.role];
        a.n++;
        [1, 3, 5].forEach((k, j) => { if (mi >= 0 && mi < k) a.model[j]!++; if (bi >= 0 && bi < k) a.base[j]!++; });
      }
      history.push({ gameNumber: g.gameNumber, picks: picksByGame.get(g.id)!.map((p) => ({ team: p.team, championId: p.championId })) });
    }
  }
  const tk = (v: number[], n: number): TopK => ({ top1: n ? v[0]! / n : 0, top3: n ? v[1]! / n : 0, top5: n ? v[2]! / n : 0 });
  const perRole = Object.fromEntries(ROLES.map((r) => [r, { n: acc[r].n, model: tk(acc[r].model, acc[r].n), baseline: tk(acc[r].base, acc[r].n) }])) as BacktestResult['perRole'];
  const sum = (key: 'model' | 'base') => [0, 1, 2].map((j) => ROLES.reduce((x, r) => x + acc[r][key][j]!, 0));
  const nPicks = ROLES.reduce((x, r) => x + acc[r].n, 0);
  let trainFrom = '', trainTo = '';
  for (const g of d.games) if (g.date < cutoff) { if (!trainFrom || g.date < trainFrom) trainFrom = g.date; if (g.date > trainTo) trainTo = g.date; }
  return {
    cutoff, trainRange: { from: trainFrom.slice(0, 10), to: trainTo.slice(0, 10) }, testRange: { from: testFrom.slice(0, 10), to: testTo.slice(0, 10) },
    nSeries, nGames, nPicks, nTrainGames: ctx.trainGames,
    perRole, overall: { model: tk(sum('model'), nPicks), baseline: tk(sum('base'), nPicks) },
    datasetHash: d.meta.datasetHash, generatedAt: new Date().toISOString(),
    method: 'Features, logit and Elo fit only on games before the cutoff (features frozen at the cutoff). For each held-out game in a Fearless tournament (detected hard/soft), each actual pick is ranked among champions available under the detected rule given earlier games of that series. Baseline: the player\'s most-played available champions before the cutoff, padded with the role\'s most-played champions.',
  };
}
