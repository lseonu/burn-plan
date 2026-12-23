/** Fetch the Data Dragon champion list (keyless) and snapshot it to data/ddragon-champions.json. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DDragonChampion } from '../src/core/champions';

export interface DDragonSnapshot { version: string; fetchedAt: string; champions: DDragonChampion[] }

export const DDRAGON_FILE = join(process.cwd(), 'data', 'ddragon-champions.json');

export async function fetchDDragon(): Promise<DDragonSnapshot> {
  const versions = (await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json()) as string[];
  const version = versions[0];
  if (!version) throw new Error('No Data Dragon versions returned');
  const data = (await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion.json`)).json()) as {
    data: Record<string, { id: string; name: string }>;
  };
  const champions = Object.values(data.data).map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.id.localeCompare(b.id));
  return { version, fetchedAt: new Date().toISOString(), champions };
}

export async function loadOrFetchDDragon(refresh = false): Promise<DDragonSnapshot> {
  if (!refresh && existsSync(DDRAGON_FILE)) return JSON.parse(readFileSync(DDRAGON_FILE, 'utf8')) as DDragonSnapshot;
  const snap = await fetchDDragon();
  writeFileSync(DDRAGON_FILE, JSON.stringify(snap, null, 1));
  return snap;
}

if (process.argv[1] && process.argv[1].endsWith('ddragon.ts')) {
  loadOrFetchDDragon(true).then((s) => console.log(`Data Dragon ${s.version}: ${s.champions.length} champions -> ${DDRAGON_FILE}`));
}
