import { describe, expect, it } from 'vitest';
import { createSeries, isDecided, lowOptionWarnings, recordGame, undo, burnedForSide, type LedgerPick } from './ledger';
import { ROLES } from './schema';

const picksFor = (base: number): LedgerPick[] => ([0, 1] as const).flatMap((side) => ROLES.map((role, ri) => ({ side, role, championId: base + side * 5 + ri })));
const hard = { mode: 'hard' as const, finalGameReset: false };

describe('ledger', () => {
  it('records a game, burns champions and updates the score', () => {
    const s0 = createSeries(5, hard);
    const r = recordGame(s0, { picks: picksFor(1), bans: [], winner: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.score).toEqual([1, 0]);
    expect(burnedForSide(r.state, 1).has(1)).toBe(true);
    expect(s0.score).toEqual([0, 0]); // immutable
  });

  it('rejects a burned champion with a typed error', () => {
    const r1 = recordGame(createSeries(5, hard), { picks: picksFor(1), bans: [], winner: 0 });
    if (!r1.ok) throw new Error('setup');
    const picks = picksFor(100);
    picks[7] = { ...picks[7]!, championId: 3 }; // side 1 re-picks a champion side 0 used in G1
    const r2 = recordGame(r1.state, { picks, bans: [], winner: 1 });
    expect(r2.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.errors[0]!.code).toBe('CHAMPION_BURNED');
      expect(r2.errors[0]!.role).toBe(picks[7]!.role);
    }
  });

  it('soft mode allows cross-team reuse but not own reuse', () => {
    const soft = { mode: 'soft' as const, finalGameReset: false };
    const r1 = recordGame(createSeries(3, soft), { picks: picksFor(1), bans: [], winner: 0 });
    if (!r1.ok) throw new Error('setup');
    const cross = picksFor(100); cross[5] = { ...cross[5]!, championId: 1 };
    expect(recordGame(r1.state, { picks: cross, bans: [], winner: 0 }).ok).toBe(true);
    const own = picksFor(100); own[0] = { ...own[0]!, championId: 1 };
    expect(recordGame(r1.state, { picks: own, bans: [], winner: 0 }).ok).toBe(false);
  });

  it('rejects duplicates in one game, missing roles, and picks that are banned', () => {
    const dup = picksFor(1); dup[6] = { ...dup[6]!, championId: 1 };
    const r = recordGame(createSeries(3, hard), { picks: dup, bans: [], winner: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.code)).toContain('DUPLICATE_IN_GAME');
    const missing = picksFor(1).slice(0, 9);
    const r2 = recordGame(createSeries(3, hard), { picks: missing, bans: [], winner: 0 });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.errors.find((e) => e.code === 'MISSING_ROLE')?.role).toBe('SUPPORT');
    const r3 = recordGame(createSeries(3, hard), { picks: picksFor(1), bans: [{ side: 0, championId: 1 }], winner: 0 });
    expect(r3.ok).toBe(false);
  });

  it('rejects games after the series is decided', () => {
    let s = createSeries(3, hard);
    for (const base of [1, 20]) { const r = recordGame(s, { picks: picksFor(base), bans: [], winner: 0 }); if (!r.ok) throw new Error('setup'); s = r.state; }
    expect(isDecided(s)).toBe(true);
    const r = recordGame(s, { picks: picksFor(40), bans: [], winner: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.code).toBe('SERIES_DECIDED');
  });

  it('undo restores the previous state', () => {
    const s0 = createSeries(5, hard);
    const r1 = recordGame(s0, { picks: picksFor(1), bans: [], winner: 1 });
    if (!r1.ok) throw new Error('setup');
    expect(undo(r1.state)).toEqual(s0);
    expect(undo(s0)).toBe(s0);
  });

  it('low-option warnings', () => {
    const s = createSeries(5, hard);
    const w = lowOptionWarnings(s, 0, { JUNGLE: [{ championId: 1, score: 3 }, { championId: 2, score: 0.5 }], MID: [1, 2, 3, 4].map((c) => ({ championId: 10 + c, score: 3 })) }, 2);
    expect(w.map((x) => x.message)).toEqual(['JUNGLE: 1 option left above threshold']);
  });
});
