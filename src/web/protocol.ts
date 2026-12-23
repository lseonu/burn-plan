/** Typed message protocol between the UI thread and the compute worker. */
import type { RawDataset } from '../core/schema';
import type { PlanParams, PlanResult, ReplayResult, ScoreWeights, ScoutResult } from '../core/pipeline';
import type { RuleVariant } from '../core/rules';

export interface ModelParams { alpha: number; halfLife: number }

export type RunParams =
  | ({ kind: 'plan'; asOf: string; model: ModelParams; debugError?: boolean } & PlanParams)
  | { kind: 'replay'; seriesId: number; weights: ScoreWeights; model: ModelParams; debugError?: boolean }
  | { kind: 'scout'; teamId: number; opponentId: number | null; asOf: string; rule: RuleVariant; weights: ScoreWeights; model: ModelParams; debugError?: boolean };

export type RunResult =
  | { kind: 'plan'; result: PlanResult }
  | { kind: 'replay'; result: ReplayResult }
  | { kind: 'scout'; result: ScoutResult };

export type ToWorker = { type: 'init'; dataset: RawDataset } | { type: 'run'; id: number; params: RunParams };
export type FromWorker =
  | { type: 'ready' }
  | { type: 'result'; id: number; ms: number; data: RunResult; freshFitMs: number | null }
  | { type: 'error'; id: number; ms: number; message: string };
