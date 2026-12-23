/** Cloud9 Kia (and opponent) draft tendencies from the GRID aggregates. */
import type { GridChampionCount, GridTeam } from '../data';
import { Card, ChampionIcon, Chip } from './ui';
import { useApp } from '../state';

function CountTable({ title, rows, version }: { title: string; rows: GridChampionCount[]; version: string }) {
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</h3>
      {rows.length === 0 ? <p className="text-sm text-slate-500">No draft actions in the GRID data.</p> : (
        <table className="w-full text-sm tabular-nums">
          <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 font-medium">Champion</th><th className="text-right font-medium">Count</th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.champion} className="border-t border-slate-800">
                <td className="py-1"><span className="flex items-center gap-2"><ChampionIcon name={c.name} ckey={c.champion} version={version} size={20} />{c.name}</span></td>
                <td className="text-right">{c.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function GridTeamCard({ team, label }: { team: GridTeam; label?: string }) {
  const { data } = useApp();
  return (
    <Card title={<span>{team.team}{label ? ` · ${label}` : ''}</span>}
      subtitle={`${team.series} series · ${team.games} games of official GRID data`}>
      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <Chip tone="accent">n = {team.games} games</Chip>
        {team.games < 10 && <Chip tone="warn">Small sample</Chip>}
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <CountTable title="Ban targets" rows={team.banTargets} version={data.ddragonVersion} />
        <CountTable title="First-rotation priorities" rows={team.firstRotationPicks} version={data.ddragonVersion} />
      </div>
    </Card>
  );
}
