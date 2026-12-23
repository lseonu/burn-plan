import { describe, expect, it } from 'vitest';
import { loadSyntheticFixture } from '../tests/helpers';
import { runBacktest } from './backtest-lib';
import { ROLES } from '../src/core/schema';

describe('backtest (synthetic fixture)', () => {
  const d = loadSyntheticFixture();
  const r = runBacktest(d, '2025-07-01');
  it('evaluates held-out series after the cutoff only', () => {
    expect(r.nSeries).toBeGreaterThan(0);
    expect(r.testRange.from >= '2025-07-01').toBe(true);
    expect(r.trainRange.to < '2025-07-01').toBe(true);
    expect(r.nPicks).toBe(r.nGames * 10);
  });
  it('reports top-1 <= top-3 <= top-5 in [0,1] for model and baseline per role', () => {
    for (const role of ROLES) for (const k of ['model', 'baseline'] as const) {
      const v = r.perRole[role][k];
      expect(v.top1).toBeGreaterThanOrEqual(0);
      expect(v.top1).toBeLessThanOrEqual(v.top3);
      expect(v.top3).toBeLessThanOrEqual(v.top5);
      expect(v.top5).toBeLessThanOrEqual(1);
    }
    expect(r.datasetHash).toBe(d.meta.datasetHash);
  });
  it('the model beats chance on the synthetic preferences', () => {
    expect(r.overall.model.top5).toBeGreaterThan(5 / 48);
  });
});
