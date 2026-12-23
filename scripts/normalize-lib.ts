/** Pure normalization logic (tested with fixtures); scripts/normalize.ts does the I/O. */
import { createHash } from 'node:crypto';
import { ChampionResolver, type DDragonChampion } from '../src/core/champions';
import { detectRules } from '../src/core/rules';
import { ROLES, type Ban, type Champion, type Dataset, type Game, type Pick, type Player, type RawDataset, type Role, type Series, type Team, type Tournament, deflateDataset } from '../src/core/schema';
import type { CargoRow } from './cargo';
import type { TournamentScope } from './tournaments';

export const ATTRIBUTION =
  'Match data from Leaguepedia (https://lol.fandom.com), contributors of the Leaguepedia wiki, licensed CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/). data/dataset.json is a derived work distributed under the same license.';

export function normalizeRole(r: string | null | undefined): Role | null {
  const s = (r ?? '').trim().toLowerCase();
  if (s === 'top') return 'TOP';
  if (s === 'jungle' || s === 'jungler') return 'JUNGLE';
  if (s === 'mid' || s === 'middle') return 'MID';
  if (s === 'bot' || s === 'adc' || s === 'bottom' || s === 'ad carry') return 'BOT';
  if (s === 'support' || s === 'sup') return 'SUPPORT';
  return null;
}

export const toIso = (s: string | null | undefined): string | null => {
  if (!s) return null;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?/.exec(s.trim());
  return m ? `${m[1]}T${m[2]}${m[3] ?? ':00'}Z` : null;
};

export const splitList = (s: string | null | undefined): string[] =>
  (s ?? '').split(',').map((x) => x.trim()).filter((x) => x.length > 0 && x.toLowerCase() !== 'none' && x.toLowerCase() !== 'loss of ban');

export const displayName = (link: string): string => link.replace(/\s*\([^)]*\)\s*$/, '').trim();

export interface RawTables { ScoreboardGames: CargoRow[]; ScoreboardPlayers: CargoRow[]; MatchSchedule: CargoRow[] }

export interface NormalizeStats {
  gamesIn: number; gamesOut: number; duplicateGames: number; skippedNoWinner: number;
  picksFromPlayersTable: number; picksFromPositional: number; roleAgreement: { compared: number; agreed: number };
  unmapped: string[]; incompleteGames: number;
}

const field = (r: CargoRow, k: string): string | null => r[k] ?? r[k.replace(/_/g, ' ')] ?? null;

