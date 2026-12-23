/**
 * Seeded Monte Carlo simulation of a Fearless series. All champion references are
 * indices into `champions`. Burn semantics mirror rules.ts (tested against it).
 */
import { ROLES } from './schema';
import type { RuleVariant } from './rules';
import { mulberry32 } from './rng';
import { sampleBans } from './logit';

export interface SimRoleSlot {
  player: number;
  /** logit utility per champion index */
  utilities: Float64Array;
  /** proficiency score per champion index (for pool health) */
  scores: Float64Array;
  /** 1 if the champion is a realistic option for this player in this role */
  viable: Uint8Array;
}
export interface SimTeam { teamId: number; roles: (SimRoleSlot | null)[]; banWeights: Float64Array }

export interface InitialGame { gameNumber: number; picks: { side: 0 | 1; champ: number }[]; winner?: 0 | 1 }
export interface SimInput {
  champions: number[];
  teams: [SimTeam, SimTeam];
  pWinA: number;
  bestOf: number;
  rule: RuleVariant;
  nSims: number;
  seed: number;
  initial?: { score: [number, number]; history: InitialGame[] };
  traceLimit?: number;
  bansPerTeam?: number;
}

export interface SimTrace { games: { gameNumber: number; picks: { side: 0 | 1; role: number; champ: number }[]; bans: { side: 0 | 1; champ: number }[]; winner: 0 | 1 }[] }

export interface SimResult {
  nSims: number; seed: number; bestOf: number; startGame: number;
  /** index g = game number (1-based); index 0 unused (=1) */
  pGamePlayed: number[];
  /** [side][champIdx][g]: P(champion still available to side before game g | game g played) */
  pAvailable: [number[][], number[][]];
  /** [side][roleIdx][g]: expected sum of top-3 available viable scores */
  poolHealth: [number[][], number[][]];
  expectedWins: [number, number];
  pSeriesWin: [number, number];
  traces: SimTrace[];
}

export function topKAvailableSum(sortedIdx: Int32Array, scores: Float64Array, available: (i: number) => boolean, k = 3): number {
  let s = 0, n = 0;
  for (let j = 0; j < sortedIdx.length && n < k; j++) {
    const i = sortedIdx[j]!;
    if (available(i)) { s += scores[i]!; n++; }
  }
  return s;
}

