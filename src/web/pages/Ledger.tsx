import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROLES, type Role } from '../../core/schema';
import { burnedForSide, isDecided, nextGameNumber, recordGame, seriesWinner, undo, type LedgerError, type LedgerPick } from '../../core/ledger';
import type { PlanResult } from '../../core/pipeline';
import { useApp } from '../state';
import { useCompute } from '../useCompute';
import { Page } from '../components/Layout';
import { ChampionPicker } from '../components/ChampionPicker';
import { BadgeLegend, PlanGrid } from '../components/PlanGrid';
import { ErosionChart } from '../components/ErosionChart';
import { Card, ChampionIcon, Chip, ErrorPanel, Skeleton, btnGhost, btnPrimary } from '../components/ui';
import { PlanSkeleton, PlanSummary, usePlanParams } from './Plan';
import { latestLineup } from '../lib';
import { encodeState } from '../share';

type Draft = { picks: Record<string, number | null>; bans: Record<string, number | null>; winner: 0 | 1 | null };
const emptyDraft = (): Draft => ({ picks: {}, bans: {}, winner: null });
const pk = (side: number, role: Role) => `${side}:${role}`;

export function LedgerPage() {
  const { data, setup, ledger, setLedger, resetLedger, shareInvalid, dismissShareInvalid } = useApp();
  const d = data.dataset;
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [errors, setErrors] = useState<LedgerError[]>([]);
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);
  const params = usePlanParams(true);
  const { result, ms, fitMs, error, loading, retry } = useCompute<PlanResult>(params);
  const champs = useMemo(() => [...d.champions].sort((a, b) => a.name.localeCompare(b.name)), [d]);
  const byId = useMemo(() => new Map(d.champions.map((c) => [c.id, c])), [d]);
  const pname = useMemo(() => new Map(d.players.map((p) => [p.id, p.name])), [d]);
  const teamName = (side: 0 | 1) => d.teams.find((t) => t.id === (side === 0 ? setup.teamA : setup.teamB))?.name ?? (side === 0 ? 'Team A' : 'Team B');
  const burned = [burnedForSide(ledger, 0), burnedForSide(ledger, 1)] as const;
  const decided = isDecided(ledger);
  const gameNo = nextGameNumber(ledger);
  const lineups = useMemo(() => [setup.teamA, setup.teamB].map((t) => (t === null ? {} : latestLineup(d, t, setup.asOf))), [d, setup.teamA, setup.teamB, setup.asOf]);

  if (!params && ledger.games.length === 0 && (setup.teamA === null || setup.teamB === null || setup.teamA === setup.teamB)) {
    return <Page title="Live Ledger"><Card><p className="text-sm text-slate-300">Choose two different teams on the <Link className="text-amber-300 underline" to="/">Setup</Link> screen first.</p></Card></Page>;
  }

  const inGame = new Set<number>([...Object.values(draft.picks), ...Object.values(draft.bans)].filter((x): x is number => x !== null && x !== undefined));
  const errFor = (side: 0 | 1, role: Role) => errors.find((e) => e.side === side && e.role === role)?.message;
  const errorText = (e: LedgerError) => `${e.side !== undefined ? `${teamName(e.side)} ` : ''}${e.message}${e.championId ? ` (${byId.get(e.championId)?.name})` : ''}`;

  const submit = () => {
    const picks: LedgerPick[] = [];
    for (const side of [0, 1] as const) for (const role of ROLES) { const c = draft.picks[pk(side, role)]; if (c) picks.push({ side, role, championId: c }); }
    const bans = Object.entries(draft.bans).filter(([, c]) => c).map(([k, c]) => ({ side: Number(k.split(':')[0]) as 0 | 1, championId: c! }));
    const res = recordGame(ledger, { picks, bans, winner: (draft.winner ?? -1) as 0 | 1 });
    if (!res.ok) { setErrors(res.errors); return; }
    setErrors([]); setLedger(res.state); setDraft(emptyDraft());
  };

  const burnedList = ledger.games.flatMap((g) => g.picks.map((p) => ({ ...p, game: g.gameNumber })));
  const winner = seriesWinner(ledger);

  const copyLink = async () => {
    const s = encodeState({ teamA: setup.teamA, teamB: setup.teamB, bestOf: setup.bestOf, rule: setup.rule, seed: setup.seed, games: ledger.games });
    const url = `${location.origin}${location.pathname}#/ledger?s=${s}`;
    try { await navigator.clipboard.writeText(url); setCopied('ok'); } catch { setCopied('fail'); }
    setTimeout(() => setCopied(null), 3000);
  };

  return (
    <Page title="Live Ledger" subtitle={`Bo${setup.bestOf} · ${setup.rule.mode} Fearless${setup.rule.finalGameReset ? ' + final-game reset' : ''}. Record each game as it is played; the simulation and plan rerun from the current score and burned champions. Saved in this browser.`}
      actions={<div className="flex gap-2"><button className={btnGhost} onClick={copyLink} data-testid="copy-link" title="Copy a shareable link to this series">🔗 Copy link</button><button className={btnGhost} disabled={!ledger.games.length} onClick={() => { setLedger(undo(ledger)); setErrors([]); }} data-testid="undo">↶ Undo last game</button><button className={btnGhost} disabled={!ledger.games.length} onClick={() => { if (confirm('Clear all recorded games for this series?')) resetLedger(); }}>Reset series</button></div>}>
      {shareInvalid && (
        <div className="flex items-start gap-3 rounded-lg bg-orange-500/10 p-3 text-sm text-orange-200 ring-1 ring-orange-400/40" role="status" data-testid="share-invalid">
          <span className="flex-1">⚠ This shared link is invalid or out of date; showing your saved series instead.</span>
          <button className={btnGhost} onClick={dismissShareInvalid} data-testid="share-invalid-dismiss" aria-label="Dismiss shared link notice">Dismiss</button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
        <Card title="Score">
          <div className="flex items-center justify-between text-center" data-testid="score">
            <div className="flex-1"><div className="truncate text-sm font-semibold text-teamA">{teamName(0)}</div><div className="text-4xl font-bold tabular-nums text-slate-50">{ledger.score[0]}</div></div>
            <div className="px-3 text-slate-500">–</div>
            <div className="flex-1"><div className="truncate text-sm font-semibold text-teamB">{teamName(1)}</div><div className="text-4xl font-bold tabular-nums text-slate-50">{ledger.score[1]}</div></div>
          </div>
          <p className="mt-3 text-center text-xs text-slate-400" data-testid="score-text">{ledger.score[0]}–{ledger.score[1]} · {decided ? 'series over' : `next: Game ${gameNo}`}</p>
          <p className="mt-1 text-center text-xs text-slate-400" aria-live="polite" data-testid="copy-link-status">{copied === 'ok' ? 'Link copied to clipboard' : copied === 'fail' ? 'Could not copy — copy the address bar instead' : ''}</p>
          {decided && winner !== null && <p className="mt-3 rounded-lg bg-emerald-500/10 p-2 text-center text-sm text-emerald-200 ring-1 ring-emerald-500/40" data-testid="series-over">Series over — {teamName(winner)} wins {ledger.score[winner]}–{ledger.score[1 - winner]}</p>}
          {result && result.warnings.length > 0 && (
            <ul className="mt-4 space-y-1" data-testid="warnings">
              {result.warnings.map((w) => <li key={w} className="rounded-md bg-orange-500/10 px-2 py-1 text-xs text-orange-200 ring-1 ring-orange-400/40">⚠ {teamName(0)} {w}</li>)}
            </ul>
          )}
        </Card>
        <Card title={`Burned champions (${burnedList.length})`} subtitle={setup.rule.mode === 'hard' ? 'Hard Fearless: unavailable to both teams.' : setup.rule.mode === 'soft' ? 'Soft Fearless: unavailable only to the team that picked them.' : 'No Fearless rule: nothing is burned.'}>
          {burnedList.length === 0 ? <p className="text-sm text-slate-500">Nothing burned yet. Record Game 1 below.</p> : (
            <div className="flex flex-wrap gap-2" data-testid="burned-tray">
              {burnedList.map((p) => { const c = byId.get(p.championId)!; return (
                <span key={`${p.game}-${p.side}-${p.role}`} className={`inline-flex items-center gap-1.5 rounded-md bg-slate-950 px-1.5 py-1 text-xs ring-1 ${p.side === 0 ? 'ring-teamA/50' : 'ring-teamB/50'}`} title={`G${p.game} ${p.side === 0 ? teamName(0) : teamName(1)} ${p.role}`}>
                  <ChampionIcon name={c.name} ckey={c.key} version={data.ddragonVersion} size={20} dim />
                  <span className="text-slate-500 line-through">{c.name}</span><span className="text-slate-600">G{p.game}</span>
                </span>); })}
            </div>
          )}
        </Card>
      </div>

      {!decided && (
        <Card title={`Record Game ${gameNo}`} subtitle="Type to search; Enter selects the first available match. Burned champions are struck through and cannot be selected.">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {([0, 1] as const).map((side) => (
              <div key={side} className="space-y-2" role="group" aria-label={`${teamName(side)} draft`}>
                <h3 className={`text-sm font-semibold ${side === 0 ? 'text-teamA' : 'text-teamB'}`}>{teamName(side)}</h3>
                {ROLES.map((role) => (
                  <div key={role} className="grid grid-cols-[110px_1fr] items-start gap-2">
                    <div className="pt-1.5 text-xs"><div className="font-semibold text-slate-300">{role}</div><div className="truncate text-slate-500">{lineups[side]?.[role] !== undefined ? pname.get(lineups[side]![role]!) : '—'}</div></div>
                    <ChampionPicker champions={champs} value={draft.picks[pk(side, role)] ?? null} burned={burned[side]} version={data.ddragonVersion}
                      taken={new Set([...inGame].filter((c) => c !== draft.picks[pk(side, role)]))} label={`${teamName(side)} ${role} pick`} error={errFor(side, role)}
                      onChange={(id) => setDraft((dr) => ({ ...dr, picks: { ...dr.picks, [pk(side, role)]: id } }))} />
                  </div>
                ))}
                <div className="pt-2">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Bans (optional)</div>
                  <div className="grid grid-cols-5 gap-1">
                    {[1, 2, 3, 4, 5].map((o) => (
                      <ChampionPicker key={o} champions={champs} value={draft.bans[`${side}:${o}`] ?? null} burned={new Set()} placeholder={`Ban ${o}`} version={data.ddragonVersion}
                        taken={new Set([...inGame].filter((c) => c !== draft.bans[`${side}:${o}`]))} label={`${teamName(side)} ban ${o}`}
                        onChange={(id) => setDraft((dr) => ({ ...dr, bans: { ...dr.bans, [`${side}:${o}`]: id } }))} />
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-slate-800 pt-4">
            <span className="text-sm text-slate-300">Winner:</span>
            {([0, 1] as const).map((side) => (
              <label key={side} className="flex items-center gap-2 text-sm text-slate-200">
                <input type="radio" name="winner" className="accent-amber-400" checked={draft.winner === side} onChange={() => setDraft((dr) => ({ ...dr, winner: side }))} data-testid={`winner-${side}`} />{teamName(side)}
              </label>
            ))}
            <button className={`${btnPrimary} ml-auto`} onClick={submit} data-testid="record-game">Record game {gameNo}</button>
            <button className={btnGhost} onClick={() => { setDraft(emptyDraft()); setErrors([]); }}>Clear</button>
          </div>
          <div aria-live="polite" aria-atomic="true" data-testid="ledger-live">
            {errors.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm text-red-300" data-testid="ledger-errors" aria-label={`Game ${gameNo} cannot be recorded: ${errors.length} ${errors.length === 1 ? 'problem' : 'problems'}`}>
                {errors.map((e, i) => <li key={i}>✕ {errorText(e)}</li>)}
              </ul>
            )}
          </div>
        </Card>
      )}

      {error && <ErrorPanel message={error} onRetry={retry} />}
      <Card title={decided ? 'Series complete' : `Remaining plan for ${teamName(0)} (from Game ${gameNo})`} subtitle="Rerun after every recorded game from the current score and burned champions.">
        <div className="mb-3"><BadgeLegend /></div>
        {result ? <><div className="mb-3"><PlanSummary r={result} ms={ms} fitMs={fitMs} loading={loading} /></div><PlanGrid result={result} /></> : !error && <PlanSkeleton />}
      </Card>
      <Card title="Pool erosion (recorded games are exact, later games simulated)">
        {result ? <ErosionChart lines={result.erosion} teamNames={[result.teams[0].name, result.teams[1].name]} /> : <Skeleton className="h-72" />}
      </Card>
      {ledger.games.length > 0 && (
        <Card title="Recorded games">
          <div className="space-y-2 text-sm">
            {ledger.games.map((g) => (
              <div key={g.gameNumber} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-950/60 p-2 ring-1 ring-slate-800">
                <span className="w-10 font-semibold text-slate-200">G{g.gameNumber}</span>
                {([0, 1] as const).map((side) => (
                  <span key={side} className="flex items-center gap-1">{g.picks.filter((p) => p.side === side).map((p) => { const c = byId.get(p.championId)!; return <ChampionIcon key={p.role} name={c.name} ckey={c.key} version={data.ddragonVersion} size={24} title={`${p.role}: ${c.name}`} />; })}<span className="mx-2 text-slate-600">{side === 0 ? 'vs' : ''}</span></span>
                ))}
                <Chip>{teamName(g.winner)} won</Chip>
              </div>
            ))}
          </div>
        </Card>
      )}
    </Page>
  );
}
