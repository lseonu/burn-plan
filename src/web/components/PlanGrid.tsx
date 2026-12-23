import { useMemo, useState } from 'react';
import type { PlanResult } from '../../core/pipeline';
import type { PlanCell } from '../../core/plan';
import { ROLES } from '../../core/schema';
import { ChampionIcon, LabelBadge } from './ui';
import { useApp } from '../state';
import { pct } from '../lib';
import { blindPickLine, gridChampionIndex } from '../grid';

export function BadgeLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
      <span className="inline-flex items-center gap-1.5"><LabelBadge label="spend" /> use it in the next game</span>
      <span className="inline-flex items-center gap-1.5"><LabelBadge label="save" /> hold it for a later game</span>
      <span className="inline-flex items-center gap-1.5"><LabelBadge label="deny" /> pick it to take it from the opponent (hard Fearless)</span>
    </div>
  );
}

export function PlanGrid({ result }: { result: PlanResult }) {
  const { data } = useApp();
  const champ = (idx: number) => data.dataset.champions.find((c) => c.id === result.championIds[idx]);
  const gridChampions = useMemo(() => gridChampionIndex(data.grid), [data.grid]);
  const [sel, setSel] = useState<{ g: number; r: number } | null>(null);
  const cells = result.plan.cells;
  const selected: PlanCell | null = sel ? cells[sel.g]?.[sel.r] ?? null : null;
  if (!cells.length) return <p className="text-sm text-slate-400">Series decided — nothing left to plan.</p>;
  return (
    <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[1fr_300px]">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] table-fixed border-separate border-spacing-1" data-testid="plan-grid">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate-400">
              <th className="w-24 px-2 py-1 font-medium">Game</th>
              {ROLES.map((r) => (
                <th key={r} className="px-2 py-1 font-medium">{r}<span className="block text-[11px] normal-case tracking-normal text-slate-500">{result.teams[0].roster[r]?.name ?? 'no player'}</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cells.map((row, gi) => {
              const g = row[0]!.game;
              return (
                <tr key={g}>
                  <th className="rounded-lg bg-slate-900 px-2 py-2 text-left align-middle">
                    <div className="text-sm font-semibold text-slate-100">G{g}</div>
                    <div className="text-[11px] text-slate-400" data-testid="p-played">P(played) {pct(result.pGamePlayed[g] ?? 0, 0)}</div>
                    <div className="mt-1 h-1 rounded bg-slate-800"><div className="h-1 rounded bg-amber-400" style={{ width: `${(result.pGamePlayed[g] ?? 0) * 100}%` }} /></div>
                  </th>
                  {row.map((cell, ri) => {
                    const c = cell.champ !== undefined ? champ(cell.champ) : undefined;
                    const isSel = sel?.g === gi && sel?.r === ri;
                    return (
                      <td key={ri} className="p-0 align-top">
                        <button data-testid="plan-cell" onClick={() => setSel(isSel ? null : { g: gi, r: ri })}
                          className={`flex h-16 w-full items-center gap-2 rounded-lg px-2 text-left ring-1 transition ${isSel ? 'bg-slate-800 ring-amber-400' : 'bg-slate-900 ring-slate-800 hover:bg-slate-800 hover:ring-slate-600'}`}>
                          {c ? (
                            <>
                              <ChampionIcon name={c.name} ckey={c.key} version={data.ddragonVersion} size={36} />
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-medium text-slate-100">{c.name}</span>
                                {cell.label && <LabelBadge label={cell.label} />}
                              </span>
                            </>
                          ) : <span className="text-xs text-slate-500">{cell.message ?? '—'}</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <aside className="rounded-xl border border-slate-800 bg-slate-950/60 p-4" data-testid="cell-detail">
        {!selected && <p className="text-sm text-slate-400">Select a cell to see why the planner chose that champion, with three backups.</p>}
        {selected && (() => {
          const c = selected.champ !== undefined ? champ(selected.champ) : undefined;
          return (
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-3">
                {c && <ChampionIcon name={c.name} ckey={c.key} version={data.ddragonVersion} size={44} />}
                <div>
                  <div className="font-semibold text-slate-100">G{selected.game} · {selected.role} · {selected.player ?? '—'}</div>
                  <div className="flex items-center gap-2 text-slate-300">{c?.name ?? selected.message}{selected.label && <LabelBadge label={selected.label} />}</div>
                </div>
              </div>
              {selected.reason && <p className="rounded-lg bg-slate-900 p-3 text-slate-300" data-testid="cell-reason">{selected.reason}</p>}
              {(() => {
                const blind = c ? blindPickLine(gridChampions.get(c.key)) : null;
                if (!blind) return null;
                return (
                  <p className="rounded-lg bg-slate-900 p-3 text-xs text-slate-300" data-testid="cell-grid">
                    <b className="text-slate-200">Blind-pick rate (GRID):</b> {blind.text}
                    {blind.smallSample && <span className="ml-1 text-amber-300">small sample</span>}
                    <span className="mt-1 block text-slate-500">Share of this champion&apos;s picks taken in the first pick rotation (B1,R1,R2,B2,B3,R3), from official GRID data.</span>
                  </p>
                );
              })()}
              {selected.weight !== undefined && (
                <dl className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded bg-slate-900 p-2"><dt className="text-slate-500">own value</dt><dd className="font-semibold tabular-nums text-slate-200">{selected.own?.toFixed(2)}</dd></div>
                  <div className="rounded bg-slate-900 p-2"><dt className="text-slate-500">denial</dt><dd className="font-semibold tabular-nums text-slate-200">{selected.denial?.toFixed(2)}</dd></div>
                  <div className="rounded bg-slate-900 p-2"><dt className="text-slate-500">weight</dt><dd className="font-semibold tabular-nums text-slate-200">{selected.weight.toFixed(2)}</dd></div>
                </dl>
              )}
              <div>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Backups</h3>
                <ol className="space-y-2" data-testid="backups">
                  {selected.backups.map((b) => {
                    const bc = champ(b.champ);
                    return (
                      <li key={b.champ} className="flex items-start gap-2 rounded-lg bg-slate-900 p-2">
                        {bc && <ChampionIcon name={bc.name} ckey={bc.key} version={data.ddragonVersion} size={28} />}
                        <div className="min-w-0"><div className="font-medium text-slate-200">{b.championName} <span className="text-xs tabular-nums text-slate-500">weight {b.weight.toFixed(2)}</span></div><div className="text-xs text-slate-400">{b.reason}</div></div>
                      </li>
                    );
                  })}
                  {!selected.backups.length && <li className="text-xs text-slate-500">No backups available.</li>}
                </ol>
              </div>
            </div>
          );
        })()}
      </aside>
    </div>
  );
}
