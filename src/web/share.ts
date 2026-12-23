/** Shareable Live Ledger links: compact base64url JSON of the series setup + recorded games. */
import { ROLES, type Role } from '../core/schema';
import type { RuleMode, RuleVariant } from '../core/rules';
import type { LedgerBan, LedgerGame, LedgerPick } from '../core/ledger';

export interface SharedState {
  teamA: number | null;
  teamB: number | null;
  bestOf: 3 | 5;
  rule: RuleVariant;
  seed: number;
  games: LedgerGame[];
}

const MODES: RuleMode[] = ['hard', 'soft', 'none'];

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string | null {
  if (!/^[A-Za-z0-9\-_]+$/.test(s)) return null;
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
  try {
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch { return null; }
}

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Number.isInteger(x);
const isSide = (x: unknown): x is 0 | 1 => x === 0 || x === 1;
const isTeam = (x: unknown): x is number | null => x === null || isInt(x);

function parsePicks(v: unknown): LedgerPick[] | null {
  if (!Array.isArray(v)) return null;
  const out: LedgerPick[] = [];
  for (const p of v as Record<string, unknown>[]) {
    if (!p || typeof p !== 'object') return null;
    if (!isSide(p.side) || !isInt(p.championId) || !ROLES.includes(p.role as Role)) return null;
    out.push({ side: p.side, role: p.role as Role, championId: p.championId });
  }
  return out;
}

function parseBans(v: unknown): LedgerBan[] | null {
  if (!Array.isArray(v)) return null;
  const out: LedgerBan[] = [];
  for (const b of v as Record<string, unknown>[]) {
    if (!b || typeof b !== 'object') return null;
    if (!isSide(b.side) || !isInt(b.championId)) return null;
    out.push({ side: b.side, championId: b.championId });
  }
  return out;
}

function parseGames(v: unknown): LedgerGame[] | null {
  if (!Array.isArray(v)) return null;
  const out: LedgerGame[] = [];
  for (const g of v as Record<string, unknown>[]) {
    if (!g || typeof g !== 'object') return null;
    if (!isInt(g.gameNumber) || g.gameNumber < 1 || !isSide(g.winner)) return null;
    const picks = parsePicks(g.picks);
    const bans = parseBans(g.bans);
    if (!picks || !bans) return null;
    out.push({ gameNumber: g.gameNumber, picks, bans, winner: g.winner });
  }
  return out;
}

/** Serialize a shareable state to a compact base64url JSON payload. */
export function encodeState(state: SharedState): string {
  const payload = {
    a: state.teamA, b: state.teamB, bo: state.bestOf,
    m: state.rule.mode, f: state.rule.finalGameReset ? 1 : 0, sd: state.seed,
    g: state.games.map((g) => ({
      n: g.gameNumber, w: g.winner,
      p: g.picks.map((p) => [p.side, ROLES.indexOf(p.role), p.championId]),
      x: g.bans.map((b) => [b.side, b.championId]),
    })),
  };
  return toBase64Url(JSON.stringify(payload));
}

/** Parse a payload produced by `encodeState`. Returns null for anything invalid. */
export function decodeState(s: string): SharedState | null {
  if (typeof s !== 'string' || !s) return null;
  const json = fromBase64Url(s);
  if (json === null) return null;
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (!isTeam(o.a) || !isTeam(o.b)) return null;
  if (o.bo !== 3 && o.bo !== 5) return null;
  if (typeof o.m !== 'string' || !MODES.includes(o.m as RuleMode)) return null;
  if (o.f !== 0 && o.f !== 1) return null;
  if (!isInt(o.sd)) return null;
  if (!Array.isArray(o.g)) return null;
  const games = parseGames((o.g as unknown[]).map((g) => {
    const e = g as Record<string, unknown>;
    if (!e || typeof e !== 'object') return null;
    const picks = Array.isArray(e.p) ? (e.p as unknown[]).map((t) => {
      const a = t as unknown[];
      return Array.isArray(a) && a.length === 3 ? { side: a[0], role: ROLES[a[1] as number], championId: a[2] } : null;
    }) : null;
    const bans = Array.isArray(e.x) ? (e.x as unknown[]).map((t) => {
      const a = t as unknown[];
      return Array.isArray(a) && a.length === 2 ? { side: a[0], championId: a[1] } : null;
    }) : null;
    return { gameNumber: e.n, winner: e.w, picks, bans };
  }));
  if (!games) return null;
  return {
    teamA: o.a, teamB: o.b, bestOf: o.bo,
    rule: { mode: o.m as RuleMode, finalGameReset: o.f === 1 },
    seed: o.sd, games,
  };
}
