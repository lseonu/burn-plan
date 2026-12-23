/**
 * Leaguepedia champion name -> Riot Data Dragon champion ID ("key", e.g. MonkeyKing).
 * Strategy: explicit overrides first, then match on the normalized
 * (lowercase, punctuation/space-stripped) Data Dragon id or display name.
 */
export interface DDragonChampion { id: string; name: string }

export const CHAMPION_OVERRIDES: Record<string, string> = {
  'Wukong': 'MonkeyKing',
  'Nunu & Willump': 'Nunu',
  'Nunu': 'Nunu',
  "K'Sante": 'KSante',
  'Renata Glasc': 'Renata',
  'Renata': 'Renata',
  "Kai'Sa": 'Kaisa',
  "Kha'Zix": 'Khazix',
  "Cho'Gath": 'Chogath',
  "Vel'Koz": 'Velkoz',
  "Rek'Sai": 'RekSai',
  "Bel'Veth": 'Belveth',
  'LeBlanc': 'Leblanc',
  'Dr. Mundo': 'DrMundo',
  'Jarvan IV': 'JarvanIV',
  'Fiddlesticks': 'Fiddlesticks',
  "Kog'Maw": 'KogMaw',
  'Lee Sin': 'LeeSin',
  'Master Yi': 'MasterYi',
  'Miss Fortune': 'MissFortune',
  'Tahm Kench': 'TahmKench',
  'Twisted Fate': 'TwistedFate',
  'Xin Zhao': 'XinZhao',
  'Aurelion Sol': 'AurelionSol',
};

export const normalizeChampionName = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export class ChampionResolver {
  private readonly byNorm = new Map<string, string>();
  private readonly ids = new Set<string>();
  constructor(ddragon: DDragonChampion[]) {
    for (const c of ddragon) {
      this.ids.add(c.id);
      this.byNorm.set(normalizeChampionName(c.id), c.id);
      this.byNorm.set(normalizeChampionName(c.name), c.id);
    }
  }
  /** Returns the Data Dragon id, or null if unmapped. */
  resolve(name: string): string | null {
    const trimmed = name.trim();
    const o = CHAMPION_OVERRIDES[trimmed];
    if (o && this.ids.has(o)) return o;
    return this.byNorm.get(normalizeChampionName(trimmed)) ?? null;
  }
  has(key: string): boolean { return this.ids.has(key); }
}

/** Initials used when a Data Dragon icon fails to load. */
export function championInitials(name: string): string {
  const parts = name.replace(/[^A-Za-z ]/g, ' ').split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return name.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || '?';
}
