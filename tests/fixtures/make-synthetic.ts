/**
 * Generates tests/fixtures/synthetic-dataset.json — a SYNTHETIC TEST FIXTURE used
 * only by unit tests. It is NOT real match data and is rejected by validateDataset().
 * Run: npx tsx tests/fixtures/make-synthetic.ts
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mulberry32 } from '../../src/core/rng';
import { ROLES, deflateDataset, type Dataset, type Game, type Pick, type Ban, type Series } from '../../src/core/schema';
import { detectRules } from '../../src/core/rules';

export function makeSynthetic(seed = 7): Dataset {
  const rand = mulberry32(seed);
  const NCH = 60;
  const champions = Array.from({ length: NCH }, (_, i) => ({ id: i + 1, name: `Synth${i + 1}`, key: `Synth${i + 1}` }));
  const teams = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `Synthetic Team ${String.fromCharCode(65 + i)}`, region: 'SYN' }));
  const players = teams.flatMap((t) => ROLES.map((r, ri) => ({ id: (t.id - 1) * 5 + ri + 1, name: `syn-${t.id}-${r.toLowerCase()}` })));
  // each role draws from its own 12-champion band; each player prefers a few
  const pref = new Map<number, number[]>();
  for (const p of players) {
    const ri = (p.id - 1) % 5;
    const band = Array.from({ length: 12 }, (_, k) => ri * 12 + k + 1);
    const w = band.map(() => Math.pow(rand(), 3) * 10 + 0.2);
    pref.set(p.id, w);
  }
  const tournaments = [{ id: 1, name: 'Synthetic League Hard', league: 'SYN', region: 'SYN', startDate: '2025-01-01T00:00:00Z' }];
  const series: Series[] = [], games: Game[] = [], picks: Pick[] = [], bans: Ban[] = [];
  let day = Date.parse('2025-01-05T10:00:00Z');
  for (let si = 0; si < 90; si++) {
    const a = 1 + Math.floor(rand() * 6);
    let b = 1 + Math.floor(rand() * 6); if (b === a) b = (a % 6) + 1;
    const bestOf = si % 3 === 0 ? 5 : 3;
    const s: Series = { id: si + 1, matchId: `syn-${si + 1}`, tournament: 1, date: new Date(day).toISOString().slice(0, 19) + 'Z', bestOf, teamA: a, teamB: b, winner: null, scoreA: 0, scoreB: 0 };
    series.push(s);
    const burned = new Set<number>();
    const need = Math.ceil(bestOf / 2);
    for (let gn = 1; s.scoreA < need && s.scoreB < need; gn++) {
      const gid = games.length + 1;
      const date = new Date(day + gn * 3600000).toISOString().slice(0, 19) + 'Z';
      const winner = rand() < 0.5 + (b - a) * 0.05 ? a : b;
      games.push({ id: gid, seriesId: s.id, gameNumber: gn, date, patch: `25.${String(1 + Math.floor(si / 15)).padStart(2, '0')}`, blueTeam: a, redTeam: b, winner });
      const taken = new Set<number>();
      for (const team of [a, b]) for (let ri = 0; ri < 5; ri++) {
        const pid = (team - 1) * 5 + ri + 1;
        const w = pref.get(pid)!.map((x, k) => (burned.has(ri * 12 + k + 1) || taken.has(ri * 12 + k + 1) ? 0 : x));
        let tot = w.reduce((x, y) => x + y, 0), r = rand() * tot, k = 0;
        for (; k < w.length - 1; k++) { r -= w[k]!; if (r < 0) break; }
        const c = ri * 12 + k + 1;
        taken.add(c);
        picks.push({ gameId: gid, team, player: pid, role: ROLES[ri]!, championId: c });
      }
      for (const c of taken) burned.add(c);
      [a, b].forEach((team) => { for (let o = 1; o <= 2; o++) { const c = 1 + Math.floor(rand() * NCH); if (!taken.has(c)) bans.push({ gameId: gid, team, championId: c, order: o }); } });
      if (winner === a) s.scoreA++; else s.scoreB++;
    }
    s.winner = s.scoreA > s.scoreB ? a : b;
    day += 3 * 86400000;
  }
  const base = { teams, players, champions, tournaments, series, games, picks, bans };
  return {
    meta: { source: 'synthetic-fixture' as unknown as 'Leaguepedia', fetchedAt: '2025-12-31T00:00:00Z', dateRange: { from: '2025-01-05', to: '2025-09-30' }, attribution: 'synthetic', synthetic: true as unknown as false, datasetHash: 'synthetic' },
    ...base, ruleDetection: detectRules(base),
  };
}

if (process.argv[1]?.endsWith('make-synthetic.ts')) {
  const d = makeSynthetic();
  const out = { note: 'SYNTHETIC TEST FIXTURE - NOT REAL MATCH DATA', ...deflateDataset(d) };
  writeFileSync(join(process.cwd(), 'tests', 'fixtures', 'synthetic-dataset.json'), JSON.stringify(out));
  console.log(`wrote synthetic fixture: ${d.games.length} games, ${d.series.length} series`);
}
