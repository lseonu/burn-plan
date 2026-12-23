import { useCallback, useEffect, useRef, useState } from 'react';
import { workerClient } from './workerClient';
import type { RunParams, RunResult } from './protocol';

/** Run a worker job whenever `params` (by JSON identity) changes, debounced. Keeps the last good result on error. */
export function useCompute<R>(params: RunParams | null, debounceMs = 200) {

  const [result, setResult] = useState<R | null>(null);
  const [ms, setMs] = useState<number | null>(null);
  const [fitMs, setFitMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const seq = useRef(0);
  const key = params ? JSON.stringify(params) : '';
  useEffect(() => {
    if (!params) return;
    const my = ++seq.current;
    setLoading(true);
    const t = setTimeout(() => {
      workerClient.run(params).then(
        ({ data, ms: took, freshFitMs }) => { if (my !== seq.current) return; setFitMs(freshFitMs); setResult((data as RunResult).result as unknown as R); setMs(took); setError(null); setLoading(false); },
        (e: Error) => { if (my !== seq.current) return; setError(e.message); setLoading(false); },
      );
    }, debounceMs);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);
  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { result, ms, fitMs, error, loading, retry };
}
