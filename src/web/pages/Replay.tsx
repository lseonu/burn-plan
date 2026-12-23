import { useMemo, useState } from 'react';
import { ROLES } from '../../core/schema';
import type { ReplayResult } from '../../core/pipeline';
import { useApp, debugWorkerError } from '../state';
import { useCompute } from '../useCompute';
import type { RunParams } from '../protocol';
import { Page } from '../components/Layout';
import { ErosionChart, type ErosionSeries } from '../components/ErosionChart';
import { Card, ChampionIcon, Chip, ErrorPanel, Skeleton, btnGhost, btnPrimary, inputCls } from '../components/ui';
import { fmtDate, pct } from '../lib';

export function ReplayPage() {
  const { data, setup } = useApp();
  const d = data.dataset;
  const [seriesId, setSeriesId] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [tour, setTour] = useState<number | 'all'>('all');
  const [teamQ, setTeamQ] = useState('');
  const [minGames, setMinGames] = useState(1);
  const tname = useMemo(() => new Map(d.teams.map((t) => [t.id, t.name])), [d]);
  const byId = useMemo(() => new Map(d.champions.map((c) => [c.id, c])), [d]);
  const fearless = useMemo(() => new Map(d.ruleDetection.filter((r) => r.label === 'hard' || r.label === 'soft').map((r) => [r.tournament, r])), [d]);
  const list = useMemo(() => {
    const picksPerGame = new Map<number, number>();
    for (const p of d.picks) picksPerGame.set(p.gameId, (picksPerGame.get(p.gameId) ?? 0) + 1);
    const gamesBySeries = new Map<number, typeof d.games>();
    for (const g of d.games) { const a = gamesBySeries.get(g.seriesId) ?? []; a.push(g); gamesBySeries.set(g.seriesId, a); }
    return d.series.filter((s) => fearless.has(s.tournament)).map((s) => {
      const gs = gamesBySeries.get(s.id) ?? [];
      const complete = gs.length > 0 && gs.every((g) => picksPerGame.get(g.id) === 10) && gs.map((g) => g.gameNumber).sort((a, b) => a - b).every((n, i) => n === i + 1);
      return { s, n: gs.length, complete };
    }).sort((a, b) => b.s.date.localeCompare(a.s.date));
  }, [d, fearless]);
  const filtered = list.filter(({ s, n }) => (tour === 'all' || s.tournament === tour) && n >= minGames
    && (!teamQ || `${tname.get(s.teamA)} ${tname.get(s.teamB)}`.toLowerCase().includes(teamQ.toLowerCase())));
  const tours = useMemo(() => d.tournaments.filter((t) => fearless.has(t.id)).sort((a, b) => b.startDate.localeCompare(a.startDate)), [d, fearless]);

  const params: RunParams | null = useMemo(() => (seriesId === null ? null : { kind: 'replay', seriesId, weights: setup.weights, model: setup.model, debugError: debugWorkerError() }), [seriesId, setup.weights, setup.model]);
  const { result, error, loading, retry, ms } = useCompute<ReplayResult>(params, 0);
  const r = result && result.seriesId === seriesId ? result : null;
  const game = r?.games[step];

  const tally = useMemo(() => {
    if (!r) return { hits: 0, total: 0, base: 0, top1: 0 };
    let hits = 0, total = 0, base = 0, top1 = 0;
    for (const g of r.games.slice(0, step + 1)) for (const row of g.rows) { total++; if (row.hitRank !== null) hits++; if (row.hitRank === 1) top1++; if (row.baselineTop5.includes(row.actual)) base++; }
    return { hits, total, base, top1 };
  }, [r, step]);

  const erosion: ErosionSeries[] = useMemo(() => {
    if (!r) return [];
    const out: ErosionSeries[] = [];
    for (const side of [0, 1] as const) for (const role of ROLES) {
      const vals = r.games.map((g) => g.poolHealth.find((p) => p.side === side && p.role === role)?.value ?? null);
      const player = r.games.map((g) => g.poolHealth.find((p) => p.side === side && p.role === role)?.player).find(Boolean) ?? '?';
      out.push({ side, role, player, values: vals });
    }
    return out;
  }, [r]);

  const icon = (id: number, size = 28, extra = '') => { const c = byId.get(id); return c ? <span className={`inline-flex rounded-md ${extra}`}><ChampionIcon name={c.name} ckey={c.key} version={data.ddragonVersion} size={size} /></span> : null; };

  return (
    <Page title="Historical Replay" subtitle="Replay a real Fearless series. The model is refit using only games before the series date, then compared with what was actually picked.">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[360px_1fr]">
        <Card title="Choose a series" subtitle={`${filtered.length} of ${list.length} series in detected Fearless tournaments`}>
          <div className="space-y-2">
            <select className={inputCls} value={tour} onChange={(e) => setTour(e.target.value === 'all' ? 'all' : Number(e.target.value))} aria-label="Tournament filter">
              <option value="all">All Fearless tournaments</option>
              {tours.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <input className={inputCls} placeholder="Filter by team" value={teamQ} onChange={(e) => setTeamQ(e.target.value)} aria-label="Team filter" />
              <select className={inputCls} value={minGames} onChange={(e) => setMinGames(Number(e.target.value))} aria-label="Minimum games">
                <option value={1}>any length</option><option value={3}>3+ games</option><option value={4}>4+ games</option><option value={5}>5 games</option>
              </select>
            </div>
          </div>
          <ul className="mt-3 max-h-[560px] space-y-1 overflow-auto pr-1" data-testid="series-list">
            {filtered.slice(0, 300).map(({ s, n, complete }) => (
              <li key={s.id}>
                <button disabled={!complete} onClick={() => { setSeriesId(s.id); setStep(0); }} data-testid="series-item"
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm ring-1 ${seriesId === s.id ? 'bg-amber-400/10 ring-amber-400/50' : 'bg-slate-950/60 ring-slate-800 hover:bg-slate-800'} disabled:cursor-not-allowed disabled:opacity-50`}>
                  <div className="flex justify-between gap-2"><span className="truncate font-medium text-slate-100">{tname.get(s.teamA)} <span className="tabular-nums text-slate-400">{s.scoreA}–{s.scoreB}</span> {tname.get(s.teamB)}</span><span className="shrink-0 text-xs text-slate-500">Bo{s.bestOf}</span></div>
                  <div className="flex justify-between text-xs text-slate-500"><span className="truncate">{d.tournaments.find((t) => t.id === s.tournament)?.name}</span><span className="shrink-0">{complete ? fmtDate(s.date) : 'incomplete data'}</span></div>
                </button>
              </li>
            ))}
            {!filtered.length && <li className="p-3 text-sm text-slate-500">No series match these filters.</li>}
          </ul>
        </Card>

        <div className="space-y-6">
          {seriesId === null && (
            <Card><p className="text-sm text-slate-300">Pick a series on the left. Tip: filter to <b>4+ games</b> to watch both champion pools run down over a long Bo5.</p></Card>
          )}
          {error && <ErrorPanel message={error} onRetry={retry} />}
          {seriesId !== null && !r && !error && (
            <Card><p className="mb-3 text-sm text-slate-400">Refitting features, pick model and Elo on games before the series date…</p><Skeleton className="mb-2 h-10" /><Skeleton className="h-80" /></Card>
          )}
          {r && game && (
            <>
              <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-100" data-testid="replay-banner">
                Model trained only on games before <b>{fmtDate(r.date)}</b> ({r.gamesBefore.toLocaleString()} games; pick model fit on the {r.trainGames.toLocaleString()} most recent Fearless games). {r.tournament} · detected rule: <b>{r.ruleLabel}</b>{r.rule.finalGameReset ? ' + final-game reset' : ''}{ms !== null && !loading ? ` · computed in ${ms.toFixed(0)} ms` : ''}
              </div>
              <Card title={<span>{r.teams[0]} <span className="tabular-nums text-slate-400">{r.score[0]}–{r.score[1]}</span> {r.teams[1]}</span>} subtitle={`Bo${r.bestOf} · ${r.games.length} games played`}
                actions={<div className="flex items-center gap-2">
                  <button className={btnGhost} disabled={step === 0} onClick={() => setStep(step - 1)} aria-label="Previous game">← Prev</button>
                  <div className="flex gap-1" role="tablist">{r.games.map((g, i) => <button key={g.gameNumber} role="tab" aria-selected={i === step} onClick={() => setStep(i)} className={`h-8 w-10 rounded-md text-sm font-semibold ${i === step ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`} data-testid="step">G{g.gameNumber}</button>)}</div>
                  <button className={btnPrimary} disabled={step >= r.games.length - 1} onClick={() => setStep(step + 1)} data-testid="next-game">Next →</button>
                </div>}>
                <div className="mb-4 flex flex-wrap gap-2 text-sm">
                  <Chip tone="accent"><span data-testid="tally">Top-5 hits: {tally.hits}/{tally.total}</span></Chip>
                  <Chip>Top-1 hits: {tally.top1}/{tally.total}</Chip>
                  <Chip>Most-played baseline top-5: {tally.base}/{tally.total}</Chip>
                  <Chip>G{game.gameNumber} · patch {game.patch} · winner {r.teams[game.winnerSide]}</Chip>
                </div>
                <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
                  {([0, 1] as const).map((side) => (
                    <div key={side}>
                      <h3 className={`mb-2 text-sm font-semibold ${side === 0 ? 'text-teamA' : 'text-teamB'}`}>{r.teams[side]}</h3>
                      <table className="w-full text-sm" data-testid="replay-table">
                        <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 font-medium">Role / player</th><th className="font-medium">Predicted top-5</th><th className="font-medium">Actual</th></tr></thead>
                        <tbody>
                          {game.rows.filter((x) => x.side === side).map((row) => (
                            <tr key={row.role} className="border-t border-slate-800" data-testid="replay-row">
                              <td className="py-2 pr-2 text-xs"><div className="font-semibold text-slate-300">{row.role}</div><div className="text-slate-500">{row.player}</div></td>
                              <td className="py-2">
                                <div className="flex gap-1.5">
                                  {row.top5.map((t, i) => (
                                    <div key={t.championId} className={`flex w-11 flex-col items-center rounded-md p-0.5 ${t.championId === row.actual ? 'bg-emerald-500/20 ring-2 ring-emerald-400' : ''}`} title={`${i + 1}. ${byId.get(t.championId)?.name} ${pct(t.p)}`} data-hit={t.championId === row.actual ? 'true' : undefined}>
                                      {icon(t.championId, 28)}
                                      <span className="text-[10px] tabular-nums text-slate-400">{pct(t.p, 0)}</span>
                                    </div>
                                  ))}
                                </div>
                              </td>
                              <td className="py-2">
                                <div className="flex items-center gap-2">
                                  {icon(row.actual, 30)}
                                  <div className="text-xs"><div className="text-slate-200">{byId.get(row.actual)?.name}</div>
                                    {row.hitRank !== null ? <span className="font-semibold text-emerald-300">hit #{row.hitRank}</span> : <span className="text-slate-500">miss</span>}</div>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </Card>
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card title={`Burned before G${game.gameNumber} (${game.burnedBefore.length})`} subtitle={r.rule.mode === 'hard' ? 'Hard Fearless: unavailable to both teams' : 'Soft Fearless: unavailable to the team that picked them'}>
                  {game.burnedBefore.length === 0 ? <p className="text-sm text-slate-500">Game 1 — nothing burned yet.</p> : (
                    <div className="flex flex-wrap gap-1.5" data-testid="replay-burned">
                      {game.burnedBefore.map((b) => { const c = byId.get(b.championId)!; return (
                        <span key={`${b.game}-${b.championId}`} title={`${c.name} — G${b.game} ${r.teams[b.side]}`} className={`rounded-md ring-1 ${b.side === 0 ? 'ring-teamA/50' : 'ring-teamB/50'}`}>
                          <ChampionIcon name={c.name} ckey={c.key} version={data.ddragonVersion} size={26} dim />
                        </span>); })}
                    </div>
                  )}
                </Card>
                <Card title={`Pool health before G${game.gameNumber}`} subtitle="Sum of each player's top-3 still-available champion scores (bar = share of their G1 value)">
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs" data-testid="pool-health">
                    {([0, 1] as const).map((side) => (
                      <div key={side} className="space-y-1.5">
                        {game.poolHealth.filter((p) => p.side === side).map((p) => {
                          const g1 = r.games[0]!.poolHealth.find((x) => x.side === side && x.role === p.role)?.value ?? p.value;
                          const frac = g1 > 0 ? Math.min(1, p.value / g1) : 0;
                          return (
                            <div key={p.role}>
                              <div className="flex justify-between text-slate-400"><span>{p.role} {p.player}</span><span className="tabular-nums">{p.value.toFixed(2)}</span></div>
                              <div className="h-1.5 rounded bg-slate-800"><div className={`h-1.5 rounded ${side === 0 ? 'bg-teamA' : 'bg-teamB'}`} style={{ width: `${frac * 100}%` }} /></div>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
              <Card title="Pool erosion across this series" subtitle="Computed from the actual picks: each player's top-3 score sum among champions still available before each game.">
                <ErosionChart lines={erosion} teamNames={r.teams} />
              </Card>
            </>
          )}
        </div>
      </div>
    </Page>
  );
}
