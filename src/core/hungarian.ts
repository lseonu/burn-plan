/**
 * Rectangular maximum-weight assignment (Kuhn–Munkres with potentials, O(n²m)).
 * Forbidden cells are -Infinity and are never part of the returned assignment.
 * Rows that can only be matched to forbidden cells are left unassigned (-1).
 * Objective (lexicographic): maximize the number of rows matched to allowed
 * cells, then maximize total weight.
 */
export interface AssignmentResult { assignment: number[]; total: number; assigned: number }

export function solveAssignment(weights: readonly (readonly number[])[]): AssignmentResult {
  const n = weights.length;
  const m = n > 0 ? weights[0]!.length : 0;
  if (n === 0 || m === 0) return { assignment: new Array(n).fill(-1), total: 0, assigned: 0 };
  const transpose = n > m;
  const R = transpose ? m : n; // rows (≤ cols)
  const C = transpose ? n : m;
  const w = (i: number, j: number): number => (transpose ? weights[j]![i]! : weights[i]![j]!);

  let maxAbs = 0;
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const v = w(i, j); if (Number.isFinite(v)) maxAbs = Math.max(maxAbs, Math.abs(v)); }
  const BIG = (maxAbs + 1) * (R + 1) * 4;
  // cost matrix, 1-indexed (e-maxx formulation): minimize cost = -w, forbidden = BIG
  const cost = (i: number, j: number): number => { const v = w(i - 1, j - 1); return Number.isFinite(v) ? -v : BIG; };

  const u = new Float64Array(R + 1), v = new Float64Array(C + 1);
  const p = new Int32Array(C + 1), way = new Int32Array(C + 1);
  const minv = new Float64Array(C + 1);
  const used = new Uint8Array(C + 1);
  for (let i = 1; i <= R; i++) {
    p[0] = i;
    let j0 = 0;
    minv.fill(Infinity);
    used.fill(0);
    do {
      used[j0] = 1;
      const i0 = p[j0]!;
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= C; j++) {
        if (used[j]) continue;
        const cur = cost(i0, j) - u[i0]! - v[j]!;
        if (cur < minv[j]!) { minv[j] = cur; way[j] = j0; }
        if (minv[j]! < delta) { delta = minv[j]!; j1 = j; }
      }
      for (let j = 0; j <= C; j++) {
        if (used[j]) { u[p[j]!] = u[p[j]!]! + delta; v[j] = v[j]! - delta; }
        else minv[j] = minv[j]! - delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]!; p[j0] = p[j1]!; j0 = j1; } while (j0);
  }
  const rowToCol = new Array<number>(R).fill(-1);
  for (let j = 1; j <= C; j++) if (p[j]! > 0) rowToCol[p[j]! - 1] = j - 1;

  const assignment = new Array<number>(n).fill(-1);
  let total = 0, assigned = 0;
  for (let i = 0; i < R; i++) {
    const j = rowToCol[i]!;
    if (j < 0) continue;
    const val = w(i, j);
    if (!Number.isFinite(val)) continue; // forbidden -> unassigned
    total += val; assigned++;
    if (transpose) assignment[j] = i; else assignment[i] = j;
  }
  return { assignment, total, assigned };
}
