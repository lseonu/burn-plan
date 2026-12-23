/**
 * Glue shared by the CLI, the Web Worker and the backtest: fit everything as of a
 * date, then simulate + plan a matchup, replay a historical series, or scout a team.
 */
import { ROLES, type Dataset, type Role, type RuleDetectionRow } from './schema';
import { computeFeatures, DEFAULT_FEATURE_PARAMS, FeatureEngine, scoreWith, type FeatureParams } from './features';
import { buildBanModel, buildObservations, fitLogit, predictFromUtilities, rawFeatureVector, utility, banWeightsFor, type BanModel, type LogitModel } from './logit';
import { computeElo, rating, teamPWin, type EloRatings } from './elo';
import { burnedFor, isFearlessLabel, ruleFromLabel, type HistoryGame, type RuleVariant } from './rules';
import { simulateSeries, topKAvailableSum, type SimRoleSlot, type SimTeam } from './simulate';
import { buildPlan, type Plan, type PlanRoleInput } from './plan';
import { burnedForSide, lowOptionWarnings, nextGameNumber, type LedgerState } from './ledger';

export interface ScoreWeights { wWR: number; wComfort: number; wMeta: number }

export interface ModelContext {
  asOf: string;
  params: FeatureParams;
  engine: FeatureEngine;
  model: LogitModel;
  bans: BanModel;
  elo: EloRatings;
  ruleRows: Map<number, RuleDetectionRow>;
  trainGames: number;
  gamesBefore: number;
  fitMs: number;
}

export interface ContextOptions { params?: Partial<FeatureParams>; maxTrainGames?: number; trainWindowDays?: number }

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function ruleForTournamentFn(d: Dataset): (t: number) => RuleVariant | null {
  const rows = new Map(d.ruleDetection.map((r) => [r.tournament, r]));
  return (t) => {
    const r = rows.get(t);
    return r && isFearlessLabel(r.label) ? ruleFromLabel(r.label, r.finalGameReset) : null;
  };
}

export function buildContext(d: Dataset, asOf: string, opts: ContextOptions = {}): ModelContext {
  const t0 = now();
  const params: FeatureParams = { ...DEFAULT_FEATURE_PARAMS, ...opts.params };
  const ruleFor = ruleForTournamentFn(d);
  const trainEngine = new FeatureEngine(d, params);
  const since = opts.trainWindowDays ? new Date(Date.parse(asOf.length === 10 ? `${asOf}T00:00:00Z` : asOf) - opts.trainWindowDays * 86400000).toISOString() : undefined;
  const obs = buildObservations(d, trainEngine, { cutoff: asOf, ruleForTournament: ruleFor, maxGames: opts.maxTrainGames, since });
  const model = fitLogit(obs, { cutoff: asOf });
  const engine = computeFeatures(d, asOf, params);
  const bans = buildBanModel(d, engine, asOf);
  const elo = computeElo(d.games, asOf);
  return {
    asOf, params, engine, model, bans, elo,
    ruleRows: new Map(d.ruleDetection.map((r) => [r.tournament, r])),
    trainGames: Math.round(obs.length / 10), gamesBefore: engine.gamesSeen, fitMs: now() - t0,
  };
}