export function normalize(raw: RawTables, scope: TournamentScope[], ddragon: DDragonChampion[], fetchedAt: string, ddragonVersion?: string): { dataset: Dataset; raw: RawDataset; stats: NormalizeStats } {
  const resolver = new ChampionResolver(ddragon);
  const ddName = new Map(ddragon.map((c) => [c.id, c.name]));
  const stats: NormalizeStats = { gamesIn: raw.ScoreboardGames.length, gamesOut: 0, duplicateGames: 0, skippedNoWinner: 0, picksFromPlayersTable: 0, picksFromPositional: 0, roleAgreement: { compared: 0, agreed: 0 }, unmapped: [], incompleteGames: 0 };
  const scopeByPage = new Map(scope.map((t) => [t.overviewPage, t]));

  // ids
  const teamIds = new Map<string, number>(), playerIds = new Map<string, number>(), champKeys = new Map<string, number>(), tourIds = new Map<string, number>();
  const id = (m: Map<string, number>, k: string): number => { let v = m.get(k); if (v === undefined) { v = m.size + 1; m.set(k, v); } return v; };
  const unmapped = new Set<string>();
  const champ = (name: string): number | null => {
    const key = resolver.resolve(name);
    if (!key) { unmapped.add(name); return null; }
    return id(champKeys, key);
  };

  const schedule = new Map<string, CargoRow>();
  for (const r of raw.MatchSchedule) { const m = field(r, 'MatchId'); if (m) schedule.set(m, r); }
  const playersByGame = new Map<string, CargoRow[]>();
  for (const r of raw.ScoreboardPlayers) {
    const g = field(r, 'GameId'); if (!g) continue;
    const a = playersByGame.get(g) ?? []; a.push(r); playersByGame.set(g, a);
  }

  // dedupe + sort games
  // dedupe by GameId, preferring rows that carry the role-ordered Team1Players field
  const best = new Map<string, CargoRow>();
  for (const r of raw.ScoreboardGames) {
    const gid = field(r, 'GameId');
    if (!gid) continue;
    const prev = best.get(gid);
    if (!prev) { best.set(gid, r); continue; }
    stats.duplicateGames++;
    if (!field(prev, 'Team1Players') && field(r, 'Team1Players')) best.set(gid, r);
  }
  const sgames = [...best.values()].sort((a, b) => (toIso(field(a, 'DateTime_UTC')) ?? '').localeCompare(toIso(field(b, 'DateTime_UTC')) ?? ''));

  const seriesByMatch = new Map<string, Series>();
  const games: Game[] = [], picks: Pick[] = [], bans: Ban[] = [];
  const teamRegionVotes = new Map<number, Map<string, number>>();
  const tourStart = new Map<number, string>();
  for (const r of sgames) {
    const page = field(r, 'OverviewPage') ?? '';
    const sc = scopeByPage.get(page);
    if (!sc) continue;
    const date = toIso(field(r, 'DateTime_UTC'));
    const t1n = field(r, 'Team1'), t2n = field(r, 'Team2'), wn = field(r, 'WinTeam');
    const matchId = field(r, 'MatchId');
    if (!date || !t1n || !t2n || !matchId) continue;
    if (!wn || (wn !== t1n && wn !== t2n)) { stats.skippedNoWinner++; continue; }
    const tid = id(tourIds, page);
    if (!tourStart.has(tid) || date < tourStart.get(tid)!) tourStart.set(tid, date);
    const t1 = id(teamIds, t1n), t2 = id(teamIds, t2n);
    for (const t of [t1, t2]) {
      if (sc.region === 'International') continue;
      const v = teamRegionVotes.get(t) ?? new Map<string, number>();
      v.set(sc.league, (v.get(sc.league) ?? 0) + 1);
      teamRegionVotes.set(t, v);
    }
    let s = seriesByMatch.get(matchId);
    if (!s) {
      const ms = schedule.get(matchId);
      const bo = Number(ms ? field(ms, 'BestOf') : NaN);
      const msT1 = ms ? field(ms, 'Team1') : null;
      const teamA = msT1 && teamIds.has(msT1) ? teamIds.get(msT1)! : t1;
      s = { id: seriesByMatch.size + 1, matchId, tournament: tid, date, bestOf: Number.isFinite(bo) && bo > 0 ? bo : 0, teamA, teamB: teamA === t1 ? t2 : t1, winner: null, scoreA: 0, scoreB: 0 };
      seriesByMatch.set(matchId, s);
    }
    const gameNumber = Number(field(r, 'N_GameInMatch')) || 0;
    const g: Game = { id: games.length + 1, seriesId: s.id, gameNumber, date, patch: field(r, 'Patch') ?? '', blueTeam: t1, redTeam: t2, winner: wn === t1n ? t1 : t2 };
    games.push(g);

    // picks: prefer ScoreboardPlayers (explicit IngameRole), else positional Team1Players/Team1Picks
    const gid = field(r, 'GameId')!;
    const sp = playersByGame.get(gid) ?? [];
    const positional: Pick[] = [];
    for (const [ti, tn] of [[t1, 'Team1'], [t2, 'Team2']] as const) {
      const pls = splitList(field(r, `${tn}Players`));
      const chs = splitList(field(r, `${tn}Picks`));
      if (pls.length === 5 && chs.length === 5) {
        for (let k = 0; k < 5; k++) {
          const c = champ(chs[k]!);
          if (c === null) continue;
          positional.push({ gameId: g.id, team: ti, player: id(playerIds, pls[k]!), role: ROLES[k]!, championId: c });
        }
      }
    }
    let gamePicks: Pick[] = [];
    if (sp.length === 10) {
      for (const p of sp) {
        const role = normalizeRole(field(p, 'IngameRole') ?? field(p, 'Role'));
        const tn = field(p, 'Team'), link = field(p, 'Link'), cn = field(p, 'Champion');
        if (!role || !tn || !link || !cn) continue;
        const c = champ(cn);
        if (c === null) continue;
        const team = tn === t1n ? t1 : tn === t2n ? t2 : null;
        if (team === null) continue;
        gamePicks.push({ gameId: g.id, team, player: id(playerIds, link), role, championId: c });
      }
      if (gamePicks.length === 10) {
        stats.picksFromPlayersTable += 10;
        for (const pp of positional) {
          const m = gamePicks.find((x) => x.player === pp.player && x.team === pp.team);
          if (m) { stats.roleAgreement.compared++; if (m.role === pp.role && m.championId === pp.championId) stats.roleAgreement.agreed++; }
        }
      } else gamePicks = [];
    }
    if (gamePicks.length !== 10) { gamePicks = positional; stats.picksFromPositional += positional.length; }
    if (gamePicks.length !== 10) stats.incompleteGames++;
    picks.push(...gamePicks);
    for (const [ti, tn] of [[t1, 'Team1'], [t2, 'Team2']] as const) {
      splitList(field(r, `${tn}Bans`)).forEach((bn, k) => {
        const c = champ(bn);
        if (c !== null) bans.push({ gameId: g.id, team: ti, championId: c, order: k + 1 });
      });
    }
  }
  stats.unmapped = [...unmapped].sort();

  // finalize series: bestOf fallback, score, winner
  const gamesBySeries = new Map<number, Game[]>();
  for (const g of games) { const a = gamesBySeries.get(g.seriesId) ?? []; a.push(g); gamesBySeries.set(g.seriesId, a); }
  const series = [...seriesByMatch.values()];
  for (const s of series) {
    const gs = gamesBySeries.get(s.id) ?? [];
    gs.sort((a, b) => a.gameNumber - b.gameNumber || a.date.localeCompare(b.date));
    gs.forEach((g, i) => { if (!g.gameNumber) g.gameNumber = i + 1; });
    s.scoreA = gs.filter((g) => g.winner === s.teamA).length;
    s.scoreB = gs.filter((g) => g.winner === s.teamB).length;
    if (!s.bestOf) { const mx = Math.max(s.scoreA, s.scoreB); s.bestOf = mx >= 3 ? 5 : mx === 2 ? 3 : 1; }
    const need = Math.ceil(s.bestOf / 2);
    s.winner = s.scoreA >= need ? s.teamA : s.scoreB >= need ? s.teamB : null;
    s.date = gs[0]?.date ?? s.date;
  }

  const teams: Team[] = [...teamIds.entries()].map(([name, tid]) => {
    const votes = [...(teamRegionVotes.get(tid)?.entries() ?? [])].sort((a, b) => b[1] - a[1]);
    return { id: tid, name, region: votes[0]?.[0] ?? 'International' };
  });
  const players: Player[] = [...playerIds.entries()].map(([link, pid]) => ({ id: pid, name: displayName(link), link }));
  const champions: Champion[] = [...champKeys.entries()].map(([key, cid]) => ({ id: cid, key, name: ddName.get(key) ?? key }));
  const tournaments: Tournament[] = [...tourIds.entries()].map(([page, tid]) => {
    const sc = scopeByPage.get(page)!;
    return { id: tid, name: page, league: sc.league, region: sc.region, startDate: tourStart.get(tid) ?? '' };
  });
  let from = '', to = '';
  for (const g of games) { if (!from || g.date < from) from = g.date; if (!to || g.date > to) to = g.date; }
  const base = { teams, players, champions, tournaments, series, games, picks, bans };
  const ruleDetection = detectRules(base);
  const ds: Dataset = {
    meta: { source: 'Leaguepedia', fetchedAt, dateRange: { from: from.slice(0, 10), to: to.slice(0, 10) }, attribution: ATTRIBUTION, synthetic: false, datasetHash: '', ddragonVersion },
    ...base, ruleDetection,
  };
  const rawDs = deflateDataset(ds);
  const hash = createHash('sha256').update(JSON.stringify({ ...rawDs, meta: { ...rawDs.meta, datasetHash: '' } })).digest('hex');
  ds.meta.datasetHash = hash; rawDs.meta.datasetHash = hash;
  stats.gamesOut = games.length;
  return { dataset: ds, raw: rawDs, stats };
}
