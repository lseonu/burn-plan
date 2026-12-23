import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Dataset } from '../core/schema';
import type { RuleVariant } from '../core/rules';
import type { ScoreWeights } from '../core/pipeline';
import { createSeries, type LedgerState } from '../core/ledger';
import type { BacktestFile } from './data';
import type { ModelParams } from './protocol';
import { dayAfterLastGame, detectedRuleFor, quickStartPair } from './lib';

export interface SetupState {
  teamA: number | null; teamB: number | null; bestOf: 3 | 5;
  rule: RuleVariant; ruleSource: 'detected' | 'user';
  seed: number; sims: number; weights: ScoreWeights; denialWeight: number; model: ModelParams; asOf: string;
}

export interface AppData { dataset: Dataset; backtest: BacktestFile | null; ddragonVersion: string }

interface Ctx {
  data: AppData;
  setup: SetupState;
  updateSetup: (patch: Partial<SetupState>) => void;
  ledger: LedgerState;
  setLedger: (s: LedgerState) => void;
  resetLedger: () => void;
}

const AppCtx = createContext<Ctx | null>(null);
export const DEFAULT_WEIGHTS: ScoreWeights = { wWR: 2, wComfort: 1, wMeta: 1 };
export const DEFAULT_MODEL: ModelParams = { alpha: 10, halfLife: 90 };
const SETUP_KEY = 'fearless-ledger:setup:v1';
const LEDGER_KEY = 'fearless-ledger:ledger:v1';

function load<T>(key: string): T | null {
  try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : null; } catch { return null; }
}

export function AppProvider({ data, children }: { data: AppData; children: ReactNode }) {
  const initial = useMemo<SetupState>(() => {
    const saved = load<SetupState & { datasetHash?: string }>(SETUP_KEY);
    const d = data.dataset;
    const valid = (id: number | null | undefined) => id !== null && id !== undefined && d.teams.some((t) => t.id === id);
    if (saved && saved.datasetHash === d.meta.datasetHash && valid(saved.teamA) && valid(saved.teamB)) return saved;
    const pair = quickStartPair(d);
    const det = detectedRuleFor(d, pair?.[0] ?? null, pair?.[1] ?? null);
    return {
      teamA: pair?.[0] ?? null, teamB: pair?.[1] ?? null, bestOf: 5, rule: det.rule, ruleSource: 'detected',
      seed: 1, sims: 2000, weights: DEFAULT_WEIGHTS, denialWeight: 0.7, model: DEFAULT_MODEL, asOf: dayAfterLastGame(d),
    };
  }, [data]);
  const [setup, setSetup] = useState<SetupState>(initial);
  const [ledger, setLedgerState] = useState<LedgerState>(() => {
    const saved = load<LedgerState & { key?: string }>(LEDGER_KEY);
    const key = `${initial.teamA}|${initial.teamB}|${initial.bestOf}|${initial.rule.mode}|${initial.rule.finalGameReset}`;
    return saved && saved.key === key ? saved : createSeries(initial.bestOf, initial.rule);
  });
  const ledgerKey = `${setup.teamA}|${setup.teamB}|${setup.bestOf}|${setup.rule.mode}|${setup.rule.finalGameReset}`;

  useEffect(() => { localStorage.setItem(SETUP_KEY, JSON.stringify({ ...setup, datasetHash: data.dataset.meta.datasetHash })); }, [setup, data]);
  useEffect(() => { localStorage.setItem(LEDGER_KEY, JSON.stringify({ ...ledger, key: ledgerKey })); }, [ledger, ledgerKey]);

  const updateSetup = useCallback((patch: Partial<SetupState>) => {
    setSetup((s) => {
      const next = { ...s, ...patch };
      const seriesChanged = next.teamA !== s.teamA || next.teamB !== s.teamB || next.bestOf !== s.bestOf || next.rule.mode !== s.rule.mode || next.rule.finalGameReset !== s.rule.finalGameReset;
      if (seriesChanged) setLedgerState(createSeries(next.bestOf, next.rule));
      return next;
    });
  }, []);
  const value: Ctx = {
    data, setup, updateSetup, ledger,
    setLedger: setLedgerState,
    resetLedger: () => setLedgerState(createSeries(setup.bestOf, setup.rule)),
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside provider');
  return c;
}

export const debugWorkerError = (): boolean => {
  const h = typeof location !== 'undefined' ? `${location.search}${location.hash}` : '';
  return /debugWorkerError=1/.test(h);
};
