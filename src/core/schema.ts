/**
 * Dataset schema. On disk (data/dataset.json) picks and bans are stored as
 * compact tuples to keep the file small; validateDataset() checks the raw file
 * and returns the inflated, typed Dataset used everywhere else.
 */
export const ROLES = ['TOP', 'JUNGLE', 'MID', 'BOT', 'SUPPORT'] as const;
export type Role = (typeof ROLES)[number];

export interface Team { id: number; name: string; region: string }
export interface Player { id: number; name: string; link?: string }
export interface Champion { id: number; name: string; key: string }
export interface Tournament { id: number; name: string; league: string; region: string; startDate: string }
export interface Series {
  id: number; tournament: number; date: string; bestOf: number;
  teamA: number; teamB: number; winner: number | null; scoreA: number; scoreB: number; matchId: string;
}
export interface Game {
  id: number; seriesId: number; gameNumber: number; date: string; patch: string;
  blueTeam: number; redTeam: number; winner: number;
}
export interface Pick { gameId: number; team: number; player: number; role: Role; championId: number }
export interface Ban { gameId: number; team: number; championId: number; order: number }
export type RuleLabel = 'hard' | 'soft' | 'none' | 'insufficient';
export interface RuleDetectionRow {
  tournament: number; tournamentName: string; league: string;
  seriesCount: number; multiGameSeries: number;
  withinRepeats: number; crossRepeats: number; deciderOnlyRepeats: number;
  finalGameReset: boolean; label: RuleLabel;
}
export interface DatasetMeta {
  source: 'Leaguepedia'; fetchedAt: string; dateRange: { from: string; to: string };
  attribution: string; synthetic: false; datasetHash: string; ddragonVersion?: string;
  note?: string;
}

/** [gameId, teamId, playerId, roleIndex, championId] */
export type PickTuple = [number, number, number, number, number];
/** [gameId, teamId, championId, order] */
export type BanTuple = [number, number, number, number];

export interface RawDataset {
  meta: DatasetMeta;
  teams: Team[]; players: Player[]; champions: Champion[]; tournaments: Tournament[];
  series: Series[]; games: Game[]; picks: PickTuple[]; bans: BanTuple[];
  ruleDetection: RuleDetectionRow[];
}

export interface Dataset extends Omit<RawDataset, 'picks' | 'bans'> {
  picks: Pick[]; bans: Ban[];
}

