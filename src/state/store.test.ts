import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { START_FEN, playUci, posFromFen, posKey, sansToUci } from '../core/chess';
import { OpeningBook, type OpeningsJson } from '../core/openings';
import { DEFAULT_FILTERS, DEFAULT_SETTINGS } from '../core/types';
import { exportBackup } from '../db/backup';
import * as repo from '../db/repo';
import { useTestDb } from '../db/schema';
import { ENGINE_ID } from '../engine/engine';
import { setLichessCooldown } from '../sources/http';
import { fixture } from '../sources/__fixtures__/testing';
import {
  FakeChesscom,
  FakeLichess,
  FakePool,
  combinedFetch,
  lichessHistory,
  lichessLine,
  storedGame,
  testMistake,
  type ScoreTable,
} from '../services/__fixtures__/fakes';
import { JOB_LOCK } from '../services/jobs';
import { buildSession, computePracticeCounts } from '../services/training';
import * as store from './store';

// The real counting function, wrapped so tests can count the store's counting passes.
vi.mock('../services/training', async importOriginal => {
  const actual = await importOriginal<typeof import('../services/training')>();
  return { ...actual, computePracticeCounts: vi.fn(actual.computePracticeCounts) };
});

const NOW = Date.UTC(2026, 9, 8, 12);
const DAY = 86_400_000;
const fenAt = (sans: string): string => sansToUci(sans.split(' '), 40).reduce((fen, uci) => playUci(fen, uci)!, START_FEN);
const keyOf = (fen: string): string => posKey(posFromFen(fen)!);

/** Hero (Black) plays 3...Nd4 after 1.e4 e5 2.Nf3 Nc6 3.Bc4 in the trap games; the engine hates it. */
const AFTER_BC4 = fenAt('e4 e5 Nf3 Nc6 Bc4');
const TABLE: ScoreTable = { [keyOf(AFTER_BC4)]: { c6d4: -150, f8c5: 30 } };

let book: OpeningBook;
beforeAll(() => {
  book = OpeningBook.fromJson(JSON.parse(readFileSync(new URL('../../public/data/openings.json', import.meta.url), 'utf8')) as OpeningsJson);
});

let lichess: FakeLichess;
let pool: FakePool;

beforeEach(async () => {
  await store.__resetForTests();
  useTestDb();
  setLichessCooldown(0);
  lichess = new FakeLichess(lichessHistory('hero', 400, NOW - DAY));
  pool = new FakePool(2, TABLE);
  store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => NOW });
});

afterEach(async () => {
  await store.__resetForTests();
  vi.unstubAllGlobals();
  setLichessCooldown(0);
});

const HERO = { platform: 'lichess' as const, username: 'hero' };

async function setupHero(): Promise<void> {
  await store.init();
  await store.setupSelf([HERO]);
  await store.__jobsIdle();
}

/** New games for hero (White) in the English, 1.c4 e5 2.Nc3: positions the engine has not seen yet. */
function englishGames(n: number): Record<string, unknown>[] {
  return Array.from({ length: n }, (_, i) =>
    lichessLine({ id: `en${String(i).padStart(6, '0')}`, createdAt: NOW - DAY / 2 + i * 60_000, white: 'hero', black: `x${i}`, moves: 'c4 e5 Nc3 Nf6 g3 d5' }),
  );
}

/** A Web Storage area in memory (keys in insertion order). */
class MemoryStorage {
  private readonly data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  clear(): void {
    this.data.clear();
  }
  keys(): string[] {
    return [...this.data.keys()];
  }
}

/** Web Locks as in a browser where another tab holds the job lock. */
function lockHeldByAnotherTab(): void {
  vi.stubGlobal('navigator', {
    locks: { request: async (_n: string, _o: unknown, cb: (lock: unknown) => Promise<unknown>) => cb(null), query: async () => ({ held: [{ name: JOB_LOCK }] }) },
  });
}

/** Calls `action` once, as soon as an analysis reports the given phase; returns the action's promise. */
function onAnalysisPhase(phase: string, action: () => Promise<unknown>): { started(): Promise<unknown>; stop(): void } {
  let promise: Promise<unknown> | undefined;
  const stop = store.analysisProgress.subscribe(p => {
    if (p?.phase === phase && promise === undefined) promise = action();
  });
  return {
    started: async () => {
      await vi.waitFor(() => expect(promise).toBeDefined(), { timeout: 5000 });
      return promise;
    },
    stop,
  };
}

describe('init', () => {
  it('opens an empty database with the defaults', async () => {
    await store.init();
    expect(store.ready.value).toBe(true);
    expect(store.settings.value).toEqual(DEFAULT_SETTINGS);
    expect(store.filters.value).toEqual(DEFAULT_FILTERS);
    expect(store.profiles.value).toEqual([]);
    expect(store.selfProfile.value).toBeNull();
    expect(store.visibleMistakes.value).toEqual([]);
    expect(store.dueCount.value).toBe(0);
  });

  it('restores persisted filters, ignoring fields of the wrong type', async () => {
    const data = new Map<string, string>([['ca:filters', JSON.stringify({ color: 'black', minGames: 'x', speeds: ['blitz'], opening: null })]]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
    await store.init();
    expect(store.filters.value).toEqual({ ...DEFAULT_FILTERS, color: 'black', speeds: ['blitz'] });
    store.setFilters({ sort: 'loss' });
    expect(JSON.parse(data.get('ca:filters')!)).toMatchObject({ color: 'black', sort: 'loss' });
  });

  it('a deep link sets up the own profile and starts the first analysis', async () => {
    const replaceState = vi.fn();
    vi.stubGlobal('location', { hash: '#/?lichess=hero', search: '', pathname: '/app/' });
    vi.stubGlobal('history', { replaceState });
    await store.init();
    await store.__jobsIdle();
    expect(store.selfProfile.value).toMatchObject({ name: 'Hero', accounts: [{ platform: 'lichess', username: 'Hero' }] });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/app/#/');
    expect(store.mistakes.value.length).toBeGreaterThan(0);
  });

  it('a deep link for other accounts than the own profile asks first', async () => {
    await setupHero();
    await store.__resetForTests();
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => NOW });
    vi.stubGlobal('location', { hash: '#/?lichess=someone&chesscom=else', search: '', pathname: '/' });
    vi.stubGlobal('history', { replaceState: () => undefined });
    await store.init();
    await store.__jobsIdle();
    expect(store.selfProfile.value!.accounts).toEqual([{ platform: 'lichess', username: 'Hero' }]);
    expect(store.notice.value).toMatchObject({
      kind: 'info',
      text: 'This link is for someone / else, not Hero.',
      action: { label: 'Analyze someone / else instead' },
    });
    // Not about a job: no topic, nothing a ProgressCard shows.
    expect(store.notice.value).not.toHaveProperty('topic');
    expect(store.notice.value).not.toHaveProperty('dedupeKey');
  });

  it('auto-syncs on open when the last sync is older than 6 hours', async () => {
    await setupHero();
    await store.__resetForTests();
    lichess.requests.length = 0;
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => NOW + 7 * 3_600_000 });
    await store.init();
    await store.__jobsIdle();
    expect(lichess.requests.some(u => u.pathname.startsWith('/api/games/user/'))).toBe(true);

    await store.__resetForTests();
    lichess.requests.length = 0;
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => NOW + 8 * 3_600_000 });
    await store.init();
    await store.__jobsIdle();
    expect(lichess.requests).toEqual([]);
  });

  it('auto-sync is off when the setting says so', async () => {
    await setupHero();
    await store.updateSettings({ autoSync: false });
    await store.__resetForTests();
    lichess.requests.length = 0;
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => NOW + 30 * DAY });
    await store.init();
    await store.__jobsIdle();
    expect(lichess.requests).toEqual([]);
  });
});

