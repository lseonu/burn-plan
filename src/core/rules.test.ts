import { describe, expect, it } from 'vitest';
import { availableFor, burnedFor, countSeriesRepeats, detectRules, type HistoryGame } from './rules';
import type { Dataset, Pick as PickRow } from './schema';

const hist: HistoryGame[] = [
  { gameNumber: 1, picks: [{ team: 1, championId: 10 }, { team: 2, championId: 20 }] },
  { gameNumber: 2, picks: [{ team: 1, championId: 11 }, { team: 2, championId: 21 }] },
];
const pool = [10, 11, 12, 20, 21, 22];

describe('burned sets', () => {
  it('hard: earlier picks by either team are burned for both', () => {
    expect([...burnedFor(1, 3, hist, { mode: 'hard', finalGameReset: false }, 5)].sort()).toEqual([10, 11, 20, 21]);
    expect(availableFor(2, 3, hist, { mode: 'hard', finalGameReset: false }, 5, pool)).toEqual([12, 22]);
  });
  it('soft: only own earlier picks are burned', () => {
    expect(availableFor(1, 3, hist, { mode: 'soft', finalGameReset: false }, 5, pool)).toEqual([12, 20, 21, 22]);
    expect(availableFor(2, 3, hist, { mode: 'soft', finalGameReset: false }, 5, pool)).toEqual([10, 11, 12, 22]);
  });
  it('only games before gameNumber count', () => {
    expect([...burnedFor(1, 2, hist, { mode: 'hard', finalGameReset: false }, 5)].sort()).toEqual([10, 20]);
    expect(burnedFor(1, 1, hist, { mode: 'hard', finalGameReset: false }, 5).size).toBe(0);
  });
  it('final-game reset clears all burns in game bestOf only', () => {
    const r = { mode: 'hard' as const, finalGameReset: true };
    expect(burnedFor(1, 5, hist, r, 5).size).toBe(0);
    expect(burnedFor(1, 4, hist, r, 5).size).toBe(4);
    expect(burnedFor(1, 3, hist, r, 3).size).toBe(0);
  });
  it('none: nothing burned', () => {
    expect(burnedFor(1, 3, hist, { mode: 'none', finalGameReset: false }, 5).size).toBe(0);
  });
});

function synth(seriesSpecs: { bestOf: number; games: [number, number][][] }[], tournament = 1): Pick<Dataset, 'tournaments' | 'series' | 'games' | 'picks'> {
  const series: Dataset['series'] = [], games: Dataset['games'] = [], picks: PickRow[] = [];
  seriesSpecs.forEach((sp, si) => {
    series.push({ id: si + 1, tournament, date: '2025-01-01', bestOf: sp.bestOf, teamA: 1, teamB: 2, winner: 1, scoreA: 0, scoreB: 0, matchId: `m${si}` });
    sp.games.forEach((g, gi) => {
      const id = games.length + 1;
      games.push({ id, seriesId: si + 1, gameNumber: gi + 1, date: '2025-01-01', patch: '25.1', blueTeam: 1, redTeam: 2, winner: 1 });
      // g: list of [team, champ]; pad to 10 picks with unique filler champs
      const all = [...g];
      let filler = 1000 + id * 20;
      while (all.filter((x) => x[0] === 1).length < 5) all.push([1, filler++]);
      while (all.filter((x) => x[0] === 2).length < 5) all.push([2, filler++]);
      all.forEach(([team, c], k) => picks.push({ gameId: id, team, player: team * 10 + (k % 5), role: 'TOP', championId: c }));
    });
  });
  return { tournaments: [{ id: tournament, name: 'T', league: 'L', region: 'R', startDate: '2025-01-01' }], series, games, picks };
}

describe('detectRules', () => {
  const clean = (n: number) => Array.from({ length: n }, () => ({ bestOf: 3, games: [[[1, 1], [2, 2]], [[1, 3], [2, 4]]] as [number, number][][] }));
  it('labels a tournament with no repeats as hard', () => {
    const [row] = detectRules(synth(clean(6)));
    expect(row!.label).toBe('hard');
    expect(row!.withinRepeats).toBe(0);
    expect(row!.crossRepeats).toBe(0);
  });
  it('labels cross-team-only repeats as soft', () => {
    const specs = [...clean(5), { bestOf: 3, games: [[[1, 1], [2, 2]], [[1, 3], [2, 1]]] as [number, number][][] }];
    const [row] = detectRules(synth(specs));
    expect(row!.label).toBe('soft');
    expect(row!.crossRepeats).toBe(1);
  });
  it('labels within-team repeats as none', () => {
    const specs = [...clean(5), { bestOf: 3, games: [[[1, 1], [2, 2]], [[1, 1], [2, 3]]] as [number, number][][] }];
    expect(detectRules(synth(specs))[0]!.label).toBe('none');
  });
  it('flags final-game reset when repeats occur only in the deciding game', () => {
    const decider = { bestOf: 3, games: [[[1, 1], [2, 2]], [[1, 3], [2, 4]], [[1, 1], [2, 2]]] as [number, number][][] };
    const [row] = detectRules(synth([...clean(5), decider]));
    expect(row!.finalGameReset).toBe(true);
    expect(row!.label).toBe('hard');
    expect(row!.deciderOnlyRepeats).toBe(2);
  });
  it('labels fewer than 5 multi-game series as insufficient', () => {
    expect(detectRules(synth(clean(4)))[0]!.label).toBe('insufficient');
  });
  it('countSeriesRepeats distinguishes within vs cross', () => {
    const r = countSeriesRepeats([
      { gameNumber: 1, picks: [{ team: 1, championId: 5 }] },
      { gameNumber: 2, picks: [{ team: 1, championId: 5 }, { team: 2, championId: 6 }] },
      { gameNumber: 3, picks: [{ team: 1, championId: 6 }] },
    ], 5);
    expect(r.within).toBe(1);
    expect(r.cross).toBe(1);
  });
});
