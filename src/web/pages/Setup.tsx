import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROLES } from '../../core/schema';
import type { RuleMode } from '../../core/rules';
import { useApp } from '../state';
import { Page } from '../components/Layout';
import { TeamSelect } from '../components/TeamSelect';
import { Card, Chip, btnGhost, btnPrimary, inputCls } from '../components/ui';
import { detectedRuleFor, fmtDate, latestLineup, quickStartPair, teamSummaries } from '../lib';
import { cloud9Matchup } from '../grid';

export function SetupPage() {
  const { data, setup, updateSetup } = useApp();
  const d = data.dataset;
  const nav = useNavigate();
  const teams = useMemo(() => teamSummaries(d, setup.asOf), [d, setup.asOf]);
  const pair = useMemo(() => quickStartPair(d), [d]);
  const c9 = useMemo(() => cloud9Matchup(d), [d]);
  const tname = (id: number | null) => d.teams.find((t) => t.id === id)?.name ?? '—';
  const det = useMemo(() => detectedRuleFor(d, setup.teamA, setup.teamB), [d, setup.teamA, setup.teamB]);
  const same = setup.teamA !== null && setup.teamA === setup.teamB;
  const missing = setup.teamA === null || setup.teamB === null;
  const pname = useMemo(() => new Map(d.players.map((p) => [p.id, p.name])), [d]);

  const chooseTeams = (a: number | null, b: number | null) => {
    const r = detectedRuleFor(d, a, b);
    updateSetup({ teamA: a, teamB: b, ...(setup.ruleSource === 'detected' ? { rule: r.rule } : {}) });
  };
  const quickStart = () => {
    if (!pair) return;
    const r = detectedRuleFor(d, pair[0], pair[1]);
    updateSetup({ teamA: pair[0], teamB: pair[1], bestOf: 5, rule: r.rule, ruleSource: 'detected' });
    nav('/plan');
  };
  // Cloud9 are "Cloud9 Kia" in the GRID data and "Cloud9" in ours.
  const prepVsCloud9 = () => {
    if (!c9) return;
    const r = detectedRuleFor(d, c9.c9, c9.opponent);
    updateSetup({ teamA: c9.c9, teamB: c9.opponent, bestOf: 5, rule: r.rule, ruleSource: 'detected' });
    nav('/plan');
  };
  const evidence = det.row
    ? `Detected from ${det.row.tournamentName}: ${det.row.multiGameSeries} multi-game series, ${det.row.withinRepeats} within-team repeats, ${det.row.crossRepeats} cross-team repeats${det.row.finalGameReset ? ', repeats only in deciding games (final-game reset)' : ''} → ${det.row.label}`
    : 'No rule evidence for these teams; defaulting to hard Fearless.';

  return (
    <Page title="Set up a Fearless series"
      subtitle="Choose two real teams, the format and the Fearless rule. The planner simulates how both champion pools shrink and assigns champions to every game and role.">
      <div className="flex flex-wrap items-center gap-3">
        <Chip tone="accent" ><span data-testid="dataset-chip">{d.games.length.toLocaleString()} games · {d.series.length.toLocaleString()} series · {d.meta.dateRange.from} to {d.meta.dateRange.to} · source: Leaguepedia</span></Chip>
        <Chip>{d.teams.length} teams · {d.champions.length} champions · {d.ruleDetection.filter((r) => r.label === 'hard' || r.label === 'soft').length} Fearless tournaments detected</Chip>
        {c9 && (
          <button className={btnPrimary} onClick={prepVsCloud9} data-testid="quick-start-c9"
            title={`${tname(c9.opponent)} met Cloud9 ${c9.meetings} times in their most recent series`}>
            Cloud9 Kia prep: plan {tname(c9.c9)} vs {tname(c9.opponent)} (Bo5) →
          </button>
        )}
        {pair && (
          <button className={c9 ? btnGhost : btnPrimary} onClick={quickStart} data-testid="quick-start">Try: {tname(pair[0])} vs {tname(pair[1])} (Bo5) →</button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card title="Matchup" subtitle="Team A is the side the plan is written for. Rosters are each team's most recent lineup before the as-of date.">
          <div className="grid grid-cols-2 gap-4">
            <TeamSelect teams={teams} value={setup.teamA} onChange={(id) => chooseTeams(id, setup.teamB)} label="Team A (plan for)" side={0} exclude={setup.teamB} />
            <TeamSelect teams={teams} value={setup.teamB} onChange={(id) => chooseTeams(setup.teamA, id)} label="Team B (opponent)" side={1} exclude={setup.teamA} />
          </div>
          {same && <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-200 ring-1 ring-red-500/40" data-testid="same-team">Team A and Team B are the same team. Choose two different teams to plan a series.</p>}
          <div className="mt-5 grid grid-cols-2 gap-4">
            {([setup.teamA, setup.teamB] as const).map((tid, side) => {
              const sum = teams.find((t) => t.id === tid);
              const lineup = tid !== null ? latestLineup(d, tid, setup.asOf) : {};
              return (
                <div key={side} className="rounded-lg bg-slate-950/60 p-3 ring-1 ring-slate-800">
                  <div className="mb-2 flex items-center justify-between text-sm">
                    <span className={`font-semibold ${side === 0 ? 'text-teamA' : 'text-teamB'}`}>{tname(tid)}</span>
                    {sum && sum.games < 10 && <Chip tone="warn">Low sample: {sum.games} games</Chip>}
                  </div>
                  <ul className="space-y-1 text-sm">
                    {ROLES.map((r) => (
                      <li key={r} className="flex justify-between"><span className="text-slate-500">{r}</span>
                        <span className={lineup[r] === undefined ? 'text-orange-300' : 'text-slate-200'}>{lineup[r] !== undefined ? pname.get(lineup[r]!) : 'no player in latest roster'}</span></li>
                    ))}
                  </ul>
                  {sum && <p className="mt-2 text-xs text-slate-500">Lineup from {fmtDate(sum.lastDate)}</p>}
                </div>
              );
            })}
          </div>
        </Card>

        <Card title="Format and rules">
          <div className="space-y-5">
            <div>
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400">Series length</span>
              <div className="inline-flex rounded-lg bg-slate-950 p-1 ring-1 ring-slate-700">
                {([3, 5] as const).map((bo) => (
                  <button key={bo} onClick={() => updateSetup({ bestOf: bo })} data-testid={`bo-${bo}`}
                    className={`rounded-md px-4 py-1.5 text-sm font-semibold ${setup.bestOf === bo ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'}`}>Bo{bo}</button>
                ))}
              </div>
            </div>
            <div>
              <span className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-400">Fearless rule
                {setup.ruleSource === 'detected' ? <Chip tone="accent">detected</Chip> : <Chip>user override</Chip>}
              </span>
              <div className="inline-flex rounded-lg bg-slate-950 p-1 ring-1 ring-slate-700">
                {(['hard', 'soft', 'none'] as RuleMode[]).map((m) => (
                  <button key={m} onClick={() => updateSetup({ rule: { ...setup.rule, mode: m, finalGameReset: m === 'none' ? false : setup.rule.finalGameReset }, ruleSource: 'user' })} data-testid={`rule-${m}`}
                    className={`rounded-md px-4 py-1.5 text-sm font-semibold capitalize ${setup.rule.mode === m ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'}`}>{m}</button>
                ))}
              </div>
              <label className="mt-2 flex items-center gap-2 text-sm text-slate-300">
                <input type="checkbox" className="accent-amber-400" checked={setup.rule.finalGameReset} disabled={setup.rule.mode === 'none'}
                  onChange={(e) => updateSetup({ rule: { ...setup.rule, finalGameReset: e.target.checked }, ruleSource: 'user' })} />
                Final-game reset (no burns in the deciding game)
              </label>
              <p className="mt-2 rounded-lg bg-slate-950/60 p-2 text-xs text-slate-400 ring-1 ring-slate-800" title={evidence} data-testid="rule-evidence"><b className="text-slate-300">Evidence:</b> {evidence}</p>
              {setup.ruleSource === 'user' && <button className="mt-1 text-xs text-amber-300 underline" onClick={() => updateSetup({ rule: det.rule, ruleSource: 'detected' })}>Reset to detected rule</button>}
              <p className="mt-2 text-xs text-slate-500"><b className="text-slate-400">Hard:</b> a champion picked by either team is gone for both. <b className="text-slate-400">Soft:</b> only your own earlier picks are gone.</p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="text-xs text-slate-400">As-of date<input type="date" className={`${inputCls} mt-1`} value={setup.asOf} onChange={(e) => e.target.value && updateSetup({ asOf: e.target.value })} /></label>
              <label className="text-xs text-slate-400">Seed<input type="number" className={`${inputCls} mt-1`} value={setup.seed} onChange={(e) => updateSetup({ seed: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} /></label>
              <label className="text-xs text-slate-400">Simulations<select className={`${inputCls} mt-1`} value={setup.sims} onChange={(e) => updateSetup({ sims: Number(e.target.value) })}>{[500, 1000, 2000, 5000].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
            </div>
            <p className="text-xs text-slate-500">The model only uses games before the as-of date (default: the day after the last game in the dataset).</p>
          </div>
        </Card>
      </div>
      <div className="flex items-center gap-3">
        <button className={btnPrimary} disabled={same || missing} onClick={() => nav('/plan')} data-testid="plan-series">Plan series →</button>
        <button className={btnGhost} disabled={same || missing} onClick={() => nav('/ledger')}>Open Live Ledger</button>
        {same && <span className="text-sm text-red-300">Pick two different teams first.</span>}
      </div>
    </Page>
  );
}