describe('setupSelf and refresh', () => {
  it('first run: newest 300 games, analyse, backfill, analyse again', async () => {
    const analysisPhases: string[] = [];
    const stop = store.analysisProgress.subscribe(p => {
      if (p && analysisPhases.at(-1) !== p.phase) analysisPhases.push(p.phase);
    });
    await store.init();
    const profile = await store.setupSelf([{ platform: 'lichess', username: ' hero ' }]);
    expect(profile).toMatchObject({ kind: 'self', name: 'Hero', accounts: [{ platform: 'lichess', username: 'Hero' }] });
    await store.__jobsIdle();
    stop();

    const exports = lichess.requests.filter(u => u.pathname.startsWith('/api/games/user/')).map(u => Object.fromEntries(u.searchParams));
    expect(exports[0]).toMatchObject({ sort: 'dateDesc', max: '300' });
    expect(exports.slice(1).map(q => q.sort)).toEqual(['dateAsc', 'dateDesc']);
    expect(exports[2]).toMatchObject({ max: String(1000 - (300 - Math.floor(300 / 7))) });
    expect(analysisPhases.filter(p => p === 'done')).toHaveLength(2);

    // 400 games, every 7th aborted.
    expect(store.games.value).toHaveLength(400 - Math.floor(400 / 7));
    expect(store.mistakes.value.map(m => [m.move, m.color])).toEqual([['c6d4', 'black']]);
    expect(store.visibleMistakes.value.map(m => m.move)).toEqual(['c6d4']);
    expect(store.dueCount.value).toBe(1);
    expect(store.syncProgress.value!.phase).toBe('done');
    expect(store.analysisProgress.value!.phase).toBe('done');
    expect(store.busy.value).toBe(false);
    expect(store.selfProfile.value).toMatchObject({ lastSyncAt: NOW, lastAnalysisAt: NOW });
    expect(store.settings.value.storagePersisted).toBe(false);
    expect(store.getMistakeByShortId(store.mistakes.value[0]!.shortId)).toBe(store.mistakes.value[0]);
  });

  it('a refresh without new games does not re-analyse', async () => {
    await setupHero();
    const calls = pool.calls.length;
    const phases: string[] = [];
    const stop = store.analysisProgress.subscribe(p => p && phases.push(p.phase));
    phases.length = 0;
    await store.refresh();
    stop();
    expect(phases).toEqual([]);
    expect(pool.calls).toHaveLength(calls);
    // Changed analysis settings do trigger it (from the cache: no new engine work for unchanged depths).
    await store.updateSettings({ openingPlies: 16 });
    await store.refresh();
    expect(store.analysisProgress.value!.phase).toBe('done');
  });

  it('rejects unknown and closed accounts with a friendly error naming the account', async () => {
    await store.init();
    lichess.missing.add('ghost');
    const err = await store.setupSelf([{ platform: 'lichess', username: 'ghost' }]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(store.AccountError);
    expect(err).toMatchObject({
      kind: 'not-found',
      account: { platform: 'lichess', username: 'ghost' },
      message: 'No Lichess account “ghost”.',
    });

    const cc = new FakeChesscom('Closed1');
    const closedFetch = combinedFetch({
      lichess,
      other: async input => (String(input).endsWith('/closed1') ? Response.json({ username: 'closed1', status: 'closed:fair_play_violations' }) : cc.fetchImpl(input)),
    });
    store.__setTestDeps({ fetchImpl: closedFetch, pool, book, now: () => NOW });
    await expect(store.setupSelf([{ platform: 'chesscom', username: 'Closed1' }])).rejects.toMatchObject({
      kind: 'closed',
      message: 'The Chess.com account “Closed1” is closed.',
    });
    await expect(store.setupSelf([{ platform: 'lichess', username: '  ' }])).rejects.toThrow(/Enter a Lichess or Chess.com username/);
    expect(store.selfProfile.value).toBeNull();
  });

  it('accepts an account it cannot check (blocked request) with a notice; the failed sync is reported', async () => {
    await store.init();
    // Not a TypeError, so nothing is retried (retries with back-off are covered by the sources tests).
    const blocked = (async () => {
      throw new Error('blocked by an extension');
    }) as typeof fetch;
    store.__setTestDeps({ fetchImpl: blocked, pool, book, now: () => NOW });
    const notices: string[] = [];
    const stop = store.notice.subscribe(n => n && notices.push(`${n.kind}: ${n.text}`));
    const profile = await store.setupSelf([HERO]);
    expect(profile.accounts).toEqual([HERO]);
    await store.__jobsIdle();
    stop();
    expect(notices[0]).toMatch(/^info: Couldn’t check the Lichess account “hero”/);
    expect(notices.at(-1)).toMatch(/^error: Lichess “hero”: .*blocked by an extension/);
    expect(store.syncProgress.value).toMatchObject({ phase: 'error', errorKind: 'unknown' });
  });

  it('rejects an account whose site cannot be reached at all (CORS, offline) and stores nothing', async () => {
    await store.init();
    let calls = 0;
    const unreachable = (async () => {
      calls++;
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    store.__setTestDeps({ fetchImpl: unreachable, pool, book, now: () => NOW });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const setup = store.setupSelf([HERO]);
      const settled = expect(setup).rejects.toMatchObject({ name: 'AccountError', kind: 'network', account: HERO });
      await vi.advanceTimersByTimeAsync(10_000); // fetchWithRetry's back-off: 1 + 2 + 4 s
      await settled;
    } finally {
      vi.useRealTimers();
    }
    expect(calls).toBe(4);
    expect(store.selfProfile.value).toBeNull();
    expect(await repo.listProfiles()).toEqual([]);
  });

  it('a first sync that fails for every account neither analyses nothing nor backfills; the retry is still a first run', async () => {
    await store.init();
    const exports = (): URL[] => lichess.requests.filter(u => u.pathname.startsWith('/api/games/user/'));
    lichess.override = url => (url.pathname.startsWith('/api/games/user/') ? new Response('', { status: 403 }) : undefined);
    await store.setupSelf([HERO]);
    await store.__jobsIdle();
    expect(exports()).toHaveLength(1);
    expect(store.syncProgress.value).toMatchObject({ phase: 'error' });
    expect(store.analysisProgress.value).toBeNull();
    expect(store.selfProfile.value?.lastAnalysisAt).toBeUndefined();

    // Lichess answers again: the newest 300 first, analysed, then the backfill.
    lichess.override = null;
    await store.refresh();
    expect(exports()[1]?.searchParams.get('max')).toBe('300');
    expect(store.games.value).toHaveLength(400 - Math.floor(400 / 7)); // every 7th game was aborted
    expect(store.selfProfile.value?.lastAnalysisAt).toBe(NOW);
  });

  it('updateSelfAccounts drops the games of a platform that has no account left', async () => {
    await setupHero();
    const cc = new FakeChesscom('HeroCC');
    cc.addMonth(2026, 10, 4, 1);
    store.__setTestDeps({ fetchImpl: combinedFetch({ lichess, chesscom: cc }), pool, book, now: () => NOW });
    await store.updateSelfAccounts([{ platform: 'chesscom', username: 'HeroCC' }]);
    await store.__jobsIdle();
    expect(store.selfProfile.value).toMatchObject({ name: 'HeroCC', accounts: [{ platform: 'chesscom', username: 'HeroCC' }] });
    expect(store.games.value.map(g => g.platform)).toEqual(['chesscom', 'chesscom', 'chesscom', 'chesscom']);
    expect(await repo.getSyncStates(store.selfProfile.value!.id)).toHaveLength(1);
  });

  it('an account added while a refresh runs is downloaded: that refresh read the old accounts, so a new one replaces it', async () => {
    const cc = new FakeChesscom('HeroCC');
    cc.addMonth(2026, 10, 4, 1);
    store.__setTestDeps({ fetchImpl: combinedFetch({ lichess, chesscom: cc }), pool, book, now: () => NOW });
    await setupHero();
    // New games, so the next refresh has engine work; the user adds an account in Settings meanwhile.
    lichess.games = [...lichess.games, ...englishGames(4)];
    pool.delayMs = 30;
    const change = onAnalysisPhase('evaluating', () => store.updateSelfAccounts([HERO, { platform: 'chesscom', username: 'HeroCC' }]));
    const running = store.refresh().catch((err: unknown) => err);
    await change.started();
    change.stop();
    // The running refresh was stopped (an abort, which the UI does not report)…
    expect(await running).toMatchObject({ name: 'AbortError' });
    await store.__jobsIdle();
    // …and the one updateSelfAccounts started synced both accounts and analysed.
    expect(cc.requests.some(u => u.endsWith('/games/archives'))).toBe(true);
    expect(store.games.value.filter(g => g.platform === 'chesscom')).toHaveLength(4);
    expect((await repo.getSyncStates(store.selfProfile.value!.id)).map(s => s.platform).sort()).toEqual(['chesscom', 'lichess']);
    expect(store.analysisProgress.value).toMatchObject({ phase: 'done', gamesUsed: store.games.value.length });
  });

  it('an account added while a re-analysis runs lets it finish (only a refresh read the accounts), then syncs it', async () => {
    const cc = new FakeChesscom('HeroCC');
    cc.addMonth(2026, 10, 4, 1);
    store.__setTestDeps({ fetchImpl: combinedFetch({ lichess, chesscom: cc }), pool, book, now: () => NOW });
    await setupHero();
    await store.updateSettings({ openingPlies: 16 });
    pool.delayMs = 30;
    const phases: string[] = [];
    const stop = store.analysisProgress.subscribe(p => p && phases.push(p.phase));
    const change = onAnalysisPhase('evaluating', () => store.updateSelfAccounts([HERO, { platform: 'chesscom', username: 'HeroCC' }]));
    await store.analyze();
    await change.started();
    change.stop();
    await store.__jobsIdle();
    stop();
    expect(phases).not.toContain('cancelled');
    expect(store.games.value.filter(g => g.platform === 'chesscom')).toHaveLength(4);
  });

  it('replacing the only account with one that has no games yet removes the old leaks (reviewed ones stay, dormant)', async () => {
    await setupHero();
    const id = store.selfProfile.value!.id;
    // Two leaks of the old (mistyped) account: c6d4 was trained, the other one never.
    const [card] = await store.startSession();
    await store.gradeCard(card!, 'good');
    await repo.upsertMistakes([testMistake(id, fenAt('e4'), 'f7f6')]);
    const fresh = new FakeLichess([]);
    store.__setTestDeps({ fetchImpl: fresh.fetchImpl, pool, book, now: () => NOW });
    await store.updateSelfAccounts([{ platform: 'lichess', username: 'newbie' }]);
    await store.__jobsIdle();

    expect(await repo.countGames(id)).toBe(0);
    expect(store.visibleMistakes.value).toEqual([]);
    expect(store.trainingCounts.value.total).toBe(0);
    expect((await repo.getMistakes(id)).map(m => [m.move, m.dormant])).toEqual([['c6d4', true]]);
    expect(store.reviews.value.size).toBe(1);
    // Starts over as never analysed: the new account's first refresh is a quick first pass.
    expect(store.selfProfile.value).toMatchObject({ name: 'newbie', accounts: [{ platform: 'lichess', username: 'newbie' }] });
    expect(store.selfProfile.value!.lastAnalysisAt).toBeUndefined();
    expect(fresh.requests.find(u => u.pathname.startsWith('/api/games/user/'))?.searchParams.get('max')).toBe('300');
  });

  it('a settings change made while an analysis runs is not recorded as applied: the next refresh applies it', async () => {
    // 4...Nd4 looks bad up to depth 14 but is fine at depth 18 (the Thorough confirm depth).
    pool = new FakePool(2, { [keyOf(AFTER_BC4)]: { c6d4: (d: number) => (d >= 18 ? 30 : -150), f8c5: 30 } });
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => NOW });
    await setupHero();
    expect(store.mistakes.value.map(m => m.move)).toEqual(['c6d4']);
    lichess.games = [...lichess.games, ...englishGames(4)];
    pool.delayMs = 30;
    // The user picks Thorough while the refresh's analysis (Standard, 10 → 14) runs.
    const change = onAnalysisPhase('evaluating', () => store.updateSettings({ preset: 'thorough' }));
    await store.refresh();
    await change.started();
    change.stop();
    expect(pool.calls.some(c => c.depth === 18)).toBe(false);
    expect(store.settings.value.preset).toBe('thorough');

    pool.delayMs = 0;
    await store.refresh();
    expect(pool.calls.some(c => c.depth === 18)).toBe(true);
    expect(store.visibleMistakes.value).toEqual([]);
  });

  it('cancelJobs stops a running analysis and keeps what was found', async () => {
    await store.init();
    pool.delayMs = 30;
    await store.setupSelf([HERO]);
    await vi.waitFor(() => expect(store.analysisProgress.value?.phase).toBe('evaluating'), { timeout: 5000 });
    store.cancelJobs();
    await store.__jobsIdle();
    expect(store.analysisProgress.value!.phase).toBe('cancelled');
    expect(store.busy.value).toBe(false);
    expect(store.selfProfile.value!.lastAnalysisAt).toBeUndefined();
    await expect(store.refresh()).resolves.toBeUndefined();
  });

  it('the same job requested twice runs once', async () => {
    await setupHero();
    lichess.requests.length = 0;
    await Promise.all([store.refresh(), store.refresh()]);
    expect(lichess.requests.filter(u => u.searchParams.get('sort') === 'dateAsc')).toHaveLength(1);
  });
});

