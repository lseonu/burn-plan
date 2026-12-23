/**
 * Pure parsing and aggregation for the official GRID hackathon feed
 * (scripts/grid-aggregate.ts does the zstd streaming and file I/O).
 *
 * The GRID data itself is licensed for the hackathon only and is never copied
 * into this repository: only the aggregates produced here may be committed.
 */
import type { ChampionResolver } from '../src/core/champions';

/** Teams whose GRID name differs from the Leaguepedia name used in data/dataset.json. */
export const TEAM_ALIASES: Record<string, string> = {
  'Cloud9 Kia': 'Cloud9',
  'Team Liquid Alienware': 'Team Liquid',
  'OKSavingsBank BRION': 'BRION',
  'DN SOOPers': 'DN Freecs',
  'KIWOOM DRX': 'DRX',
  'NONGSHIM RED FORCE': 'Nongshim RedForce',
  'Dplus KIA': 'Dplus KIA',
};

export const CLOUD9_GRID_NAME = 'Cloud9 Kia';

const teamNameCache = new Map<string, string>();

/** Lowercase, strip punctuation and whitespace; aliases are applied first. */
export function normalizeTeamName(name: string): string {
  const cached = teamNameCache.get(name);
  if (cached !== undefined) return cached;
  const trimmed = name.trim();
  const alias = TEAM_ALIASES[trimmed] ?? trimmed;
  const out = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
  teamNameCache.set(name, out);
  return out;
}

