import type { ValidationError } from '../../core/schema';
import { Footer, Header } from '../components/Layout';

export function NoDataset({ reason, errors }: { reason: string; errors: ValidationError[] }) {
  return (
    <div className="flex min-h-screen flex-col">
      <Header nav={false} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16" data-testid="no-dataset">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">Data required</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-50">No real dataset loaded</h1>
          <p className="mt-3 text-slate-300">Fearless Ledger only runs on real professional match data from Leaguepedia, and it never falls back to sample or synthetic data. <span className="text-slate-400">{reason}.</span></p>
          <h2 className="mt-6 text-sm font-semibold text-slate-200">Generate it (free, no API key, about 1.5 s per request)</h2>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950 p-4 text-sm text-emerald-300 ring-1 ring-slate-800">{`npm run fetch && npm run normalize
npm run backtest   # optional: Model Card accuracy numbers
npm run dev`}</pre>
          <p className="mt-3 text-sm text-slate-400">The fetch caches every page in <code className="text-slate-300">data/raw/</code> and resumes if interrupted.</p>
          {errors.length > 0 && (
            <>
              <h2 className="mt-6 text-sm font-semibold text-slate-200">Validation errors</h2>
              <ul className="mt-2 space-y-1 rounded-lg bg-slate-950 p-4 font-mono text-xs text-red-300 ring-1 ring-slate-800" data-testid="validation-errors">
                {errors.slice(0, 20).map((e, i) => <li key={i}><span className="text-red-200">{e.path || '(root)'}</span>: {e.message}</li>)}
              </ul>
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