describe('mistakes found while an analysis runs', () => {
  it('reach the signal at most once per MISTAKES_MERGE_MS (not every write batch); the end state equals the database', async () => {
    // Hero (Black) answers each of 20 first moves with 1...a6, twice: 20 positions, each a leak.
    const firsts = ['a3', 'a4', 'b3', 'b4', 'c3', 'c4', 'd3', 'd4', 'e3', 'e4', 'f3', 'f4', 'g3', 'g4', 'h3', 'h4', 'Na3', 'Nc3', 'Nf3', 'Nh3'];
    const table: ScoreTable = Object.fromEntries(firsts.map(f => [keyOf(fenAt(f)), { a7a6: -150, e7e6: 30 }]));
    const self = await repo.ensureSelfProfile({ name: 'hero', accounts: [], aliases: [] }, NOW);
    await repo.addGames(firsts.flatMap((f, i) => [0, 1].map(j => storedGame(self.id, `g${i}-${j}`, `${f} a6`, 'black', NOW - (2 * i + j) * 3_600_000))));
    // One engine, 40 ms per search, two searches per position: a run of about 1.6 s.
    pool = new FakePool(1, table);
    pool.delayMs = 40;
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => NOW });
    await store.init();

    const writes = vi.spyOn(repo, 'upsertMistakes');
    const merges: number[] = [];
    const stop = store.mistakes.subscribe(() => {
      if (store.analysisProgress.value?.phase === 'evaluating') merges.push(performance.now());
    });
    await store.analyze();
    stop();

    // The database got a batch every FLUSH_MS (300 ms); the signal far fewer updates, a second apart.
    const batches = writes.mock.calls.length;
    expect(batches).toBeGreaterThanOrEqual(4);
    expect(merges.length).toBeGreaterThanOrEqual(1);
    expect(merges.length).toBeLessThan(batches);
    for (let i = 1; i < merges.length; i++) expect(merges[i]! - merges[i - 1]!).toBeGreaterThanOrEqual(store.MISTAKES_MERGE_MS - 20);
    // The end of the run reloads what was stored.
    expect(store.mistakes.value).toHaveLength(20);
    expect(store.mistakes.value).toEqual(await repo.getMistakes(self.id));
  });
});

