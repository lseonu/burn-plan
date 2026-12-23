import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { PlanResult } from '../../core/pipeline';
import { useApp, debugWorkerError, DEFAULT_WEIGHTS } from '../state';
import { useCompute } from '../useCompute';
import type { RunParams } from '../protocol';
import { Page } from '../components/Layout';
import { BadgeLegend, PlanGrid } from '../components/PlanGrid';
import { ErosionChart } from '../components/ErosionChart';
import { Card, Chip, ErrorPanel, Skeleton, Slider, btnGhost } from '../components/ui';
import { pct } from '../lib';

export function usePlanParams(withLedger: boolean): RunParams | null {
  const { setup, ledger } = useApp();
  return useMemo(() => {
    if (setup.teamA === null || setup.teamB === null || setup.teamA === setup.teamB) return null;
    return {
      kind: 'plan', asOf: setup.asOf, model: setup.model, teamA: setup.teamA, teamB: setup.teamB, bestOf: setup.bestOf, rule: setup.rule,
      seed: setup.seed, sims: setup.sims, weights: setup.weights, denialWeight: setup.denialWeight,
      ledger: withLedger && ledger.games.length ? ledger : null, debugError: debugWorkerError(),
    };
  }, [setup, ledger, withLedger]);
}

export function TuningPanel() {
  const { setup, updateSetup } = useApp();
  const w = setup.weights;
  return (
    <Card title="Model weights" subtitle="score = wWR·shrunk WR + wComfort·comfort + wMeta·meta. Changes rerun the worker after 200 ms.">
      <div className="space-y-4">
        <Slider label="Win-rate weight (wWR)" value={w.wWR} min={0} max={5} step={0.1} onChange={(v) => updateSetup({ weights: { ...w, wWR: v } })} />
        <Slider label="Comfort weight (wComfort)" value={w.wComfort} min={0} max={3} step={0.05} onChange={(v) => updateSetup({ weights: { ...w, wComfort: v } })} />
        <Slider label="Meta weight (wMeta)" value={w.wMeta} min={0} max={5} step={0.1} onChange={(v) => updateSetup({ weights: { ...w, wMeta: v } })} />
        <Slider label="Denial weight" value={setup.denialWeight} min={0} max={3} step={0.05} onChange={(v) => updateSetup({ denialWeight: v })}
          hint="Hard Fearless only: value of taking a champion away from the opponent for later games" />
        <details className="text-sm text-slate-400">
          <summary className="cursor-pointer select-none hover:text-slate-200">Prior strength and recency (refits the model)</summary>
          <div className="mt-3 space-y-4">
            <Slider label="Beta prior strength α (games)" value={setup.model.alpha} min={1} max={40} step={1} onChange={(v) => updateSetup({ model: { ...setup.model, alpha: v } })} />
            <Slider label="Comfort decay constant (days)" value={setup.model.halfLife} min={15} max={365} step={5} onChange={(v) => updateSetup({ model: { ...setup.model, halfLife: v } })} />
          </div>
        </details>
        <button className={`${btnGhost} w-full`} onClick={() => updateSetup({ weights: DEFAULT_WEIGHTS, denialWeight: 0.7, model: { alpha: 10, halfLife: 90 } })}>Reset to defaults</button>
      </div>
    </Card>
  );
}

export function PlanSummary({ r, ms, fitMs, loading }: { r: PlanResult; ms: number | null; fitMs: number | null; loading: boolean }) {
  const counts = { spend: 0, save: 0, deny: 0 };
  for (const c of r.plan.cells.flat()) if (c.label) counts[c.label]++;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Chip><span className="text-teamA">{r.teams[0].name}</span> Elo {r.elo[0].toFixed(0)} · <span className="text-teamB">{r.teams[1].name}</span> Elo {r.elo[1].toFixed(0)}</Chip>
      <Chip>P({r.teams[0].name} wins a game) {pct(r.pWinA, 0)} · series {pct(r.pSeriesWin[0], 0)}</Chip>
      <Chip>{counts.spend} spend · {counts.save} save · {counts.deny} deny</Chip>
      {r.teams.map((t, i) => t.games < 10 && <Chip key={i} tone="warn">Low sample: {t.name} {t.games} games</Chip>)}
      {r.teams.map((t, i) => t.missingRoles.length > 0 && <Chip key={`m${i}`} tone="warn">{t.name}: no {t.missingRoles.join('/')} in latest roster</Chip>)}
      <span className="ml-auto text-xs text-slate-400" data-testid="computed-in">
        {loading ? 'Recomputing…' : `Computed in ${ms?.toFixed(0) ?? '—'} ms (${r.nSims} sims, seed ${r.seed})`}
        {!loading && fitMs !== null && ` · includes one-time model fit ${fitMs.toFixed(0)} ms`}
        {!loading && ` · sim ${r.simMs.toFixed(0)} ms, solver ${r.planMs.toFixed(0)} ms · model trained only on games before ${r.asOf}`}
      </span>
    </div>
  );
}

export function PlanSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" data-testid="plan-skeleton">
      <p className="text-sm text-slate-400">Fitting the pick model and simulating the series in a Web Worker…</p>
      {Array.from({ length: 5 }, (_, i) => <div key={i} className="grid grid-cols-6 gap-1">{Array.from({ length: 6 }, (_, j) => <Skeleton key={j} className="h-16" />)}</div>)}
    </div>
  );
}

export function PlanPage() {
  const { setup, data } = useApp();
  const params = usePlanParams(false);
  const { result, ms, fitMs, error, loading, retry } = useCompute<PlanResult>(params);
  const tn = (id: number | null) => data.dataset.teams.find((t) => t.id === id)?.name ?? '—';
  if (!params) {
    return <Page title="Series plan"><Card><p className="text-sm text-slate-300">Choose two different teams on the <Link className="text-amber-300 underline" to="/">Setup</Link> screen first.</p></Card></Page>;
  }
  return (
    <Page title={`${tn(setup.teamA)} vs ${tn(setup.teamB)}`}
      subtitle={<>Bo{setup.bestOf} · <span className="capitalize">{setup.rule.mode}</span> Fearless{setup.rule.finalGameReset ? ' + final-game reset' : ''} · plan for <span className="text-teamA">{tn(setup.teamA)}</span></>}
      actions={<Link to="/" className={btnGhost}>Change setup</Link>}>
      {error && <ErrorPanel message={error} onRetry={retry} />}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          <Card title="Game-by-game plan" subtitle="Exact Hungarian assignment over every (game, role) slot, weighted by P(game played) × P(champion still available) × player score, plus a denial bonus in hard Fearless.">
            <div className="mb-3"><BadgeLegend /></div>
            {result ? <><div className="mb-3"><PlanSummary r={result} ms={ms} fitMs={fitMs} loading={loading} /></div><div className={loading ? 'opacity-60 transition' : ''}><PlanGrid result={result} /></div></> : !error && <PlanSkeleton />}
          </Card>
          <Card title="Pool erosion" subtitle="Expected pool health per player (sum of top-3 available champion scores) before each game, averaged over the simulated series.">
            {result ? <ErosionChart lines={result.erosion} teamNames={[result.teams[0].name, result.teams[1].name]} /> : !error && <Skeleton className="h-72" />}
          </Card>
        </div>
        <TuningPanel />
      </div>
    </Page>
  );
}
