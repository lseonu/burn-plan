import ComputeWorker from './worker?worker';
import type { RawDataset } from '../core/schema';
import type { FromWorker, RunParams, RunResult } from './protocol';

export interface RunOutput { data: RunResult; ms: number; freshFitMs: number | null }
type Pending = { resolve: (v: RunOutput) => void; reject: (e: Error) => void };

class WorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();

  init(dataset: RawDataset): void {
    this.worker?.terminate();
    this.worker = new ComputeWorker();
    this.worker.onmessage = (ev: MessageEvent<FromWorker>) => {
      const m = ev.data;
      if (m.type === 'ready') return;
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      if (m.type === 'result') p.resolve({ data: m.data, ms: m.ms, freshFitMs: m.freshFitMs });
      else p.reject(new Error(m.message));
    };
    this.worker.onerror = (e) => {
      for (const p of this.pending.values()) p.reject(new Error(e.message || 'Worker crashed'));
      this.pending.clear();
    };
    this.worker.postMessage({ type: 'init', dataset });
  }

  run(params: RunParams): Promise<RunOutput> {
    if (!this.worker) return Promise.reject(new Error('Worker not initialised'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ type: 'run', id, params });
    });
  }
}

export const workerClient = new WorkerClient();
