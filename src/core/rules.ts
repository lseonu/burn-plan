/** Fearless Draft rule variants, burned-set logic and per-tournament rule detection. */
import type { Dataset, RuleDetectionRow, RuleLabel } from './schema';

export type RuleMode = 'hard' | 'soft' | 'none';
export interface RuleVariant { mode: RuleMode; finalGameReset: boolean }

export interface HistoryPick { team: number; championId: number }
export interface HistoryGame { gameNumber: number; picks: HistoryPick[] }

/**
 * Champions `team` may NOT pick in `gameNumber` given earlier games.
 * hard: anything picked by either team earlier is burned for both.
 * soft: only the team's own earlier picks are burned for that team.
 * finalGameReset: game number === bestOf has no burns at all.
 */
export function burnedFor(team: number, gameNumber: number, history: readonly HistoryGame[], rule: RuleVariant, bestOf: number): Set<number> {
  const burned = new Set<number>();
  if (rule.mode === 'none') return burned;
  if (rule.finalGameReset && gameNumber === bestOf && bestOf > 1) return burned;
  for (const g of history) {
    if (g.gameNumber >= gameNumber) continue;
    for (const p of g.picks) {
      if (rule.mode === 'hard' || p.team === team) burned.add(p.championId);
    }
  }
  return burned;
}

/** Champions from `pool` that `team` may pick in `gameNumber`. */
export function availableFor(
  team: number, gameNumber: number, history: readonly HistoryGame[], rule: RuleVariant, bestOf: number, pool: readonly number[],
): number[] {
  const burned = burnedFor(team, gameNumber, history, rule, bestOf);
  return pool.filter((c) => !burned.has(c));
}

export function ruleFromLabel(label: RuleLabel | undefined, finalGameReset = false): RuleVariant {
  if (label === 'hard') return { mode: 'hard', finalGameReset };
  if (label === 'soft') return { mode: 'soft', finalGameReset };
  if (label === 'none') return { mode: 'none', finalGameReset: false };
  return { mode: 'hard', finalGameReset: false };
}

export const MIN_SERIES_FOR_DETECTION = 5;

interface RepeatCounts { within: number; cross: number; withinNonFinal: number; crossNonFinal: number; deciderOnly: number }

/** Count repeats in one series. Games must carry picks with team ids. */
export function countSeriesRepeats(games: readonly HistoryGame[], bestOf: number): RepeatCounts {
  const sorted = [...games].sort((a, b) => a.gameNumber - b.gameNumber);
  const seenBy = new Map<number, Set<number>>(); // champion -> teams that used it before
  const r: RepeatCounts = { within: 0, cross: 0, withinNonFinal: 0, crossNonFinal: 0, deciderOnly: 0 };
  for (const g of sorted) {
    const isDecider = g.gameNumber === bestOf && bestOf > 1;
    const thisGame: HistoryPick[] = [];
    for (const p of g.picks) {
      const prev = seenBy.get(p.championId);
      if (prev) {
        if (prev.has(p.team)) { r.within++; if (!isDecider) r.withinNonFinal++; }
        else { r.cross++; if (!isDecider) r.crossNonFinal++; }
        if (isDecider) r.deciderOnly++;
      }
      thisGame.push(p);
    }
    for (const p of thisGame) {
      const s = seenBy.get(p.championId) ?? new Set<number>();
      s.add(p.team);
      seenBy.set(p.championId, s);
    }
  }
  return r;
}

export function classify(multiGameSeries: number, within: number, cross: number): RuleLabel {
  if (multiGameSeries < MIN_SERIES_FOR_DETECTION) return 'insufficient';
  if (within > 0) return 'none';
  if (cross > 0) return 'soft';
  return 'hard';
}

/** Detect the Fearless variant used by each tournament from the pick data itself. */
export function detectRules(d: Pick<Dataset, 'tournaments' | 'series' | 'games' | 'picks'>): RuleDetectionRow[] {
  const picksByGame = new Map<number, HistoryPick[]>();
  for (const p of d.picks) {
    const arr = picksByGame.get(p.gameId) ?? [];
    arr.push({ team: p.team, championId: p.championId });
    picksByGame.set(p.gameId, arr);
  }
  const gamesBySeries = new Map<number, HistoryGame[]>();
  for (const g of d.games) {
    const picks = picksByGame.get(g.id);
    if (!picks || picks.length !== 10) continue; // incomplete pick data is ignored
    const arr = gamesBySeries.get(g.seriesId) ?? [];
    arr.push({ gameNumber: g.gameNumber, picks });
    gamesBySeries.set(g.seriesId, arr);
  }
  const rows: RuleDetectionRow[] = [];
  for (const t of d.tournaments) {
    const series = d.series.filter((s) => s.tournament === t.id);
    let multi = 0;
    const tot: RepeatCounts = { within: 0, cross: 0, withinNonFinal: 0, crossNonFinal: 0, deciderOnly: 0 };
    let decidersPlayed = 0;
    for (const s of series) {
      const games = gamesBySeries.get(s.id) ?? [];
      if (games.length < 2) continue;
      multi++;
      if (games.some((g) => g.gameNumber === s.bestOf && s.bestOf > 1)) decidersPlayed++;
      const r = countSeriesRepeats(games, s.bestOf);
      tot.within += r.within; tot.cross += r.cross; tot.withinNonFinal += r.withinNonFinal;
      tot.crossNonFinal += r.crossNonFinal; tot.deciderOnly += r.deciderOnly;
    }
    const totalRepeats = tot.within + tot.cross;
    const finalGameReset = totalRepeats > 0 && tot.withinNonFinal + tot.crossNonFinal === 0 && decidersPlayed > 0;
    const label = finalGameReset
      ? classify(multi, tot.withinNonFinal, tot.crossNonFinal)
      : classify(multi, tot.within, tot.cross);
    rows.push({
      tournament: t.id, tournamentName: t.name, league: t.league,
      seriesCount: series.length, multiGameSeries: multi,
      withinRepeats: tot.within, crossRepeats: tot.cross, deciderOnlyRepeats: tot.deciderOnly,
      finalGameReset: label === 'insufficient' ? false : finalGameReset, label,
    });
  }
  return rows;
}

export function isFearlessLabel(l: RuleLabel | undefined): boolean { return l === 'hard' || l === 'soft'; }