/** Two team names refer to the same org if one normalized form prefixes the other. */
export function teamsMatch(a: string, b: string): boolean {
  const x = normalizeTeamName(a);
  const y = normalizeTeamName(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(y) || y.startsWith(x);
}

export const normalizePlayerName = (s: string): string => s.trim().toLowerCase().replace(/[^a-z0-9]/g, '');

// ---------------------------------------------------------------------------
// Draft parsing
// ---------------------------------------------------------------------------

export type DraftKind = 'pick' | 'ban';

export interface DraftAction {
  gameId: string;
  gameNumber: number;
  kind: DraftKind;
  teamId: string;
  teamName: string;
  championName: string;
}

export interface GameDraft {
  gameId: string;
  gameNumber: number;
  /** Picks in draft order: index 0..5 is the first rotation (B1,R1,R2,B2,B3,R3). */
  picks: DraftAction[];
  /** Bans in draft order: index 0..5 is ban phase 1, 6..9 is ban phase 2. */
  bans: DraftAction[];
}

export interface SeriesDraft {
  seriesId: string;
  teams: string[];
  games: GameDraft[];
}

/** Number of picks/bans that belong to the first rotation / first ban phase. */
export const FIRST_ROTATION_PICKS = 6;
export const BAN_PHASE_1 = 6;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

/**
 * Extract draft actions from one GRID envelope line. Returns [] for any line
 * that holds no `team-picked-character` / `team-banned-character` event.
 */
export function parseEnvelopeLine(line: string): DraftAction[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  let env: unknown;
  try {
    env = JSON.parse(trimmed);
  } catch {
    return [];
  }
  if (!isObj(env) || !Array.isArray(env.events)) return [];
  const out: DraftAction[] = [];
  for (const raw of env.events) {
    if (!isObj(raw)) continue;
    const type = str(raw.type);
    if (type !== 'team-picked-character' && type !== 'team-banned-character') continue;
    const actor = isObj(raw.actor) ? raw.actor : null;
    const target = isObj(raw.target) ? raw.target : null;
    if (!actor || !target) continue;
    const actorState = isObj(actor.state) ? actor.state : {};
    const targetState = isObj(target.state) ? target.state : isObj(target.stateDelta) ? target.stateDelta : {};
    const teamId = str(actor.id) ?? str(actorState.id);
    const teamName = str(actorState.name);
    const championName = str(targetState.name);
    if (!teamId || !teamName || !championName) continue;
    const seriesState = isObj(raw.seriesState) ? raw.seriesState : null;
    const games = seriesState && Array.isArray(seriesState.games) ? seriesState.games : [];
    const game = games.find(isObj);
    const gameId = game ? str(game.id) : null;
    const gameNumber = game && typeof game.sequenceNumber === 'number' ? game.sequenceNumber : 0;
    if (!gameId || gameNumber < 1) continue;
    out.push({
      gameId,
      gameNumber,
      kind: type === 'team-picked-character' ? 'pick' : 'ban',
      teamId,
      teamName,
      championName,
    });
  }
  return out;
}

/**
 * Collects one series' draft from envelope lines pushed in feed order, so the
 * caller can stream a compressed file instead of holding it in memory.
 * A champion can only be picked or banned once per game, so repeated events
 * (for example a replayed feed session) are de-duplicated.
 */
export class DraftCollector {
  private readonly byGame = new Map<string, GameDraft>();
  private readonly seen = new Set<string>();
  private readonly teams = new Map<string, string>();

  constructor(private readonly seriesId: string) {}

  /** Cheap pre-filter: lines without a draft event never need JSON parsing. */
  static mayContainDraft(line: string): boolean { return line.includes('ed-character'); }

  push(line: string): void {
    if (!DraftCollector.mayContainDraft(line)) return;
    for (const a of parseEnvelopeLine(line)) {
      this.teams.set(normalizeTeamName(a.teamName), a.teamName);
      const key = `${a.gameId}|${a.kind}|${a.championName}`;
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      let g = this.byGame.get(a.gameId);
      if (!g) {
        g = { gameId: a.gameId, gameNumber: a.gameNumber, picks: [], bans: [] };
        this.byGame.set(a.gameId, g);
      }
      (a.kind === 'pick' ? g.picks : g.bans).push(a);
    }
  }

  result(): SeriesDraft {
    const games = [...this.byGame.values()].sort((x, y) => x.gameNumber - y.gameNumber || x.gameId.localeCompare(y.gameId));
    return { seriesId: this.seriesId, teams: [...this.teams.values()].sort(), games };
  }
}

/** Convenience wrapper around {@link DraftCollector} for in-memory line lists. */
export function collectSeriesDraft(seriesId: string, lines: Iterable<string>): SeriesDraft {
  const c = new DraftCollector(seriesId);
  for (const line of lines) c.push(line);
  return c.result();
}

// ---------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------

export interface ChampionAggregate {
  champion: string;
  name: string;
  gamesPicked: number;
  picksFirstRotation: number;
  picksSecondRotation: number;
  bansPhase1: number;
  bansPhase2: number;
  bans: number;
  /** first-rotation picks / picks, or null when the champion was never picked. */
  blindPickRate: number | null;
}

export interface ChampionCount { champion: string; name: string; count: number }

export interface TeamAggregate {
  team: string;
  series: number;
  games: number;
  /** Champions this team banned against its opponents, most frequent first. */
  banTargets: ChampionCount[];
  /** Champions this team picked in the first rotation, most frequent first. */
  firstRotationPicks: ChampionCount[];
}

export interface GridAggregates {
  meta: {
    source: string;
    generatedAt: string;
    seriesProcessed: number;
    gamesProcessed: number;
    seriesSkipped: number;
    license: string;
  };
  champions: ChampionAggregate[];
  teams: TeamAggregate[];
  crossCheck: CrossCheckResult;
}

interface ChampionCounter {
  gamesPicked: number;
  picksFirstRotation: number;
  picksSecondRotation: number;
  bansPhase1: number;
  bansPhase2: number;
}

interface TeamCounter {
  team: string;
  series: Set<string>;
  games: Set<string>;
  bans: Map<string, number>;
  firstPicks: Map<string, number>;
}

/** Accumulates per-champion and per-team counts across every streamed series. */
export class GridAggregator {
  private readonly champions = new Map<string, ChampionCounter>();
  private readonly teams = new Map<string, TeamCounter>();
  private readonly unresolved = new Set<string>();
  seriesProcessed = 0;
  gamesProcessed = 0;

  constructor(private readonly resolver: ChampionResolver) {}

  private champ(key: string): ChampionCounter {
    let c = this.champions.get(key);
    if (!c) {
      c = { gamesPicked: 0, picksFirstRotation: 0, picksSecondRotation: 0, bansPhase1: 0, bansPhase2: 0 };
      this.champions.set(key, c);
    }
    return c;
  }

  private team(name: string): TeamCounter {
    const key = normalizeTeamName(name);
    let t = this.teams.get(key);
    if (!t) {
      t = { team: name, series: new Set(), games: new Set(), bans: new Map(), firstPicks: new Map() };
      this.teams.set(key, t);
    }
    return t;
  }

  add(series: SeriesDraft): void {
    this.seriesProcessed++;
    for (const game of series.games) {
      this.gamesProcessed++;
      game.picks.forEach((p, i) => {
        const key = this.resolver.resolve(p.championName);
        const team = this.team(p.teamName);
        team.series.add(series.seriesId);
        team.games.add(game.gameId);
        if (!key) { this.unresolved.add(p.championName); return; }
        const c = this.champ(key);
        c.gamesPicked++;
        if (i < FIRST_ROTATION_PICKS) {
          c.picksFirstRotation++;
          team.firstPicks.set(key, (team.firstPicks.get(key) ?? 0) + 1);
        } else {
          c.picksSecondRotation++;
        }
      });
      game.bans.forEach((b, i) => {
        const key = this.resolver.resolve(b.championName);
        const team = this.team(b.teamName);
        team.series.add(series.seriesId);
        team.games.add(game.gameId);
        if (!key) { this.unresolved.add(b.championName); return; }
        const c = this.champ(key);
        if (i < BAN_PHASE_1) c.bansPhase1++; else c.bansPhase2++;
        team.bans.set(key, (team.bans.get(key) ?? 0) + 1);
      });
    }
  }

  unresolvedChampionNames(): string[] { return [...this.unresolved].sort(); }

  championAggregates(): ChampionAggregate[] {
    const out: ChampionAggregate[] = [];
    for (const [champion, c] of this.champions) {
      out.push({
        champion,
        name: champion,
        gamesPicked: c.gamesPicked,
        picksFirstRotation: c.picksFirstRotation,
        picksSecondRotation: c.picksSecondRotation,
        bansPhase1: c.bansPhase1,
        bansPhase2: c.bansPhase2,
        bans: c.bansPhase1 + c.bansPhase2,
        blindPickRate: c.gamesPicked > 0 ? c.picksFirstRotation / c.gamesPicked : null,
      });
    }
    return out.sort((a, b) => b.gamesPicked - a.gamesPicked || a.champion.localeCompare(b.champion));
  }

  /** Aggregates for the given teams only (Cloud9 Kia and the teams it faced). */
  teamAggregates(teamNames: string[], topN = 10): TeamAggregate[] {
    const out: TeamAggregate[] = [];
    for (const name of teamNames) {
      const t = this.teams.get(normalizeTeamName(name));
      if (!t) continue;
      out.push({
        team: t.team,
        series: t.series.size,
        games: t.games.size,
        banTargets: topCounts(t.bans, topN),
        firstRotationPicks: topCounts(t.firstPicks, topN),
      });
    }
    return out.sort((a, b) => b.games - a.games || a.team.localeCompare(b.team));
  }
}

export function topCounts(counts: Map<string, number>, topN: number): ChampionCount[] {
  return [...counts.entries()]
    .map(([champion, count]) => ({ champion, name: champion, count }))
    .sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion))
    .slice(0, topN);
}

