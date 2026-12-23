/**
 * Series planner: exact assignment of (game, role) slots to champions.
 *   weight = P(g played)·P(c available to us at g)·score(player_r, c)
 *          + [hard only] denialWeight·Σ_{g'>g} P(g' played)·P(c available to them at g')·oppEdge(c)
 */
import { ROLES, type Role } from './schema';
import type { RuleVariant } from './rules';
import type { SimResult } from './simulate';
import { solveAssignment } from './hungarian';

export type PlanLabel = 'spend' | 'save' | 'deny';

export interface PlanRoleInput {
  player: number; playerName: string;
  /** proficiency score per champion index */
  scores: Float64Array;
  /** 1 if champion is a realistic option for this player/role */
  viable: Uint8Array;
  games: Int32Array; wins: Int32Array;
}

export interface PlanInput {
  sim: SimResult;
  side: 0 | 1;
  champions: number[];
  champName: (idx: number) => string;
  roles: (PlanRoleInput | null)[];
  /** opponent's best player-specific edge per champion index, and who holds it */
  oppEdge: Float64Array; oppEdgePlayer: string[];
  rule: RuleVariant; bestOf: number; nextGame: number;
  /** champion indices already burned for our side (for the next game) */
  burned: ReadonlySet<number>;
  denialWeight: number;
}

export interface PlanOption {
  champ: number; championName: string; weight: number; own: number; denial: number;
  pPlayed: number; pAvail: number; score: number; reason: string;
}
export interface PlanCell extends Partial<PlanOption> {
  game: number; role: Role; label: PlanLabel | null; player: string | null;
  backups: PlanOption[]; message?: string;
}
export interface Plan { games: number[]; pGamePlayed: number[]; cells: PlanCell[][]; totalWeight: number; denialActive: boolean }

const f2 = (x: number): string => x.toFixed(2);

export function buildPlan(input: PlanInput): Plan {
  const { sim, side, champions, rule, bestOf, nextGame, roles } = input;
  const opp = (1 - side) as 0 | 1;
  const C = champions.length;
  const games: number[] = [];
  for (let g = nextGame; g <= bestOf; g++) games.push(g);
  const denialActive = rule.mode === 'hard';
  const isResetGame = (g: number): boolean => rule.finalGameReset && g === bestOf && bestOf > 1;

  const component = (g: number, ri: number, c: number): { own: number; denial: number; pPlayed: number; pAvail: number; score: number } => {
    const r = roles[ri]!;
    const pPlayed = sim.pGamePlayed[g] ?? 0;
    const pAvail = isResetGame(g) ? 1 : sim.pAvailable[side][c]?.[g] ?? 0;
    const score = r.scores[c]!;
    const own = pPlayed * pAvail * score;
    let denial = 0;
    if (denialActive && !isResetGame(g)) {
      let future = 0;
      for (let g2 = g + 1; g2 <= bestOf; g2++) {
        if (isResetGame(g2)) continue;
        future += (sim.pGamePlayed[g2] ?? 0) * (sim.pAvailable[opp][c]?.[g2] ?? 0);
      }
      denial = input.denialWeight * future * input.oppEdge[c]! * pPlayed;
    }
    return { own, denial, pPlayed, pAvail, score };
  };

  const forbidden = (g: number, ri: number, c: number): boolean => {
    const r = roles[ri];
    if (!r || !r.viable[c]) return true;
    if (!isResetGame(g) && input.burned.has(c)) return true;
    return false;
  };

  const describe = (g: number, ri: number, c: number, label: PlanLabel): PlanOption => {
    const r = roles[ri]!;
    const k = component(g, ri, c);
    const gp = r.games[c]!, wn = r.wins[c]!;
    const hist = gp > 0 ? `${r.playerName}: ${gp} game${gp === 1 ? '' : 's'}, ${Math.round((100 * wn) / gp)}% WR` : `${r.playerName}: no pro games on it`;
    let reason: string;
    if (label === 'deny') {
      reason = `Deny in G${g}: takes it from ${input.oppEdgePlayer[c] ?? 'opponent'} for later games (denial ${f2(k.denial)} > own ${f2(k.own)}); score ${f2(k.score)} (${hist})`;
    } else if (label === 'spend') {
      reason = `Spend in G${g}: P(played)=${f2(k.pPlayed)}, P(avail)=${f2(k.pAvail)}, score ${f2(k.score)} (${hist})${k.denial > 0.005 ? `; denial bonus ${f2(k.denial)}` : ''}`;
    } else {
      reason = `Saved for G${g}: P(played)=${f2(k.pPlayed)}, P(avail)=${f2(k.pAvail)}, score ${f2(k.score)} (${hist})${k.denial > 0.005 ? `; denial bonus ${f2(k.denial)}` : ''}`;
    }
    return { champ: c, championName: input.champName(c), weight: k.own + k.denial, own: k.own, denial: k.denial, pPlayed: k.pPlayed, pAvail: k.pAvail, score: k.score, reason };
  };
  const labelFor = (g: number, ri: number, c: number): PlanLabel => {
    const k = component(g, ri, c);
    if (denialActive && k.denial > k.own) return 'deny';
    return g === nextGame ? 'spend' : 'save';
  };

  // slot groups: normal games solved jointly; a reset decider is solved on its own
  const slotGroups: { g: number; ri: number }[][] = [[], []];
  for (const g of games) for (let ri = 0; ri < ROLES.length; ri++) if (roles[ri]) slotGroups[isResetGame(g) ? 1 : 0]!.push({ g, ri });

  const assigned = new Map<string, number>();
  const usedChamps: Set<number>[] = [new Set(), new Set()];
  let totalWeight = 0;
  slotGroups.forEach((slots, gi) => {
    if (!slots.length) return;
    const W = slots.map(({ g, ri }) => {
      const row = new Array<number>(C);
      for (let c = 0; c < C; c++) {
        if (forbidden(g, ri, c)) { row[c] = -Infinity; continue; }
        const k = component(g, ri, c);
        row[c] = k.own + k.denial;
      }
      return row;
    });
    const res = solveAssignment(W);
    totalWeight += res.total;
    slots.forEach((s, i) => {
      const c = res.assignment[i]!;
      if (c >= 0) { assigned.set(`${s.g}:${s.ri}`, c); usedChamps[gi]!.add(c); }
    });
  });

  const cells: PlanCell[][] = games.map((g) => ROLES.map((role, ri) => {
    const r = roles[ri];
    if (!r) return { game: g, role, label: null, player: null, backups: [], message: `No ${role} player in the latest roster` };
    const c = assigned.get(`${g}:${ri}`);
    const used = usedChamps[isResetGame(g) ? 1 : 0]!;
    const cand: { c: number; w: number }[] = [];
    for (let x = 0; x < C; x++) {
      if (used.has(x) || forbidden(g, ri, x)) continue;
      const k = component(g, ri, x);
      cand.push({ c: x, w: k.own + k.denial });
    }
    cand.sort((a, b) => b.w - a.w);
    const backups = cand.slice(0, 3).map(({ c: x }) => describe(g, ri, x, labelFor(g, ri, x)));
    if (c === undefined) return { game: g, role, label: null, player: r.playerName, backups, message: 'No available champion for this slot' };
    const label = labelFor(g, ri, c);
    return { game: g, role, label, player: r.playerName, backups, ...describe(g, ri, c, label) };
  }));
  return { games, pGamePlayed: sim.pGamePlayed, cells, totalWeight, denialActive };
}