export function simulateSeries(input: SimInput): SimResult {
  const { champions, teams, bestOf, rule } = input;
  const C = champions.length;
  const G = bestOf;
  const target = Math.ceil(bestOf / 2);
  const rand = mulberry32(input.seed);
  const bansPerTeam = input.bansPerTeam ?? 5;
  const startScore: [number, number] = input.initial?.score ?? [0, 0];
  const startGame = (input.initial?.history.length ?? 0) + 1;

  // base burns from initial history
  const baseBurn: [Uint8Array, Uint8Array] = [new Uint8Array(C), new Uint8Array(C)];
  for (const g of input.initial?.history ?? []) {
    for (const p of g.picks) {
      if (rule.mode === 'none') continue;
      if (rule.mode === 'hard') { baseBurn[0][p.champ] = 1; baseBurn[1][p.champ] = 1; }
      else baseBurn[p.side][p.champ] = 1;
    }
  }
  const expU = teams.map((t) => t.roles.map((r) => {
    if (!r) return null;
    let mx = -Infinity;
    for (let i = 0; i < C; i++) if (r.utilities[i]! > mx) mx = r.utilities[i]!;
    const e = new Float64Array(C);
    for (let i = 0; i < C; i++) e[i] = Math.exp(r.utilities[i]! - mx);
    return e;
  }));
  const sortedByScore = teams.map((t) => t.roles.map((r) => {
    if (!r) return null;
    const idx = Array.from({ length: C }, (_, i) => i).filter((i) => r.viable[i]);
    idx.sort((a, b) => r.scores[b]! - r.scores[a]!);
    return Int32Array.from(idx);
  }));

  const played = new Float64Array(G + 1);
  const availCount = [0, 1].map(() => Array.from({ length: C }, () => new Float64Array(G + 1)));
  const availExt = [0, 1].map(() => Array.from({ length: C }, () => new Float64Array(G + 1)));
  const health = [0, 1].map(() => ROLES.map(() => new Float64Array(G + 1)));
  const healthExt = [0, 1].map(() => ROLES.map(() => new Float64Array(G + 1)));
  const wins: [number, number] = [0, 0];
  const seriesWins: [number, number] = [0, 0];
  const traces: SimTrace[] = [];
  const traceLimit = input.traceLimit ?? 0;

  const burn: [Uint8Array, Uint8Array] = [new Uint8Array(C), new Uint8Array(C)];
  const taken = new Uint8Array(C);
  const banned = new Uint8Array(C);
  const weights = new Float64Array(C);
  const allowed = new Array<boolean>(C);

  for (let s = 0; s < input.nSims; s++) {
    burn[0].set(baseBurn[0]); burn[1].set(baseBurn[1]);
    const score: [number, number] = [startScore[0], startScore[1]];
    const trace: SimTrace | null = s < traceLimit ? { games: [] } : null;
    for (let g = startGame; g <= G; g++) {
      const over = score[0] >= target || score[1] >= target;
      const reset = rule.finalGameReset && g === bestOf && bestOf > 1;
      const isAvail = (side: number, i: number): boolean => reset || !burn[side]![i];
      // record availability + pool health (extended state for unplayed games too)
      for (const side of [0, 1] as const) {
        for (let i = 0; i < C; i++) if (isAvail(side, i)) { availExt[side]![i]![g]! += 1; if (!over) availCount[side]![i]![g]! += 1; }
        teams[side].roles.forEach((r, ri) => {
          const sorted = sortedByScore[side]![ri];
          if (!r || !sorted) return;
          const h = topKAvailableSum(sorted, r.scores, (i) => isAvail(side, i));
          healthExt[side]![ri]![g]! += h;
          if (!over) health[side]![ri]![g]! += h;
        });
      }
      if (over) continue;
      played[g]! += 1;
      taken.fill(0); banned.fill(0);
      const gameTrace = trace ? { gameNumber: g, picks: [] as SimTrace['games'][number]['picks'], bans: [] as { side: 0 | 1; champ: number }[], winner: 0 as 0 | 1 } : null;
      // bans: each side bans champions the opponent could still pick
      for (const side of [0, 1] as const) {
        const opp = 1 - side;
        for (let i = 0; i < C; i++) allowed[i] = isAvail(opp, i) && !banned[i];
        for (const b of sampleBans(teams[side].banWeights, allowed, bansPerTeam, rand)) {
          banned[b] = 1;
          gameTrace?.bans.push({ side, champ: b });
        }
      }
      // picks: alternate sides role by role
      for (let ri = 0; ri < ROLES.length; ri++) {
        for (const side of [0, 1] as const) {
          const e = expU[side]![ri];
          if (!e) continue;
          let tot = 0;
          for (let i = 0; i < C; i++) { const w = isAvail(side, i) && !banned[i] && !taken[i] ? e[i]! : 0; weights[i] = w; tot += w; }
          if (tot <= 0) continue;
          let r = rand() * tot, pick = -1;
          for (let i = 0; i < C; i++) { r -= weights[i]!; if (r < 0) { pick = i; break; } }
          if (pick < 0) for (let i = C - 1; i >= 0; i--) if (weights[i]! > 0) { pick = i; break; }
          if (pick < 0) continue;
          taken[pick] = 1;
          gameTrace?.picks.push({ side, role: ri, champ: pick });
          if (rule.mode === 'hard') { burn[0][pick] = 1; burn[1][pick] = 1; }
          else if (rule.mode === 'soft') burn[side][pick] = 1;
        }
      }
      const winner: 0 | 1 = rand() < input.pWinA ? 0 : 1;
      score[winner]++;
      wins[winner]++;
      if (gameTrace) { gameTrace.winner = winner; trace!.games.push(gameTrace); }
    }
    if (score[0] >= target) seriesWins[0]++; else if (score[1] >= target) seriesWins[1]++;
    if (trace) traces.push(trace);
  }

  // deterministic pool health for games already recorded in the initial history
  const pastHealth = (side: number, ri: number, g: number): number => {
    const r = teams[side]!.roles[ri];
    const sorted = sortedByScore[side]![ri];
    if (!r || !sorted) return 0;
    if (rule.finalGameReset && g === bestOf && bestOf > 1) return topKAvailableSum(sorted, r.scores, () => true);
    const b = new Uint8Array(C);
    for (const h of input.initial?.history ?? []) {
      if (h.gameNumber >= g || rule.mode === 'none') continue;
      for (const p of h.picks) if (rule.mode === 'hard' || p.side === side) b[p.champ] = 1;
    }
    return topKAvailableSum(sorted, r.scores, (i) => !b[i]);
  };
  const N = input.nSims;
  const pGamePlayed = Array.from({ length: G + 1 }, (_, g) => (g < startGame ? 1 : played[g]! / N));
  const pAvailable = [0, 1].map((side) => Array.from({ length: C }, (_, i) => Array.from({ length: G + 1 }, (_, g) => {
    if (g < startGame) return baseBurn[side]![i] ? 0 : 1;
    return played[g]! > 0 ? availCount[side]![i]![g]! / played[g]! : availExt[side]![i]![g]! / N;
  }))) as [number[][], number[][]];
  const poolHealth = [0, 1].map((side) => ROLES.map((_, ri) => Array.from({ length: G + 1 }, (_, g) => {
    if (g < startGame) return pastHealth(side, ri, g);
    return played[g]! > 0 ? health[side]![ri]![g]! / played[g]! : healthExt[side]![ri]![g]! / N;
  }))) as [number[][], number[][]];
  // games before startGame: health computed from the actual state at that time is not needed by callers
  return {
    nSims: N, seed: input.seed, bestOf, startGame, pGamePlayed, pAvailable, poolHealth,
    expectedWins: [wins[0] / N, wins[1] / N], pSeriesWin: [seriesWins[0] / N, seriesWins[1] / N], traces,
  };
}
