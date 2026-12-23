/** Loads the committed real dataset. Never falls back to synthetic or sample data. */
import { validateDataset, type Dataset, type RawDataset, type ValidationError } from '../core/schema';

export interface BacktestFile {
  cutoff: string; trainRange: { from: string; to: string }; testRange: { from: string; to: string };
  nSeries: number; nGames: number; nPicks: number; nTrainGames: number;
  perRole: Record<string, { n: number; model: { top1: number; top3: number; top5: number }; baseline: { top1: number; top3: number; top5: number } }>;
  overall: { model: { top1: number; top3: number; top5: number }; baseline: { top1: number; top3: number; top5: number } };
  datasetHash: string; generatedAt: string; method: string;
}

/**
 * data/grid-aggregates.json: aggregates derived from the official GRID
 * hackathon data (`npm run grid`). Optional - the app works without it.
 */
export interface GridChampion {
  champion: string; name: string; gamesPicked: number;
  picksFirstRotation: number; picksSecondRotation: number;
  bansPhase1: number; bansPhase2: number; bans: number; blindPickRate: number | null;
}
export interface GridChampionCount { champion: string; name: string; count: number }
export interface GridTeam {
  team: string; series: number; games: number;
  banTargets: GridChampionCount[]; firstRotationPicks: GridChampionCount[];
}
export interface GridCrossCheck {
  gamesCompared: number; picksCompared: number; picksAgreed: number; mismatches: number;
  agreement: number | null; gridGames: number; datasetGames: number; unmatchedGridGames: number; method: string;
}
export interface GridAggregatesFile {
  meta: { source: string; generatedAt: string; seriesProcessed: number; gamesProcessed: number; seriesSkipped: number; license: string };
  champions: GridChampion[];
  teams: GridTeam[];
  crossCheck: GridCrossCheck;
}

export type LoadState =
  | { status: 'loading' }
  | { status: 'missing'; reason: string; errors: ValidationError[] }
  | { status: 'ready'; dataset: Dataset; raw: RawDataset; backtest: BacktestFile | null; grid: GridAggregatesFile | null; ddragonVersion: string };

const base = import.meta.env.BASE_URL;

export async function loadData(): Promise<LoadState> {
  let res: Response;
  try {
    res = await fetch(`${base}data/dataset.json`, { cache: 'no-cache' });
  } catch (e) {
    return { status: 'missing', reason: `Network error fetching data/dataset.json: ${(e as Error).message}`, errors: [] };
  }
  if (!res.ok) return { status: 'missing', reason: `data/dataset.json returned HTTP ${res.status}`, errors: [] };
  if ((res.headers.get('content-type') ?? '').includes('html')) return { status: 'missing', reason: 'data/dataset.json not found (HTTP 404)', errors: [] };
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return { status: 'missing', reason: 'data/dataset.json is not valid JSON', errors: [] };
  }
  const v = validateDataset(json);
  if (!v.ok) return { status: 'missing', reason: 'data/dataset.json failed validation', errors: v.errors };
  let backtest: BacktestFile | null = null;
  try {
    const b = await fetch(`${base}data/backtest.json`, { cache: 'no-cache' });
    if (b.ok && (b.headers.get('content-type') ?? '').includes('json')) backtest = (await b.json()) as BacktestFile;
  } catch { backtest = null; }
  let grid: GridAggregatesFile | null = null;
  try {
    const g = await fetch(`${base}data/grid-aggregates.json`, { cache: 'no-cache' });
    if (g.ok && (g.headers.get('content-type') ?? '').includes('json')) grid = (await g.json()) as GridAggregatesFile;
  } catch { grid = null; }
  return { status: 'ready', dataset: v.dataset, raw: json as RawDataset, backtest, grid, ddragonVersion: v.dataset.meta.ddragonVersion ?? '16.24.1' };
}
