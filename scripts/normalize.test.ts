import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalize, normalizeRole, splitList, toIso, displayName } from './normalize-lib';
import type { CargoRow } from './cargo';

const dd = (JSON.parse(readFileSync(join(__dirname, '../data/ddragon-champions.json'), 'utf8')) as { champions: { id: string; name: string }[] }).champions;
const scope = [{ overviewPage: 'Fixture League/2026', league: 'FIX', region: 'Fixture' }];

// SYNTHETIC TEST FIXTURE rows shaped like Leaguepedia Cargo output - NOT REAL MATCH DATA
const game = (n: number, win: 'A' | 'B', t1Picks: string, t2Picks: string, extra: Partial<CargoRow> = {}): CargoRow => ({
  GameId: `M1_${n}`, MatchId: 'M1', OverviewPage: 'Fixture League/2026', Tournament: 'Fixture', Team1: 'Team A', Team2: 'Team B',
  WinTeam: win === 'A' ? 'Team A' : 'Team B', 'DateTime UTC': `2026-03-0${n} 10:00:00`, Patch: '26.05', 'N GameInMatch': String(n),
  Team1Picks: t1Picks, Team2Picks: t2Picks, Team1Bans: 'Ahri,None,Zed', Team2Bans: 'Lux',
  Team1Players: 'a1,a2,a3 (Disamb),a4,a5', Team2Players: 'b1,b2,b3,b4,b5', ...extra,
});

describe('normalize helpers', () => {
  it('roles, dates, lists, names', () => {
    expect(normalizeRole('Top')).toBe('TOP');
    expect(normalizeRole('Jungle')).toBe('JUNGLE');
    expect(normalizeRole('Mid')).toBe('MID');
    expect(normalizeRole('Bot')).toBe('BOT');
    expect(normalizeRole('ADC')).toBe('BOT');
    expect(normalizeRole('Support')).toBe('SUPPORT');
    expect(normalizeRole('Coach')).toBeNull();
    expect(toIso('2026-04-01 08:11:00')).toBe('2026-04-01T08:11:00Z');
    expect(splitList('Ahri, None ,Zed,')).toEqual(['Ahri', 'Zed']);
    expect(displayName('Loki (Lee Sang-min)')).toBe('Loki');
  });
});

describe('normalize()', () => {
  const g1 = game(1, 'A', "Wukong,Lee Sin,K'Sante,Kai'Sa,Nunu & Willump", 'Gnar,Vi,Orianna,Jinx,Rell');
  const g2 = game(2, 'B', 'Jax,Sejuani,Azir,Varus,Leona', 'Renata Glasc,Xin Zhao,Syndra,Ezreal,Braum');
  const raw = {
    ScoreboardGames: [g1, g2, { ...g1 }], // duplicate GameId
    ScoreboardPlayers: [] as CargoRow[],
    MatchSchedule: [{ MatchId: 'M1', OverviewPage: 'Fixture League/2026', BestOf: '3', Team1: 'Team A', Team2: 'Team B', Team1Score: '1', Team2Score: '1' }],
  };
  const { dataset: d, stats } = normalize(raw, scope, dd, '2026-03-10T00:00:00Z', 'test');

  it('groups games into series with bestOf from MatchSchedule, dedupes, and maps champions', () => {
    expect(d.games).toHaveLength(2);
    expect(stats.duplicateGames).toBe(1);
    expect(d.series).toHaveLength(1);
    expect(d.series[0]!.bestOf).toBe(3);
    expect(d.series[0]!.winner).toBeNull(); // 1-1 in a Bo3: not decided
    expect(d.games.map((g) => g.gameNumber)).toEqual([1, 2]);
    const keys = new Set(d.champions.map((c) => c.key));
    for (const k of ['MonkeyKing', 'LeeSin', 'KSante', 'Kaisa', 'Nunu', 'Renata', 'XinZhao']) expect(keys.has(k)).toBe(true);
    expect(stats.unmapped).toEqual([]);
    expect(d.meta.synthetic).toBe(false);
    expect(d.meta.datasetHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('assigns roles from the role-ordered player/pick lists', () => {
    const mid = d.picks.find((p) => p.gameId === d.games[0]!.id && p.role === 'MID' && p.team === d.series[0]!.teamA)!;
    expect(d.champions.find((c) => c.id === mid.championId)!.key).toBe('KSante');
    expect(d.players.find((p) => p.id === mid.player)!.name).toBe('a3');
    expect(d.picks).toHaveLength(20);
    expect(d.bans.filter((b) => b.gameId === d.games[0]!.id)).toHaveLength(3); // 'None' skipped
  });

  it('prefers ScoreboardPlayers IngameRole when a game has all 10 rows', () => {
    const players: CargoRow[] = [];
    const t1 = ['a1', 'a2', 'a3 (Disamb)', 'a4', 'a5'], t2 = ['b1', 'b2', 'b3', 'b4', 'b5'];
    const c1 = ['Wukong', 'Lee Sin', "K'Sante", "Kai'Sa", 'Nunu & Willump'], c2 = ['Gnar', 'Vi', 'Orianna', 'Jinx', 'Rell'];
    const roles = ['Top', 'Jungle', 'Mid', 'Bot', 'Support'];
    for (let i = 0; i < 5; i++) {
      // swap TOP and MID roles for team A to prove the table wins
      const r = i === 0 ? 'Mid' : i === 2 ? 'Top' : roles[i]!;
      players.push({ GameId: 'M1_1', Link: t1[i]!, Team: 'Team A', Champion: c1[i]!, IngameRole: r });
      players.push({ GameId: 'M1_1', Link: t2[i]!, Team: 'Team B', Champion: c2[i]!, IngameRole: roles[i]! });
    }
    const { dataset, stats: st } = normalize({ ...raw, ScoreboardPlayers: players }, scope, dd, '2026-03-10T00:00:00Z');
    const top = dataset.picks.find((p) => p.gameId === dataset.games[0]!.id && p.role === 'TOP' && p.team === dataset.series[0]!.teamA)!;
    expect(dataset.champions.find((c) => c.id === top.championId)!.key).toBe('KSante');
    expect(st.picksFromPlayersTable).toBe(10);
    expect(st.roleAgreement.compared).toBe(10);
    expect(st.roleAgreement.agreed).toBe(8);
  });

  it('reports unmapped champion names', () => {
    const bad = game(1, 'A', 'Notachamp,Lee Sin,Azir,Jinx,Rell', 'Gnar,Vi,Orianna,Varus,Leona');
    const { stats: st } = normalize({ ...raw, ScoreboardGames: [bad] }, scope, dd, '2026-03-10T00:00:00Z');
    expect(st.unmapped).toEqual(['Notachamp']);
  });

  it('runs rule detection into the dataset', () => {
    expect(d.ruleDetection).toHaveLength(1);
    expect(d.ruleDetection[0]!.label).toBe('insufficient');
  });
});
