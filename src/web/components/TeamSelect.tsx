import { useMemo, useState } from 'react';
import type { TeamSummary } from '../lib';
import { fmtDate, inputClsSmall } from './teamSelectStyles';

export function TeamSelect({ teams, value, onChange, label, side, exclude }: { teams: TeamSummary[]; value: number | null; onChange: (id: number) => void; label: string; side: 0 | 1; exclude?: number | null }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const cur = teams.find((t) => t.id === value);
  const list = useMemo(() => {
    const n = q.toLowerCase();
    return teams.filter((t) => !n || t.name.toLowerCase().includes(n) || t.region.toLowerCase().includes(n)).slice(0, 40);
  }, [q, teams]);
  return (
    <div className="relative">
      <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400">
        <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${side === 0 ? 'bg-teamA' : 'bg-teamB'}`} />{label}
      </label>
      <input className={inputClsSmall} placeholder="Search team or region" value={open ? q : cur ? cur.name : ''} aria-label={label} data-testid={`team-select-${side}`}
        onFocus={() => { setOpen(true); setQ(''); }} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={(e) => setQ(e.target.value)} />
      {cur && !open && <p className="mt-1 text-xs text-slate-500">{cur.region} · {cur.games} games in dataset · last played {fmtDate(cur.lastDate)}</p>}
      {open && (
        <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-xl">
          {list.map((t) => (
            <li key={t.id}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); onChange(t.id); setOpen(false); }}
                className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-800 ${t.id === exclude ? 'text-slate-500' : 'text-slate-100'}`}>
                <span className="truncate">{t.name}{t.id === exclude && ' (other side)'}</span>
                <span className="shrink-0 text-xs text-slate-500">{t.region} · {t.games} g</span>
              </button>
            </li>
          ))}
          {!list.length && <li className="px-2 py-1 text-sm text-slate-500">No team matches</li>}
        </ul>
      )}
    </div>
  );
}
