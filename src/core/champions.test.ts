import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ChampionResolver, championInitials, type DDragonChampion } from './champions';

const ddFile = join(__dirname, '../../data/ddragon-champions.json');
const dd = JSON.parse(readFileSync(ddFile, 'utf8')) as { version: string; champions: DDragonChampion[] };
const resolver = new ChampionResolver(dd.champions);

describe('champion name -> Data Dragon id', () => {
  it.each([
    ['Wukong', 'MonkeyKing'], ['Nunu & Willump', 'Nunu'], ["K'Sante", 'KSante'], ['Renata Glasc', 'Renata'],
    ["Kai'Sa", 'Kaisa'], ["Kha'Zix", 'Khazix'], ["Cho'Gath", 'Chogath'], ["Vel'Koz", 'Velkoz'], ["Rek'Sai", 'RekSai'],
    ["Bel'Veth", 'Belveth'], ['LeBlanc', 'Leblanc'], ['Dr. Mundo', 'DrMundo'], ['Jarvan IV', 'JarvanIV'],
    ['Fiddlesticks', 'Fiddlesticks'], ["Kog'Maw", 'KogMaw'], ['Lee Sin', 'LeeSin'], ['Miss Fortune', 'MissFortune'],
    ['Twisted Fate', 'TwistedFate'], ['Xin Zhao', 'XinZhao'], ['Aurelion Sol', 'AurelionSol'], ['Ahri', 'Ahri'],
  ])('%s -> %s', (name, key) => {
    expect(resolver.resolve(name)).toBe(key);
  });

  it('returns null for unknown names', () => {
    expect(resolver.resolve('Not A Champion')).toBeNull();
  });

  it('every Data Dragon display name resolves to its own id', () => {
    for (const c of dd.champions) expect(resolver.resolve(c.name)).toBe(c.id);
  });

  it('initials fallback', () => {
    expect(championInitials('Lee Sin')).toBe('LS');
    expect(championInitials("Kai'Sa")).toBe('KS');
    expect(championInitials('Ahri')).toBe('AH');
  });

  const dsFile = join(__dirname, '../../data/dataset.json');
  const hasDataset = existsSync(dsFile);
  if (!hasDataset) console.warn('champions.test: data/dataset.json absent - skipping dataset coverage test');
  it.skipIf(!hasDataset)('every championId in dataset.json resolves to a key in data/ddragon-champions.json', () => {
    const ds = JSON.parse(readFileSync(dsFile, 'utf8')) as { champions: { id: number; key: string; name: string }[]; picks: number[][]; bans: number[][] };
    const keys = new Set(dd.champions.map((c) => c.id));
    const byId = new Map(ds.champions.map((c) => [c.id, c]));
    const used = new Set<number>([...ds.picks.map((p) => p[4]!), ...ds.bans.map((b) => b[2]!)]);
    expect(used.size).toBeGreaterThan(50);
    for (const id of used) {
      const c = byId.get(id);
      expect(c, `champion id ${id} missing from champions table`).toBeDefined();
      expect(keys.has(c!.key), `${c!.name} -> ${c!.key} not in Data Dragon`).toBe(true);
      expect(resolver.resolve(c!.name)).toBe(c!.key);
    }
  });
});
