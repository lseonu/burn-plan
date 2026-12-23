/**
 * Per-role conditional logit pick model over the champions available to a player.
 * Features (standardized): shrunkWR, comfort, meta, gamesLast60, rolePresence.
 * Fit by gradient ascent (Armijo backtracking) with L2 penalty on Fearless games
 * before the cutoff, using each game's available set under the detected rule.
 */
import { burnedFor, type HistoryGame, type RuleVariant } from './rules';
import { ROLES, type Dataset, type Role } from './schema';
import type { FeatureEngine, PlayerChampFeatures } from './features';
import { mulberry32 } from './rng';

export const FEATURE_NAMES = ['shrunkWR', 'comfort', 'meta', 'gamesLast60', 'rolePresence'] as const;
export const D = FEATURE_NAMES.length; // logLik is unrolled for D = 5

export const rawFeatureVector = (f: PlayerChampFeatures): number[] => [f.shrunkWR, f.comfort, f.meta, f.gamesLast60, f.rolePresence];

export interface Observation { role: Role; X: Float64Array; n: number; chosen: number }

export interface LogitModel {
  featureNames: string[];
  mean: number[]; std: number[];
  beta: Record<Role, number[]>;
  nObs: Record<Role, number>;
  trainLL: Record<Role, number>; uniformLL: Record<Role, number>;
  lambda: number; cutoff: string; iterations: Record<Role, number>;
}

export interface BuildObsOptions {
  cutoff: string;
  /** rule per tournament id (only Fearless tournaments are used) */
  ruleForTournament: (tournamentId: number) => RuleVariant | null;
  /** keep only the most recent N eligible games (speed); default all */
  maxGames?: number;
  /** only games on or after this date */
  since?: string;
}

/**
 * Build training observations. Features for a game are taken from the engine as
 * of that game's date (the engine is advanced chronologically), so no game sees itself.
 */
export function buildObservations(d: Dataset, engine: FeatureEngine, opts: BuildObsOptions): Observation[] {
  const seriesById = new Map(d.series.map((s) => [s.id, s]));
  const picksByGame = new Map<number, Dataset['picks']>();
  for (const p of d.picks) { const a = picksByGame.get(p.gameId) ?? []; a.push(p); picksByGame.set(p.gameId, a); }
  const gamesBySeries = new Map<number, Dataset['games']>();
  for (const g of d.games) { const a = gamesBySeries.get(g.seriesId) ?? []; a.push(g); gamesBySeries.set(g.seriesId, a); }

  let eligible = d.games.filter((g) => {
    if (g.date >= opts.cutoff) return false;
    if (opts.since && g.date < opts.since) return false;
    const s = seriesById.get(g.seriesId);
    return !!s && !!opts.ruleForTournament(s.tournament) && (picksByGame.get(g.id)?.length ?? 0) === 10;
  });
  eligible.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
  if (opts.maxGames && eligible.length > opts.maxGames) eligible = eligible.slice(eligible.length - opts.maxGames);

  const champs = engine.champions;
  const obs: Observation[] = [];
  for (const g of eligible) {
    engine.advance(g.date);
    const s = seriesById.get(g.seriesId)!;
    const rule = opts.ruleForTournament(s.tournament)!;
    const history: HistoryGame[] = (gamesBySeries.get(g.seriesId) ?? [])
      .filter((x) => x.gameNumber < g.gameNumber)
      .map((x) => ({ gameNumber: x.gameNumber, picks: (picksByGame.get(x.id) ?? []).map((p) => ({ team: p.team, championId: p.championId })) }));
    for (const p of picksByGame.get(g.id) ?? []) {
      const burned = burnedFor(p.team, g.gameNumber, history, rule, s.bestOf);
      if (burned.has(p.championId)) continue; // data inconsistency, skip
      const avail = champs.filter((c) => !burned.has(c));
      const X = new Float64Array(avail.length * D);
      let chosen = -1;
      avail.forEach((c, i) => {
        const v = rawFeatureVector(engine.features(p.player, c, p.role));
        for (let k = 0; k < D; k++) X[i * D + k] = v[k]!;
        if (c === p.championId) chosen = i;
      });
      if (chosen >= 0) obs.push({ role: p.role, X, n: avail.length, chosen });
    }
  }
  return obs;
}

