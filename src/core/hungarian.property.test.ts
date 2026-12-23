import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { solveAssignment } from './hungarian';

const RUNS = { numRuns: 200, seed: 42 } as const;

/** Brute force with the same lexicographic objective: max #allowed matches, then max weight. */
function brute(w: readonly (readonly number[])[]): { assigned: number; total: number } {
  const n = w.length, m = w[0]!.length;
  let best = { assigned: -1, total: -Infinity };
  const used = new Array<boolean>(Math.max(n, m)).fill(false);
  const k = Math.min(n, m);
  const rowsSmaller = n <= m;
  const rec = (i: number, assigned: number, total: number): void => {
    if (i === k) {
      if (assigned > best.assigned || (assigned === best.assigned && total > best.total + 1e-12)) best = { assigned, total };
      return;
    }
    const other = rowsSmaller ? m : n;
    for (let j = 0; j < other; j++) {
      if (used[j]) continue;
      used[j] = true;
      const v = rowsSmaller ? w[i]![j]! : w[j]![i]!;
      if (Number.isFinite(v)) rec(i + 1, assigned + 1, total + v); else rec(i + 1, assigned, total);
      used[j] = false;
    }
  };
  rec(0, 0, 0);
  return best;
}

function transposeOf(w: readonly (readonly number[])[]): number[][] {
  const n = w.length, m = w[0]!.length;
  return Array.from({ length: m }, (_, j) => Array.from({ length: n }, (_, i) => w[i]![j]!));
}

/** A cell is either a finite weight or the forbidden marker -Infinity. */
const cell = fc.oneof(
  { weight: 4, arbitrary: fc.double({ min: -5, max: 20, noNaN: true, noDefaultInfinity: true }) },
  { weight: 1, arbitrary: fc.constant(-Infinity) },
);

/** Matrices with `maxSide` rows/cols at most, always rectangular and non-empty. */
function matrix(maxSide: number): fc.Arbitrary<number[][]> {
  return fc.tuple(fc.integer({ min: 1, max: maxSide }), fc.integer({ min: 1, max: maxSide }))
    .chain(([n, m]) => fc.array(fc.array(cell, { minLength: m, maxLength: m }), { minLength: n, maxLength: n }));
}

describe('solveAssignment (property-based)', async () => {
  it('returns an injective assignment that never uses forbidden cells', async () => {
    await fc.assert(fc.property(matrix(8), (w) => {
      const res = solveAssignment(w);
      expect(res.assignment).toHaveLength(w.length);
      const cols = res.assignment.filter((c) => c >= 0);
      expect(new Set(cols).size).toBe(cols.length);
      for (const c of cols) expect(c).toBeLessThan(w[0]!.length);
      res.assignment.forEach((c, i) => { if (c >= 0) expect(Number.isFinite(w[i]![c]!)).toBe(true); });
    }), RUNS);
  });

  it('reports total and assigned consistent with the chosen cells', async () => {
    await fc.assert(fc.property(matrix(8), (w) => {
      const res = solveAssignment(w);
      const chosen = res.assignment.map((c, i) => (c >= 0 ? w[i]![c]! : null)).filter((v): v is number => v !== null);
      expect(res.assigned).toBe(chosen.length);
      expect(res.total).toBeCloseTo(chosen.reduce((a, b) => a + b, 0), 9);
    }), RUNS);
  });

  it('equals the brute-force lexicographic optimum for matrices up to 6x6', async () => {
    await fc.assert(fc.property(matrix(6), (w) => {
      const res = solveAssignment(w);
      const b = brute(w);
      expect(res.assigned).toBe(b.assigned);
      expect(res.total).toBeCloseTo(b.total, 9);
    }), RUNS);
  });

  it('is invariant under transpose (same assigned count and total)', async () => {
    await fc.assert(fc.property(matrix(8), (w) => {
      const a = solveAssignment(w);
      const b = solveAssignment(transposeOf(w));
      expect(b.assigned).toBe(a.assigned);
      expect(b.total).toBeCloseTo(a.total, 9);
      // the transposed solution is itself a valid injective, allowed assignment
      const rows = b.assignment.filter((c) => c >= 0);
      expect(new Set(rows).size).toBe(rows.length);
    }), RUNS);
  });
});