// ---------------------------------------------------------------------------
// Cross-check against the committed Leaguepedia dataset
// ---------------------------------------------------------------------------

export interface ComparableGame {
  /** ISO timestamp of the game (or of its series). */
  date: string;
  gameNumber: number;
  teams: [string, string];
  /** One row per player, champion as a Data Dragon id. */
  picks: { player: string; champion: string }[];
}

export interface CrossCheckResult {
  gamesCompared: number;
  picksCompared: number;
  picksAgreed: number;
  mismatches: number;
  agreement: number | null;
  gridGames: number;
  datasetGames: number;
  unmatchedGridGames: number;
  method: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function sameMatchup(a: ComparableGame, b: ComparableGame): boolean {
  const [a0, a1] = a.teams;
  const [b0, b1] = b.teams;
  return (teamsMatch(a0, b0) && teamsMatch(a1, b1)) || (teamsMatch(a0, b1) && teamsMatch(a1, b0));
}

/**
 * Compare GRID games with Leaguepedia games that share a matchup, a game
 * number and a kickoff time within 24 hours, and report how often the
 * player-champion picks agree.
 */
export function crossCheck(gridGames: ComparableGame[], datasetGames: ComparableGame[]): CrossCheckResult {
  const byNumber = new Map<number, ComparableGame[]>();
  for (const g of datasetGames) {
    const list = byNumber.get(g.gameNumber);
    if (list) list.push(g); else byNumber.set(g.gameNumber, [g]);
  }
  let gamesCompared = 0;
  let picksCompared = 0;
  let picksAgreed = 0;
  let unmatched = 0;
  for (const g of gridGames) {
    const t = Date.parse(g.date);
    const candidates = byNumber.get(g.gameNumber) ?? [];
    let best: ComparableGame | null = null;
    let bestDelta = Number.POSITIVE_INFINITY;
    for (const c of candidates) {
      if (!sameMatchup(g, c)) continue;
      const delta = Math.abs(Date.parse(c.date) - t);
      if (delta < DAY_MS && delta < bestDelta) { best = c; bestDelta = delta; }
    }
    if (!best) { unmatched++; continue; }
    const theirs = new Map(best.picks.map((p) => [normalizePlayerName(p.player), p.champion]));
    let compared = 0;
    for (const p of g.picks) {
      const other = theirs.get(normalizePlayerName(p.player));
      if (other === undefined) continue;
      compared++;
      if (other === p.champion) picksAgreed++;
    }
    if (compared === 0) { unmatched++; continue; }
    gamesCompared++;
    picksCompared += compared;
  }
  return {
    gamesCompared,
    picksCompared,
    picksAgreed,
    mismatches: picksCompared - picksAgreed,
    agreement: picksCompared > 0 ? picksAgreed / picksCompared : null,
    gridGames: gridGames.length,
    datasetGames: datasetGames.length,
    unmatchedGridGames: unmatched,
    method: 'Matched on team names (normalized, with org aliases), game number and kickoff time within 24h; compared the champion of every player present in both sources.',
  };
}

// ---------------------------------------------------------------------------
// CSV reading (the GRID metadata files are small, plain CSV)
// ---------------------------------------------------------------------------

/** Minimal RFC-4180 CSV parser: handles quoted fields and embedded commas. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === ',') { row.push(field); field = ''; continue; }
    if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; continue; }
    if (ch === '\r') continue;
    field += ch;
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  const header = rows.shift();
  if (!header) return [];
  return rows
    .filter((r) => r.length === header.length)
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}
