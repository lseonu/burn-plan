/** Fuzzy team-name matching shared by the CLI and the UI search. */
import type { Team } from './schema';

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!; dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

/** Exact (case/punctuation-insensitive) match first, then unique prefix/substring match. */
export function findTeam(teams: readonly Team[], query: string, gamesByTeam?: Map<number, number>): { team: Team | null; suggestions: Team[] } {
  const q = norm(query);
  const exact = teams.filter((t) => norm(t.name) === q);
  const byGames = (a: Team, b: Team) => (gamesByTeam?.get(b.id) ?? 0) - (gamesByTeam?.get(a.id) ?? 0);
  if (exact.length) return { team: [...exact].sort(byGames)[0]!, suggestions: [] };
  const sub = teams.filter((t) => norm(t.name).startsWith(q) || (q.length >= 3 && norm(t.name).includes(q)));
  if (sub.length === 1) return { team: sub[0]!, suggestions: [] };
  const suggestions = [...teams].sort((a, b) => levenshtein(q, norm(a.name)) - levenshtein(q, norm(b.name))).slice(0, 5);
  return { team: null, suggestions: sub.length > 1 ? sub.slice(0, 5) : suggestions };
}
