import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const CARGO_ENDPOINT = 'https://lol.fandom.com/api.php';
export const USER_AGENT =
  'FearlessLedger/0.1 (open-source hackathon project; non-commercial; contact: https://github.com/lseonu/fearless-ledger)';

export interface CargoQuery {
  tables: string;
  fields: string[];
  where?: string;
  orderBy?: string;
  limit: number;
  offset: number;
}

export type CargoRow = Record<string, string | null>;

/** Build the full Cargo API URL for a query. Deterministic for caching. */
export function buildCargoUrl(q: CargoQuery): string {
  const p = new URLSearchParams();
  p.set('action', 'cargoquery');
  p.set('format', 'json');
  p.set('tables', q.tables);
  p.set('fields', q.fields.join(','));
  if (q.where) p.set('where', q.where);
  if (q.orderBy) p.set('order_by', q.orderBy);
  p.set('limit', String(q.limit));
  p.set('offset', String(q.offset));
  return `${CARGO_ENDPOINT}?${p.toString()}`;
}

export function cacheKey(url: string): string {
  return createHash('sha1').update(url).digest('hex');
}

export interface FetchDeps {
  fetchImpl: (url: string, init: { headers: Record<string, string> }) => Promise<{ status: number; text(): Promise<string> }>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  random: () => number;
  log: (msg: string) => void;
  cacheDir: string;
  minIntervalMs: number;
  maxAttempts: number;
}

export class CargoError extends Error {
  constructor(message: string, public readonly retryable: boolean) {
    super(message);
  }
}

export class CargoClient {
  private lastRequestAt = Number.NEGATIVE_INFINITY;
  public networkRequests = 0;
  public cacheHits = 0;
  constructor(private readonly deps: FetchDeps) {}

  private async throttle(): Promise<void> {
    const elapsed = this.deps.now() - this.lastRequestAt;
    if (elapsed < this.deps.minIntervalMs) {
      await this.deps.sleep(this.deps.minIntervalMs - elapsed);
    }
    this.lastRequestAt = this.deps.now();
  }

  /** One request with retries (exponential backoff + jitter) on 429/5xx/ratelimited. */
  async requestJson(url: string): Promise<unknown> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= this.deps.maxAttempts; attempt++) {
      await this.throttle();
      this.networkRequests++;
      try {
        const res = await this.deps.fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
        if (res.status === 429 || res.status >= 500) throw new CargoError(`HTTP ${res.status}`, true);
        if (res.status !== 200) throw new CargoError(`HTTP ${res.status}`, false);
        const text = await res.text();
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          throw new CargoError('Response was not JSON (possibly blocked)', true);
        }
        const err = (json as { error?: { code?: string; info?: string } }).error;
        if (err) {
          const retry = err.code === 'ratelimited' || /rate/i.test(err.info ?? '');
          throw new CargoError(`Cargo error ${err.code}: ${err.info ?? ''}`, retry);
        }
        return json;
      } catch (e) {
        lastErr = e;
        const retryable = e instanceof CargoError ? e.retryable : true; // network errors are retryable
        if (!retryable || attempt === this.deps.maxAttempts) break;
        const backoff = Math.min(120000, 4000 * 2 ** (attempt - 1)) * (0.75 + this.deps.random() * 0.5);
        this.deps.log(`  retry ${attempt}/${this.deps.maxAttempts - 1} after ${(e as Error).message}; waiting ${Math.round(backoff)} ms`);
        await this.deps.sleep(backoff);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  /** Fetch one page, using the on-disk cache when present. */
  async page(table: string, q: CargoQuery): Promise<CargoRow[]> {
    const url = buildCargoUrl(q);
    const dir = join(this.deps.cacheDir, table);
    const file = join(dir, `${cacheKey(url)}.json`);
    if (existsSync(file)) {
      this.cacheHits++;
      this.deps.log(`cache hit ${table} offset=${q.offset} (${q.where ?? ''})`);
      const cached = JSON.parse(readFileSync(file, 'utf8')) as { rows: CargoRow[] };
      return cached.rows;
    }
    const json = (await this.requestJson(url)) as { cargoquery?: { title: CargoRow }[] };
    const rows = (json.cargoquery ?? []).map((r) => r.title);
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify({ url, fetchedAt: new Date(this.deps.now()).toISOString(), rows }));
    this.deps.log(`fetched ${table} offset=${q.offset} rows=${rows.length} (${q.where ?? ''})`);
    return rows;
  }

  /** Page through a query until a short page is returned. */
  async all(table: string, base: Omit<CargoQuery, 'offset'>, maxPages = 200): Promise<CargoRow[]> {
    const out: CargoRow[] = [];
    for (let i = 0; i < maxPages; i++) {
      const rows = await this.page(table, { ...base, offset: i * base.limit });
      out.push(...rows);
      if (rows.length < base.limit) break;
    }
    return out;
  }
}

export const FIELDS = {
  ScoreboardGames: [
    'GameId', 'MatchId', 'OverviewPage', 'Tournament', 'Team1', 'Team2', 'WinTeam', 'DateTime_UTC', 'Patch',
    'N_GameInMatch', 'Team1Picks', 'Team2Picks', 'Team1Bans', 'Team2Bans', 'Team1Players', 'Team2Players',
  ],
  ScoreboardPlayers: ['GameId', 'Link', 'Team', 'Champion', 'IngameRole', 'Role', 'Side', 'PlayerWin', 'DateTime_UTC', 'UniqueLine', 'OverviewPage'],
  MatchSchedule: ['MatchId', 'OverviewPage', 'BestOf', 'Team1', 'Team2', 'Team1Score', 'Team2Score', 'Winner', 'DateTime_UTC'],
} as const;

export const ORDER_BY: Record<keyof typeof FIELDS, string> = {
  ScoreboardGames: 'ScoreboardGames.GameId',
  ScoreboardPlayers: 'ScoreboardPlayers.UniqueLine',
  MatchSchedule: 'MatchSchedule.MatchId',
};

export function overviewWhere(table: string, overviewPage: string): string {
  return `${table}.OverviewPage='${overviewPage.replace(/'/g, "\\'")}'`;
}
