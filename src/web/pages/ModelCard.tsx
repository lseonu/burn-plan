import { ROLES } from '../../core/schema';
import { useApp } from '../state';
import { Page } from '../components/Layout';
import { Card, Chip } from '../components/ui';
import { pct } from '../lib';

const ks = ['top1', 'top3', 'top5'] as const;

export function ModelCardPage() {
  const { data } = useApp();
  const d = data.dataset;
  const b = data.backtest;
  const g = data.grid;
  const hashOk = b ? b.datasetHash === d.meta.datasetHash : false;
  const tname = new Map(d.tournaments.map((t) => [t.id, t]));
  return (
    <Page title="Model Card" subtitle="What the model is, how it was measured, and where it falls short. Every number here is read from data/backtest.json, data/dataset.json and data/grid-aggregates.json.">
      <Card title="Held-out backtest: pick prediction" subtitle={b ? `Chronological split at ${b.cutoff}. Trained on ${b.trainRange.from} to ${b.trainRange.to}; tested on ${b.testRange.from} to ${b.testRange.to}.` : undefined}>
        {!b ? (
          <p className="rounded-lg bg-slate-950 p-4 text-sm text-slate-300 ring-1 ring-slate-800" data-testid="backtest-missing">Backtest not yet run - <code className="text-emerald-300">npm run backtest</code></p>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-2 text-sm">
              <Chip tone="accent">{b.nSeries} held-out series · {b.nGames} games · {b.nPicks} picks</Chip>
              <Chip>Logit trained on {b.nTrainGames} Fearless games before the cutoff</Chip>
              <Chip tone={hashOk ? 'slate' : 'warn'}>{hashOk ? 'datasetHash matches the loaded dataset' : 'backtest.json was generated from a different dataset - rerun npm run backtest'}</Chip>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm tabular-nums" data-testid="backtest-table">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 font-medium">Role</th><th className="text-right font-medium">Picks</th>
                    {ks.map((k) => <th key={k} colSpan={3} className="text-center font-medium">{k.replace('top', 'Top-')}: model / baseline / Δ</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[...ROLES.map((r) => ({ name: r as string, v: b.perRole[r]!, n: b.perRole[r]!.n })), { name: 'Overall', v: b.overall, n: b.nPicks }].map((row) => (
                    <tr key={row.name} className={`border-t border-slate-800 ${row.name === 'Overall' ? 'font-semibold' : ''}`} data-testid={`row-${row.name}`}>
                      <td className="py-2 text-slate-200">{row.name}</td><td className="text-right text-slate-400">{row.n}</td>
                      {ks.map((k) => {
                        const m = row.v.model[k], base = row.v.baseline[k], diff = m - base;
                        return [
                          <td key={`${k}m`} className="text-right text-slate-100" data-testid={`${row.name}-${k}-model`}>{pct(m)}</td>,
                          <td key={`${k}b`} className="text-right text-slate-400">{pct(base)}</td>,
                          <td key={`${k}d`} className={`pr-3 text-right ${diff >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>{diff >= 0 ? '+' : '−'}{(Math.abs(diff) * 100).toFixed(1)} pp</td>,
                        ];
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">{b.method} Generated {b.generatedAt.slice(0, 16).replace('T', ' ')} UTC.</p>
          </>
        )}
      </Card>

      {g && (() => {
        const cc = g.crossCheck;
        return (
          <Card title="Verified against GRID"
            subtitle="Our Leaguepedia picks compared with the official GRID feed, game by game. Aggregates only; the raw GRID data stays outside this repository.">
            <div className="mb-4 flex flex-wrap gap-2 text-sm">
              <Chip tone="accent">{cc.gamesCompared.toLocaleString()} games compared · {cc.picksCompared.toLocaleString()} player picks</Chip>
              <Chip tone={cc.mismatches === 0 ? 'slate' : 'warn'}>{cc.mismatches.toLocaleString()} mismatches</Chip>
              {cc.gamesCompared < 10 && <Chip tone="warn">Small sample</Chip>}
            </div>
            <table className="w-full text-sm tabular-nums" data-testid="grid-verify">
              <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 font-medium">Measure</th><th className="text-right font-medium">Value</th></tr></thead>
              <tbody>
                {[
                  ['Player picks that agree', cc.agreement === null ? 'n/a' : pct(cc.agreement, 2)],
                  ['Picks compared', cc.picksCompared.toLocaleString()],
                  ['Mismatches', cc.mismatches.toLocaleString()],
                  ['Games compared', `${cc.gamesCompared.toLocaleString()} of ${cc.gridGames.toLocaleString()} GRID games`],
                  ['GRID games with no match in our dataset', cc.unmatchedGridGames.toLocaleString()],
                  ['GRID series aggregated', `${g.meta.seriesProcessed.toLocaleString()} series · ${g.meta.gamesProcessed.toLocaleString()} games`],
                ].map(([label, value]) => (
                  <tr key={label} className="border-t border-slate-800">
                    <td className="py-1.5 text-slate-200">{label}</td><td className="text-right text-slate-100">{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">{cc.method} Generated {g.meta.generatedAt.slice(0, 16).replace('T', ' ')} UTC from {g.meta.source}. {g.meta.license}</p>
          </Card>
        );
      })()}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Data">
          <dl className="grid grid-cols-[140px_1fr] gap-y-2 text-sm">
            <dt className="text-slate-500">Source</dt><dd className="text-slate-200">{d.meta.source} Cargo API (ScoreboardGames, ScoreboardPlayers, MatchSchedule)</dd>
            <dt className="text-slate-500">Date range</dt><dd className="text-slate-200">{d.meta.dateRange.from} to {d.meta.dateRange.to}</dd>
            <dt className="text-slate-500">Fetched</dt><dd className="text-slate-200">{d.meta.fetchedAt}</dd>
            <dt className="text-slate-500">Size</dt><dd className="text-slate-200">{d.games.length.toLocaleString()} games · {d.series.length.toLocaleString()} series · {d.tournaments.length} tournaments · {d.teams.length} teams · {d.players.length} players</dd>
            <dt className="text-slate-500">Dataset hash</dt><dd className="truncate font-mono text-xs text-slate-300">{d.meta.datasetHash}</dd>
            <dt className="text-slate-500">GRID data</dt><dd className="text-slate-200">{g ? `Aggregates only (${g.meta.gamesProcessed.toLocaleString()} games across ${g.meta.seriesProcessed.toLocaleString()} series) from ${g.meta.source}; licensed for the hackathon only and never committed as raw data` : 'Not used (Leaguepedia only) - run npm run grid to add it'}</dd>
            <dt className="text-slate-500">License</dt><dd className="text-slate-300">{d.meta.attribution} <a className="text-amber-300 underline" href="https://lol.fandom.com/" target="_blank" rel="noreferrer">lol.fandom.com</a></dd>
          </dl>
        </Card>
        <Card title="Model">
          <ul className="list-disc space-y-2 pl-5 text-sm text-slate-300">
            <li><b>Proficiency score</b> = wWR·shrunkWR + wComfort·comfort + wMeta·meta, where shrunkWR = (wins + α·p<sub>c</sub>)/(games + α) with p<sub>c</sub> the champion&apos;s recent pro win rate, comfort = log(1 + Σ e<sup>−Δdays/τ</sup>), meta = pick+ban presence over the last two patches.</li>
            <li><b>Pick model</b>: per-role conditional logit over available champions, features shrunkWR, comfort, meta, games in last 60 days and role presence (standardized), fit by gradient ascent with L2 λ=0.01 on Fearless games before the cutoff, each with its rule-specific available set. In the browser the fit uses the 800 most recent Fearless games before the date, for speed.</li>
            <li><b>Bans</b>: sampled without replacement from each team&apos;s recency-weighted ban history, smoothed with meta presence.</li>
            <li><b>Winner</b>: game-level Elo (K=24, start 1500) from the same games.</li>
            <li><b>Simulator</b>: seeded Monte Carlo (mulberry32) of whole series; <b>planner</b>: exact Hungarian assignment of (game, role) slots to champions.</li>
          </ul>
        </Card>
      </div>

      <Card title="Fearless rule detection" subtitle="Rules are inferred from the data: a champion repeating within a series for the same team (within) or for the other team (cross). Hard = no repeats; soft = only cross-team repeats; none = within-team repeats; insufficient = fewer than 5 multi-game series.">
        <div className="max-h-[480px] overflow-auto">
          <table className="w-full text-sm tabular-nums" data-testid="rule-table">
            <thead className="sticky top-0 bg-slate-900"><tr className="text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 font-medium">Tournament</th><th className="font-medium">League</th><th className="text-right font-medium">Series</th><th className="text-right font-medium">Multi-game</th><th className="text-right font-medium">Within</th><th className="text-right font-medium">Cross</th><th className="text-right font-medium">In decider</th><th className="pl-4 font-medium">Label</th></tr></thead>
            <tbody>
              {[...d.ruleDetection].sort((a, b2) => (tname.get(b2.tournament)?.startDate ?? '').localeCompare(tname.get(a.tournament)?.startDate ?? '')).map((r) => (
                <tr key={r.tournament} className="border-t border-slate-800">
                  <td className="py-1.5 text-slate-200">{r.tournamentName}</td><td className="text-slate-400">{r.league}</td>
                  <td className="text-right text-slate-400">{r.seriesCount}</td><td className="text-right text-slate-400">{r.multiGameSeries}</td>
                  <td className="text-right">{r.withinRepeats}</td><td className="text-right">{r.crossRepeats}</td><td className="text-right text-slate-400">{r.deciderOnlyRepeats}</td>
                  <td className="pl-4"><Chip tone={r.label === 'hard' || r.label === 'soft' ? 'accent' : 'slate'}>{r.label}{r.finalGameReset ? ' + reset' : ''}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Known limitations">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-300">
          <li>Drafts react to the opponent: the pick model scores each player against the remaining pool and does not model counter-picks or team compositions.</li>
          <li>No within-game pick order (blind vs counter pick, first-pick priority); the simulator alternates roles in a fixed order.</li>
          <li>Rosters are each team&apos;s most recent lineup before the date; substitutes, role swaps and mid-season transfers can make that wrong.</li>
          <li>Bans are an approximation from each team&apos;s own ban history, not a model of target-banning the opponent.</li>
          <li>Features are frozen at the cutoff in the backtest, so later-season form is not used for later held-out games.</li>
          <li>Elo is game-level and shared across regions, so cross-region strength (international events) is only as good as the international games in the data.</li>
          <li>Pool health and the plan use the proficiency score, which is a heuristic with adjustable weights, not a fitted win model.</li>
        </ul>
      </Card>
    </Page>
  );
}
