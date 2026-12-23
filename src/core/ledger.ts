/** Immutable Live Ledger series state machine. Sides: 0 = team A (us), 1 = team B. */
import { ROLES, type Role } from './schema';
import { burnedFor, type HistoryGame, type RuleVariant } from './rules';

export interface LedgerPick { side: 0 | 1; role: Role; championId: number }
export interface LedgerBan { side: 0 | 1; championId: number }
export interface LedgerGame { gameNumber: number; picks: LedgerPick[]; bans: LedgerBan[]; winner: 0 | 1 }
export interface LedgerState { bestOf: number; rule: RuleVariant; games: LedgerGame[]; score: [number, number] }

export type LedgerErrorCode = 'CHAMPION_BURNED' | 'DUPLICATE_IN_GAME' | 'SERIES_DECIDED' | 'MISSING_ROLE' | 'INVALID_WINNER' | 'PICKED_AND_BANNED';
export interface LedgerError { code: LedgerErrorCode; message: string; side?: 0 | 1; role?: Role; championId?: number }
export type RecordResult = { ok: true; state: LedgerState } | { ok: false; errors: LedgerError[] };

export function createSeries(bestOf: number, rule: RuleVariant): LedgerState {
  return { bestOf, rule, games: [], score: [0, 0] };
}

export const winsNeeded = (s: LedgerState): number => Math.ceil(s.bestOf / 2);
export const isDecided = (s: LedgerState): boolean => s.score[0] >= winsNeeded(s) || s.score[1] >= winsNeeded(s);
export const nextGameNumber = (s: LedgerState): number => s.games.length + 1;
export const seriesWinner = (s: LedgerState): 0 | 1 | null => (s.score[0] >= winsNeeded(s) ? 0 : s.score[1] >= winsNeeded(s) ? 1 : null);

export function toHistory(s: LedgerState): HistoryGame[] {
  return s.games.map((g) => ({ gameNumber: g.gameNumber, picks: g.picks.map((p) => ({ team: p.side, championId: p.championId })) }));
}

/** Champions burned for `side` in the next game. */
export function burnedForSide(s: LedgerState, side: 0 | 1, gameNumber = nextGameNumber(s)): Set<number> {
  return burnedFor(side, gameNumber, toHistory(s), s.rule, s.bestOf);
}

export function validateGame(s: LedgerState, input: { picks: LedgerPick[]; bans: LedgerBan[]; winner: number }): LedgerError[] {
  const errors: LedgerError[] = [];
  if (isDecided(s)) { errors.push({ code: 'SERIES_DECIDED', message: `Series already decided (${s.score[0]}–${s.score[1]})` }); return errors; }
  if (input.winner !== 0 && input.winner !== 1) errors.push({ code: 'INVALID_WINNER', message: 'Select the winner of the game' });
  const g = nextGameNumber(s);
  for (const side of [0, 1] as const) {
    for (const role of ROLES) {
      const n = input.picks.filter((p) => p.side === side && p.role === role).length;
      if (n === 0) errors.push({ code: 'MISSING_ROLE', side, role, message: `${role}: pick missing` });
    }
    const burned = burnedForSide(s, side, g);
    for (const p of input.picks.filter((x) => x.side === side)) {
      if (burned.has(p.championId)) errors.push({ code: 'CHAMPION_BURNED', side, role: p.role, championId: p.championId, message: `${p.role}: champion already burned in this series` });
    }
  }
  const seen = new Map<number, LedgerPick>();
  for (const p of input.picks) {
    if (seen.has(p.championId)) errors.push({ code: 'DUPLICATE_IN_GAME', side: p.side, role: p.role, championId: p.championId, message: `${p.role}: champion picked twice in this game` });
    seen.set(p.championId, p);
  }
  const bannedSet = new Set(input.bans.map((b) => b.championId));
  for (const p of input.picks) {
    if (bannedSet.has(p.championId)) errors.push({ code: 'PICKED_AND_BANNED', side: p.side, role: p.role, championId: p.championId, message: `${p.role}: champion is banned in this game` });
  }
  return errors;
}

export function recordGame(s: LedgerState, input: { picks: LedgerPick[]; bans: LedgerBan[]; winner: 0 | 1 }): RecordResult {
  const errors = validateGame(s, input);
  if (errors.length) return { ok: false, errors };
  const game: LedgerGame = { gameNumber: nextGameNumber(s), picks: input.picks.map((p) => ({ ...p })), bans: input.bans.map((b) => ({ ...b })), winner: input.winner };
  const score: [number, number] = [s.score[0], s.score[1]];
  score[input.winner]++;
  return { ok: true, state: { ...s, games: [...s.games, game], score } };
}

/** Remove the last recorded game. */
export function undo(s: LedgerState): LedgerState {
  if (!s.games.length) return s;
  const games = s.games.slice(0, -1);
  const score: [number, number] = [0, 0];
  for (const g of games) score[g.winner]++;
  return { ...s, games, score };
}

/**
 * Low-option warnings for the next game: for each role, count champions the
 * player could still pick with score ≥ threshold.
 */
export function lowOptionWarnings(
  s: LedgerState, side: 0 | 1, roleOptions: Partial<Record<Role, { championId: number; score: number }[]>>, threshold: number, minOptions = 1,
): { role: Role; count: number; message: string }[] {
  if (isDecided(s)) return [];
  const burned = burnedForSide(s, side);
  const out: { role: Role; count: number; message: string }[] = [];
  for (const role of ROLES) {
    const opts = roleOptions[role];
    if (!opts) continue;
    const count = opts.filter((o) => o.score >= threshold && !burned.has(o.championId)).length;
    if (count <= minOptions) out.push({ role, count, message: `${role}: ${count} option${count === 1 ? '' : 's'} left above threshold` });
  }
  return out;
}
