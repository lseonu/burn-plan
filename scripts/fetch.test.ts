import { describe, expect, it } from 'vitest';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCargoUrl, CargoClient, type FetchDeps } from './cargo';

function deps(responses: { status: number; body: unknown }[], over: Partial<FetchDeps> = {}) {
  const calls: string[] = [];
  const sleeps: number[] = [];
  let t = 0;
  const d: FetchDeps = {
    fetchImpl: async (url) => {
      calls.push(url);
      const r = responses.shift();
      if (!r) throw new Error('no more responses');
      return { status: r.status, text: async () => JSON.stringify(r.body) };
    },
    sleep: async (ms) => { sleeps.push(ms); t += ms; },
    now: () => t,
    random: () => 0.5,
    log: () => {},
    cacheDir: mkdtempSync(join(tmpdir(), 'fl-cache-')),
    minIntervalMs: 1500,
    maxAttempts: 6,
    ...over,
  };
  return { d, calls, sleeps };
}
const rows = (n: number, start = 0) => ({ cargoquery: Array.from({ length: n }, (_, i) => ({ title: { GameId: `g${start + i}` } })) });

describe('Cargo query builder', () => {
  it('builds a deterministic cargoquery URL with limit/offset', () => {
    const u = new URL(buildCargoUrl({ tables: 'ScoreboardGames', fields: ['GameId', 'Patch'], where: "OverviewPage='X'", orderBy: 'ScoreboardGames.GameId', limit: 500, offset: 1000 }));
    expect(u.origin + u.pathname).toBe('https://lol.fandom.com/api.php');
    expect(u.searchParams.get('action')).toBe('cargoquery');
    expect(u.searchParams.get('format')).toBe('json');
    expect(u.searchParams.get('fields')).toBe('GameId,Patch');
    expect(u.searchParams.get('limit')).toBe('500');
    expect(u.searchParams.get('offset')).toBe('1000');
    expect(u.searchParams.get('where')).toBe("OverviewPage='X'");
  });
});

describe('CargoClient', () => {
  const base = { tables: 'ScoreboardGames', fields: ['GameId'], limit: 3 };

  it('pages until a short page and throttles >= 1.5 s between requests', async () => {
    const { d, calls, sleeps } = deps([{ status: 200, body: rows(3) }, { status: 200, body: rows(3, 3) }, { status: 200, body: rows(1, 6) }]);
    const c = new CargoClient(d);
    const all = await c.all('ScoreboardGames', base);
    expect(all).toHaveLength(7);
    expect(calls).toHaveLength(3);
    expect(calls.map((u) => new URL(u).searchParams.get('offset'))).toEqual(['0', '3', '6']);
    expect(sleeps.every((s) => s >= 1500)).toBe(true);
    expect(sleeps).toHaveLength(2);
  });

  it('stops on an empty page', async () => {
    const { d, calls } = deps([{ status: 200, body: rows(3) }, { status: 200, body: { cargoquery: [] } }]);
    expect(await new CargoClient(d).all('ScoreboardGames', base)).toHaveLength(3);
    expect(calls).toHaveLength(2);
  });

  it('retries on 429, 5xx and Cargo ratelimited errors with growing backoff', async () => {
    const { d, calls, sleeps } = deps([
      { status: 429, body: {} },
      { status: 503, body: {} },
      { status: 200, body: { error: { code: 'ratelimited', info: "You've exceeded your rate limit" } } },
      { status: 200, body: rows(2) },
    ]);
    const c = new CargoClient(d);
    const got = await c.all('ScoreboardGames', base);
    expect(got).toHaveLength(2);
    expect(calls).toHaveLength(4);
    const backoffs = sleeps.filter((s) => s > 1500);
    expect(backoffs.length).toBe(3);
    expect(backoffs[1]!).toBeGreaterThan(backoffs[0]!);
    expect(backoffs[2]!).toBeGreaterThan(backoffs[1]!);
  });

  it('gives up after maxAttempts', async () => {
    const { d, calls } = deps(Array.from({ length: 6 }, () => ({ status: 500, body: {} })));
    await expect(new CargoClient(d).all('ScoreboardGames', base)).rejects.toThrow(/HTTP 500/);
    expect(calls).toHaveLength(6);
  });

  it('does not retry non-retryable errors', async () => {
    const { d, calls } = deps([{ status: 200, body: { error: { code: 'badquery', info: 'bad field' } } }]);
    await expect(new CargoClient(d).all('ScoreboardGames', base)).rejects.toThrow(/badquery/);
    expect(calls).toHaveLength(1);
  });

  it('caches pages and makes 0 network requests on a second run', async () => {
    const first = deps([{ status: 200, body: rows(3) }, { status: 200, body: rows(1, 3) }]);
    await new CargoClient(first.d).all('ScoreboardGames', base);
    expect(readdirSync(join(first.d.cacheDir, 'ScoreboardGames'))).toHaveLength(2);
    const second = deps([], { cacheDir: first.d.cacheDir });
    const c2 = new CargoClient(second.d);
    const got = await c2.all('ScoreboardGames', base);
    expect(got).toHaveLength(4);
    expect(second.calls).toHaveLength(0);
    expect(c2.networkRequests).toBe(0);
    expect(c2.cacheHits).toBe(2);
  });
});
