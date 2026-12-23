import { describe, expect, it } from 'vitest';
import { loadSyntheticFixture } from '../../tests/helpers';
import { buildContext, runPlan, type PlanParams } from './pipeline';
import { createSeries, recordGame } from './ledger';
import { ROLES } from './schema';

const d = loadSyntheticFixture();
const ctx = buildContext(d, '2025-08-01');
const params = (over: Partial<PlanParams> = {}): PlanParams => ({
  teamA: 1, teamB: 2, bestOf: 5, rule: { mode: 'hard', finalGameReset: false }, seed: 7, sims: 400,
  weights: { wWR: 2, wComfort: 1, wMeta: 1 }, denialWeight: 3, ...over,
});

describe('buildPlan', () => {
  it('produces a games x roles grid with labels, numeric reasons and 3 backups', () => {
    const r = runPlan(d, ctx, params());
    expect(r.plan.cells).toHaveLength(5);
    for (const row of r.plan.cells) {
      expect(row).toHaveLength(5);
      for (const cell of row) {
        expect(cell.champ).toBeTypeOf('number');
        expect(['spend', 'save', 'deny']).toContain(cell.label);
        expect(cell.reason).toMatch(/\d\.\d\d/);
        expect(cell.backups).toHaveLength(3);
      }
    }
    expect(r.plan.cells[0]!.every((c) => c.label !== 'save')).toBe(true);
  });

  it('never assigns a champion twice and backups exclude assigned champions', () => {
    const r = runPlan(d, ctx, params());
    const assigned = r.plan.cells.flat().map((c) => c.champ!);
    expect(new Set(assigned).size).toBe(assigned.length);
    for (const c of r.plan.cells.flat()) for (const b of c.backups) expect(assigned).not.toContain(b.champ);
  });

  it('soft mode produces no deny labels and zero denial', () => {
    const r = runPlan(d, ctx, params({ rule: { mode: 'soft', finalGameReset: false } }));
    for (const c of r.plan.cells.flat()) { expect(c.label).not.toBe('deny'); expect(c.denial).toBe(0); }
  });

  it('a high denial weight in hard mode yields deny labels', () => {
    const r = runPlan(d, ctx, params({ denialWeight: 50 }));
    expect(r.plan.cells.flat().some((c) => c.label === 'deny')).toBe(true);
  });

  it('burned champions never appear in the plan or backups and the plan starts at the next game', () => {
    let s = createSeries(5, { mode: 'hard', finalGameReset: false });
    const e = ctx.engine;
    const roster = (team: number) => e.roster(team)!.players;
    const picks = ([0, 1] as const).flatMap((side) => ROLES.map((role) => {
      const pid = roster(side === 0 ? 1 : 2)[role]!;
      const champs = e.playerChampions(pid).filter((c) => Math.floor((c - 1) / 12) === ROLES.indexOf(role));
      return { side, role, championId: champs[side]! };
    }));
    const res = recordGame(s, { picks, bans: [], winner: 0 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    s = res.state;
    const r = runPlan(d, ctx, params({ ledger: s }));
    expect(r.plan.games[0]).toBe(2);
    expect(r.plan.cells).toHaveLength(4);
    const burned = new Set(picks.map((p) => e.champIndex.get(p.championId)!));
    for (const c of r.plan.cells.flat()) {
      expect(burned.has(c.champ!)).toBe(false);
      for (const b of c.backups) expect(burned.has(b.champ)).toBe(false);
    }
  });

  it('final-game reset: the decider may reuse champions used earlier', () => {
    const r = runPlan(d, ctx, params({ rule: { mode: 'hard', finalGameReset: true }, denialWeight: 0 }));
    const g5 = r.plan.cells[4]!.map((c) => c.champ);
    const earlier = r.plan.cells.slice(0, 4).flat().map((c) => c.champ);
    expect(g5.some((c) => earlier.includes(c))).toBe(true);
  });
});
