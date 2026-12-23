/**
 * SYNTHETIC GRID event lines, handwritten for scripts/grid-lib.test.ts.
 *
 * This is NOT real GRID data: no file from the licensed hackathon dataset is
 * copied into this repository. The shape mirrors the documented GRID envelope
 * (`{ events: [{ type, actor, target, seriesState }] }`) closely enough to
 * exercise the parser.
 */

const GAME_ONE = '11111111-1111-1111-1111-111111111111';
const GAME_TWO = '22222222-2222-2222-2222-222222222222';

interface Action { team: 'blue' | 'red'; kind: 'pick' | 'ban'; champion: string }

const TEAMS = {
  blue: { id: '1001', name: 'Cloud9 Kia' },
  red: { id: '1002', name: 'FlyQuest' },
} as const;

function envelope(gameId: string, gameNumber: number, sequenceNumber: number, a: Action): string {
  const team = TEAMS[a.team];
  return JSON.stringify({
    id: `env-${gameId}-${sequenceNumber}`,
    seriesId: '9001',
    sequenceNumber,
    events: [{
      id: `ev-${gameId}-${sequenceNumber}`,
      type: a.kind === 'pick' ? 'team-picked-character' : 'team-banned-character',
      actor: { type: 'team', id: team.id, state: { id: team.id, name: team.name, side: a.team } },
      target: { type: 'character', id: `char-${a.champion}`, state: { id: `char-${a.champion}`, type: 'character', name: a.champion } },
      seriesState: { id: '9001', games: [{ id: gameId, sequenceNumber: gameNumber, draftActions: [] }] },
    }],
  });
}

/** A full standard draft: 6 bans, 6 picks, 4 bans, 4 picks. */
function draft(champions: string[]): Action[] {
  const sides: Action['team'][] = ['blue', 'red'];
  const out: Action[] = [];
  let i = 0;
  // Ban phase 1: B,R,B,R,B,R
  for (let k = 0; k < 6; k++) out.push({ team: sides[k % 2]!, kind: 'ban', champion: champions[i++]! });
  // Pick rotation 1: B1,R1,R2,B2,B3,R3
  for (const t of ['blue', 'red', 'red', 'blue', 'blue', 'red'] as const) out.push({ team: t, kind: 'pick', champion: champions[i++]! });
  // Ban phase 2: R,B,R,B
  for (const t of ['red', 'blue', 'red', 'blue'] as const) out.push({ team: t, kind: 'ban', champion: champions[i++]! });
  // Pick rotation 2: R4,B4,B5,R5
  for (const t of ['red', 'blue', 'blue', 'red'] as const) out.push({ team: t, kind: 'pick', champion: champions[i++]! });
  return out;
}

const GAME_ONE_CHAMPIONS = [
  'Ashe', 'Kalista', 'Varus', 'Rumble', 'Poppy', 'Jax',
  'Skarner', 'Viktor', 'Nunu & Willump', "K'Sante", 'Wukong', 'Lee Sin',
  'Azir', 'Yone', 'Gragas', 'Rell',
  'Corki', 'Braum', 'Sejuani', 'Senna',
];

const GAME_TWO_CHAMPIONS = [
  'Skarner', 'Jax', 'Poppy', 'Varus', 'Ashe', 'Rumble',
  'Viktor', "K'Sante", 'Azir', 'Yone', 'Gragas', 'Rell',
  'Corki', 'Braum', 'Kalista', 'Nunu & Willump',
  'Sejuani', 'Senna', 'Wukong', 'Lee Sin',
];

function gameLines(gameId: string, gameNumber: number, champions: string[]): string[] {
  return draft(champions).map((a, i) => envelope(gameId, gameNumber, i + 1, a));
}

/** Two games of one SYNTHETIC Bo3 series, in feed order. */
export const SYNTHETIC_SERIES_LINES: string[] = [
  JSON.stringify({ id: 'env-start', seriesId: '9001', sequenceNumber: 0, events: [{ id: 'ev-start', type: 'grid-started-series', actor: { type: 'grid' }, target: { type: 'series' } }] }),
  ...gameLines(GAME_ONE, 1, GAME_ONE_CHAMPIONS),
  '',
  'not json at all',
  ...gameLines(GAME_TWO, 2, GAME_TWO_CHAMPIONS),
];

export const SYNTHETIC_GAME_IDS = { one: GAME_ONE, two: GAME_TWO };
