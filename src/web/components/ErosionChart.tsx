/** Hand-rolled SVG line chart: expected pool health per player across the games of a series. */
import { useMemo, useState } from 'react';
import type { Role } from '../../core/schema';
import { ROLE_SHORT } from '../lib';

export interface ErosionSeries { side: 0 | 1; role: Role; player: string; values: (number | null)[] }

const COLORS = ['#0ea5e9', '#ec4899'] as const;
const DASH: Record<Role, string> = { TOP: '', JUNGLE: '7 4', MID: '2 4', BOT: '10 4 2 4', SUPPORT: '4 4' };
const W = 780, H = 320, M = { l: 52, r: 150, t: 20, b: 40 };

export interface Drop { idx: number; game: number; pct: number }
/** Largest single-step relative drop for a series of values; null if none. */
export function largestDrop(values: (number | null)[]): Drop | null {
  let best: Drop | null = null;
  for (let i = 1; i < values.length; i++) {
    const a = values[i - 1], b = values[i];
    if (a === null || a === undefined || b === null || b === undefined || a <= 0) continue;
    const pct = (a - b) / a;
    if (!best || pct > best.pct) best = { idx: i, game: i + 1, pct };
  }
  return best;
}

export function ErosionChart({ lines, teamNames, title = 'Pool erosion' }: { lines: ErosionSeries[]; teamNames: [string, string]; title?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const n = Math.max(1, ...lines.map((l) => l.values.length));
  const all = lines.flatMap((l) => l.values.filter((v): v is number => v !== null));
  const maxY = Math.max(1, ...all);
  const minY = all.length ? Math.min(...all) : 0;
  const span = Math.max(0.5, maxY - minY);
  const yMin = Math.max(0, Math.floor((minY - span * 0.25) * 2) / 2);
  const yMax = Math.ceil((maxY + span * 0.1) * 2) / 2;
  const x = (i: number) => M.l + (n === 1 ? (W - M.l - M.r) / 2 : (i * (W - M.l - M.r)) / (n - 1));
  const y = (v: number) => M.t + (1 - (v - yMin) / (yMax - yMin)) * (H - M.t - M.b);
  const ticks = useMemo(() => { const step = (yMax - yMin) / 4; return [0, 1, 2, 3, 4].map((k) => yMin + k * step); }, [yMax, yMin]);

  const drops = lines.map((l) => { const d = largestDrop(l.values); return d && d.pct > 0.25 ? d : null; });
  const anyDrop = drops.some(Boolean);

  // end labels, de-overlapped
  const ends = lines.map((l, i) => {
    let last = l.values.length - 1;
    while (last > 0 && l.values[last] === null) last--;
    return { i, yy: y(l.values[last] ?? 0), label: `${ROLE_SHORT[l.role]} ${l.player}` };
  }).sort((a, b) => a.yy - b.yy);
  for (let k = 1; k < ends.length; k++) if (ends[k]!.yy - ends[k - 1]!.yy < 12) ends[k]!.yy = ends[k - 1]!.yy + 12;
  const key = (l: ErosionSeries) => `${l.side}:${l.role}`;

  return (
    <figure data-testid="erosion" className="w-full">
      <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="font-semibold text-slate-100">{title}</span>
        <span className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
          {teamNames.map((t, s) => (
            <span key={t + s} className="inline-flex items-center gap-1.5"><svg width="22" height="6" aria-hidden><line x1="0" x2="22" y1="3" y2="3" stroke={COLORS[s]} strokeWidth="2" /></svg>{t}</span>
          ))}
          <span>Line style = role (solid TOP, long dash JNG, dots MID, dash-dot BOT, short dash SUP)</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${title}: expected pool health (sum of top-3 available champion scores) for 10 players across games 1 to ${n}`}
        onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="#1e293b" strokeWidth="1" />
            <text x={M.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#64748b">{t.toFixed(1)}</text>
          </g>
        ))}
        {Array.from({ length: n }, (_, i) => (
          <text key={i} x={x(i)} y={H - M.b + 18} textAnchor="middle" fontSize="11" fill="#94a3b8">G{i + 1}</text>
        ))}
        <text x={(M.l + W - M.r) / 2} y={H - 4} textAnchor="middle" fontSize="11" fill="#64748b">Game in series</text>
        <text x={14} y={(M.t + H - M.b) / 2} textAnchor="middle" fontSize="11" fill="#64748b" transform={`rotate(-90 14 ${(M.t + H - M.b) / 2})`}>Pool health (top-3 score sum)</text>
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={H - M.b} stroke="#475569" strokeWidth="1" />}
        {lines.map((l) => {
          const pts = l.values.map((v, i) => (v === null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).join(' ');
          const dimmed = focus !== null && focus !== key(l);
          return (
            <polyline key={key(l)} points={pts} fill="none" stroke={COLORS[l.side]} strokeWidth={focus === key(l) ? 3 : 2} strokeDasharray={DASH[l.role]}
              strokeLinejoin="round" strokeLinecap="round" opacity={dimmed ? 0.2 : 0.95} data-player={l.player}
              onMouseEnter={() => setFocus(key(l))} onMouseLeave={() => setFocus(null)} />
          );
        })}
        {drops.map((d, i) => {
          const l = lines[i]!;
          if (!d) return null;
          const v = l.values[d.idx]!;
          return (
            <g key={`drop-${i}`} data-testid="drop-annotation">
              <circle cx={x(d.idx)} cy={y(v)} r="5" fill="#0f172a" stroke={COLORS[l.side]} strokeWidth="2" />
              <text x={x(d.idx) + 7} y={y(v) - 7} fontSize="10" fill="#e2e8f0">{`${l.player} −${Math.round(d.pct * 100)}%`}</text>
            </g>
          );
        })}
        {ends.map((e) => {
          const l = lines[e.i]!;
          return <text key={`end-${e.i}`} x={W - M.r + 8} y={e.yy + 4} fontSize="10.5" fill="#cbd5e1" opacity={focus && focus !== key(l) ? 0.3 : 1}>
            <tspan fill={COLORS[l.side]}>■ </tspan>{e.label}
          </text>;
        })}
        {Array.from({ length: n }, (_, i) => (
          <rect key={`hit-${i}`} x={x(i) - (W - M.l - M.r) / Math.max(1, n - 1) / 2} y={M.t} width={(W - M.l - M.r) / Math.max(1, n - 1)} height={H - M.t - M.b}
            fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
        {hover !== null && (() => {
          const rows = lines.map((l) => ({ l, v: l.values[hover] })).filter((r) => r.v !== null && r.v !== undefined).sort((a, b) => (b.v as number) - (a.v as number));
          const bx = x(hover) > W / 2 ? x(hover) - 196 : x(hover) + 12;
          return (
            <g pointerEvents="none">
              <rect x={bx} y={M.t} width="184" height={22 + rows.length * 14} rx="6" fill="#020617" stroke="#334155" />
              <text x={bx + 10} y={M.t + 15} fontSize="11" fontWeight="600" fill="#f1f5f9">Game {hover + 1}: expected pool health</text>
              {rows.map((r, k) => (
                <text key={k} x={bx + 10} y={M.t + 30 + k * 14} fontSize="10.5" fill="#cbd5e1">
                  <tspan fill={COLORS[r.l.side]}>■ </tspan>{`${ROLE_SHORT[r.l.role]} ${r.l.player}`}<tspan x={bx + 174} textAnchor="end">{(r.v as number).toFixed(2)}</tspan>
                </text>
              ))}
            </g>
          );
        })()}
      </svg>
      {yMin > 0 && <p className="mt-1 text-xs text-slate-500">Y axis starts at {yMin.toFixed(1)}, not 0, so small declines are visible.</p>}
      {!anyDrop && <p className="mt-1 text-xs text-slate-400" data-testid="no-drop">No sharp drop-offs (no player loses more than 25% of pool health in a single game).</p>}
      {anyDrop && <p className="mt-1 text-xs text-slate-400">Circles mark each player&apos;s largest single-game drop when it exceeds 25%.</p>}
      <details className="mt-2 text-xs text-slate-400">
        <summary className="cursor-pointer select-none text-slate-400 hover:text-slate-200">Table view</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead><tr className="text-slate-500"><th className="py-1">Player</th>{Array.from({ length: n }, (_, i) => <th key={i} className="text-right">G{i + 1}</th>)}</tr></thead>
          <tbody>{lines.map((l) => (
            <tr key={key(l)} className="border-t border-slate-800"><td className="py-1">{teamNames[l.side]} · {ROLE_SHORT[l.role]} {l.player}</td>{l.values.map((v, i) => <td key={i} className="text-right">{v === null ? '—' : v.toFixed(2)}</td>)}</tr>
          ))}</tbody>
        </table>
      </details>
    </figure>
  );
}
