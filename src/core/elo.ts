/** Game-level Elo ratings computed from real results with a strict date cutoff. */
import type { Game } from './schema';

export interface EloParams { k: number; initial: number }
export const DEFAULT_ELO: EloParams = { k: 24, initial: 1500 };

export interface EloRatings { ratings: Map<number, number>; games: Map<number, number>; asOf: string; initial: number }

export function pWin(a: number, b: number): number { return 1 / (1 + Math.pow(10, (b - a) / 400)); }

/** Uses only games with date < asOf, processed chronologically (ties broken by id). */
export function computeElo(games: readonly Game[], asOf: string, params: EloParams = DEFAULT_ELO): EloRatings {
  const ratings = new Map<number, number>();
  const counts = new Map<number, number>();
  const sorted = games.filter((g) => g.date < asOf).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.id - y.id));
  for (const g of sorted) {
    const ra = ratings.get(g.blueTeam) ?? params.initial;
    const rb = ratings.get(g.redTeam) ?? params.initial;
    const ea = pWin(ra, rb);
    const sa = g.winner === g.blueTeam ? 1 : 0;
    ratings.set(g.blueTeam, ra + params.k * (sa - ea));
    ratings.set(g.redTeam, rb + params.k * ((1 - sa) - (1 - ea)));
    counts.set(g.blueTeam, (counts.get(g.blueTeam) ?? 0) + 1);
    counts.set(g.redTeam, (counts.get(g.redTeam) ?? 0) + 1);
  }
  return { ratings, games: counts, asOf, initial: params.initial };
}

export function rating(r: EloRatings, team: number): number { return r.ratings.get(team) ?? r.initial; }
export function teamPWin(r: EloRatings, a: number, b: number): number { return pWin(rating(r, a), rating(r, b)); }
