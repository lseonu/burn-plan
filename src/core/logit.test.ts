import { describe, expect, it } from 'vitest';
import { loadSyntheticFixture } from '../../tests/helpers';
import { FeatureEngine, computeFeatures } from './features';
import { buildBanModel, buildObservations, fitLogit, predict, sampleBans, uniformLogLik } from './logit';
import { ROLES } from './schema';
import { mulberry32 } from './rng';

const d = loadSyntheticFixture();
const cutoff = '2025-08-01';

describe('conditional logit', () => {
  const obs = buildObservations(d, new FeatureEngine(d), { cutoff, ruleForTournament: () => ({ mode: 'hard', finalGameReset: false }) });
  const uniform = uniformLogLik(obs);
  const model = fitLogit(obs, { cutoff });

  it('training log-likelihood after fit beats the uniform model', () => {
    expect(obs.length).toBeGreaterThan(500);
    const ll = ROLES.reduce((a, r) => a + model.trainLL[r], 0);
    expect(ll).toBeGreaterThan(uniform);
    for (const r of ROLES) expect(model.trainLL[r]).toBeGreaterThan(model.uniformLL[r]);
  });

  it('probabilities over available champions sum to 1 and burned get exactly 0', () => {
    const e = computeFeatures(d, cutoff);
    const burned = new Set(d.champions.slice(0, 20).map((c) => c.id));
    const avail = new Set(d.champions.map((c) => c.id).filter((c) => !burned.has(c)));
    for (const p of d.players.slice(0, 10)) {
      const role = ROLES[(p.id - 1) % 5]!;
      const probs = predict(model, e, p.id, role, avail);
      let s = 0;
      e.champions.forEach((c, i) => { if (burned.has(c)) expect(probs[i]).toBe(0); else s += probs[i]!; });
      expect(Math.abs(s - 1)).toBeLessThan(1e-9);
    }
  });

  it('ban sampling is without replacement and respects availability', () => {
    const e = computeFeatures(d, cutoff);
    const bm = buildBanModel(d, e, cutoff);
    const allowed = e.champions.map((_, i) => i % 2 === 0);
    const bans = sampleBans(bm.defaultWeights, allowed, 5, mulberry32(3));
    expect(new Set(bans).size).toBe(bans.length);
    for (const b of bans) expect(allowed[b]).toBe(true);
  });
});