describe('job notices', () => {
  const HERO_CC = { platform: 'chesscom' as const, username: 'HeroCC' };
  const lichessExportFails = (url: URL): Response | undefined => (url.pathname.startsWith('/api/games/user/') ? new Response('', { status: 403 }) : undefined);

  /** Every notice published while `run` runs. */
  async function noticesOf(run: () => Promise<unknown>): Promise<store.Notice[]> {
    const seen: store.Notice[] = [];
    const stop = store.notice.subscribe(n => n && seen.push(n));
    try {
      await run();
      await store.__jobsIdle();
    } finally {
      stop();
    }
    return seen;
  }

  it('a sync that fails for one of two accounts: a job notice without a dedupe key (the ProgressCard says done)', async () => {
    await store.init();
    const cc = new FakeChesscom('HeroCC');
    cc.addMonth(2026, 10, 4, 1);
    lichess.override = lichessExportFails;
    store.__setTestDeps({ fetchImpl: combinedFetch({ lichess, chesscom: cc }), pool, book, now: () => NOW });
    const seen = await noticesOf(() => store.setupSelf([HERO, HERO_CC]));
    const id = store.selfProfile.value!.id;
    expect(store.syncProgress.value).toMatchObject({ phase: 'done' });
    const job = seen.filter(n => n.topic === 'job');
    expect(job.length).toBeGreaterThan(0);
    for (const n of job) {
      // A 403 for the games of an existing account: the site reports it closed.
      expect(n).toMatchObject({ kind: 'error', profileId: id, text: 'The Lichess account “Hero” is closed.' });
      expect(n).not.toHaveProperty('dedupeKey');
    }
  });

  it('a sync whose only account fails: the notice carries the ProgressCard’s key s<error>', async () => {
    await store.init();
    lichess.override = lichessExportFails;
    const seen = await noticesOf(() => store.setupSelf([HERO]));
    const progress = store.syncProgress.value!;
    expect(progress).toMatchObject({ phase: 'error', error: expect.any(String) });
    expect(seen.at(-1)).toEqual({
      kind: 'error',
      text: 'The Lichess account “Hero” is closed.',
      topic: 'job',
      profileId: store.selfProfile.value!.id,
      dedupeKey: `s${progress.error!}`,
    });
  });

  it('a sync where every one of two accounts fails: both errors, no dedupe key (the card shows only the first)', async () => {
    await store.init();
    const cc = new FakeChesscom('HeroCC');
    const archivesFail: typeof fetch = async (input, init) =>
      String(input).endsWith('/games/archives') ? new Response('', { status: 403 }) : cc.fetchImpl(input, init);
    lichess.override = lichessExportFails;
    store.__setTestDeps({ fetchImpl: combinedFetch({ lichess, other: archivesFail }), pool, book, now: () => NOW });
    const seen = await noticesOf(() => store.setupSelf([HERO, HERO_CC]));
    expect(store.syncProgress.value).toMatchObject({ phase: 'error' });
    const last = seen.at(-1)!;
    expect(last).toMatchObject({ kind: 'error', topic: 'job', profileId: store.selfProfile.value!.id, text: 'The Lichess account “Hero” is closed. The Chess.com account “HeroCC” is closed.' });
    expect(last).not.toHaveProperty('dedupeKey');
  });

  it('a rate limit that stopped the only account: the notice carries the pause key the ProgressCard shows', async () => {
    await store.init();
    lichess.override = url => (url.pathname.startsWith('/api/games/user/') ? new Response('', { status: 429 }) : undefined);
    const seen = await noticesOf(() => store.setupSelf([HERO]));
    const progress = store.syncProgress.value!;
    expect(progress).toMatchObject({ phase: 'cooldown', errorKind: 'rate-limited' });
    expect(seen.at(-1)).toEqual({
      kind: 'error',
      text: 'Lichess asked us to slow down; try again later.',
      topic: 'job',
      profileId: store.selfProfile.value!.id,
      dedupeKey: store.PAUSE_KEY,
    });
  });

  it('a rate limit on one of two accounts while the other works: no dedupe key (the sync ends done; the notice is the only signal)', async () => {
    await store.init();
    const cc = new FakeChesscom('HeroCC');
    cc.addMonth(2026, 10, 4, 1);
    lichess.override = url => (url.pathname.startsWith('/api/games/user/') ? new Response('', { status: 429 }) : undefined);
    store.__setTestDeps({ fetchImpl: combinedFetch({ lichess, chesscom: cc }), pool, book, now: () => NOW });
    const seen = await noticesOf(() => store.setupSelf([HERO, HERO_CC]));
    expect(store.syncProgress.value).toMatchObject({ phase: 'done' });
    const job = seen.filter(n => n.topic === 'job' && n.text.includes('slow down'));
    expect(job.length).toBeGreaterThan(0);
    for (const n of job) expect(n).not.toHaveProperty('dedupeKey');
  });

  it('a partial analysis: the notice carries the ProgressCard’s key d<startedAt>', async () => {
    pool.failOn.add(keyOf(AFTER_BC4));
    await setupHero();
    const run = store.analysisProgress.value!;
    expect(run).toMatchObject({ phase: 'done', error: '1 position couldn’t be checked.' });
    expect(store.notice.value).toEqual({
      kind: 'error',
      text: '1 position couldn’t be checked.',
      topic: 'job',
      profileId: store.selfProfile.value!.id,
      dedupeKey: `d${run.startedAt}`,
    });
  });

  it('another tab holds the job lock: a sync waits with the other-tab notice; a file import is refused', async () => {
    await setupHero();
    const id = store.selfProfile.value!.id;
    lockHeldByAnotherTab();
    await store.refresh();
    expect(store.otherTabBusy.value).toBe(true);
    expect(store.notice.value).toEqual({
      kind: 'info',
      text: 'Analyzing in another tab.',
      topic: 'job',
      profileId: id,
      dedupeKey: 'other-tab',
    });
    const pgn = '[White "Hero"]\n[Black "Other"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0\n';
    await expect(store.importPgn(new Blob([pgn]), {})).rejects.toThrow(
      new Error('Busy in another tab; try again when it finishes.'),
    );
  });

  it('notices that are not about a job have no topic', async () => {
    await store.init();
    const otb = '[White "Me"]\n[Black "Other"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0\n';
    await store.importPgn(new Blob([otb]), { aliases: ['Me'] });
    expect(store.notice.value).toEqual({ kind: 'success', text: 'Imported 1 game.' });
  });
});

describe('mistakes, filters and settings', () => {
  it('snooze hides a mistake until the date; restore and ignore update the signal and the database', async () => {
    await setupHero();
    const m = store.mistakes.value[0]!;
    await store.setMistakeStatus(m.id, 'active', { snoozeDays: 3 });
    expect(store.mistakes.value[0]!.snoozedUntil).toBe(NOW + 3 * DAY);
    expect(store.visibleMistakes.value).toEqual([]);
    await store.setMistakeStatus(m.id, 'active');
    expect(store.mistakes.value[0]!.snoozedUntil).toBeUndefined();
    expect(store.visibleMistakes.value).toHaveLength(1);
    await store.setMistakeStatus(m.id, 'ignored', { reason: 'repertoire' });
    expect((await repo.getMistakes(m.profileId))[0]).toMatchObject({ status: 'ignored', ignoreReason: 'repertoire' });
    expect(store.visibleMistakes.value).toEqual([]);
  });

  it('view filters apply live', async () => {
    await setupHero();
    store.setFilters({ color: 'white' });
    expect(store.visibleMistakes.value).toEqual([]);
    store.setFilters({ color: 'black', sort: 'due' });
    expect(store.visibleMistakes.value.map(m => m.move)).toEqual(['c6d4']);
  });

  it('updateSettings saves and publishes the settings', async () => {
    await store.init();
    await store.updateSettings({ preset: 'quick', newPerDay: 2 });
    expect(store.settings.value).toMatchObject({ preset: 'quick', newPerDay: 2 });
    expect(await repo.getSettings()).toMatchObject({ preset: 'quick', newPerDay: 2 });
  });
});

