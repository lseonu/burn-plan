import { describe, expect, it } from 'vitest';
import { loadSyntheticFixture } from '../../tests/helpers';
import { computeFeatures, DEFAULT_FEATURE_PARAMS } from './features';
import type { Dataset } from './schema';

const d = loadSyntheticFixture();
const asOf = '2025-05-01';

function withFutureGames(base: Dataset): Dataset {
  // append games dated on or after asOf (including exactly asOf midnight)
  const extraGames = [0, 1, 2].map((k) => ({ id: 100000 + k, seriesId: 1, gameNumber: 9, date: k === 0 ? `${asOf}T00:00:00Z` : `2025-0${6 + k}-01T10:00:00Z`, patch: '99.99', blueTeam: 1, redTeam: 2, winner: 1 }));
  const extraPicks = extraGames.flatMap((g) => [1, 2, 3, 4, 5].map((r) => ({ gameId: g.id, team: 1, player: r, role: 'TOP' as const, championId: 1 })));
  return { ...base, games: [...base.games, ...extraGames], picks: [...base.picks, ...extraPicks], bans: [...base.bans, { gameId: 100000, team: 1, championId: 2, order: 1 }] };
}

describe('features', () => {
  const e1 = computeFeatures(d, asOf);
  const e2 = computeFeatures(withFutureGames(d), asOf);

  it('leakage: games dated on/after asOf leave every feature and roster unchanged', () => {
    for (const p of d.players) {
      for (const c of d.champions) {
        expect(e2.features(p.id, c.id, 'TOP')).toEqual(e1.features(p.id, c.id, 'TOP'));
      }
    }
    for (const t of d.teams) expect(e2.roster(t.id)).toEqual(e1.roster(t.id));
    expect(e2.gamesSeen).toBe(e1.gamesSeen);
  });

  it('a player with 0 games on a champion gets shrunkWR equal to the champion prior', () => {
    const p = d.players[0]!;
    const unplayed = d.champions.find((c) => !e1.pair(p.id, c.id))!;
    const f = e1.features(p.id, unplayed.id);
    expect(f.games).toBe(0);
    expect(f.shrunkWR).toBe(e1.prior(unplayed.id));
    expect(f.comfort).toBe(0);
  });

  it('shrunkWR follows (wins + α·p)/(games + α) and score combines weights', () => {
    const p = d.players[0]!;
    const c = e1.playerChampions(p.id)[0]!;
    const f = e1.features(p.id, c);
    const prior = e1.prior(c);
    expect(f.shrunkWR).toBeCloseTo((f.wins + 10 * prior) / (f.games + 10), 12);
    const P = DEFAULT_FEATURE_PARAMS;
    expect(f.score).toBeCloseTo(P.wWR * f.shrunkWR + P.wComfort * f.comfort + P.wMeta * f.meta, 12);
    expect(f.comfort).toBeGreaterThan(0);
    expect(f.meta).toBeGreaterThanOrEqual(0);
    expect(f.meta).toBeLessThanOrEqual(1);
  });

  it('rosters come from the most recent game before asOf', () => {
    for (const t of d.teams) {
      const r = e1.roster(t.id);
      if (!r) continue;
      expect(r.date < asOf).toBe(true);
      const later = d.games.filter((g) => (g.blueTeam === t.id || g.redTeam === t.id) && g.date < asOf && g.date > r.date);
      expect(later).toHaveLength(0);
    }
  });
});
