import { describe, expect, it } from 'vitest';
import { solveAssignment } from './hungarian';
import { mulberry32 } from './rng';

/** Brute force with the same lexicographic objective: max #allowed matches, then max weight. */
function brute(w: number[][]): { assigned: number; total: number } {
  const n = w.length, m = w[0]!.length;
  let best = { assigned: -1, total: -Infinity };
  const usedCol = new Array<boolean>(m).fill(false);
  const usedRow = new Array<boolean>(n).fill(false);
  const k = Math.min(n, m);
  // enumerate injective maps from the smaller side
  const rowsSmaller = n <= m;
  const rec = (i: number, assigned: number, total: number): void => {
    if (i === k) {
      if (assigned > best.assigned || (assigned === best.assigned && total > best.total + 1e-12)) best = { assigned, total };
      return;
    }
    const other = rowsSmaller ? m : n;
    for (let j = 0; j < other; j++) {
      if (rowsSmaller ? usedCol[j] : usedRow[j]) continue;
      if (rowsSmaller) usedCol[j] = true; else usedRow[j] = true;
      const v = rowsSmaller ? w[i]![j]! : w[j]![i]!;
      if (Number.isFinite(v)) rec(i + 1, assigned + 1, total + v); else rec(i + 1, assigned, total);
      if (rowsSmaller) usedCol[j] = false; else usedRow[j] = false;
    }
  };
  rec(0, 0, 0);
  return best;
}

describe('solveAssignment', () => {
  it('matches brute force on 300 seeded random matrices up to 6x8 (rectangular, forbidden cells)', () => {
    const rand = mulberry32(12345);
    for (let t = 0; t < 300; t++) {
      const n = 1 + Math.floor(rand() * 6);
      const m = 1 + Math.floor(rand() * 8);
      const w = Array.from({ length: n }, () => Array.from({ length: m }, () => (rand() < 0.2 ? -Infinity : Math.round((rand() * 20 - 5) * 100) / 100)));
      const res = solveAssignment(w);
      const b = brute(w);
      expect(res.assigned).toBe(b.assigned);
      expect(res.total).toBeCloseTo(b.total, 9);
      // assignment is injective and never uses forbidden cells
      const cols = res.assignment.filter((c) => c >= 0);
      expect(new Set(cols).size).toBe(cols.length);
      res.assignment.forEach((c, i) => { if (c >= 0) expect(Number.isFinite(w[i]![c]!)).toBe(true); });
    }
  });

  it('handles n > m by leaving rows unassigned', () => {
    const res = solveAssignment([[1], [5], [3]]);
    expect(res.assignment).toEqual([-1, 0, -1]);
    expect(res.total).toBe(5);
  });

  it('leaves rows with only forbidden cells unassigned', () => {
    const res = solveAssignment([[-Infinity, -Infinity], [1, 2]]);
    expect(res.assignment).toEqual([-1, 1]);
  });

  it('solves 25x170 in under 50 ms', () => {
    const rand = mulberry32(99);
    const w = Array.from({ length: 25 }, () => Array.from({ length: 170 }, () => (rand() < 0.1 ? -Infinity : rand() * 3)));
    solveAssignment(w); // warm-up JIT
    const t0 = performance.now();
    const res = solveAssignment(w);
    const ms = performance.now() - t0;
    expect(res.assigned).toBe(25);
    expect(ms).toBeLessThan(50);
  });
});