describe('training', () => {
  it('session, judged moves (cached, known and live) and grading', async () => {
    await setupHero();
    const cards = await store.startSession();
    expect(cards).toHaveLength(1);
    const card = cards[0]!;
    expect(card).toMatchObject({ isNew: true, mistake: { move: 'c6d4' } });

    expect(await store.submitMove(card, 'c6d4')).toEqual({ kind: 'habit' });
    expect(await store.submitMove(card, 'f8c5')).toMatchObject({ kind: 'correct', best: true });
    const callsBefore = pool.calls.length;
    // An unknown move is evaluated live at the confirm depth, interactive priority.
    const verdict = await store.submitMove(card, 'g8f6');
    expect(verdict).toMatchObject({ kind: 'correct', best: false });
    expect(pool.calls.slice(callsBefore)).toEqual([expect.objectContaining({ moves: ['g8f6', 'f8c5'], depth: 14, priority: 'interactive' })]);
    expect(store.mistakes.value[0]!.acceptable).toContain('g8f6');
    // The verdict is remembered: no second engine call.
    expect(await store.submitMove({ ...card, mistake: store.mistakes.value[0]! }, 'g8f6')).toMatchObject({ kind: 'correct' });
    expect(pool.calls).toHaveLength(callsBefore + 1);

    const relearn = await store.gradeCard(card, 'again');
    expect(relearn).toMatchObject({ reps: 0, lapses: 1, due: NOW + 10 * 60_000 });
    // Grading the same card object again builds on the stored review and counts the new card once.
    const review = await store.gradeCard(card, 'good');
    expect(review).toMatchObject({ reps: 1, lapses: 1, due: NOW + DAY });
    expect(store.reviews.value.get(card.mistake.id)).toEqual(review);
    expect(store.dueCount.value).toBe(0);
    expect(await store.startSession()).toEqual([]);
  });

  it('the daily new-card limit counts cards started today', async () => {
    await setupHero();
    await store.updateSettings({ newPerDay: 0 });
    expect(await store.startSession()).toEqual([]);
    expect(store.dueCount.value).toBe(0);
  });

  it('trainingCounts tells due reviews from new positions available today (the example data)', async () => {
    const demo = readFileSync(new URL('../../public/demo/demo.json', import.meta.url), 'utf8');
    // Two days after the example was made: every review is due, and no card was started "today" in any time zone.
    const at = (JSON.parse(demo) as { exportedAt: number }).exportedAt + 2 * DAY;
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => at });
    await store.init();
    await store.importData(new Blob([demo]));
    const unlimited = (newToday: number): number =>
      buildSession(store.mistakes.value, [...store.reviews.value.values()], at, { size: Number.MAX_SAFE_INTEGER, newToday, newPerDay: 5 }).length;

    expect(store.settings.value.newPerDay).toBe(5);
    expect(store.trainingCounts.value).toEqual({ dueReviews: 6, newAvailable: 5, total: 11 });
    expect(store.trainingCounts.value.total).toBe(unlimited(0));
    expect(store.dueCount.value).toBe(11);

    // Today's five new cards are started: only the reviews are left.
    const unseen = store.visibleMistakes.value.filter(m => !store.reviews.value.has(m.id)).slice(0, 5);
    for (const m of unseen) await repo.addAttempt({ mistakeId: m.id, profileId: m.profileId, at, grade: 'good' });
    await store.startSession(); // reloads today's new-card count
    expect(store.trainingCounts.value).toEqual({ dueReviews: 6, newAvailable: 0, total: 6 });
    expect(store.trainingCounts.value.total).toBe(unlimited(5));

    // A review graded now is due again later.
    const [card] = await store.startSession();
    expect(card!.isNew).toBe(false);
    await store.gradeCard(card!, 'good');
    expect(store.trainingCounts.value).toEqual({ dueReviews: 5, newAvailable: 0, total: 5 });
  });

  it('practiceCounts is the one counting pass: trainingCounts and dueCount derive from it, and unrelated settings saves do not recount', async () => {
    await setupHero();
    const passes = vi.mocked(computePracticeCounts);
    await store.updateSettings({ newPerDay: 4 });
    passes.mockClear();
    const counts = store.practiceCounts.value;
    expect(counts).toEqual({ dueReviews: 0, newAvailable: 1, total: 1, unseen: 1, upToDate: 0, trainable: 1 });
    expect(store.trainingCounts.value).toEqual({ dueReviews: counts.dueReviews, newAvailable: counts.newAvailable, total: counts.total });
    expect(store.dueCount.value).toBe(1);
    expect(passes).toHaveBeenCalledTimes(1);

    // Saving other settings (sound, analysis) does not count again.
    await store.updateSettings({ preset: 'quick', sound: false });
    expect(store.trainingCounts.value.total).toBe(1);
    expect(store.practiceCounts.value).toBe(counts);
    expect(passes).toHaveBeenCalledTimes(1);

    // A graded card is counted again, once for all three.
    const [card] = await store.startSession();
    await store.gradeCard(card!, 'good');
    expect(store.practiceCounts.value).toEqual({ dueReviews: 0, newAvailable: 0, total: 0, unseen: 0, upToDate: 1, trainable: 1, nextDue: NOW + DAY });
    expect(store.trainingCounts.value).toEqual({ dueReviews: 0, newAvailable: 0, total: 0 });
    expect(store.dueCount.value).toBe(0);
    expect(passes).toHaveBeenCalledTimes(2);
    expect(store.newToday.value).toBe(1);
  });

  it('startSession: review, learn, and learn beyond the daily allowance (the example data)', async () => {
    const demo = readFileSync(new URL('../../public/demo/demo.json', import.meta.url), 'utf8');
    const at = (JSON.parse(demo) as { exportedAt: number }).exportedAt + 2 * DAY;
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => at });
    await store.init();
    await store.importData(new Blob([demo]));
    const { unseen } = store.practiceCounts.value;
    expect(store.practiceCounts.value).toMatchObject({ dueReviews: 6, newAvailable: 5 });
    expect(unseen).toBeGreaterThanOrEqual(10);
    expect(store.settings.value).toMatchObject({ sessionSize: 10, newPerDay: 5 });
    const kinds = (cards: { isNew: boolean }[]): string => cards.map(c => (c.isNew ? 'n' : 'r')).join('');

    expect(kinds(await store.startSession({ mode: 'review' }))).toBe('rrrrrr');
    const learn = await store.startSession({ mode: 'learn' });
    expect(kinds(learn)).toBe('nnnnn');
    // Mixed (the default) is today's session: the reviews, then new positions up to the session size.
    const mixed = await store.startSession();
    expect(kinds(mixed).split('').sort().join('')).toBe('nnnnrrrrrr');
    expect(await store.startSession({ mode: 'mixed' })).toEqual(mixed);

    // Today's five new positions are practiced.
    for (const card of learn) await store.gradeCard(card, 'good');
    expect(store.newToday.value).toBe(5);
    expect(await store.startSession({ mode: 'learn' })).toEqual([]);
    const more = await store.startSession({ mode: 'learn', beyondDailyLimit: true });
    expect(kinds(more)).toBe('nnnnn');
    const learned = new Set(learn.map(c => c.mistake.id));
    expect(more.some(c => learned.has(c.mistake.id))).toBe(false);
    // Beyond the allowance: up to min(newPerDay, sessionSize) new positions.
    await store.updateSettings({ newPerDay: 3 });
    expect(await store.startSession({ mode: 'learn' })).toEqual([]);
    expect(kinds(await store.startSession({ mode: 'learn', beyondDailyLimit: true }))).toBe('nnn');
    await store.updateSettings({ newPerDay: 20, sessionSize: 5 });
    expect(kinds(await store.startSession({ mode: 'learn', beyondDailyLimit: true }))).toBe('nnnnn');
    // beyondDailyLimit is only for learn sessions.
    await store.updateSettings({ newPerDay: 5, sessionSize: 10 });
    expect(kinds(await store.startSession({ mode: 'review', beyondDailyLimit: true }))).toBe('rrrrrr');
    expect(kinds(await store.startSession({ mode: 'mixed', beyondDailyLimit: true }))).toBe('rrrrrr');
  });

  it('a tab left open overnight: the minute clock starts the new day with the full new-position allowance (the example data)', async () => {
    const demo = readFileSync(new URL('../../public/demo/demo.json', import.meta.url), 'utf8');
    const at = (JSON.parse(demo) as { exportedAt: number }).exportedAt + 2 * DAY;
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => at });
    await store.init();
    await store.importData(new Blob([demo]));
    const learn = await store.startSession({ mode: 'learn' });
    for (const card of learn) await store.gradeCard(card, 'good');
    expect(store.newToday.value).toBe(5);
    expect(store.practiceCounts.value.newAvailable).toBe(0);

    // 9:00 the next local morning (whatever the time zone and DST): only the clock has ticked, nothing recounted.
    const day = new Date(at);
    const nextMorning = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 9).getTime();
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => nextMorning });
    expect(store.newToday.value).toBe(0);
    expect(store.practiceCounts.value.newAvailable).toBe(5);
    expect(store.trainingCounts.value.newAvailable).toBe(5);
    const learned = new Set(learn.map(c => c.mistake.id));
    const next = await store.startSession({ mode: 'learn' });
    expect(next).toHaveLength(5);
    expect(next.every(c => c.isNew && !learned.has(c.mistake.id))).toBe(true);
    expect(store.newToday.value).toBe(0);
  });

  it('prep drills ignore the session mode and the daily allowance', async () => {
    await store.init();
    await store.updateSettings({ newPerDay: 0 });
    const rival = await repo.createProfile({ name: 'Rival', kind: 'opponent', accounts: [], aliases: [] }, NOW);
    await repo.upsertMistakes([testMistake(rival.id, fenAt('e4'), 'f7f6'), testMistake(rival.id, fenAt('e4'), 'g7g5', { winLoss: 40 })]);
    const drill = await store.startSession({ profileId: rival.id });
    expect(drill.map(c => [c.mistake.move, c.isNew])).toEqual([
      ['g7g5', true],
      ['f7f6', true],
    ]);
    for (const mode of ['mixed', 'review', 'learn'] as const) {
      expect(await store.startSession({ profileId: rival.id, mode })).toEqual(drill);
      expect(await store.startSession({ profileId: rival.id, mode, beyondDailyLimit: true })).toEqual(drill);
    }
  });

  it('positionEval reads this engine build’s cached evaluation of a position', async () => {
    await setupHero();
    const m = store.mistakes.value[0]!;
    const ev = await store.positionEval(m.posKey);
    expect(ev).toMatchObject({ key: `${ENGINE_ID}|${m.posKey}`, posKey: m.posKey, engine: ENGINE_ID, best: { move: 'f8c5' } });
    expect(ev!.moves).toHaveProperty('c6d4');
    // Never analyzed, or analyzed only by another engine build: nothing.
    const elsewhere = keyOf(fenAt('a4 h5 h4 a5'));
    expect(await store.positionEval(elsewhere)).toBeUndefined();
    await repo.putEval({ ...ev!, key: `sf18@1|${elsewhere}`, posKey: elsewhere, engine: 'sf18@1' });
    expect(await store.positionEval(elsewhere)).toBeUndefined();
  });

  it('practiceStats: attempts per local day and the current streak', async () => {
    await setupHero();
    const id = store.selfProfile.value!.id;
    for (const [daysAgo, grade] of [
      [0, 'good'],
      [0, 'again'],
      [1, 'hard'],
      [2, 'good'],
      [4, 'good'],
    ] as const) {
      await repo.addAttempt({ mistakeId: 'm', profileId: id, at: NOW - daysAgo * DAY, grade });
    }
    const stats = await store.practiceStats(7);
    expect(stats.byDay).toHaveLength(7);
    expect(stats.byDay.map(d => d.total)).toEqual([0, 0, 1, 0, 1, 1, 2]);
    expect(stats.byDay.at(-1)).toMatchObject({ total: 2, correct: 1 });
    expect(stats.streak).toBe(3);
  });

  it('the streak may end yesterday', async () => {
    await setupHero();
    const id = store.selfProfile.value!.id;
    await repo.addAttempt({ mistakeId: 'm', profileId: id, at: NOW - DAY, grade: 'good' });
    await repo.addAttempt({ mistakeId: 'm', profileId: id, at: NOW - 2 * DAY, grade: 'good' });
    expect((await store.practiceStats(3)).streak).toBe(2);
  });
});

