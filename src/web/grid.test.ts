import { describe, expect, it } from 'vitest';
import type { Dataset, Series, Team } from '../core/schema';
import type { GridAggregatesFile, GridChampion } from './data';
import { blindPickLine, cloud9Matchup, gridChampionIndex, gridTeam, orgsMatch } from './grid';

const champion = (over: Partial<GridChampion>): GridChampion => ({
  champion: 'Ahri', name: 'Ahri', gamesPicked: 0, picksFirstRotation: 0, picksSecondRotation: 0,
  bansPhase1: 0, bansPhase2: 0, bans: 0, blindPickRate: null, ...over,
});

const grid: GridAggregatesFile = {
  meta: { source: 'GRID official hackathon data', generatedAt: '2026-01-01T00:00:00Z', seriesProcessed: 2, gamesProcessed: 5, seriesSkipped: 0, license: 'hackathon only' },
  champions: [
    champion({ champion: 'Ahri', gamesPicked: 50, picksFirstRotation: 31, blindPickRate: 0.62 }),
    champion({ champion: 'Jax', gamesPicked: 4, picksFirstRotation: 1, blindPickRate: 0.25 }),
    champion({ champion: 'Zed', gamesPicked: 0, bans: 7, bansPhase1: 7, blindPickRate: null }),
  ],
  teams: [{ team: 'Cloud9 Kia', series: 53, games: 149, banTargets: [{ champion: 'Varus', name: 'Varus', count: 36 }], firstRotationPicks: [] }],
  crossCheck: {
    gamesCompared: 2, picksCompared: 10, picksAgreed: 10, mismatches: 0, agreement: 1,
    gridGames: 2, datasetGames: 2, unmatchedGridGames: 0, method: 'test',
  },
};

describe('orgsMatch', () => {
  it('treats GRID and Leaguepedia spellings of one org as equal', () => {
    expect(orgsMatch('Cloud9 Kia', 'Cloud9')).toBe(true);
    expect(orgsMatch('Team Liquid', 'Team Liquid Alienware')).toBe(true);
    expect(orgsMatch('Cloud9', 'FlyQuest')).toBe(false);
    expect(orgsMatch('', 'Cloud9')).toBe(false);
  });
});

describe('lookups', () => {
  it('indexes champions by Data Dragon id', () => {
    expect(gridChampionIndex(grid).get('Ahri')?.gamesPicked).toBe(50);
    expect(gridChampionIndex(null).size).toBe(0);
  });

  it('finds a team by either spelling and returns null when absent', () => {
    expect(gridTeam(grid, 'Cloud9')?.series).toBe(53);
    expect(gridTeam(grid, 'FlyQuest')).toBeNull();
    expect(gridTeam(null, 'Cloud9')).toBeNull();
  });
});

describe('blindPickLine', () => {
  it('formats the rate and its sample size', () => {
    expect(blindPickLine(gridChampionIndex(grid).get('Ahri'))).toEqual({ text: '62% of 50 picks', smallSample: false });
  });

  it('flags a small sample below 10 picks', () => {
    expect(blindPickLine(gridChampionIndex(grid).get('Jax'))).toEqual({ text: '25% of 4 picks', smallSample: true });
  });

  it('says nothing about a champion that was never picked', () => {
    expect(blindPickLine(gridChampionIndex(grid).get('Zed'))).toBeNull();
    expect(blindPickLine(undefined)).toBeNull();
  });

  it('uses the singular for a single pick', () => {
    expect(blindPickLine(champion({ gamesPicked: 1, picksFirstRotation: 1, blindPickRate: 1 }))?.text).toBe('100% of 1 pick');
  });
});

describe('cloud9Matchup', () => {
  const teams: Team[] = [
    { id: 1, name: 'Cloud9', region: 'LCS' },
    { id: 2, name: 'FlyQuest', region: 'LCS' },
    { id: 3, name: 'Team Liquid', region: 'LCS' },
  ];
  const series = (id: number, date: string, a: number, b: number): Series =>
    ({ id, tournament: 1, date, bestOf: 5, teamA: a, teamB: b, winner: a, scoreA: 3, scoreB: 0, matchId: `m${id}` });
  const dataset = (s: Series[], t = teams): Dataset => ({ teams: t, series: s } as unknown as Dataset);

  it('picks the most frequent recent opponent', () => {
    const d = dataset([
      series(1, '2026-01-01T00:00:00Z', 1, 2),
      series(2, '2026-02-01T00:00:00Z', 2, 1),
      series(3, '2026-03-01T00:00:00Z', 1, 3),
      series(4, '2026-04-01T00:00:00Z', 2, 3),
    ]);
    expect(cloud9Matchup(d)).toEqual({ c9: 1, opponent: 2, meetings: 2 });
  });

  it('only counts the most recent window of Cloud9 series', () => {
    const d = dataset([
      series(1, '2020-01-01T00:00:00Z', 1, 2),
      series(2, '2020-01-02T00:00:00Z', 1, 2),
      series(3, '2026-03-01T00:00:00Z', 1, 3),
    ]);
    expect(cloud9Matchup(d, 1)).toEqual({ c9: 1, opponent: 3, meetings: 1 });
  });

  it('returns null without Cloud9 or without Cloud9 series', () => {
    expect(cloud9Matchup(dataset([series(1, '2026-01-01T00:00:00Z', 2, 3)], [teams[1]!, teams[2]!]))).toBeNull();
    expect(cloud9Matchup(dataset([series(1, '2026-01-01T00:00:00Z', 2, 3)]))).toBeNull();
  });
});
