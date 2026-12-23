import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ChampionResolver, type DDragonChampion } from '../src/core/champions';
import {
  CLOUD9_GRID_NAME, DraftCollector, GridAggregator, collectSeriesDraft, crossCheck, normalizePlayerName,
  normalizeTeamName, parseCsv, parseEnvelopeLine, teamsMatch, topCounts, type ComparableGame,
} from './grid-lib';
import { SYNTHETIC_GAME_IDS, SYNTHETIC_SERIES_LINES } from '../tests/fixtures/synthetic-grid-events';

const ddragon = (JSON.parse(readFileSync(join(process.cwd(), 'data', 'ddragon-champions.json'), 'utf8')) as { champions: DDragonChampion[] }).champions;
const resolver = new ChampionResolver(ddragon);

describe('team names', () => {
  it('maps GRID org names onto Leaguepedia names', () => {
    expect(normalizeTeamName(CLOUD9_GRID_NAME)).toBe('cloud9');
    expect(normalizeTeamName('Team Liquid Alienware')).toBe('teamliquid');
    expect(teamsMatch('Cloud9 Kia', 'Cloud9')).toBe(true);
    expect(teamsMatch('FlyQuest', 'FlyQuest Challengers')).toBe(true);
    expect(teamsMatch('Cloud9 Kia', 'FlyQuest')).toBe(false);
    expect(teamsMatch('', 'Cloud9')).toBe(false);
  });

  it('normalizes player names for joining', () => {
    expect(normalizePlayerName(' Blaber ')).toBe('blaber');
    expect(normalizePlayerName('Zven')).toBe(normalizePlayerName('zven'));
  });
});

describe('parseEnvelopeLine', () => {
  it('ignores blank, malformed and non-draft lines', () => {
    expect(parseEnvelopeLine('')).toEqual([]);
    expect(parseEnvelopeLine('not json at all')).toEqual([]);
    expect(parseEnvelopeLine(JSON.stringify({ events: [{ type: 'player-killed-player' }] }))).toEqual([]);
    expect(parseEnvelopeLine(JSON.stringify({ nope: true }))).toEqual([]);
  });

  it('reads team, champion and game from a draft event', () => {
    const line = SYNTHETIC_SERIES_LINES.find((l) => l.includes('team-banned-character'))!;
    const [action] = parseEnvelopeLine(line);
    expect(action).toEqual({
      gameId: SYNTHETIC_GAME_IDS.one,
      gameNumber: 1,
      kind: 'ban',
      teamId: '1001',
      teamName: 'Cloud9 Kia',
      championName: 'Ashe',
    });
  });

  it('skips events without a resolvable game', () => {
    const line = JSON.stringify({
      events: [{
        type: 'team-picked-character',
        actor: { id: '1', state: { id: '1', name: 'Cloud9 Kia' } },
        target: { state: { name: 'Ashe' } },
        seriesState: { games: [] },
      }],
    });
    expect(parseEnvelopeLine(line)).toEqual([]);
  });
});

describe('collectSeriesDraft', () => {
  const series = collectSeriesDraft('9001', SYNTHETIC_SERIES_LINES);

  it('groups the SYNTHETIC feed into games in order', () => {
    expect(series.games.map((g) => g.gameNumber)).toEqual([1, 2]);
    expect(series.teams).toEqual(['Cloud9 Kia', 'FlyQuest']);
    for (const g of series.games) {
      expect(g.picks).toHaveLength(10);
      expect(g.bans).toHaveLength(10);
    }
  });

  it('keeps draft order so rotations can be read off the index', () => {
    const g1 = series.games[0]!;
    expect(g1.bans.slice(0, 6).map((b) => b.championName)).toEqual(['Ashe', 'Kalista', 'Varus', 'Rumble', 'Poppy', 'Jax']);
    expect(g1.picks[0]!.championName).toBe('Skarner');
    expect(g1.picks[0]!.teamName).toBe('Cloud9 Kia');
    expect(g1.picks[6]!.championName).toBe('Corki');
  });

  it('de-duplicates a replayed feed session', () => {
    const doubled = collectSeriesDraft('9001', [...SYNTHETIC_SERIES_LINES, ...SYNTHETIC_SERIES_LINES]);
    expect(doubled.games).toHaveLength(2);
    expect(doubled.games[0]!.picks).toHaveLength(10);
  });

  it('pre-filters lines that cannot hold a draft event', () => {
    expect(DraftCollector.mayContainDraft('{"events":[{"type":"team-picked-character"}]}')).toBe(true);
    expect(DraftCollector.mayContainDraft('{"events":[{"type":"player-killed-player"}]}')).toBe(false);
  });
});