describe('scout', () => {
  it('adds a scouted player, syncs at most 500 of their games, analyses with refutations and offers a prep drill', async () => {
    await setupHero();
    const rival = new FakeLichess(lichessHistory('rival', 30, NOW - DAY, { idPrefix: 'r' }));
    const after = playUci(AFTER_BC4, 'c6d4')!;
    const scoutPool = new FakePool(2, { ...TABLE, [keyOf(after)]: { f3e5: 120, c2c3: -60 } });
    store.__setTestDeps({ fetchImpl: combinedFetch({ lichess: rival }), pool: scoutPool, book, now: () => NOW });
    const profile = await store.addScout({ accounts: [{ platform: 'lichess', username: 'rival' }] });
    expect(profile).toMatchObject({ kind: 'opponent', name: 'rival' });
    await store.__jobsIdle();
    expect(rival.requests.find(u => u.pathname.startsWith('/api/games/'))!.searchParams.get('max')).toBe('500');
    expect(store.scoutProfiles.value.map(p => p.id)).toEqual([profile.id]);

    const scout = await store.loadScout(profile.id);
    expect(scout.games.length).toBeGreaterThan(0);
    expect(scout.mistakes.map(m => [m.move, m.refutation?.bestMove])).toEqual([['c6d4', 'f3e5']]);
    // Scouted mistakes never enter the own training queue.
    expect(store.mistakes.value.every(m => m.profileId !== profile.id)).toBe(true);

    const drill = await store.startSession({ profileId: profile.id });
    expect(drill).toHaveLength(1);
    expect(await store.submitMove(drill[0]!, 'f3e5')).toEqual({ kind: 'correct', best: true });
    expect(await store.submitMove(drill[0]!, 'c2c3')).toMatchObject({ kind: 'wrong' });

    await store.removeProfile(profile.id);
    expect(store.scoutProfiles.value).toEqual([]);
    expect(await repo.getMistakes(profile.id)).toEqual([]);
  });
});

