import { useMemo, useState } from 'react';
import type { ScoutResult } from '../../core/pipeline';
import { useApp, debugWorkerError } from '../state';
import { useCompute } from '../useCompute';
import type { RunParams } from '../protocol';
import { Page } from '../components/Layout';
import { TeamSelect } from '../components/TeamSelect';
import { Card, ChampionIcon, Chip, ErrorPanel, Skeleton, inputCls } from '../components/ui';
import { detectedRuleFor, fmtDate, pct, teamSummaries } from '../lib';
import { cloud9Matchup, gridTeam } from '../grid';
import { GridTeamCard } from '../components/GridTeamCard';
import { toCsv } from '../csv';

const SCOUTING_COLUMNS = ['role', 'player', 'champion', 'games', 'wins', 'shrunk_wr', 'last_played', 'score', 'above_threshold'];

export function ScoutingPage() {
  const { data, setup } = useApp();
  const d = data.dataset;
  const [teamId, setTeamId] = useState<number | null>(setup.teamB ?? setup.teamA);
  const [asOf, setAsOf] = useState(setup.asOf);
  const teams = useMemo(() => teamSummaries(d, asOf), [d, asOf]);
  const byId = useMemo(() => new Map(d.champions.map((c) => [c.id, c])), [d]);
  // opponent for the G5 pool-health simulation: the team's most recent opponent before asOf
  const opponent = useMemo(() => {
    if (teamId === null) return null;
    const s = d.series.filter((x) => x.date < asOf && (x.teamA === teamId || x.teamB === teamId)).sort((a, b) => b.date.localeCompare(a.date))[0];
    return s ? (s.teamA === teamId ? s.teamB : s.teamA) : null;
  }, [d, teamId, asOf]);
  const params: RunParams | null = useMemo(() => teamId === null ? null : {
    kind: 'scout', teamId, opponentId: opponent, asOf, rule: detectedRuleFor(d, teamId, opponent).rule, weights: setup.weights, model: setup.model, debugError: debugWorkerError(),
  }, [teamId, opponent, asOf, d, setup.weights, setup.model]);
  const { result, error, loading, retry } = useCompute<ScoutResult>(params, 100);
  const r = result && result.team.teamId === teamId ? result : null;
  const c9 = useMemo(() => cloud9Matchup(d), [d]);
  const c9Grid = useMemo(() => gridTeam(data.grid, 'Cloud9'), [data.grid]);
  const c9OpponentName = c9 ? d.teams.find((t) => t.id === c9.opponent)?.name ?? '' : '';
  const c9OpponentGrid = useMemo(() => (c9OpponentName ? gridTeam(data.grid, c9OpponentName) : null), [data.grid, c9OpponentName]);

  return (
    <Page title="Scouting Sheet" subtitle="Each player's champion pool as of a date, with a Fearless pool-depth score."
      actions={r && <div className="flex gap-2">
        <button type="button" className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800" onClick={() => {
          const rows = r.players.flatMap((p) => p.champions.map((c) => ({
            role: p.role,
            player: p.player,
            champion: byId.get(c.championId)?.name ?? null,
            games: c.games,
            wins: c.wins,
            shrunk_wr: c.shrunkWR,
            last_played: c.lastPlayed,
            score: c.score,
            above_threshold: c.score >= r.threshold ? 'true' : 'false',
          })));
          const blob = new Blob([toCsv(rows, SCOUTING_COLUMNS)], { type: 'text/csv;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          const team = r.team.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'team';
          link.href = url;
          link.download = `scouting-${team}-${r.asOf}.csv`;
          document.body.append(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 0);
        }}>Download CSV</button>
        <button type="button" className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800" onClick={() => window.print()}>Print</button>
      </div>}>
      <Card>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_200px]">
          <TeamSelect teams={teams} value={teamId} onChange={setTeamId} label="Team" side={1} />
          <label className="text-xs font-medium uppercase tracking-wide text-slate-400">As-of date<input type="date" className={`${inputCls} mt-1`} value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} /></label>
        </div>
      </Card>
      {c9Grid && (
        <section className="space-y-4" data-testid="grid-c9">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-lg font-semibold text-slate-100">Cloud9 Kia</h2>
            <span className="text-sm text-slate-400">Draft tendencies from official GRID esports data ({data.grid?.meta.gamesProcessed.toLocaleString()} games across {data.grid?.meta.seriesProcessed.toLocaleString()} series), aggregated locally; no raw GRID data is stored in this app.</span>
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <GridTeamCard team={c9Grid} label="self-scout: what opponents can read about us" />
            {c9OpponentGrid && <GridTeamCard team={c9OpponentGrid} label={`opponent: met ${c9?.meetings} times recently`} />}
          </div>
        </section>
      )}
      {error && <ErrorPanel message={error} onRetry={retry} />}
      {!r && !error && teamId !== null && <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-56" />)}</div>}
      {r && (
        <>
          <div className="flex flex-wrap gap-2 text-sm">
            <Chip tone="accent">{r.team.name} · {r.team.region} · {r.team.games} games before {r.asOf}</Chip>
            {r.team.games < 10 && <Chip tone="warn">Low sample: {r.team.games} games</Chip>}
            <Chip>Depth = champions with score ≥ {r.threshold.toFixed(2)}</Chip>
            <Chip>G5 pool health simulated vs most recent opponent {r.opponent ?? '(none)'}, Bo5, {r.rule.mode} Fearless</Chip>
            {loading && <Chip>Updating…</Chip>}
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {r.players.map((p) => (
              <Card key={p.role} title={<span>{p.role} · {p.player}</span>} subtitle={p.playerId === null ? 'No player in the latest roster for this role.' : `${p.totalGames} games before ${r.asOf} on ${p.champions.length} champions`}
                actions={p.playerId !== null && <div className="text-right text-xs text-slate-400" data-testid="depth"><div><span className="text-lg font-bold text-slate-100">{p.depth}</span> deep</div><div>G5 health {p.healthG5 === null ? '—' : p.healthG5.toFixed(2)}</div></div>}>
                {p.champions.length === 0 ? <p className="text-sm text-slate-500">No champion history before this date.</p> : (
                  <div className="max-h-80 overflow-auto">
                    <table className="w-full text-sm tabular-nums" data-testid="scout-table">
                      <thead className="sticky top-0 bg-slate-900"><tr className="text-left text-xs text-slate-500"><th className="py-1 font-medium">Champion</th><th className="text-right font-medium">Games</th><th className="text-right font-medium">Shrunk WR</th><th className="text-right font-medium">Last played</th><th className="text-right font-medium">Score</th></tr></thead>
                      <tbody>
                        {p.champions.map((c) => { const ch = byId.get(c.championId); return (
                          <tr key={c.championId} className={`border-t border-slate-800 ${c.score >= r.threshold ? '' : 'text-slate-500'}`}>
                            <td className="py-1"><span className="flex items-center gap-2">{ch && <ChampionIcon name={ch.name} ckey={ch.key} version={data.ddragonVersion} size={20} />}{ch?.name}</span></td>
                            <td className="text-right">{c.games}</td><td className="text-right">{pct(c.shrunkWR)}</td><td className="text-right">{fmtDate(c.lastPlayed ?? '')}</td><td className="text-right font-medium">{c.score.toFixed(2)}</td>
                          </tr>); })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}