function logLik(beta: readonly number[], obs: readonly Observation[], grad?: number[]): number {
  let ll = 0;
  if (grad) grad.fill(0);
  let u = new Float64Array(512);
  const ex = new Float64Array(D);
  const b0 = beta[0]!, b1 = beta[1]!, b2 = beta[2]!, b3 = beta[3]!, b4 = beta[4]!;
  for (const o of obs) {
    if (o.n > u.length) u = new Float64Array(o.n);
    const X = o.X;
    let mx = -Infinity;
    for (let i = 0, base = 0; i < o.n; i++, base += D) {
      const s = b0 * X[base]! + b1 * X[base + 1]! + b2 * X[base + 2]! + b3 * X[base + 3]! + b4 * X[base + 4]!;
      u[i] = s; if (s > mx) mx = s;
    }
    let z = 0;
    for (let i = 0; i < o.n; i++) { const e = Math.exp(u[i]! - mx); u[i] = e; z += e; }
    ll += Math.log(u[o.chosen]! / z);
    if (grad) {
      ex.fill(0);
      for (let i = 0, base = 0; i < o.n; i++, base += D) {
        const pi = u[i]!;
        ex[0]! += pi * X[base]!; ex[1]! += pi * X[base + 1]!; ex[2]! += pi * X[base + 2]!; ex[3]! += pi * X[base + 3]!; ex[4]! += pi * X[base + 4]!;
      }
      const cb = o.chosen * D;
      for (let k = 0; k < D; k++) grad[k]! += X[cb + k]! - ex[k]! / z;
    }
  }
  return ll;
}

export function uniformLogLik(obs: readonly Observation[]): number {
  let ll = 0;
  for (const o of obs) ll -= Math.log(o.n);
  return ll;
}

export interface FitOptions { lambda?: number; iters?: number; tol?: number; cutoff?: string }

/** Standardize in place and fit one beta vector per role. */
export function fitLogit(obs: Observation[], opts: FitOptions = {}): LogitModel {
  const lambda = opts.lambda ?? 0.01;
  const iters = opts.iters ?? 150;
  const tol = opts.tol ?? 1e-7;
  const iterations = {} as Record<Role, number>;
  const mean = new Array<number>(D).fill(0), sq = new Array<number>(D).fill(0);
  let cnt = 0;
  for (const o of obs) for (let i = 0; i < o.n; i++) { cnt++; for (let k = 0; k < D; k++) { const v = o.X[i * D + k]!; mean[k]! += v; sq[k]! += v * v; } }
  for (let k = 0; k < D; k++) { mean[k] = cnt ? mean[k]! / cnt : 0; }
  const std = mean.map((m, k) => { const v = cnt ? sq[k]! / cnt - m * m : 1; return v > 1e-12 ? Math.sqrt(v) : 1; });
  for (const o of obs) for (let i = 0; i < o.n; i++) for (let k = 0; k < D; k++) o.X[i * D + k] = (o.X[i * D + k]! - mean[k]!) / std[k]!;

  const beta = {} as Record<Role, number[]>, nObs = {} as Record<Role, number>;
  const trainLL = {} as Record<Role, number>, uniformLL = {} as Record<Role, number>;
  for (const role of ROLES) {
    const ro = obs.filter((o) => o.role === role);
    nObs[role] = ro.length;
    uniformLL[role] = uniformLogLik(ro);
    const b = new Array<number>(D).fill(0);
    if (ro.length === 0) { beta[role] = b; trainLL[role] = 0; continue; }
    const N = ro.length;
    const objective = (bb: number[], g?: number[]): number => {
      const ll = logLik(bb, ro, g) / N;
      let pen = 0;
      for (let k = 0; k < D; k++) pen += bb[k]! * bb[k]!;
      if (g) for (let k = 0; k < D; k++) g[k] = g[k]! / N - lambda * bb[k]!;
      return ll - (lambda / 2) * pen;
    };
    const g = new Array<number>(D).fill(0);
    let f = objective(b, g);
    let step = 1;
    let converged = false;
    iterations[role] = 0;
    for (let it = 0; it < iters && !converged; it++) {
      iterations[role]++;
      const gn = g.reduce((a, x) => a + x * x, 0);
      if (gn < 1e-10) break;
      let accepted = false;
      for (let ls = 0; ls < 30; ls++) {
        const cand = b.map((x, k) => x + step * g[k]!);
        const g2 = new Array<number>(D).fill(0);
        const f2 = objective(cand, g2);
        if (f2 >= f + 1e-4 * step * gn) {
          for (let k = 0; k < D; k++) { b[k] = cand[k]!; g[k] = g2[k]!; }
          const improvement = f2 - f;
          f = f2; step *= 1.5; accepted = true;
          if (improvement < tol) converged = true;
          break;
        }
        step *= 0.5;
      }
      if (!accepted) break;
    }
    beta[role] = b;
    trainLL[role] = logLik(b, ro);
  }
  return { featureNames: [...FEATURE_NAMES], mean, std, beta, nObs, trainLL, uniformLL, lambda, cutoff: opts.cutoff ?? '', iterations };
}

