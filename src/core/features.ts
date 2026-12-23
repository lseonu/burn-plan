/**
 * Proficiency features with strict date cutoffs. Every quantity is computed only
 * from games with date < asOf (ISO strings compare lexicographically).
 *
 *   shrunkWR = (wins + α·p_c) / (games + α)       p_c = champion's recent pro WR (Beta-smoothed)
 *   comfort  = log(1 + Σ exp(-Δdays / halfLife))   recency-decayed games on the champion
 *   meta     = pick+ban presence over the last two patches before asOf
 *   score    = wWR·shrunkWR + wComfort·comfort + wMeta·meta
 */
import { ROLES, type Dataset, type Game, type Role } from './schema';

export interface FeatureParams {
  alpha: number; halfLife: number; wWR: number; wComfort: number; wMeta: number; priorWindowDays: number;
}
export const DEFAULT_FEATURE_PARAMS: FeatureParams = { alpha: 10, halfLife: 90, wWR: 2, wComfort: 1, wMeta: 1, priorWindowDays: 180 };

export const dayNumber = (iso: string): number => {
  const s = iso.length === 10 ? `${iso}T00:00:00Z` : iso;
  return Date.parse(s) / 86400000;
};

interface PairState { games: number; wins: number; lastPlayed: string; decayS: number; decayT: number; days: number[] }
interface PatchState { patch: string; games: number; presence: Map<number, number>; rolePicks: Map<number, number>[] }

export interface PlayerChampFeatures {
  games: number; wins: number; lastPlayed: string | null;
  shrunkWR: number; comfort: number; meta: number; gamesLast60: number; rolePresence: number; score: number;
}

export interface RosterEntry { date: string; gameId: number; players: Partial<Record<Role, number>> }

function lowerBound(arr: readonly number[], x: number): number {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid]! < x) lo = mid + 1; else hi = mid; }
  return lo;
}

/**
 * Incremental feature engine: advance(t) ingests all games with date < t in
 * chronological order; queries then reflect exactly those games.
 */
export class FeatureEngine {
  readonly champions: number[];
  readonly champIndex = new Map<number, number>();
  private readonly gamesSorted: Game[];
  private readonly picksByGame = new Map<number, { team: number; player: number; role: Role; championId: number }[]>();
  private readonly bansByGame = new Map<number, number[]>();
  private cursor = 0;
  private current = '';
  private readonly pairs = new Map<number, Map<number, PairState>>();
  private readonly champDays: number[][] = [];
  private readonly champWinsPrefix: number[][] = [];
  private readonly patches: PatchState[] = [];
  private readonly patchIndex = new Map<string, PatchState>();
  private readonly roleTotals: Float64Array[] = ROLES.map(() => new Float64Array(0));
  readonly rosters = new Map<number, RosterEntry>();
  readonly teamGames = new Map<number, number>();
  readonly playerRoles = new Map<number, Map<Role, number>>();
  gamesSeen = 0;
  /** champion-level quantities cached per asOf (player independent) */
  private cacheKey = '';
  private cPrior = new Float64Array(0);
  private cMeta = new Float64Array(0);
  private cRole: Float64Array[] = [];

