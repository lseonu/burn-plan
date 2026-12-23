import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { validateDataset } from './schema';

const fixture = () => JSON.parse(readFileSync(join(__dirname, '../../tests/fixtures/synthetic-dataset.json'), 'utf8')) as Record<string, unknown>;

describe('validateDataset', () => {
  it('rejects the synthetic fixture (meta.synthetic !== false)', () => {
    const r = validateDataset(fixture());
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.some((e) => e.path === 'meta.synthetic')).toBe(true);
      expect(r.errors.some((e) => e.path === 'note')).toBe(true);
    }
  });

  it('accepts a minimal well-formed real-shaped dataset and inflates tuples', () => {
    const f = fixture();
    const meta = { ...(f.meta as object), synthetic: false, source: 'Leaguepedia' };
    const { note: _note, ...rest } = f;
    const r = validateDataset({ ...rest, meta });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.dataset.picks[0]).toHaveProperty('role');
      expect(r.dataset.bans[0]).toHaveProperty('order');
    }
  });

  it('returns typed errors for malformed input', () => {
    expect(validateDataset(null).ok).toBe(false);
    const r = validateDataset({ meta: { synthetic: false, source: 'Leaguepedia' }, teams: 'x' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.find((e) => e.path === 'teams')?.message).toMatch(/array/);
  });

  it('rejects files with meta.synthetic missing', () => {
    const f = fixture();
    const { note: _n, ...rest } = f;
    const meta = { ...(f.meta as Record<string, unknown>) };
    delete meta.synthetic;
    expect(validateDataset({ ...rest, meta }).ok).toBe(false);
  });

  const real = join(__dirname, '../../data/dataset.json');
  it.skipIf(!existsSync(real))('the committed data/dataset.json validates as real Leaguepedia data', () => {
    const r = validateDataset(JSON.parse(readFileSync(real, 'utf8')));
    if (!r.ok) console.error(r.errors);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.dataset.meta.synthetic).toBe(false);
      expect(r.dataset.meta.source).toBe('Leaguepedia');
    }
  });
});
