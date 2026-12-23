/// <reference lib="webworker" />
/** Compute worker: fit, simulate, plan, replay and scout run here, never on the UI thread. */
import { validateDataset, type Dataset } from '../core/schema';
import { buildContext, runPlan, runReplay, runScout, type ModelContext } from '../core/pipeline';
import type { FromWorker, RunParams, RunResult, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;
let dataset: Dataset | null = null;
let freshFitMs: number | null = null;
const cache = new Map<string, ModelContext>();
const BROWSER_TRAIN_GAMES = 800;

function context(asOf: string, model: { alpha: number; halfLife: number }): ModelContext {
  const key = `${asOf}|${model.alpha}|${model.halfLife}`;
  let c = cache.get(key);
  if (!c) {
    c = buildContext(dataset!, asOf, { params: { alpha: model.alpha, halfLife: model.halfLife }, maxTrainGames: BROWSER_TRAIN_GAMES });
    cache.set(key, c);
    freshFitMs = c.fitMs;
    if (cache.size > 4) cache.delete(cache.keys().next().value as string);
  }
  return c;
}

function run(p: RunParams): RunResult {
  if (!dataset) throw new Error('Dataset not loaded in worker');
  if (p.debugError) throw new Error('Debug worker error (triggered by ?debugWorkerError=1)');
  if (p.kind === 'plan') {
    if (p.teamA === p.teamB) throw new Error('Choose two different teams');
    return { kind: 'plan', result: runPlan(dataset, context(p.asOf, p.model), p) };
  }
  if (p.kind === 'replay') {
    const s = dataset.series.find((x) => x.id === p.seriesId);
    if (!s) throw new Error(`Unknown series ${p.seriesId}`);
    return { kind: 'replay', result: runReplay(dataset, context(s.date, p.model), p.seriesId, p.weights) };
  }
  return { kind: 'scout', result: runScout(dataset, context(p.asOf, p.model), p.teamId, p.opponentId, p.rule, p.weights) };
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    const v = validateDataset(msg.dataset);
    if (v.ok) dataset = v.dataset;
    self.postMessage({ type: 'ready' } satisfies FromWorker);
    return;
  }
  const t0 = performance.now();
  freshFitMs = null;
  try {
    const data = run(msg.params);
    self.postMessage({ type: 'result', id: msg.id, ms: performance.now() - t0, data, freshFitMs } satisfies FromWorker);
  } catch (e) {
    self.postMessage({ type: 'error', id: msg.id, ms: performance.now() - t0, message: e instanceof Error ? e.message : String(e) } satisfies FromWorker);
  }
};