describe('PGN import', () => {
  it('without an own profile creates one from the chosen name, imports and analyses', async () => {
    await store.init();
    const names = await store.scanPgn(new Blob([fixture('games.pgn')]));
    expect(names[0]).toEqual({ name: 'SMA-Nahian', games: 7 });
    await store.importPgn(new Blob([fixture('games.pgn')]), { aliases: ['SMA-Nahian'] });
    expect(store.selfProfile.value).toMatchObject({ name: 'SMA-Nahian', aliases: ['sma-nahian'], accounts: [] });
    expect(store.games.value).toHaveLength(4);
    expect(store.notice.value).toMatchObject({ kind: 'success', text: expect.stringMatching(/^Imported 4 games · 3 skipped/) });
    // The analysis continues in the background.
    await store.__jobsIdle();
    expect(store.analysisProgress.value!.phase).toBe('done');
    expect(store.selfProfile.value!.lastAnalysisAt).toBe(NOW);
  });

  it('two files imported one after the other are both imported', async () => {
    await store.init();
    const otb = '[White "Me"]\n[Black "Other"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0\n';
    const second = '[White "Someone"]\n[Black "Me"]\n[Result "0-1"]\n\n1. d4 d5 0-1\n';
    await Promise.all([store.importPgn(new Blob([otb]), { aliases: ['Me'] }), store.importPgn(new Blob([second]), { aliases: ['Me'] })]);
    await store.__jobsIdle();
    expect(store.games.value.map(g => g.color).sort()).toEqual(['black', 'white']);
  });

  it('imports into the own profile as one colour', async () => {
    await setupHero();
    await store.importPgn(new Blob([fixture('games.pgn')]), { asColor: 'white' });
    expect(store.games.value.filter(g => g.platform !== 'lichess' || g.sourceId === 'Xk3jP9qa')).toHaveLength(4);
  });

  it('your own file replaces the example report (they never mix); the example itself takes no games', async () => {
    const example = await repo.createProfile({ name: 'Demo Player', kind: 'self', accounts: [], aliases: [], demo: true }, NOW);
    await store.init();
    expect(store.selfProfile.value).toMatchObject({ id: example.id, demo: true });
    const refused = new Error('The example report can’t take your games.');
    await expect(store.importPgn(new Blob([fixture('games.pgn')]), { profileId: example.id })).rejects.toThrow(refused);
    expect(await repo.getGames(example.id)).toEqual([]);
    expect(await repo.getProfile(example.id)).toEqual(example);
    expect(store.syncProgress.value).toBeNull();

    await store.importPgn(new Blob([fixture('games.pgn')]), { aliases: ['SMA-Nahian'] });
    await store.__jobsIdle();
    expect(await repo.getProfile(example.id)).toBeFalsy();
    expect(store.selfProfile.value?.id).not.toBe(example.id);
    expect(store.selfProfile.value?.demo).toBeFalsy();
    expect(store.games.value.length).toBeGreaterThan(0);
  });
});

