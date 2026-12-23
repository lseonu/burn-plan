import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { availableFor, burnedFor, type HistoryGame, type RuleMode } from './rules';

const RUNS = { numRuns: 200, seed: 42 } as const;

const championId = fc.integer({ min: 1, max: 12 });
const pick = fc.record({ team: fc.integer({ min: 0, max: 1 }), championId });

/** A series: bestOf in 2..5 with a subset of distinct game numbers, each carrying picks. */
const series = fc.integer({ min: 2, max: 5 }).chain((bestOf) =>
  fc.record({
    bestOf: fc.constant(bestOf),
    history: fc.uniqueArray(fc.integer({ min: 1, max: bestOf }), { minLength: 1, maxLength: bestOf })
      .chain((nums) => fc.tuple(...nums.map((gameNumber) => fc.record({
        gameNumber: fc.constant(gameNumber),
        picks: fc.array(pick, { minLength: 1, maxLength: 10 }),
      }))))
      .map((games) => games as HistoryGame[]),
    gameNumber: fc.integer({ min: 1, max: bestOf }),
    team: fc.integer({ min: 0, max: 1 }),
  }),
);

const poolArb = fc.uniqueArray(championId, { maxLength: 12 });

function priorPicks(history: readonly HistoryGame[], gameNumber: number): { team: number; championId: number }[] {
  return history.filter((g) => g.gameNumber < gameNumber).flatMap((g) => g.picks);
}

describe('burnedFor / availableFor (property-based)', async () => {
  it("mode 'none' never burns anything", async () => {
    await fc.assert(fc.property(series, fc.boolean(), poolArb, ({ bestOf, history, gameNumber, team }, finalGameReset, pool) => {
      const burned = burnedFor(team, gameNumber, history, { mode: 'none', finalGameReset }, bestOf);
      expect(burned.size).toBe(0);
      expect(availableFor(team, gameNumber, history, { mode: 'none', finalGameReset }, bestOf, pool)).toEqual(pool);
    }), RUNS);
  });

  it('hard burns are a superset of soft burns', async () => {
    await fc.assert(fc.property(series, fc.boolean(), ({ bestOf, history, gameNumber, team }, finalGameReset) => {
      const hard = burnedFor(team, gameNumber, history, { mode: 'hard', finalGameReset }, bestOf);
      const soft = burnedFor(team, gameNumber, history, { mode: 'soft', finalGameReset }, bestOf);
      for (const c of soft) expect(hard.has(c)).toBe(true);
    }), RUNS);
  });

  it('soft burns exactly the team own earlier picks, excluding opponent-only picks', async () => {
    await fc.assert(fc.property(series, ({ bestOf, history, gameNumber, team }) => {
      const rule = { mode: 'soft' as RuleMode, finalGameReset: false };
      const soft = burnedFor(team, gameNumber, history, rule, bestOf);
      const prior = priorPicks(history, gameNumber);
      const own = new Set(prior.filter((p) => p.team === team).map((p) => p.championId));
      for (const c of own) expect(soft.has(c)).toBe(true);
      for (const p of prior) {
        if (!own.has(p.championId)) expect(soft.has(p.championId)).toBe(false); // opponent-only
      }
      expect(soft.size).toBe(own.size);
    }), RUNS);
  });

  it('hard burns every champion picked earlier by either team', async () => {
    await fc.assert(fc.property(series, ({ bestOf, history, gameNumber, team }) => {
      const hard = burnedFor(team, gameNumber, history, { mode: 'hard', finalGameReset: false }, bestOf);
      const prior = new Set(priorPicks(history, gameNumber).map((p) => p.championId));
      expect([...hard].sort((a, b) => a - b)).toEqual([...prior].sort((a, b) => a - b));
    }), RUNS);
  });

  it('finalGameReset empties burns only in game === bestOf', async () => {
    await fc.assert(fc.property(series, fc.constantFrom<RuleMode>('hard', 'soft'), ({ bestOf, history, gameNumber, team }, mode) => {
      const reset = burnedFor(team, gameNumber, history, { mode, finalGameReset: true }, bestOf);
      const plain = burnedFor(team, gameNumber, history, { mode, finalGameReset: false }, bestOf);
      if (gameNumber === bestOf) expect(reset.size).toBe(0);
      else expect([...reset].sort((a, b) => a - b)).toEqual([...plain].sort((a, b) => a - b));
    }), RUNS);
  });

  it('burns are monotone in the game number (without final-game reset)', async () => {
    await fc.assert(fc.property(series, fc.constantFrom<RuleMode>('hard', 'soft'), ({ bestOf, history, team }, mode) => {
      const rule = { mode, finalGameReset: false };
      for (let g = 1; g < bestOf; g++) {
        const earlier = burnedFor(team, g, history, rule, bestOf);
        const later = burnedFor(team, g + 1, history, rule, bestOf);
        for (const c of earlier) expect(later.has(c)).toBe(true);
        expect(later.size).toBeGreaterThanOrEqual(earlier.size);
      }
    }), RUNS);
  });

  it('availableFor is the pool minus the burned set, order preserved', async () => {
    await fc.assert(fc.property(series, fc.constantFrom<RuleMode>('hard', 'soft', 'none'), fc.boolean(), poolArb,
      ({ bestOf, history, gameNumber, team }, mode, finalGameReset, pool) => {
        const rule = { mode, finalGameReset };
        const burned = burnedFor(team, gameNumber, history, rule, bestOf);
        expect(availableFor(team, gameNumber, history, rule, bestOf, pool)).toEqual(pool.filter((c) => !burned.has(c)));
      }), RUNS);
  });
});
