/**
 * Tournament scope for the Leaguepedia fetch: 2025–2026 major regional leagues
 * (LCK, LPL, LEC, LTA North/South + LTA cross-region, LCS 2026, LCP) and
 * international events (First Stand, MSI, Worlds). OverviewPage values were
 * confirmed against the Leaguepedia `Tournaments` Cargo table
 * (TournamentLevel = 'Primary', Year IN 2025, 2026).
 */
export interface TournamentScope {
  overviewPage: string;
  league: string;
  region: string;
}

const t = (overviewPage: string, league: string, region: string): TournamentScope => ({ overviewPage, league, region });

export const TOURNAMENTS: TournamentScope[] = [
  // Korea
  t('LCK/2025 Season/Cup', 'LCK', 'Korea'),
  t('LCK/2025 Season/Rounds 1-2', 'LCK', 'Korea'),
  t('LCK/2025 Season/Road to MSI', 'LCK', 'Korea'),
  t('LCK/2025 Season/Rounds 3-5', 'LCK', 'Korea'),
  t('LCK/2025 Season/Season Play-In', 'LCK', 'Korea'),
  t('LCK/2025 Season/Season Playoffs', 'LCK', 'Korea'),
  t('LCK/2026 Season/Cup', 'LCK', 'Korea'),
  t('LCK/2026 Season/Rounds 1-2', 'LCK', 'Korea'),
  t('LCK/2026 Season/Road to MSI', 'LCK', 'Korea'),
  t('LCK/2026 Season/Rounds 3-4', 'LCK', 'Korea'),
  t('LCK/2026 Season/Season Play-In', 'LCK', 'Korea'),
  t('LCK/2026 Season/Season Playoffs', 'LCK', 'Korea'),
  // China
  t('LPL/2025 Season/Split 1', 'LPL', 'China'),
  t('LPL/2025 Season/Split 1 Playoffs', 'LPL', 'China'),
  t('LPL/2025 Season/Split 2 Placements', 'LPL', 'China'),
  t('LPL/2025 Season/Split 2', 'LPL', 'China'),
  t('LPL/2025 Season/Split 2 Playoffs', 'LPL', 'China'),
  t('LPL/2025 Season/Split 3', 'LPL', 'China'),
  t('LPL/2025 Season/Grand Finals', 'LPL', 'China'),
  t('LPL/2025 Season/Regional Finals', 'LPL', 'China'),
  t('LPL/2026 Season/Split 1', 'LPL', 'China'),
  t('LPL/2026 Season/Split 1 Playoffs', 'LPL', 'China'),
  t('LPL/2026 Season/Split 2', 'LPL', 'China'),
  t('LPL/2026 Season/Split 2 Playoffs', 'LPL', 'China'),
  t('LPL/2026 Season/Split 3', 'LPL', 'China'),
  t('LPL/2026 Season/Grand Finals', 'LPL', 'China'),
  t('LPL/2026 Season/Regional Finals', 'LPL', 'China'),
  // EMEA
  t('LEC/2025 Season/Winter Season', 'LEC', 'EMEA'),
  t('LEC/2025 Season/Winter Playoffs', 'LEC', 'EMEA'),
  t('LEC/2025 Season/Spring Season', 'LEC', 'EMEA'),
  t('LEC/2025 Season/Spring Playoffs', 'LEC', 'EMEA'),
  t('LEC/2025 Season/Summer Season', 'LEC', 'EMEA'),
  t('LEC/2025 Season/Summer Playoffs', 'LEC', 'EMEA'),
  t('LEC/2026 Season/Versus Season', 'LEC', 'EMEA'),
  t('LEC/2026 Season/Versus Playoffs', 'LEC', 'EMEA'),
  t('LEC/2026 Season/Spring Season', 'LEC', 'EMEA'),
  t('LEC/2026 Season/Spring Playoffs', 'LEC', 'EMEA'),
  t('LEC/2026 Season/Summer Season', 'LEC', 'EMEA'),
  t('LEC/2026 Season/Summer Playoffs', 'LEC', 'EMEA'),
  // Americas
  t('LTA North/2025 Season/Split 1', 'LTA North', 'Americas'),
  t('LTA South/2025 Season/Split 1', 'LTA South', 'Americas'),
  t('LTA/2025 Season/Split 1 Playoffs', 'LTA', 'Americas'),
  t('LTA North/2025 Season/Split 2', 'LTA North', 'Americas'),
  t('LTA North/2025 Season/Split 2 Playoffs', 'LTA North', 'Americas'),
  t('LTA South/2025 Season/Split 2', 'LTA South', 'Americas'),
  t('LTA South/2025 Season/Split 2 Playoffs', 'LTA South', 'Americas'),
  t('LTA North/2025 Season/Split 3', 'LTA North', 'Americas'),
  t('LTA South/2025 Season/Split 3', 'LTA South', 'Americas'),
  t('LTA/2025 Season/Regional Championship', 'LTA', 'Americas'),
  t('LCS/2026 Season/Lock-In', 'LCS', 'North America'),
  t('LCS/2026 Season/Spring Season', 'LCS', 'North America'),
  t('LCS/2026 Season/Spring Playoffs', 'LCS', 'North America'),
  t('LCS/2026 Season/Summer Season', 'LCS', 'North America'),
  t('LCS/2026 Season/Summer Playoffs', 'LCS', 'North America'),
  // Pacific
  t('LCP/2025 Season/Season Kickoff', 'LCP', 'Asia Pacific'),
  t('LCP/2025 Season/Season Kickoff Qualifying Series', 'LCP', 'Asia Pacific'),
  t('LCP/2025 Season/Mid Season', 'LCP', 'Asia Pacific'),
  t('LCP/2025 Season/Mid Season Qualifying Series', 'LCP', 'Asia Pacific'),
  t('LCP/2025 Season/Season Finals', 'LCP', 'Asia Pacific'),
  t('LCP/2025 Season/Season Finals Playoffs', 'LCP', 'Asia Pacific'),
  t('LCP/2026 Season/Split 1', 'LCP', 'Asia Pacific'),
  t('LCP/2026 Season/Split 1 Playoffs', 'LCP', 'Asia Pacific'),
  t('LCP/2026 Season/Split 2', 'LCP', 'Asia Pacific'),
  t('LCP/2026 Season/Split 2 Playoffs', 'LCP', 'Asia Pacific'),
  t('LCP/2026 Season/Split 3', 'LCP', 'Asia Pacific'),
  // International
  t('2025 First Stand', 'First Stand', 'International'),
  t('2025 Mid-Season Invitational', 'MSI', 'International'),
  t('2025 Season World Championship/Play-In', 'Worlds', 'International'),
  t('2025 Season World Championship/Main Event', 'Worlds', 'International'),
  t('2026 First Stand', 'First Stand', 'International'),
  t('2026 Mid-Season Invitational', 'MSI', 'International'),
  t('2026 Season World Championship/Play-In', 'Worlds', 'International'),
  t('2026 Season World Championship/Main Event', 'Worlds', 'International'),
];