describe('GridAggregator', () => {
  const agg = new GridAggregator(resolver);
  agg.add(collectSeriesDraft('9001', SYNTHETIC_SERIES_LINES));
  const champions = agg.championAggregates();
  const byId = new Map(champions.map((c) => [c.champion, c]));

  it('counts both games once', () => {
    expect(agg.seriesProcessed).toBe(1);
    expect(agg.gamesProcessed).toBe(2);
    expect(agg.unresolvedChampionNames()).toEqual([]);
  });

  it('maps GRID champion names onto Data Dragon ids', () => {
    expect(byId.has('MonkeyKing')).toBe(true); // Wukong
    expect(byId.has('KSante')).toBe(true); // K'Sante
    expect(byId.has('Nunu')).toBe(true); // Nunu & Willump
  });

  it('splits picks into first and second rotation', () => {
    // Skarner: first-rotation pick in game 1, banned in game 2 -> blind-pick rate 1.
    const skarner = byId.get('Skarner')!;
    expect(skarner.picksFirstRotation).toBe(1);
    expect(skarner.picksSecondRotation).toBe(0);
    expect(skarner.gamesPicked).toBe(1);
    expect(skarner.blindPickRate).toBe(1);
    // Corki: second-rotation pick in game 1, banned in phase 2 of game 2.
    const corki = byId.get('Corki')!;
    expect(corki.gamesPicked).toBe(1);
    expect(corki.picksFirstRotation).toBe(0);
    expect(corki.picksSecondRotation).toBe(1);
    expect(corki.bansPhase2).toBe(1);
    expect(corki.blindPickRate).toBe(0);
    // Yone: first-rotation pick in game 2, banned in phase 2 of game 1.
    const yone = byId.get('Yone')!;
    expect(yone.gamesPicked).toBe(1);
    expect(yone.blindPickRate).toBe(1);
  });

  it('splits bans into phase 1 and phase 2', () => {
    const ashe = byId.get('Ashe')!;
    expect(ashe.bansPhase1).toBe(2);
    expect(ashe.bansPhase2).toBe(0);
    expect(ashe.bans).toBe(2);
    const azir = byId.get('Azir')!;
    expect(azir.bansPhase1).toBe(0);
    expect(azir.bansPhase2).toBe(1);
    expect(azir.blindPickRate).toBe(1);
  });

  it('reports per-team ban targets and first-rotation priorities with sample sizes', () => {
    const teams = agg.teamAggregates([CLOUD9_GRID_NAME, 'FlyQuest'], 20);
    expect(teams.map((t) => t.team)).toEqual(['Cloud9 Kia', 'FlyQuest']);
    const c9 = teams[0]!;
    expect(c9.series).toBe(1);
    expect(c9.games).toBe(2);
    // 5 bans and 3 first-rotation picks per game, over two games.
    expect(c9.banTargets.reduce((s, b) => s + b.count, 0)).toBe(10);
    expect(c9.firstRotationPicks.reduce((s, p) => s + p.count, 0)).toBe(6);
    expect(agg.teamAggregates([CLOUD9_GRID_NAME], 3)[0]!.banTargets).toHaveLength(3);
  });

  it('ignores teams that are not in the data', () => {
    expect(agg.teamAggregates(['Nonexistent Esports'])).toEqual([]);
  });

  it('orders counts by frequency then id', () => {
    expect(topCounts(new Map([['Ashe', 1], ['Zed', 3], ['Brand', 3]]), 2))
      .toEqual([{ champion: 'Brand', name: 'Brand', count: 3 }, { champion: 'Zed', name: 'Zed', count: 3 }]);
  });
});

describe('crossCheck', () => {
  const gridGame: ComparableGame = {
    date: '2025-04-06T20:10:00Z',
    gameNumber: 1,
    teams: ['Cloud9 Kia', 'Shopify Rebellion'],
    picks: [{ player: 'Thanatos', champion: 'KSante' }, { player: 'Blaber', champion: 'Skarner' }],
  };

  it('agrees when both sources list the same champions', () => {
    const r = crossCheck([gridGame], [{ ...gridGame, date: '2025-04-06T00:00:00Z', teams: ['Shopify Rebellion', 'Cloud9'] }]);
    expect(r.gamesCompared).toBe(1);
    expect(r.picksCompared).toBe(2);
    expect(r.picksAgreed).toBe(2);
    expect(r.mismatches).toBe(0);
    expect(r.agreement).toBe(1);
    expect(r.unmatchedGridGames).toBe(0);
  });

  it('reports mismatches honestly', () => {
    const theirs: ComparableGame = {
      ...gridGame,
      teams: ['Cloud9', 'Shopify Rebellion'],
      picks: [{ player: 'thanatos', champion: 'Jax' }, { player: 'Blaber', champion: 'Skarner' }],
    };
    const r = crossCheck([gridGame], [theirs]);
    expect(r.picksCompared).toBe(2);
    expect(r.picksAgreed).toBe(1);
    expect(r.mismatches).toBe(1);
    expect(r.agreement).toBe(0.5);
  });

  it('does not match a different game number, matchup or day', () => {
    expect(crossCheck([gridGame], [{ ...gridGame, gameNumber: 2 }]).gamesCompared).toBe(0);
    expect(crossCheck([gridGame], [{ ...gridGame, teams: ['LYON', 'Dignitas'] }]).gamesCompared).toBe(0);
    const far = crossCheck([gridGame], [{ ...gridGame, date: '2025-04-09T20:10:00Z' }]);
    expect(far.gamesCompared).toBe(0);
    expect(far.unmatchedGridGames).toBe(1);
    expect(far.agreement).toBeNull();
  });

  it('skips matched games with no shared players', () => {
    const r = crossCheck([gridGame], [{ ...gridGame, picks: [{ player: 'Someone', champion: 'Jax' }] }]);
    expect(r.gamesCompared).toBe(0);
    expect(r.unmatchedGridGames).toBe(1);
  });
});

describe('parseCsv', () => {
  it('reads a header and quoted fields', () => {
    const rows = parseCsv('a,b,c\n1,"x,y",3\r\n4,"he said ""hi""",6\n');
    expect(rows).toEqual([
      { a: '1', b: 'x,y', c: '3' },
      { a: '4', b: 'he said "hi"', c: '6' },
    ]);
  });

  it('returns nothing for empty input', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('a,b\n')).toEqual([]);
  });
});
