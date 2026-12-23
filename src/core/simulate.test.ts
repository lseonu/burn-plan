import { describe, expect, it } from 'vitest';
import { loadSyntheticFixture } from '../../tests/helpers';
import { buildContext, runPlan } from './pipeline';
import { simulateSeries, type SimInput, type SimTeam } from './simulate';
import { banWeightsFor } from './logit';
import { burnedFor } from './rules';
import { ROLES } from './schema';

const d = loadSyntheticFixture();
const ctx = buildContext(d, '2025-08-01');
const champs = ctx.engine.champions;

function teams(): [SimTeam, SimTeam] {
  return [1, 2].map((teamId) => ({
    teamId,
    banWeights: banWeightsFor(ctx.bans, teamId),
    roles: ROLES.map((_, ri) => {
      const utilities = new Float64Array(champs.length), scores = new Float64Array(champs.length);
      const viable = new Uint8Array(champs.length);
      champs.forEach((c, i) => { const band = Math.floor((c - 1) / 12); utilities[i] = band === ri ? (c % 5) * 0.3 : -3; scores[i] = band === ri ? 1 + (c % 7) * 0.2 : 0.5; viable[i] = band === ri ? 1 : 0; });
      return { player: teamId * 10 + ri, utilities, scores, viable };
    }),
  })) as [SimTeam, SimTeam];
}
const base = (over: Partial<SimInput> = {}): SimInput => ({ champions: champs, teams: teams(), pWinA: 0.55, bestOf: 5, rule: { mode: 'hard', finalGameReset: false }, nSims: 400, seed: 42, ...over });

describe('simulateSeries', () => {
  it('is deterministic for a fixed seed and differs for another seed', () => {
    const a = simulateSeries(base());
    const b = simulateSeries(base());
    expect(b).toEqual(a);
    const c = simulateSeries(base({ seed: 43 }));
    expect(c).not.toEqual(a);
  });

  it('hard rules: no champion appears twice in any simulated series across both teams', () => {
    const r = simulateSeries(base({ traceLimit: 400 }));
    expect(r.traces).toHaveLength(400);
    for (const t of r.traces) {
      const all = t.games.flatMap((g) => g.picks.map((p) => p.champ));
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it('soft rules: cross-team reuse occurs but never within a team', () => {
    const r = simulateSeries(base({ rule: { mode: 'soft', finalGameReset: false }, traceLimit: 400 }));
    let cross = 0;
    for (const t of r.traces) {
      for (const side of [0, 1]) {
        const own = t.games.flatMap((g) => g.picks.filter((p) => p.side === side).map((p) => p.champ));
        expect(new Set(own).size).toBe(own.length);
      }
      const all = t.games.flatMap((g) => g.picks.map((p) => p.champ));
      cross += all.length - new Set(all).size;
    }
    expect(cross).toBeGreaterThan(0);
  });

  it('simulated burns agree with rules.burnedFor', () => {
    const r = simulateSeries(base({ traceLimit: 50 }));
    for (const t of r.traces) {
      const hist = t.games.map((g) => ({ gameNumber: g.gameNumber, picks: g.picks.map((p) => ({ team: p.side, championId: p.champ })) }));
      for (const g of t.games) for (const p of g.picks) expect(burnedFor(p.side, g.gameNumber, hist, { mode: 'hard', finalGameReset: false }, 5).has(p.champ)).toBe(false);
    }
  });

  it('game-played probabilities are consistent', () => {
    const bo5 = simulateSeries(base());
    expect(bo5.pGamePlayed[1]).toBe(1);
    expect(bo5.pGamePlayed[3]).toBe(1);
    expect(bo5.pGamePlayed[4]!).toBeGreaterThanOrEqual(bo5.pGamePlayed[5]!);
    const bo3 = simulateSeries(base({ bestOf: 3 }));
    expect(bo3.pGamePlayed[1]).toBe(1);
    expect(bo3.pGamePlayed[3]!).toBeGreaterThan(0);
    expect(bo3.pGamePlayed[3]!).toBeLessThan(1);
  });

  it('starts from an initial state (score + burned history)', () => {
    const hist = [{ gameNumber: 1, picks: [{ side: 0 as const, champ: 0 }, { side: 1 as const, champ: 13 }], winner: 0 as const }];
    const r = simulateSeries(base({ initial: { score: [1, 0], history: hist }, traceLimit: 100 }));
    expect(r.startGame).toBe(2);
    expect(r.pAvailable[0][0]![2]).toBe(0);
    expect(r.pAvailable[1][13]![3]).toBe(0);
    for (const t of r.traces) expect(t.games.flatMap((g) => g.picks.map((p) => p.champ))).not.toContain(0);
  });

  it('pool health is non-increasing over games under hard rules', () => {
    const r = simulateSeries(base({ nSims: 300 }));
    for (const side of [0, 1] as const) for (let ri = 0; ri < 5; ri++) {
      const h = r.poolHealth[side][ri]!;
      expect(h[1]!).toBeGreaterThanOrEqual(h[5]! - 1e-9);
    }
  });

  it('runPlan end-to-end on the fixture produces a 5x5 plan', () => {
    const res = runPlan(d, ctx, { teamA: 1, teamB: 2, bestOf: 5, rule: { mode: 'hard', finalGameReset: false }, seed: 1, sims: 300, weights: { wWR: 2, wComfort: 1, wMeta: 1 }, denialWeight: 0.5 });
    expect(res.plan.cells).toHaveLength(5);
    expect(res.erosion).toHaveLength(10);
  });
});