describe('data', () => {
  it('export → clear → import restores everything', async () => {
    await setupHero();
    const blob = await store.exportData();
    expect(blob.type).toBe('application/json');
    expect(store.settings.value.lastBackupAt).toBe(NOW);
    const mistakeIds = store.mistakes.value.map(m => m.id);

    await store.clearData();
    expect(store.profiles.value).toEqual([]);
    expect(store.mistakes.value).toEqual([]);
    expect(store.settings.value).toEqual(DEFAULT_SETTINGS);

    await store.importData(blob);
    expect(store.selfProfile.value!.name).toBe('Hero');
    expect(store.mistakes.value.map(m => m.id)).toEqual(mistakeIds);
    expect(store.notice.value).toMatchObject({ kind: 'success' });
    await expect(store.importData(new Blob(['not json']))).rejects.toThrow(new Error('This file is not a Chess Analyzer backup.'));
  });

  it('a backup restored on another device keeps that device’s storage state, so persistence is requested there', async () => {
    // Device A: storage is persistent.
    await setupHero();
    await store.updateSettings({ storagePersisted: true });
    const blob = await store.exportData();
    // Device B: a fresh browser whose storage is not persistent yet.
    await store.__resetForTests();
    useTestDb();
    const persist = vi.fn(async () => true);
    vi.stubGlobal('navigator', { storage: { persisted: async () => false, persist } });
    store.__setTestDeps({ fetchImpl: lichess.fetchImpl, pool, book, now: () => NOW });
    await store.init();
    await store.importData(blob);
    expect(store.selfProfile.value!.name).toBe('Hero');
    expect(store.settings.value.storagePersisted).toBeUndefined();
    await store.analyze();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(store.settings.value.storagePersisted).toBe(true);
  });

  it('previewBackup reads and checks a backup without writing anything; restore() writes it', async () => {
    await setupHero();
    const [card] = await store.startSession();
    await store.gradeCard(card!, 'good');
    const blob = await store.exportData();
    const games = store.games.value.length;
    await store.clearData();

    const { preview, restore } = await store.previewBackup(blob);
    expect(preview).toEqual({
      version: 3,
      exportedAt: NOW,
      hasSettings: true,
      merges: false,
      profiles: [{ name: 'Hero', kind: 'self', accounts: [{ platform: 'lichess', username: 'Hero' }], games, mistakes: 1, reviews: 1 }],
    });
    expect(await repo.listProfiles()).toEqual([]);
    expect(store.profiles.value).toEqual([]);

    expect(await restore()).toEqual({ mistakes: 1, games });
    expect(store.selfProfile.value).toMatchObject({ name: 'Hero' });
    expect(store.reviews.value.size).toBe(1);
    expect(store.notice.value).toEqual({ kind: 'success', text: `Backup restored: 1 mistake, ${games} ${games === 1 ? 'game' : 'games'}.` });

    await expect(store.previewBackup(new Blob(['{"app":"something-else","version":3}']))).rejects.toThrow(new Error('This file is not a Chess Analyzer backup.'));
    await expect(store.previewBackup(new Blob(['{'])).catch((e: unknown) => e)).resolves.toMatchObject({
      message: 'This file is not a Chess Analyzer backup.',
    });
  });

  it('restore() checks the jobs again: a download or analysis started after the preview (here or in another tab) stops it', async () => {
    await setupHero();
    const blob = await store.exportData();
    const { restore } = await store.previewBackup(blob);
    const during = onAnalysisPhase('preparing', () => restore().catch((e: unknown) => e));
    await store.analyze();
    expect(await during.started()).toMatchObject({ message: 'Wait for the current download or analysis to finish.' });
    during.stop();

    lockHeldByAnotherTab();
    await expect(restore()).rejects.toThrow(new Error('Busy in another tab; wait for it to finish or close it.'));
    vi.unstubAllGlobals();
    expect(await restore()).toEqual({ mistakes: 1, games: store.games.value.length });
  });

  it('restore() also stops for a job this tab queues while the browser answers whether the job lock is held', async () => {
    await setupHero();
    const { restore } = await store.previewBackup(await store.exportData());
    /**
     * Web Locks where this tab queues an analysis while `query` is pending; the analysis then waits for the lock
     * until `release`. `query` answers that nobody holds the lock yet, or that this tab's analysis holds it.
     */
    const analysisQueuedDuringQuery = (heldByThisTab: boolean): { release(): Promise<void> } => {
      let open = (): void => undefined;
      const gate = new Promise<void>(resolve => (open = resolve));
      let requested = (): void => undefined;
      const lockRequested = new Promise<void>(resolve => (requested = resolve));
      let queued: Promise<void> | undefined;
      vi.stubGlobal('navigator', {
        locks: {
          request: async (_name: string, _opts: unknown, cb: (lock: unknown) => Promise<unknown>) => {
            requested();
            await gate;
            return cb({});
          },
          query: async () => {
            queued ??= store.analyze();
            await lockRequested;
            return { held: heldByThisTab ? [{ name: JOB_LOCK }] : [] };
          },
        },
      });
      return {
        release: async () => {
          open();
          await queued;
          vi.unstubAllGlobals();
        },
      };
    };
    for (const heldByThisTab of [false, true]) {
      const job = analysisQueuedDuringQuery(heldByThisTab);
      try {
        await expect(restore()).rejects.toThrow(new Error('Wait for the current download or analysis to finish.'));
      } finally {
        await job.release();
      }
    }
    expect(await restore()).toEqual({ mistakes: 1, games: store.games.value.length });
  });

  it('restore() clears how the earlier jobs ended: their failed, stopped or partial states were about the replaced data', async () => {
    pool.failOn.add(keyOf(AFTER_BC4));
    await setupHero();
    expect(store.analysisProgress.value).toMatchObject({ phase: 'done', error: '1 position couldn’t be checked.' });
    expect(store.syncProgress.value).toMatchObject({ phase: 'done' });
    const { restore } = await store.previewBackup(await store.exportData());
    await restore();
    expect(store.analysisProgress.value).toBeNull();
    expect(store.syncProgress.value).toBeNull();
  });

  it('a legacy v2 backup that merges games into the analyzed own profile has them analyzed at the next update', async () => {
    await setupHero();
    const v2 = {
      backup_version: 2,
      created_at: '2026-01-01T10:00:00.123456+00:00',
      pgn_files: [{ color: 'white', content: '[White "Hero"]\n[Black "Rival"]\n[Result "1-0"]\n[UTCDate "2026.01.01"]\n\n1. d4 d5 2. c4 e6 3. Nc3 Nf6 1-0\n' }],
      mistakes: [],
      sync_configs: [],
    };
    const { preview, restore } = await store.previewBackup(new Blob([JSON.stringify(v2)]));
    expect(preview).toMatchObject({ version: 2, merges: true, profiles: [{ games: 1 }] });
    expect(await restore()).toEqual({ mistakes: 0, games: 1 });
    expect(store.selfProfile.value).toMatchObject({ name: 'Hero' });
    const phases: string[] = [];
    const stop = store.analysisProgress.subscribe(p => p && phases.push(p.phase));
    phases.length = 0; // subscribe reports the current value first
    await store.refresh(); // the Lichess games are the same: no new games from the sync
    stop();
    expect(phases).toContain('done');
  });

  it('dataInventory counts each profile’s rows and reports the storage and the last backup', async () => {
    await store.init();
    vi.stubGlobal('navigator', {});
    expect(await store.dataInventory()).toEqual({ profiles: [], storage: {} });

    vi.stubGlobal('navigator', {
      storage: { persisted: async () => true, persist: async () => true, estimate: async () => ({ usage: 2_000_000, quota: 50_000_000 }) },
    });
    await store.setupSelf([HERO]);
    await store.__jobsIdle();
    const [card] = await store.startSession();
    await store.gradeCard(card!, 'good');
    const rival = await repo.createProfile({ name: 'Rival', kind: 'opponent', accounts: [], aliases: [], demo: true }, NOW + 1);
    await repo.upsertMistakes([testMistake(rival.id, fenAt('e4'), 'f7f6', { status: 'ignored' })]);
    const hero = store.selfProfile.value!;
    expect(await store.dataInventory()).toEqual({
      profiles: [
        { id: hero.id, name: 'Hero', kind: 'self', accounts: [{ platform: 'lichess', username: 'Hero' }], games: 400 - Math.floor(400 / 7), mistakes: 1, reviews: 1 },
        { id: rival.id, name: 'Rival', kind: 'opponent', accounts: [], demo: true, games: 0, mistakes: 1, reviews: 0 },
      ],
      storage: { persisted: true, usage: 2_000_000, quota: 50_000_000 },
    });

    await store.exportData();
    expect(await store.dataInventory()).toMatchObject({ lastBackupAt: NOW });
    // The browser tells nothing now: persistence is the result of the request after the first analysis.
    vi.stubGlobal('navigator', {});
    expect((await store.dataInventory()).storage).toEqual({ persisted: true });
  });

  it('dataInventory lists the own profile first, also when players were scouted before it was set up', async () => {
    vi.stubGlobal('navigator', {});
    const early = await repo.createProfile({ name: 'Early rival', kind: 'opponent', accounts: [], aliases: [] }, NOW - 2 * DAY);
    const self = await repo.createProfile({ name: 'Me', kind: 'self', accounts: [], aliases: [] }, NOW - DAY);
    const late = await repo.createProfile({ name: 'Late rival', kind: 'opponent', accounts: [], aliases: [] }, NOW);
    expect((await store.dataInventory()).profiles.map(p => p.name)).toEqual(['Me', 'Early rival', 'Late rival']);
    expect((await store.dataInventory()).profiles.map(p => p.id)).toEqual([self.id, early.id, late.id]);
  });

  it('clearData removes every ca: key from local and session storage except the Lichess cooldown', async () => {
    const local = new MemoryStorage();
    const session = new MemoryStorage();
    for (const k of ['ca:filters', 'ca:visits', 'ca:theme', 'ca:shortcuts', 'ca:somethingNew', 'ca:lichessCooldownUntil', 'other-app']) local.setItem(k, '0');
    for (const k of ['ca:filtersHidden', 'ca:lichessCooldownUntil', 'other']) session.setItem(k, '0');
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', session);
    await setupHero();
    store.setFilters({ color: 'white' });
    await store.clearData();
    expect(local.keys()).toEqual(['ca:lichessCooldownUntil', 'other-app']);
    expect(session.keys()).toEqual(['ca:lichessCooldownUntil', 'other']);
    expect(store.filters.value).toEqual(DEFAULT_FILTERS);
    expect(store.profiles.value).toEqual([]);
  });

  it('exports the visible mistakes as PGN', async () => {
    await setupHero();
    const pgn = await (await store.exportMistakesPgn()).text();
    expect(pgn).toContain('[Event "Chess Analyzer: Hero"]');
    expect(pgn.match(/\[Event /g)).toHaveLength(1);
  });

  it('loadDemo becomes the own profile when there is none, and a separate profile otherwise', async () => {
    // A demo file: a backup of a populated profile.
    const demoId = (await repo.createProfile({ name: 'Demo player', kind: 'self', accounts: [], aliases: [] })).id;
    await repo.addGames([storedGame(demoId, 'd1', 'e4 e5 Nf3', 'white', NOW)]);
    const demo = await exportBackup();
    useTestDb();
    const serveDemo = combinedFetch({ lichess, other: async input => (String(input) === '/demo/demo.json' ? Response.json(demo) : new Response('', { status: 404 })) });
    store.__setTestDeps({ fetchImpl: serveDemo, pool, book, now: () => NOW });

    await store.init();
    await store.loadDemo();
    expect(store.selfProfile.value).toMatchObject({ id: demoId, demo: true });
    // Loading it again keeps it the own profile.
    await store.loadDemo();
    expect(store.profiles.value).toHaveLength(1);

    // Setting up real accounts replaces the demo.
    await store.setupSelf([HERO]);
    await store.__jobsIdle();
    expect(store.selfProfile.value!.demo).toBeUndefined();
    expect(await repo.getProfile(demoId)).toBeUndefined();

    await store.loadDemo();
    expect(store.selfProfile.value!.name).toBe('Hero');
    expect(store.scoutProfiles.value).toMatchObject([{ id: demoId, kind: 'opponent', demo: true }]);
  });

  it('diagnostics reports versions, engine, storage and table counts', async () => {
    await setupHero();
    const d = await store.diagnostics();
    expect(d).toMatchObject({ version: expect.any(String), engine: 'sf19-lite@1', enginePoolSize: 2, analysisDepths: { triage: 10, confirm: 14 } });
    expect(d.counts).toMatchObject({ profiles: 1, mistakes: 1 });
    expect(Array.isArray(d.lastErrors)).toBe(true);
  });
});

describe('deepLinkAccounts', () => {
  it('reads accounts from the hash query or the query string', () => {
    expect(store.deepLinkAccounts('#/?lichess=SMA-Nahian&chesscom=SMA-Nahian')).toEqual([
      { platform: 'lichess', username: 'SMA-Nahian' },
      { platform: 'chesscom', username: 'SMA-Nahian' },
    ]);
    expect(store.deepLinkAccounts('#/leaks', '?lichess=x')).toEqual([{ platform: 'lichess', username: 'x' }]);
    expect(store.deepLinkAccounts('#/', '')).toEqual([]);
  });
});