/** Day after the last game in the dataset (default "now" for planning). */
export function defaultAsOf(d: Dataset): string {
  let last = '';
  for (const g of d.games) if (g.date > last) last = g.date;
  const t = Date.parse(last) + 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

export interface TeamRosterInfo {
  teamId: number; name: string; region: string; games: number; lastGame: string | null;
  roster: Partial<Record<Role, { id: number; name: string }>>; missingRoles: Role[];
}

export function teamInfo(d: Dataset, ctx: ModelContext, teamId: number): TeamRosterInfo {
  const team = d.teams.find((t) => t.id === teamId);
  const r = ctx.engine.roster(teamId);
  const pname = new Map(d.players.map((p) => [p.id, p.name]));
  const roster: TeamRosterInfo['roster'] = {};
  const missingRoles: Role[] = [];
  for (const role of ROLES) {
    const pid = r?.players[role];
    if (pid === undefined) missingRoles.push(role);
    else roster[role] = { id: pid, name: pname.get(pid) ?? `#${pid}` };
  }
  return { teamId, name: team?.name ?? `#${teamId}`, region: team?.region ?? '', games: ctx.engine.teamGames.get(teamId) ?? 0, lastGame: r?.date ?? null, roster, missingRoles };
}

interface RoleBundle { sim: SimRoleSlot; plan: PlanRoleInput; edge: Float64Array; options: { championId: number; score: number }[] }

function roleBundle(ctx: ModelContext, playerId: number, playerName: string, role: Role, w: ScoreWeights): RoleBundle {
  const { engine, model } = ctx;
  const C = engine.champions.length;
  const utilities = new Float64Array(C), scores = new Float64Array(C), edge = new Float64Array(C);
  const viable = new Uint8Array(C), games = new Int32Array(C), wins = new Int32Array(C);
  const options: { championId: number; score: number }[] = [];
  engine.champions.forEach((c, i) => {
    const f = engine.features(playerId, c, role);
    utilities[i] = utility(model, role, rawFeatureVector(f));
    scores[i] = scoreWith(f, w);
    games[i] = f.games; wins[i] = f.wins;
    viable[i] = engine.roleViable(role, c) || f.games >= 2 ? 1 : 0;
    // player-specific edge over an unplayed champion: WR above prior + comfort
    edge[i] = Math.max(0, w.wWR * (f.shrunkWR - engine.prior(c)) + w.wComfort * f.comfort);
    if (viable[i]) options.push({ championId: c, score: scores[i]! });
  });
  return { sim: { player: playerId, utilities, scores, viable }, plan: { player: playerId, playerName, scores, viable, games, wins }, edge, options };
}

export interface PlanParams {
  teamA: number; teamB: number; bestOf: number; rule: RuleVariant; seed: number; sims: number;
  weights: ScoreWeights; denialWeight: number; ledger?: LedgerState | null; warnThreshold?: number;
}

export interface ErosionLine { side: 0 | 1; role: Role; player: string; values: (number | null)[] }

export interface PlanResult {
  asOf: string; teams: [TeamRosterInfo, TeamRosterInfo];
  elo: [number, number]; pWinA: number; pSeriesWin: [number, number]; expectedWins: [number, number];
  pGamePlayed: number[]; plan: Plan; erosion: ErosionLine[];
  warnings: string[]; burned: { side: 0 | 1; championId: number }[];
  nSims: number; seed: number; simMs: number; planMs: number; fitMs: number; trainGames: number;
  /** champion id for each champion index used in plan cells */
  championIds: number[];
}

export function runPlan(d: Dataset, ctx: ModelContext, p: PlanParams): PlanResult {
  const { engine } = ctx;
  const champs = engine.champions;
  const nameById = new Map(d.champions.map((c) => [c.id, c.name]));
  const infos: [TeamRosterInfo, TeamRosterInfo] = [teamInfo(d, ctx, p.teamA), teamInfo(d, ctx, p.teamB)];
  const bundles = infos.map((info) => ROLES.map((role) => {
    const pl = info.roster[role];
    return pl ? roleBundle(ctx, pl.id, pl.name, role, p.weights) : null;
  }));
  const simTeams = infos.map((info, side): SimTeam => ({
    teamId: info.teamId, roles: bundles[side]!.map((b) => b?.sim ?? null), banWeights: banWeightsFor(ctx.bans, info.teamId),
  })) as [SimTeam, SimTeam];
  const pWinA = teamPWin(ctx.elo, p.teamA, p.teamB);
  const ledger = p.ledger ?? null;
  const initial = ledger && ledger.games.length ? {
    score: ledger.score,
    history: ledger.games.map((g) => ({
      gameNumber: g.gameNumber,
      picks: g.picks.map((pk) => ({ side: pk.side, champ: engine.champIndex.get(pk.championId) ?? -1 })).filter((x) => x.champ >= 0),
      winner: g.winner,
    })),
  } : undefined;
  const t0 = now();
  const sim = simulateSeries({ champions: champs, teams: simTeams, pWinA, bestOf: p.bestOf, rule: p.rule, nSims: p.sims, seed: p.seed, initial });
  const simMs = now() - t0;
  const nextGame = ledger ? nextGameNumber(ledger) : 1;
  const burnedIds = ledger ? burnedForSide(ledger, 0) : new Set<number>();
  const burnedIdx = new Set([...burnedIds].map((c) => engine.champIndex.get(c)).filter((x): x is number => x !== undefined));
  // opponent edge per champion (max over their players)
  const C = champs.length;
  const oppEdge = new Float64Array(C);
  const oppEdgePlayer = new Array<string>(C).fill('opponent');
  bundles[1]!.forEach((b) => {
    if (!b) return;
    for (let i = 0; i < C; i++) if (b.edge[i]! > oppEdge[i]!) { oppEdge[i] = b.edge[i]!; oppEdgePlayer[i] = b.plan.playerName; }
  });
  const t1 = now();
  const decided = ledger ? ledger.score[0] >= Math.ceil(p.bestOf / 2) || ledger.score[1] >= Math.ceil(p.bestOf / 2) : false;
  const plan = decided
    ? { games: [], pGamePlayed: sim.pGamePlayed, cells: [], totalWeight: 0, denialActive: p.rule.mode === 'hard' }
    : buildPlan({
      sim, side: 0, champions: champs, champName: (i) => nameById.get(champs[i]!) ?? '?',
      roles: bundles[0]!.map((b) => b?.plan ?? null), oppEdge, oppEdgePlayer,
      rule: p.rule, bestOf: p.bestOf, nextGame, burned: burnedIdx, denialWeight: p.denialWeight,
    });
  const planMs = now() - t1;
  const erosion: ErosionLine[] = [];
  infos.forEach((info, side) => ROLES.forEach((role, ri) => {
    const pl = info.roster[role];
    if (!pl) return;
    erosion.push({ side: side as 0 | 1, role, player: pl.name, values: Array.from({ length: p.bestOf }, (_, k) => {
      const v = sim.poolHealth[side as 0 | 1][ri]?.[k + 1];
      return v === undefined || Number.isNaN(v) ? null : v;
    }) });
  }));
  const warnings: string[] = [];
  if (ledger) {
    const opts: Partial<Record<Role, { championId: number; score: number }[]>> = {};
    ROLES.forEach((role, ri) => { const b = bundles[0]![ri]; if (b) opts[role] = b.options; });
    const threshold = p.warnThreshold ?? defaultThreshold(p.weights);
    for (const w of lowOptionWarnings(ledger, 0, opts, threshold)) warnings.push(w.message);
  }
  const burned: { side: 0 | 1; championId: number }[] = [];
  if (ledger) for (const g of ledger.games) for (const pk of g.picks) burned.push({ side: pk.side, championId: pk.championId });
  return {
    asOf: ctx.asOf, teams: infos, elo: [rating(ctx.elo, p.teamA), rating(ctx.elo, p.teamB)], pWinA,
    pSeriesWin: sim.pSeriesWin, expectedWins: sim.expectedWins, pGamePlayed: sim.pGamePlayed, plan, erosion, warnings, burned,
    nSims: p.sims, seed: p.seed, simMs, planMs, fitMs: ctx.fitMs, trainGames: ctx.trainGames, championIds: champs,
  };
}

/** "Strong option" threshold: the score of a 50% WR champion with about four recent games at 15% meta presence. */
export function defaultThreshold(w: ScoreWeights): number { return w.wWR * 0.5 + w.wComfort * Math.log(5) + w.wMeta * 0.15; }

// ---------------- Pick ranking (replay + backtest) ----------------

export interface RankedPick { championId: number; p: number }

export function rankPicks(ctx: ModelContext, player: number, role: Role, burned: ReadonlySet<number>, k = 5): { top: RankedPick[]; probs: Float64Array } {
  const { engine, model } = ctx;
  const u = engine.champions.map((c) => utility(model, role, rawFeatureVector(engine.features(player, c, role))));
  const probs = predictFromUtilities(u, engine.champions.map((c) => !burned.has(c)));
  const idx = engine.champions.map((_, i) => i).sort((a, b) => probs[b]! - probs[a]!);
  return { top: idx.slice(0, k).map((i) => ({ championId: engine.champions[i]!, p: probs[i]! })), probs };
}

/** Baseline: player's most-played available champions before asOf (ties: most recent), padded with the role's most-played. */
export function baselineRank(ctx: ModelContext, player: number, role: Role, burned: ReadonlySet<number>, k = 5): number[] {
  const { engine } = ctx;
  const own = engine.playerChampions(player)
    .filter((c) => !burned.has(c))
    .map((c) => ({ c, s: engine.pair(player, c)! }))
    .sort((a, b) => b.s.games - a.s.games || (a.s.lastPlayed < b.s.lastPlayed ? 1 : -1))
    .map((x) => x.c);
  const out = own.slice(0, k);
  if (out.length < k) {
    const roleTop = engine.champions.filter((c) => !burned.has(c) && !out.includes(c))
      .sort((a, b) => engine.rolePresence(role, b) - engine.rolePresence(role, a));
    for (const c of roleTop) { if (out.length >= k) break; out.push(c); }
  }
  return out;
}

export interface ReplayPickRow {
  side: 0 | 1; role: Role; player: string; playerId: number; actual: number;
  top5: RankedPick[]; hitRank: number | null; baselineTop5: number[];
}
export interface ReplayGame {
  gameNumber: number; date: string; patch: string; winnerSide: 0 | 1;
  burnedBefore: { side: 0 | 1; championId: number; game: number }[];
  rows: ReplayPickRow[];
  poolHealth: { side: 0 | 1; role: Role; player: string; value: number }[];
  bans: { side: 0 | 1; championId: number }[];
}
export interface ReplayResult {
  seriesId: number; date: string; asOf: string; gamesBefore: number; trainGames: number; tournament: string;
  rule: RuleVariant; ruleLabel: string; bestOf: number; teams: [string, string]; score: [number, number];
  games: ReplayGame[]; fitMs: number;
}

export function seriesHistory(d: Dataset, seriesId: number): { games: Dataset['games']; picksByGame: Map<number, Dataset['picks']> } {
  const games = d.games.filter((g) => g.seriesId === seriesId).sort((a, b) => a.gameNumber - b.gameNumber);
  const ids = new Set(games.map((g) => g.id));
  const picksByGame = new Map<number, Dataset['picks']>();
  for (const p of d.picks) if (ids.has(p.gameId)) { const a = picksByGame.get(p.gameId) ?? []; a.push(p); picksByGame.set(p.gameId, a); }
  return { games, picksByGame };
}

export function isSeriesComplete(d: Dataset, seriesId: number, picksCount: Map<number, number>): boolean {
  const games = d.games.filter((g) => g.seriesId === seriesId);
  return games.length > 0 && games.every((g) => (picksCount.get(g.id) ?? 0) === 10)
    && games.map((g) => g.gameNumber).sort((a, b) => a - b).every((n, i) => n === i + 1);
}

export function runReplay(d: Dataset, ctx: ModelContext, seriesId: number, w: ScoreWeights): ReplayResult {
  const s = d.series.find((x) => x.id === seriesId);
  if (!s) throw new Error(`Series ${seriesId} not found`);
  const row = ctx.ruleRows.get(s.tournament);
  const rule = row && isFearlessLabel(row.label) ? ruleFromLabel(row.label, row.finalGameReset) : { mode: 'hard' as const, finalGameReset: false };
  const { games, picksByGame } = seriesHistory(d, seriesId);
  const pname = new Map(d.players.map((p) => [p.id, p.name]));
  const bansByGame = new Map<number, Dataset['bans']>();
  const gids = new Set(games.map((g) => g.id));
  for (const b of d.bans) if (gids.has(b.gameId)) { const a = bansByGame.get(b.gameId) ?? []; a.push(b); bansByGame.set(b.gameId, a); }
  const sideOf = (team: number): 0 | 1 => (team === s.teamA ? 0 : 1);
  const history: HistoryGame[] = [];
  const out: ReplayGame[] = [];
  // pool health per actual player: top-3 viable scores still available
  const healthCache = new Map<string, { sorted: number[]; scores: Map<number, number> }>();
  const healthFor = (player: number, role: Role, burned: ReadonlySet<number>): number => {
    const key = `${player}:${role}`;
    let h = healthCache.get(key);
    if (!h) {
      const scores = new Map<number, number>();
      const viable = ctx.engine.champions.filter((c) => {
        const f = ctx.engine.features(player, c, role);
        scores.set(c, scoreWith(f, w));
        return ctx.engine.roleViable(role, c) || f.games >= 2;
      });
      viable.sort((a, b) => scores.get(b)! - scores.get(a)!);
      h = { sorted: viable, scores };
      healthCache.set(key, h);
    }
    let sum = 0, n = 0;
    for (const c of h.sorted) { if (n >= 3) break; if (!burned.has(c)) { sum += h.scores.get(c)!; n++; } }
    return sum;
  };
  for (const g of games) {
    const picks = picksByGame.get(g.id) ?? [];
    const rows: ReplayPickRow[] = [];
    const poolHealth: ReplayGame['poolHealth'] = [];
    const burnedBefore: ReplayGame['burnedBefore'] = [];
    for (const h of history) for (const p of h.picks) burnedBefore.push({ side: sideOf(p.team), championId: p.championId, game: h.gameNumber });
    for (const side of [0, 1] as const) {
      const teamId = side === 0 ? s.teamA : s.teamB;
      const burned = burnedFor(teamId, g.gameNumber, history, rule, s.bestOf);
      for (const role of ROLES) {
        const pk = picks.find((p) => p.team === teamId && p.role === role);
        if (!pk) continue;
        const { top } = rankPicks(ctx, pk.player, role, burned, 5);
        const hit = top.findIndex((t) => t.championId === pk.championId);
        rows.push({ side, role, player: pname.get(pk.player) ?? '?', playerId: pk.player, actual: pk.championId, top5: top, hitRank: hit >= 0 ? hit + 1 : null, baselineTop5: baselineRank(ctx, pk.player, role, burned, 5) });
        poolHealth.push({ side, role, player: pname.get(pk.player) ?? '?', value: healthFor(pk.player, role, burned) });
      }
    }
    out.push({
      gameNumber: g.gameNumber, date: g.date, patch: g.patch, winnerSide: sideOf(g.winner), burnedBefore, rows, poolHealth,
      bans: (bansByGame.get(g.id) ?? []).map((b) => ({ side: sideOf(b.team), championId: b.championId })),
    });
    history.push({ gameNumber: g.gameNumber, picks: picks.map((p) => ({ team: p.team, championId: p.championId })) });
  }
  const tname = new Map(d.teams.map((t) => [t.id, t.name]));
  const tour = d.tournaments.find((t) => t.id === s.tournament);
  return {
    seriesId, date: s.date, asOf: ctx.asOf, gamesBefore: ctx.gamesBefore, trainGames: ctx.trainGames, tournament: tour?.name ?? '',
    rule, ruleLabel: row?.label ?? 'unknown', bestOf: s.bestOf, teams: [tname.get(s.teamA) ?? '?', tname.get(s.teamB) ?? '?'],
    score: [s.scoreA, s.scoreB], games: out, fitMs: ctx.fitMs,
  };
}

// ---------------- Scouting ----------------

export interface ScoutChampRow { championId: number; games: number; wins: number; shrunkWR: number; lastPlayed: string | null; score: number }
export interface ScoutPlayer { role: Role; player: string; playerId: number | null; champions: ScoutChampRow[]; depth: number; healthG5: number | null; totalGames: number }
export interface ScoutResult { team: TeamRosterInfo; asOf: string; threshold: number; players: ScoutPlayer[]; opponent: string | null; rule: RuleVariant }

export function runScout(d: Dataset, ctx: ModelContext, teamId: number, opponentId: number | null, rule: RuleVariant, w: ScoreWeights, seed = 1, sims = 1000): ScoutResult {
  const info = teamInfo(d, ctx, teamId);
  const threshold = defaultThreshold(w);
  let health: number[][] | null = null;
  if (opponentId !== null) {
    const res = runPlan(d, ctx, { teamA: teamId, teamB: opponentId, bestOf: 5, rule, seed, sims, weights: w, denialWeight: 0 });
    health = ROLES.map((role) => res.erosion.find((e) => e.side === 0 && e.role === role)?.values.map((v) => v ?? 0) ?? []);
  }
  const players: ScoutPlayer[] = ROLES.map((role, ri) => {
    const pl = info.roster[role];
    if (!pl) return { role, player: '—', playerId: null, champions: [], depth: 0, healthG5: null, totalGames: 0 };
    const rows: ScoutChampRow[] = ctx.engine.playerChampions(pl.id).map((c) => {
      const f = ctx.engine.features(pl.id, c, role);
      return { championId: c, games: f.games, wins: f.wins, shrunkWR: f.shrunkWR, lastPlayed: f.lastPlayed, score: scoreWith(f, w) };
    }).sort((a, b) => b.score - a.score);
    return {
      role, player: pl.name, playerId: pl.id, champions: rows, depth: rows.filter((r) => r.score >= threshold).length,
      healthG5: health ? health[ri]?.[4] ?? null : null, totalGames: ctx.engine.playerGames(pl.id),
    };
  });
  const opp = opponentId !== null ? d.teams.find((t) => t.id === opponentId)?.name ?? null : null;
  return { team: info, asOf: ctx.asOf, threshold, players, opponent: opp, rule };
}

export { topKAvailableSum };