/** Linear utility for one candidate (raw, unstandardized feature vector). */
export function utility(model: LogitModel, role: Role, raw: readonly number[]): number {
  const b = model.beta[role];
  let s = 0;
  for (let k = 0; k < D; k++) s += b[k]! * ((raw[k]! - model.mean[k]!) / model.std[k]!);
  return s;
}

/**
 * Probabilities over `utilities` (one per champion index). Entries with
 * available[i] false get exactly 0; the rest sum to 1.
 */
export function predictFromUtilities(utilities: ArrayLike<number>, available: ArrayLike<boolean>): Float64Array {
  const n = utilities.length;
  const out = new Float64Array(n);
  let mx = -Infinity;
  for (let i = 0; i < n; i++) if (available[i] && utilities[i]! > mx) mx = utilities[i]!;
  if (mx === -Infinity) return out;
  let z = 0;
  for (let i = 0; i < n; i++) if (available[i]) { out[i] = Math.exp(utilities[i]! - mx); z += out[i]!; }
  for (let i = 0; i < n; i++) out[i] = available[i] ? out[i]! / z : 0;
  return out;
}

/** predict(player, available): probabilities over engine.champions for one player. */
export function predict(model: LogitModel, engine: FeatureEngine, player: number, role: Role, available: ReadonlySet<number>): Float64Array {
  const u = engine.champions.map((c) => utility(model, role, rawFeatureVector(engine.features(player, c, role))));
  return predictFromUtilities(u, engine.champions.map((c) => available.has(c)));
}

// ---------- Ban approximation ----------

export interface BanModel { teamWeights: Map<number, Float64Array>; defaultWeights: Float64Array; bansPerTeam: number }

/**
 * Each team's ban weights = its ban counts before the cutoff (recency-decayed, 180-day
 * time constant) + κ·meta, so teams with little history fall back to the meta.
 */
export function buildBanModel(d: Pick<Dataset, 'games' | 'bans'>, engine: FeatureEngine, cutoff: string, kappa = 3): BanModel {
  const champs = engine.champions;
  const metaW = new Float64Array(champs.length);
  champs.forEach((c, i) => { metaW[i] = engine.meta(c); });
  const gameDate = new Map(d.games.map((g) => [g.id, g.date]));
  const t = Date.parse(cutoff.length === 10 ? `${cutoff}T00:00:00Z` : cutoff) / 86400000;
  const teamWeights = new Map<number, Float64Array>();
  for (const b of d.bans) {
    const date = gameDate.get(b.gameId);
    if (!date || date >= cutoff) continue;
    const ci = engine.champIndex.get(b.championId);
    if (ci === undefined) continue;
    let w = teamWeights.get(b.team);
    if (!w) { w = new Float64Array(champs.length); teamWeights.set(b.team, w); }
    w[ci]! += Math.exp(-(t - Date.parse(date) / 86400000) / 180);
  }
  for (const w of teamWeights.values()) for (let i = 0; i < w.length; i++) w[i]! += kappa * metaW[i]!;
  const defaultWeights = metaW.map((x) => kappa * x + 1e-6);
  return { teamWeights, defaultWeights, bansPerTeam: 5 };
}

export function banWeightsFor(m: BanModel, team: number): Float64Array { return m.teamWeights.get(team) ?? m.defaultWeights; }

/** Sample `k` bans without replacement from weights restricted to allowed. */
export function sampleBans(weights: Float64Array, allowed: ArrayLike<boolean>, k: number, rand: () => number): number[] {
  const w = new Float64Array(weights.length);
  for (let i = 0; i < w.length; i++) w[i] = allowed[i] ? weights[i]! + 1e-9 : 0;
  const out: number[] = [];
  for (let j = 0; j < k; j++) {
    let tot = 0;
    for (let i = 0; i < w.length; i++) tot += w[i]!;
    if (tot <= 0) break;
    let r = rand() * tot, pick = -1;
    for (let i = 0; i < w.length; i++) { r -= w[i]!; if (r < 0) { pick = i; break; } }
    if (pick < 0) break;
    out.push(pick); w[pick] = 0;
  }
  return out;
}

export { mulberry32 };
