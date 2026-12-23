import { useState, type ReactNode } from 'react';
import { championInitials } from '../../core/champions';
import type { PlanLabel } from '../../core/plan';

export function ChampionIcon({ name, ckey, version, size = 32, dim = false, title }: { name: string; ckey: string; version: string; size?: number; dim?: boolean; title?: string }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };
  if (failed || !ckey) {
    return (
      <span title={`${name} (icon unavailable)`} data-testid="icon-fallback" style={{ ...style, fontSize: Math.max(10, size * 0.36) }}
        className={`inline-flex shrink-0 items-center justify-center rounded-md bg-slate-700 font-semibold text-slate-200 ring-1 ring-slate-600 ${dim ? 'opacity-40' : ''}`}>
        {championInitials(name)}
      </span>
    );
  }
  return (
    <img src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${ckey}.png`} alt={name} title={title ?? name} width={size} height={size}
      loading="lazy" onError={() => setFailed(true)} style={style}
      className={`shrink-0 rounded-md ring-1 ring-slate-700 ${dim ? 'opacity-40 grayscale' : ''}`} />
  );
}

const LABEL_STYLE: Record<PlanLabel, string> = {
  spend: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40',
  save: 'bg-amber-400/15 text-amber-200 ring-amber-400/40',
  deny: 'bg-violet-500/20 text-violet-200 ring-violet-400/50',
};
export function LabelBadge({ label }: { label: PlanLabel }) {
  return <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${LABEL_STYLE[label]}`}>{label}</span>;
}

export function Card({ title, subtitle, children, actions, className = '' }: { title?: ReactNode; subtitle?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-slate-800 bg-slate-900/70 p-5 shadow-sm ${className}`}>
      {(title || actions) && (
        <header className="mb-4 flex items-start justify-between gap-4">
          <div>
            {title && <h2 className="text-base font-semibold text-slate-100">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-sm text-slate-400">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-slate-800 ${className}`} />;
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" data-testid="worker-error" className="flex items-start justify-between gap-4 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
      <div><p className="font-semibold text-red-100">Computation failed</p><p className="mt-1">{message}</p></div>
      {onRetry && <button onClick={onRetry} className="rounded-md bg-red-500/20 px-3 py-1.5 font-medium text-red-100 ring-1 ring-red-400/50 hover:bg-red-500/30">Retry</button>}
    </div>
  );
}

export function Chip({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'accent' | 'warn' }) {
  const t = tone === 'accent' ? 'bg-amber-400/10 text-amber-200 ring-amber-400/30' : tone === 'warn' ? 'bg-orange-500/15 text-orange-200 ring-orange-400/40' : 'bg-slate-800 text-slate-300 ring-slate-700';
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${t}`}>{children}</span>;
}

export function Slider({ label, value, min, max, step, onChange, hint }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="flex justify-between text-slate-300"><span title={hint}>{label}</span><span className="tabular-nums text-slate-400">{value.toFixed(step < 1 ? 2 : 0)}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-amber-400" aria-label={label} />
    </label>
  );
}

export function TeamDot({ side }: { side: 0 | 1 }) {
  return <span className={`inline-block h-2.5 w-2.5 rounded-full ${side === 0 ? 'bg-teamA' : 'bg-teamB'}`} aria-hidden />;
}

export const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40';
export const btnPrimary = `${btn} bg-amber-400 text-slate-950 hover:bg-amber-300`;
export const btnGhost = `${btn} bg-slate-800 text-slate-200 ring-1 ring-slate-700 hover:bg-slate-700`;
export const inputCls = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400';
