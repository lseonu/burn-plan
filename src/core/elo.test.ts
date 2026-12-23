import { describe, expect, it } from 'vitest';
import { loadSyntheticFixture } from '../../tests/helpers';
import { computeElo, pWin, rating } from './elo';

const d = loadSyntheticFixture();

describe('elo', () => {
  it('pWin is symmetric and 0.5 for equal ratings', () => {
    expect(pWin(1500, 1500)).toBe(0.5);
    expect(pWin(1600, 1500) + pWin(1500, 1600)).toBeCloseTo(1, 12);
    expect(pWin(1600, 1500)).toBeGreaterThan(0.5);
  });

  it('K=24 single game update', () => {
    const r = computeElo([{ id: 1, seriesId: 1, gameNumber: 1, date: '2025-01-01T00:00:00Z', patch: '', blueTeam: 1, redTeam: 2, winner: 1 }], '2025-02-01');
    expect(rating(r, 1)).toBeCloseTo(1512, 9);
    expect(rating(r, 2)).toBeCloseTo(1488, 9);
    expect(rating(r, 3)).toBe(1500);
  });

  it('leakage: games on/after asOf do not change ratings', () => {
    const asOf = '2025-05-01';
    const a = computeElo(d.games, asOf);
    const future = [...d.games, { id: 99999, seriesId: 1, gameNumber: 1, date: `${asOf}T00:00:00Z`, patch: '', blueTeam: 1, redTeam: 2, winner: 2 }];
    const b = computeElo(future, asOf);
    expect([...b.ratings.entries()].sort()).toEqual([...a.ratings.entries()].sort());
  });
});