  constructor(d: Pick<Dataset, 'games' | 'picks' | 'bans' | 'champions'>, readonly params: FeatureParams = DEFAULT_FEATURE_PARAMS) {
    this.champions = d.champions.map((c) => c.id);
    this.champions.forEach((c, i) => { this.champIndex.set(c, i); this.champDays.push([]); this.champWinsPrefix.push([0]); });
    this.roleTotals = ROLES.map(() => new Float64Array(this.champions.length));
    for (const p of d.picks) {
      const arr = this.picksByGame.get(p.gameId) ?? [];
      arr.push({ team: p.team, player: p.player, role: p.role, championId: p.championId });
      this.picksByGame.set(p.gameId, arr);
    }
    for (const b of d.bans) {
      const arr = this.bansByGame.get(b.gameId) ?? [];
      arr.push(b.championId);
      this.bansByGame.set(b.gameId, arr);
    }
    this.gamesSorted = [...d.games].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.id - y.id));
  }

  get asOf(): string { return this.current; }

  /** Ingest every game with date < t. t must be non-decreasing across calls. */
  advance(t: string): void {
    if (t < this.current) throw new Error(`FeatureEngine.advance must be monotonic (${t} < ${this.current})`);
    this.current = t;
    while (this.cursor < this.gamesSorted.length && this.gamesSorted[this.cursor]!.date < t) {
      this.ingest(this.gamesSorted[this.cursor]!);
      this.cursor++;
    }
  }

  private ingest(g: Game): void {
    const picks = this.picksByGame.get(g.id) ?? [];
    const day = dayNumber(g.date);
    this.gamesSeen++;
    let ps = this.patchIndex.get(g.patch);
    if (!ps) {
      ps = { patch: g.patch, games: 0, presence: new Map(), rolePicks: ROLES.map(() => new Map()) };
      this.patchIndex.set(g.patch, ps);
      this.patches.push(ps);
    }
    ps.games++;
    const present = new Set<number>();
    for (const c of this.bansByGame.get(g.id) ?? []) present.add(c);
    for (const p of picks) present.add(p.championId);
    for (const c of present) ps.presence.set(c, (ps.presence.get(c) ?? 0) + 1);
    const lineups = new Map<number, Partial<Record<Role, number>>>();
    for (const p of picks) {
      const win = g.winner === p.team ? 1 : 0;
      let m = this.pairs.get(p.player);
      if (!m) { m = new Map(); this.pairs.set(p.player, m); }
      let s = m.get(p.championId);
      if (!s) { s = { games: 0, wins: 0, lastPlayed: g.date, decayS: 0, decayT: day, days: [] }; m.set(p.championId, s); }
      s.games++; s.wins += win; s.lastPlayed = g.date;
      s.decayS = s.decayS * Math.exp(-(day - s.decayT) / this.params.halfLife) + 1; s.decayT = day;
      s.days.push(day);
      const ci = this.champIndex.get(p.championId);
      if (ci !== undefined) {
        this.champDays[ci]!.push(day);
        const pref = this.champWinsPrefix[ci]!;
        pref.push(pref[pref.length - 1]! + win);
        const ri = ROLES.indexOf(p.role);
        this.roleTotals[ri]![ci]! += 1;
        ps.rolePicks[ri]!.set(p.championId, (ps.rolePicks[ri]!.get(p.championId) ?? 0) + 1);
      }
      const roleCounts = this.playerRoles.get(p.player) ?? new Map<Role, number>();
      roleCounts.set(p.role, (roleCounts.get(p.role) ?? 0) + 1);
      this.playerRoles.set(p.player, roleCounts);
      const lu = lineups.get(p.team) ?? {};
      lu[p.role] = p.player;
      lineups.set(p.team, lu);
    }
    for (const team of [g.blueTeam, g.redTeam]) {
      this.teamGames.set(team, (this.teamGames.get(team) ?? 0) + 1);
      const lu = lineups.get(team);
      if (lu) this.rosters.set(team, { date: g.date, gameId: g.id, players: lu });
    }
  }

  private ensureCache(): void {
    const key = `${this.current}|${this.gamesSeen}`;
    if (key === this.cacheKey) return;
    this.cacheKey = key;
    const C = this.champions.length;
    this.cPrior = new Float64Array(C); this.cMeta = new Float64Array(C);
    this.cRole = ROLES.map(() => new Float64Array(C));
    this.champions.forEach((c, i) => {
      this.cPrior[i] = this.computePrior(c);
      this.cMeta[i] = this.computeMeta(c);
      ROLES.forEach((r, ri) => { this.cRole[ri]![i] = this.computeRolePresence(r, c); });
    });
  }

  /** Champion prior win rate over the recent window, Beta(5,5)-smoothed toward 0.5. */
  prior(champ: number): number {
    const ci = this.champIndex.get(champ);
    if (ci === undefined) return 0.5;
    this.ensureCache();
    return this.cPrior[ci]!;
  }

  meta(champ: number): number {
    const ci = this.champIndex.get(champ);
    if (ci === undefined) return 0;
    this.ensureCache();
    return this.cMeta[ci]!;
  }

  rolePresence(role: Role, champ: number): number {
    const ci = this.champIndex.get(champ);
    if (ci === undefined) return 0;
    this.ensureCache();
    return this.cRole[ROLES.indexOf(role)]![ci]!;
  }

  private computePrior(champ: number): number {
    const ci = this.champIndex.get(champ);
    if (ci === undefined) return 0.5;
    const days = this.champDays[ci]!;
    const pref = this.champWinsPrefix[ci]!;
    const t = dayNumber(this.current);
    const lo = lowerBound(days, t - this.params.priorWindowDays);
    const n = days.length - lo;
    const w = pref[days.length]! - pref[lo]!;
    return (w + 5) / (n + 10);
  }

  private lastTwo(): PatchState[] { return this.patches.slice(-2); }

  private computeMeta(champ: number): number {
    const ps = this.lastTwo();
    let games = 0, pres = 0;
    for (const p of ps) { games += p.games; pres += p.presence.get(champ) ?? 0; }
    return games > 0 ? pres / games : 0;
  }

  /** Share of games in the last two patches in which `champ` was picked in `role`. */
  private computeRolePresence(role: Role, champ: number): number {
    const ri = ROLES.indexOf(role);
    let games = 0, picks = 0;
    for (const p of this.lastTwo()) { games += p.games; picks += p.rolePicks[ri]!.get(champ) ?? 0; }
    return games > 0 ? picks / games : 0;
  }

  /** True if the champion has been picked in this role at least twice in pro play before asOf. */
  roleViable(role: Role, champ: number): boolean {
    const ci = this.champIndex.get(champ);
    return ci !== undefined && this.roleTotals[ROLES.indexOf(role)]![ci]! >= 2;
  }

  pair(player: number, champ: number): { games: number; wins: number; lastPlayed: string } | undefined {
    return this.pairs.get(player)?.get(champ);
  }

  playerChampions(player: number): number[] { return [...(this.pairs.get(player)?.keys() ?? [])]; }

  playerGames(player: number): number {
    let n = 0;
    for (const s of this.pairs.get(player)?.values() ?? []) n += s.games;
    return n;
  }

  mainRole(player: number): Role | null {
    const m = this.playerRoles.get(player);
    if (!m) return null;
    let best: Role | null = null, bc = -1;
    for (const [r, c] of m) if (c > bc) { best = r; bc = c; }
    return best;
  }

  features(player: number, champ: number, role?: Role): PlayerChampFeatures {
    const p = this.params;
    const s = this.pairs.get(player)?.get(champ);
    const prior = this.prior(champ);
    const meta = this.meta(champ);
    const rolePresence = role ? this.rolePresence(role, champ) : 0;
    if (!s) {
      const shrunkWR = prior;
      return { games: 0, wins: 0, lastPlayed: null, shrunkWR, comfort: 0, meta, gamesLast60: 0, rolePresence, score: p.wWR * shrunkWR + p.wMeta * meta };
    }
    const t = dayNumber(this.current);
    const shrunkWR = (s.wins + p.alpha * prior) / (s.games + p.alpha);
    const comfort = Math.log(1 + s.decayS * Math.exp(-(t - s.decayT) / p.halfLife));
    const gamesLast60 = s.days.length - lowerBound(s.days, t - 60);
    const score = p.wWR * shrunkWR + p.wComfort * comfort + p.wMeta * meta;
    return { games: s.games, wins: s.wins, lastPlayed: s.lastPlayed, shrunkWR, comfort, meta, gamesLast60, rolePresence, score };
  }

  roster(team: number): RosterEntry | undefined { return this.rosters.get(team); }
}

/** Build a feature engine containing exactly the games before asOf. */
export function computeFeatures(d: Pick<Dataset, 'games' | 'picks' | 'bans' | 'champions'>, asOf: string, params: FeatureParams = DEFAULT_FEATURE_PARAMS): FeatureEngine {
  const e = new FeatureEngine(d, params);
  e.advance(asOf);
  return e;
}

/** Re-weight scores without refitting (sliders). */
export function scoreWith(f: Pick<PlayerChampFeatures, 'shrunkWR' | 'comfort' | 'meta'>, p: Pick<FeatureParams, 'wWR' | 'wComfort' | 'wMeta'>): number {
  return p.wWR * f.shrunkWR + p.wComfort * f.comfort + p.wMeta * f.meta;
}
