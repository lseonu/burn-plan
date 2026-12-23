import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Champion } from '../../core/schema';
import { ChampionIcon } from './ui';
import { CHAMPION_ALIASES } from '../lib';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Type-ahead champion picker. Burned champions are listed greyed out, struck through and unselectable. */
export function ChampionPicker({ champions, value, onChange, burned, taken, version, label, error, placeholder = 'Search champion' }: {
  champions: Champion[]; value: number | null; onChange: (id: number | null) => void; burned: ReadonlySet<number>; taken?: ReadonlySet<number>;
  version: string; label: string; error?: string; placeholder?: string;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [localError, setLocalError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const uid = useId();
  const listId = `${uid}-listbox`;
  const errorId = `${uid}-error`;
  const optionId = (i: number) => `${uid}-option-${i}`;
  const current = champions.find((c) => c.id === value) ?? null;
  const matches = useMemo(() => {
    const nq = norm(q);
    const list = champions.filter((c) => !nq || norm(c.name).includes(nq) || norm(c.key).includes(nq) || (CHAMPION_ALIASES[c.key] ?? []).some((a) => a.startsWith(nq)));
    return list.sort((a, b) => Number(norm(b.name).startsWith(nq)) - Number(norm(a.name).startsWith(nq)) || a.name.localeCompare(b.name)).slice(0, 12);
  }, [q, champions]);
  const isDisabled = (id: number) => burned.has(id) || (taken?.has(id) ?? false);
  const shown = (localError ?? error) ?? null;

  useEffect(() => { setActive(matches.findIndex((c) => !isDisabled(c.id))); }, [q, open, champions]);
  useEffect(() => {
    if (!open || active < 0) return;
    listRef.current?.querySelector(`#${CSS.escape(optionId(active))}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  /** Moves the active option by `step`, skipping disabled (burned / in use) options. */
  const move = (step: 1 | -1) => {
    if (!matches.length) return;
    for (let i = 1; i <= matches.length; i++) {
      const next = (active + step * i + matches.length * (i + 1)) % matches.length;
      const c = matches[next];
      if (c && !isDisabled(c.id)) { setActive(next); return; }
    }
  };

  const pick = (id: number) => { onChange(id); setQ(''); setOpen(false); setLocalError(null); };

  return (
    <div className="relative">
      <span className="sr-only">{label}</span>
      {current && !open ? (
        <button type="button" onClick={() => { setOpen(true); setQ(''); setTimeout(() => inputRef.current?.focus(), 0); }}
          aria-label={`${label}: ${current.name}`} aria-describedby={shown ? errorId : undefined}
          className={`flex w-full items-center gap-2 rounded-lg border bg-slate-950 px-2 py-1.5 text-left text-sm ${error ? 'border-red-500' : 'border-slate-700'} hover:border-slate-500`}>
          <ChampionIcon name={current.name} ckey={current.key} version={version} size={22} />
          <span className="truncate text-slate-100">{current.name}</span>
          <span className="ml-auto text-xs text-slate-500" onClick={(e) => { e.stopPropagation(); onChange(null); }} role="button" aria-label={`Clear ${label}`}>✕</span>
        </button>
      ) : (
        <input ref={inputRef} value={q} placeholder={placeholder} aria-label={label} data-testid="champ-input"
          role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" aria-haspopup="listbox"
          aria-activedescendant={open && active >= 0 && active < matches.length ? optionId(active) : undefined}
          aria-invalid={shown ? true : undefined} aria-describedby={shown ? errorId : undefined}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setLocalError(null); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { setOpen(false); return; }
            if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) { setOpen(true); return; } move(1); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); if (!open) { setOpen(true); return; } move(-1); return; }
            if (e.key === 'Enter') {
              e.preventDefault();
              const exact = champions.find((c) => norm(c.name) === norm(q) || norm(c.key) === norm(q));
              if (exact && burned.has(exact.id)) { setLocalError(`${exact.name} is burned in this series and cannot be picked`); setOpen(false); return; }
              if (exact && taken?.has(exact.id)) { setLocalError(`${exact.name} is already picked or banned in this game`); return; }
              setLocalError(null);
              const hit = open && active >= 0 ? matches[active] : undefined;
              const highlighted = hit && !isDisabled(hit.id) ? hit : undefined;
              const target = highlighted ?? matches.find((c) => !isDisabled(c.id));
              if (target) pick(target.id);
            }
          }}
          className={`w-full rounded-lg border bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 ${shown ? 'border-red-500 focus:ring-red-500' : 'border-slate-700 focus:border-amber-400 focus:ring-amber-400'}`} />
      )}
      {open && (
        <ul ref={listRef} id={listId} role="listbox" aria-label={label}
          className="absolute z-30 mt-1 max-h-64 w-56 overflow-auto rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-xl">
          {matches.map((c, i) => {
            const isBurned = burned.has(c.id);
            const isTaken = taken?.has(c.id) ?? false;
            const disabled = isBurned || isTaken;
            return (
              <li key={c.id} id={optionId(i)} role="option" aria-selected={c.id === value} aria-disabled={disabled || undefined}
                data-burned={isBurned ? 'true' : undefined} data-active={!disabled && i === active ? 'true' : undefined}
                onMouseDown={(e) => { e.preventDefault(); if (!disabled) pick(c.id); }}
                onMouseEnter={() => { if (!disabled) setActive(i); }}
                className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm ${disabled ? 'cursor-not-allowed text-slate-500' : `cursor-pointer text-slate-100 hover:bg-slate-800 ${i === active ? 'bg-slate-800' : ''}`}`}
                title={isBurned ? `${c.name} is burned in this series` : isTaken ? `${c.name} is already picked or banned this game` : c.name}>
                <ChampionIcon name={c.name} ckey={c.key} version={version} size={20} dim={disabled} />
                <span className={isBurned ? 'line-through' : ''}>{c.name}</span>
                {isBurned && <span className="ml-auto text-[10px] uppercase text-slate-500">burned</span>}
                {!isBurned && isTaken && <span className="ml-auto text-[10px] uppercase text-slate-500">in use</span>}
              </li>
            );
          })}
          {!matches.length && <li className="px-2 py-1 text-sm text-slate-500">No champion matches “{q}”</li>}
        </ul>
      )}
      {shown && <p id={errorId} className="mt-1 text-xs text-red-300" data-testid="picker-error" role="alert">{shown}</p>}
    </div>
  );
}
