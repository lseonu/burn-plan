/** Small UI-side data helpers (lookups only; no model compute). */
import { ROLES, type Dataset, type Role, type RuleDetectionRow } from '../core/schema';
import { isFearlessLabel, ruleFromLabel, type RuleVariant } from '../core/rules';

export interface TeamSummary { id: number; name: string; region: string; games: number; lastDate: string; lastTournament: number | null }

export function teamSummaries(d: Dataset, asOf?: string): TeamSummary[] {
  const m = new Map<number, TeamSummary>();
  const seriesById = new Map(d.series.map((s) => [s.id, s]));
  for (const t of d.teams) m.set(t.id, { id: t.id, name: t.name, region: t.region, games: 0, lastDate: '', lastTournament: null });
  for (const g of d.games) {
    if (asOf && g.date >= asOf) continue;
    for (const t of [g.blueTeam, g.redTeam]) {
      const s = m.get(t);
      if (!s) continue;
      s.games++;
      if (g.date > s.lastDate) { s.lastDate = g.date; s.lastTournament = seriesById.get(g.seriesId)?.tournament ?? null; }
    }
  }
  return [...m.values()].filter((t) => t.games > 0).sort((a, b) => b.lastDate.localeCompare(a.lastDate));
}

export function dayAfterLastGame(d: Dataset): string {
  let last = '';
  for (const g of d.games) if (g.date > last) last = g.date;
  return new Date(Date.parse(last) + 86400000).toISOString().slice(0, 10);
}

/** Rule evidence: the most recent tournament the two teams played in (either team), with a usable label. */
export function detectedRuleFor(d: Dataset, teamA: number | null, teamB: number | null): { rule: RuleVariant; row: RuleDetectionRow | null } {
  const rows = new Map(d.ruleDetection.map((r) => [r.tournament, r]));
  const relevant = d.series
    .filter((s) => teamA === null || s.teamA === teamA || s.teamB === teamA || s.teamA === teamB || s.teamB === teamB)
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const s of relevant) {
    const r = rows.get(s.tournament);
    if (r && r.label !== 'insufficient') return { rule: isFearlessLabel(r.label) ? ruleFromLabel(r.label, r.finalGameReset) : { mode: 'none', finalGameReset: false }, row: r };
  }
  return { rule: { mode: 'hard', finalGameReset: false }, row: null };
}

export function quickStartPair(d: Dataset): [number, number] | null {
  const bo5 = [...d.series].filter((s) => s.bestOf === 5).sort((a, b) => b.date.localeCompare(a.date))[0];
  const s = bo5 ?? [...d.series].sort((a, b) => b.date.localeCompare(a.date))[0];
  return s ? [s.teamA, s.teamB] : null;
}

export function championMaps(d: Dataset) {
  const byId = new Map(d.champions.map((c) => [c.id, c]));
  return { byId, name: (id: number) => byId.get(id)?.name ?? `#${id}`, key: (id: number) => byId.get(id)?.key ?? '' };
}

export function latestLineup(d: Dataset, teamId: number, asOf?: string): Partial<Record<Role, number>> {
  let best: { date: string; id: number } | null = null;
  for (const g of d.games) {
    if (asOf && g.date >= asOf) continue;
    if (g.blueTeam !== teamId && g.redTeam !== teamId) continue;
    if (!best || g.date > best.date) best = { date: g.date, id: g.id };
  }
  const out: Partial<Record<Role, number>> = {};
  if (!best) return out;
  for (const p of d.picks) if (p.gameId === best.id && p.team === teamId) out[p.role] = p.player;
  return out;
}

export const ROLE_SHORT: Record<Role, string> = { TOP: 'TOP', JUNGLE: 'JNG', MID: 'MID', BOT: 'BOT', SUPPORT: 'SUP' };
export { ROLES };

export const fmtDate = (iso: string): string => (iso ? iso.slice(0, 10) : '—');
export const pct = (x: number, digits = 1): string => `${(100 * x).toFixed(digits)}%`;

export const CHAMPION_ALIASES: Record<string, string[]> = {
  MonkeyKing: ['wukong'], MissFortune: ['mf'], TwistedFate: ['tf'], JarvanIV: ['j4', 'jarvan'], Leblanc: ['lb'],
  AurelionSol: ['asol'], KSante: ['ksante'], Nunu: ['nunu'], XinZhao: ['xin'], LeeSin: ['lee'], Kaisa: ['kaisa'],
  TahmKench: ['tahm'], DrMundo: ['mundo'], Chogath: ['cho'], Khazix: ['kha'], RekSai: ['rek'], Velkoz: ['vel'],
};