export interface ValidationError { path: string; message: string }
export type ValidationResult = { ok: true; dataset: Dataset } | { ok: false; errors: ValidationError[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

function checkRows(
  errors: ValidationError[], raw: Record<string, unknown>, key: string,
  spec: Record<string, 'int' | 'str' | 'intOrNull'>,
): void {
  const arr = raw[key];
  if (!Array.isArray(arr)) { errors.push({ path: key, message: 'must be an array' }); return; }
  for (let i = 0; i < arr.length && errors.length < 50; i++) {
    const row: unknown = arr[i];
    if (!isObj(row)) { errors.push({ path: `${key}[${i}]`, message: 'must be an object' }); continue; }
    for (const [f, t] of Object.entries(spec)) {
      const v = row[f];
      const ok = t === 'int' ? isInt(v) : t === 'str' ? isStr(v) : v === null || isInt(v);
      if (!ok) errors.push({ path: `${key}[${i}].${f}`, message: `expected ${t}` });
    }
  }
}

/** Validate an unknown parsed JSON value as a real (non-synthetic) dataset. */
export function validateDataset(input: unknown): ValidationResult {
  const errors: ValidationError[] = [];
  if (!isObj(input)) return { ok: false, errors: [{ path: '', message: 'dataset must be a JSON object' }] };
  const meta = input.meta;
  if (!isObj(meta)) errors.push({ path: 'meta', message: 'missing meta' });
  else {
    if (meta.synthetic !== false) errors.push({ path: 'meta.synthetic', message: 'meta.synthetic must be false; synthetic or unlabeled data is rejected' });
    if (meta.source !== 'Leaguepedia') errors.push({ path: 'meta.source', message: "meta.source must be 'Leaguepedia'" });
    if (!isStr(meta.fetchedAt)) errors.push({ path: 'meta.fetchedAt', message: 'expected string' });
    if (!isStr(meta.attribution)) errors.push({ path: 'meta.attribution', message: 'expected string' });
    if (!isStr(meta.datasetHash)) errors.push({ path: 'meta.datasetHash', message: 'expected string' });
    if (!isObj(meta.dateRange) || !isStr(meta.dateRange.from) || !isStr(meta.dateRange.to))
      errors.push({ path: 'meta.dateRange', message: 'expected {from,to}' });
  }
  if ('note' in input && typeof input.note === 'string' && /SYNTHETIC/i.test(input.note))
    errors.push({ path: 'note', message: 'file is labelled as a synthetic test fixture' });
  checkRows(errors, input, 'teams', { id: 'int', name: 'str', region: 'str' });
  checkRows(errors, input, 'players', { id: 'int', name: 'str' });
  checkRows(errors, input, 'champions', { id: 'int', name: 'str', key: 'str' });
  checkRows(errors, input, 'tournaments', { id: 'int', name: 'str', league: 'str', region: 'str', startDate: 'str' });
  checkRows(errors, input, 'series', { id: 'int', tournament: 'int', date: 'str', bestOf: 'int', teamA: 'int', teamB: 'int', winner: 'intOrNull', scoreA: 'int', scoreB: 'int' });
  checkRows(errors, input, 'games', { id: 'int', seriesId: 'int', gameNumber: 'int', date: 'str', patch: 'str', blueTeam: 'int', redTeam: 'int', winner: 'int' });
  if (!Array.isArray(input.ruleDetection)) errors.push({ path: 'ruleDetection', message: 'must be an array' });
  const picks = input.picks, bans = input.bans;
  if (!Array.isArray(picks)) errors.push({ path: 'picks', message: 'must be an array' });
  if (!Array.isArray(bans)) errors.push({ path: 'bans', message: 'must be an array' });
  if (errors.length) return { ok: false, errors };

  const raw = input as unknown as RawDataset;
  const champIds = new Set(raw.champions.map((c) => c.id));
  const gameIds = new Set(raw.games.map((g) => g.id));
  const seriesIds = new Set(raw.series.map((s) => s.id));
  for (const g of raw.games) {
    if (!seriesIds.has(g.seriesId)) { errors.push({ path: `games#${g.id}`, message: `unknown seriesId ${g.seriesId}` }); break; }
  }
  const outPicks: Pick[] = new Array(raw.picks.length);
  for (let i = 0; i < raw.picks.length; i++) {
    const p = raw.picks[i];
    if (!Array.isArray(p) || p.length !== 5 || !p.every(isInt)) { errors.push({ path: `picks[${i}]`, message: 'expected [gameId,team,player,roleIndex,championId]' }); break; }
    const role = ROLES[p[3]];
    if (!role) { errors.push({ path: `picks[${i}]`, message: `bad role index ${p[3]}` }); break; }
    if (!champIds.has(p[4])) { errors.push({ path: `picks[${i}]`, message: `unknown championId ${p[4]}` }); break; }
    if (!gameIds.has(p[0])) { errors.push({ path: `picks[${i}]`, message: `unknown gameId ${p[0]}` }); break; }
    outPicks[i] = { gameId: p[0], team: p[1], player: p[2], role, championId: p[4] };
  }
  const outBans: Ban[] = new Array(raw.bans.length);
  for (let i = 0; i < raw.bans.length; i++) {
    const b = raw.bans[i];
    if (!Array.isArray(b) || b.length !== 4 || !b.every(isInt)) { errors.push({ path: `bans[${i}]`, message: 'expected [gameId,team,championId,order]' }); break; }
    outBans[i] = { gameId: b[0], team: b[1], championId: b[2], order: b[3] };
  }
  if (raw.games.length === 0) errors.push({ path: 'games', message: 'dataset has no games' });
  if (errors.length) return { ok: false, errors };
  return { ok: true, dataset: { ...raw, picks: outPicks, bans: outBans } };
}

/** Convert an inflated dataset back to the compact on-disk form. */
export function deflateDataset(d: Dataset): RawDataset {
  return {
    ...d,
    picks: d.picks.map((p) => [p.gameId, p.team, p.player, ROLES.indexOf(p.role), p.championId]),
    bans: d.bans.map((b) => [b.gameId, b.team, b.championId, b.order]),
  };
}
