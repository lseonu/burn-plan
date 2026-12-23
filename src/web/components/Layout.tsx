import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';

export const RIOT_DISCLAIMER = "Burn Plan isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.";

const HOME_HREF = '#/';

const NAV = [
  ['/', 'Setup'], ['/plan', 'Plan'], ['/ledger', 'Live Ledger'], ['/replay', 'Replay'], ['/scouting', 'Scouting'], ['/model', 'Model Card'],
] as const;

export function Header({ nav = true }: { nav?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1640px] items-center justify-between gap-6 px-6 py-3">
        {/* The header also renders outside the router (loading and error screens), so this is a plain link to the HashRouter home. */}
        <a href={HOME_HREF} className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={32} height={32} className="rounded-lg" />
          <div>
            <div className="text-base font-bold tracking-tight text-slate-50">Burn Plan</div>
            <div className="text-xs text-slate-400">Plan the whole Fearless series, not just the next pick</div>
          </div>
        </a>
        {nav && (
          <nav className="flex flex-wrap gap-1 text-sm" aria-label="Main">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/'}
                className={({ isActive }) => `rounded-lg px-3 py-1.5 font-medium transition ${isActive ? 'bg-amber-400/15 text-amber-200 ring-1 ring-amber-400/40' : 'text-slate-300 hover:bg-slate-800 hover:text-slate-100'}`}>
                {label}
              </NavLink>
            ))}
          </nav>
        )}
      </div>
    </header>
  );
}

export function Footer({ attribution, gridNote }: { attribution?: string; gridNote?: string }) {
  return (
    <footer className="mt-12 border-t border-slate-800 bg-slate-950">
      <div className="mx-auto max-w-[1640px] space-y-2 px-6 py-6 text-xs leading-relaxed text-slate-500">
        <p data-testid="riot-disclaimer">{RIOT_DISCLAIMER}</p>
        <p>
          {attribution ?? 'Match data from Leaguepedia (lol.fandom.com), CC BY-SA 3.0.'}{' '}
          <a className="text-slate-400 underline hover:text-slate-200" href="https://lol.fandom.com/" target="_blank" rel="noreferrer">Leaguepedia</a> ·{' '}
          <a className="text-slate-400 underline hover:text-slate-200" href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>.
          Champion icons load at runtime from Riot Data Dragon. Free, non-commercial, open source (MIT).
        </p>
        <p data-testid="grid-attribution">{gridNote ?? 'GRID data: not used.'}</p>
      </div>
    </footer>
  );
}

export function Page({ title, subtitle, children, actions }: { title: string; subtitle?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <main className="mx-auto max-w-[1640px] px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">{title}</h1>
          {subtitle && <div className="mt-1 text-sm text-slate-400">{subtitle}</div>}
        </div>
        {actions}
      </div>
      <div className="space-y-6">{children}</div>
    </main>
  );
}
