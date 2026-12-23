import { describe, expect, it } from 'vitest';
import { ROLES } from '../core/schema';
import { decodeState, encodeState, type SharedState } from './share';

const game = (n: number, base: number, winner: 0 | 1) => ({
  gameNumber: n,
  picks: ROLES.flatMap((role, i) => ([
    { side: 0 as const, role, championId: base + i },
    { side: 1 as const, role, championId: base + 100 + i },
  ])),
  bans: [{ side: 0 as const, championId: base + 900 }, { side: 1 as const, championId: base + 901 }],
  winner,
});

const sample: SharedState = {
  teamA: 7, teamB: 11, bestOf: 5,
  rule: { mode: 'hard', finalGameReset: true },
  seed: 42,
  games: [game(1, 1, 0), game(2, 20, 1)],
};

describe('encodeState / decodeState', () => {
  it('round-trips a full ledger state', () => {
    const s = encodeState(sample);
    expect(s).toMatch(/^[A-Za-z0-9\-_]+$/);
    expect(decodeState(s)).toEqual(sample);
  });

  it('round-trips an empty series with no teams', () => {
    const empty: SharedState = { teamA: null, teamB: null, bestOf: 3, rule: { mode: 'none', finalGameReset: false }, seed: 1, games: [] };
    expect(decodeState(encodeState(empty))).toEqual(empty);
  });

  it('returns null for empty or non-base64url input', () => {
    expect(decodeState('')).toBeNull();
    expect(decodeState('not base64!!')).toBeNull();
    expect(decodeState('%%%')).toBeNull();
  });

  it('returns null when the payload is not JSON', () => {
    expect(decodeState(btoa('definitely not json').replace(/=+$/, ''))).toBeNull();
  });

  it('returns null when the payload is not a state object', () => {
    expect(decodeState(btoa('[1,2,3]').replace(/=+$/, ''))).toBeNull();
    expect(decodeState(btoa('null').replace(/=+$/, ''))).toBeNull();
  });

  it('returns null for an unsupported bestOf or rule mode', () => {
    expect(decodeState(encodeState({ ...sample, bestOf: 7 as unknown as 5 }))).toBeNull();
    expect(decodeState(encodeState({ ...sample, rule: { mode: 'wild' as never, finalGameReset: false } }))).toBeNull();
  });

  it('returns null when a game is malformed', () => {
    const badWinner = { ...sample, games: [{ ...game(1, 1, 0), winner: 2 as unknown as 0 }] };
    expect(decodeState(encodeState(badWinner))).toBeNull();
    const badPick = { ...sample, games: [{ ...game(1, 1, 0), picks: [{ side: 0 as const, role: 'Coach' as never, championId: 5 }] }] };
    expect(decodeState(encodeState(badPick))).toBeNull();
    const badBan = { ...sample, games: [{ ...game(1, 1, 0), bans: [{ side: 3 as unknown as 0, championId: 5 }] }] };
    expect(decodeState(encodeState(badBan))).toBeNull();
  });
});
