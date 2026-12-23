import { describe, expect, it } from 'vitest';
import { groupBy } from './group';

describe('groupBy', () => {
  it('returns an empty map for no rows', () => {
    expect(groupBy([], (x: number) => x).size).toBe(0);
  });

  it('groups by the key and keeps input order inside a group', () => {
    const rows = [{ g: 1, c: 'a' }, { g: 2, c: 'b' }, { g: 1, c: 'c' }];
    const m = groupBy(rows, (r) => r.g);
    expect([...m.keys()]).toEqual([1, 2]);
    expect(m.get(1)!.map((r) => r.c)).toEqual(['a', 'c']);
    expect(m.get(2)!.map((r) => r.c)).toEqual(['b']);
  });

  it('keeps every row exactly once', () => {
    const rows = Array.from({ length: 50 }, (_, i) => i);
    const m = groupBy(rows, (x) => x % 7);
    expect([...m.values()].reduce((n, v) => n + v.length, 0)).toBe(50);
  });
});
