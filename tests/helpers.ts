/** Test-only helpers. Loads the SYNTHETIC fixture without validateDataset (which rejects it by design). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROLES, type Dataset, type RawDataset } from '../src/core/schema';

export function loadSyntheticFixture(): Dataset {
  const raw = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'synthetic-dataset.json'), 'utf8')) as RawDataset & { note: string };
  if (raw.note !== 'SYNTHETIC TEST FIXTURE - NOT REAL MATCH DATA') throw new Error('not a synthetic fixture');
  return {
    ...raw,
    picks: raw.picks.map((p) => ({ gameId: p[0], team: p[1], player: p[2], role: ROLES[p[3]]!, championId: p[4] })),
    bans: raw.bans.map((b) => ({ gameId: b[0], team: b[1], championId: b[2], order: b[3] })),
  };
}
