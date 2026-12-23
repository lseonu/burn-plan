/** UI-side helpers for the optional GRID aggregates (data/grid-aggregates.json). */
import type { Dataset } from '../core/schema';
import type { GridAggregatesFile, GridChampion, GridTeam } from './data';

/** Below this many picks a blind-pick rate is labelled as a small sample. */
export const SMALL_SAMPLE = 10;

/** GRID spells orgs differently ("Cloud9 Kia" vs "Cloud9"); compare normalized prefixes. */
export const normalizeOrg = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function orgsMatch(a: string, b: string): boolean {
  const x = normalizeOrg(a);
  const y = normalizeOrg(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(y) || y.startsWith(x);
}

/** Champion aggregates keyed by Data Dragon id, for O(1) lookups while rendering. */
export function gridChampionIndex(grid: GridAggregatesFile | null): Map<string, GridChampion> {
  return new Map((grid?.champions ?? []).map((c) => [c.champion, c]));
}

export function gridTeam(grid: GridAggregatesFile | null, name: string): GridTeam | null {
  return (grid?.teams ?? []).find((t) => orgsMatch(t.team, name)) ?? null;
}

/** "62% of 118 picks" - the blind-pick line shown in the plan cell detail. */
export function blindPickLine(c: GridChampion | undefined): { text: string; smallSample: boolean } | null {
  if (!c || c.blindPickRate === null || c.gamesPicked === 0) return null;
  return {
    text: `${Math.round(100 * c.blindPickRate)}% of ${c.gamesPicked} ${c.gamesPicked === 1 ? 'pick' : 'picks'}`,
    smallSample: c.gamesPicked < SMALL_SAMPLE,
  };
}

export interface Cloud9Matchup { c9: number; opponent: number; meetings: number }

/**
 * Cloud9 and the team they have met most often in the most recent `window`
 * Cloud9 series of the dataset. Null when the dataset has no Cloud9 series.
 */
export function cloud9Matchup(d: Dataset, window = 40): Cloud9Matchup | null {
  const c9 = d.teams.find((t) => orgsMatch(t.name, 'Cloud9'));
  if (!c9) return null;
  const theirs = d.series
    .filter((s) => s.teamA === c9.id || s.teamB === c9.id)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, window);
  const counts = new Map<number, number>();
  for (const s of theirs) {
    const other = s.teamA === c9.id ? s.teamB : s.teamA;
    if (other === c9.id) continue;
    counts.set(other, (counts.get(other) ?? 0) + 1);
  }
  let best: Cloud9Matchup | null = null;
  for (const [opponent, meetings] of counts) {
    if (!best || meetings > best.meetings || (meetings === best.meetings && opponent < best.opponent)) {
      best = { c9: c9.id, opponent, meetings };
    }
  }
  return best;
}
