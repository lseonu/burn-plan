import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Dataset } from '../core/schema';
import type { RuleVariant } from '../core/rules';
import type { ScoreWeights } from '../core/pipeline';
import { createSeries, recordGame, type LedgerState } from '../core/ledger';
import type { BacktestFile, GridAggregatesFile } from './data';
import type { ModelParams } from './protocol';
import { dayAfterLastGame, detectedRuleFor, quickStartPair } from './lib';
import { decodeState, type SharedState } from './share';

export interface SetupState {
  teamA: number | null; teamB: number | null; bestOf: 3 | 5;
  rule: RuleVariant; ruleSource: 'detected' | 'user';
  seed: number; sims: number; weights: ScoreWeights; denialWeight: number; model: ModelParams; asOf: string;
}

export interface AppData { dataset: Dataset; backtest: BacktestFile | null; grid: GridAggregatesFile | null; ddragonVersion: string }

interface Ctx {
  data: AppData;
  setup: SetupState;
  updateSetup: (patch: Partial<SetupState>) => void;
  ledger: LedgerState;
  setLedger: (s: LedgerState) => void;
  resetLedger: () => void;
  /** True when the hash carried a `?s=` payload that could not be used; the saved local state is shown instead. */
  shareInvalid: boolean;
  dismissShareInvalid: () => void;
}

const AppCtx = createContext<Ctx | null>(null);
export const DEFAULT_WEIGHTS: ScoreWeights = { wWR: 2, wComfort: 1, wMeta: 1 };
export const DEFAULT_MODEL: ModelParams = { alpha: 10, halfLife: 90 };
const SETUP_KEY = 'burn-plan:setup:v1';
const LEDGER_KEY = 'burn-plan:ledger:v1';

function load<T>(key: string): T | null {
  try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : null; } catch { return null; }
}

/** The raw `s` payload of a `#/ledger?s=…` link, if present. */
function sharePayloadFromHash(): string | null {
  if (typeof location === 'undefined') return null;
  const h = location.hash;
  const q = h.indexOf('?');
  if (q < 0) return null;
  return new URLSearchParams(h.slice(q + 1)).get('s');
}

/** Replay the shared games through `recordGame`; null if any game is illegal. */
function replay(shared: SharedState): LedgerState | null {
  let state = createSeries(shared.bestOf, shared.rule);
  for (const g of shared.games) {
    const res = recordGame(state, { picks: g.picks, bans: g.bans, winner: g.winner });
    if (!res.ok) return null;
    state = res.state;
  }
  return state;
}

export function AppProvider({ data, children }: { data: AppData; children: ReactNode }) {
  const fromHash = useMemo<{ shared: { setup: SharedState; ledger: LedgerState } | null; invalid: boolean }>(() => {
    const payload = sharePayloadFromHash();
    if (!payload) return { shared: null, invalid: false };
    const sh = decodeState(payload);
    if (!sh) return { shared: null, invalid: true };
    const d = data.dataset;
    const known = (id: number | null) => id !== null && d.teams.some((t) => t.id === id);
    if (!known(sh.teamA) || !known(sh.teamB) || sh.teamA === sh.teamB) return { shared: null, invalid: true };
    const state = replay(sh);
    return state ? { shared: { setup: sh, ledger: state }, invalid: false } : { shared: null, invalid: true };
  }, [data]);
  const shared = fromHash.shared;
  const [shareInvalid, setShareInvalid] = useState(fromHash.invalid);
  useEffect(() => { if (fromHash.invalid) setShareInvalid(true); }, [fromHash]);
  const dismissShareInvalid = useCallback(() => setShareInvalid(false), []);
  const initial = useMemo<SetupState>(() => {
    const saved = load<SetupState & { datasetHash?: string }>(SETUP_KEY);
    const d = data.dataset;
    const valid = (id: number | null | undefined) => id !== null && id !== undefined && d.teams.some((t) => t.id === id);
    const base: SetupState = saved && saved.datasetHash === d.meta.datasetHash && valid(saved.teamA) && valid(saved.teamB)
      ? saved
      : (() => {
        const pair = quickStartPair(d);
        const det = detectedRuleFor(d, pair?.[0] ?? null, pair?.[1] ?? null);
        return {
          teamA: pair?.[0] ?? null, teamB: pair?.[1] ?? null, bestOf: 5 as const, rule: det.rule, ruleSource: 'detected' as const,
          seed: 1, sims: 2000, weights: DEFAULT_WEIGHTS, denialWeight: 0.7, model: DEFAULT_MODEL, asOf: dayAfterLastGame(d),
        };
      })();
    if (!shared) return base;
    return { ...base, teamA: shared.setup.teamA, teamB: shared.setup.teamB, bestOf: shared.setup.bestOf, rule: shared.setup.rule, ruleSource: 'user', seed: shared.setup.seed };
  }, [data, shared]);
  const [setup, setSetup] = useState<SetupState>(initial);
  const [ledger, setLedgerState] = useState<LedgerState>(() => {
    if (shared) return shared.ledger;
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
    shareInvalid, dismissShareInvalid,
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
