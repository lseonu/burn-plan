/** mulberry32: small, fast, seedable PRNG returning floats in [0,1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sample an index from non-negative weights; returns -1 if all weights are 0. */
export function sampleIndex(weights: ArrayLike<number>, rand: () => number, n = weights.length): number {
  let total = 0;
  for (let i = 0; i < n; i++) total += weights[i]!;
  if (!(total > 0)) return -1;
  let r = rand() * total;
  for (let i = 0; i < n; i++) { r -= weights[i]!; if (r < 0) return i; }
  for (let i = n - 1; i >= 0; i--) if (weights[i]! > 0) return i;
  return -1;
}
