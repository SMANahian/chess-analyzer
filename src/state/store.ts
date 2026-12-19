// App state (signals) + actions. The UI imports only this module and pure helpers from core/.
// Long jobs (sync, analysis, PGN import) run one at a time per tab through a queue, and one tab at a
// time across tabs (Web Lock); progress and results flow into the signals as they happen.
import { batch, computed, signal, type ReadonlySignal, type Signal } from '@preact/signals';
import { version as APP_VERSION } from '../../package.json';
import { normalizeUci } from '../core/chess';
import { applyFilters } from '../core/filters';
import type { OpeningBook } from '../core/openings';
import { mistakesToPgn } from '../core/pgnExport';
import {
  DEFAULT_FILTERS,
  DEFAULT_SETTINGS,
  type Account,
  type AnalysisProgress,
  type Color,
  type Grade,
  type Mistake,
  type MistakeStatus,
  type MoveVerdict,
  type PositionEval,
  type Profile,
  type ReviewState,
  type SessionCard,
  type Settings,
  type SourceErrorKind,
  type StoredGame,
  type SyncProgress,
  type ViewFilters,
  type ViewMistake,
} from '../core/types';
import { exportBackup, importBackup, clearAllData, parseBackup, type BackupPreview } from '../db/backup';
import * as repo from '../db/repo';
import { getDb } from '../db/schema';
import { ENGINE_ID, createStockfishWorker } from '../engine/engine';
import { EnginePool, defaultPoolSize } from '../engine/pool';
import { chesscomUser } from '../sources/chesscom';
import { LICHESS_COOLDOWN_KEY, SourceError, abortError, isAbortError } from '../sources/http';
import { lichessUser } from '../sources/lichess';
import { scanPgnFileNames } from '../sources/pgnFile';
import { analyzeProfile, presetDepths } from '../services/analysis';
import { broadcastJob, holdWakeLock, isJobLockHeld, onJobBroadcast, queryJobLock, requestPersistentStorage, withJobLock } from '../services/jobs';
import type { PoolLike } from '../services/scheduler';
import { FIRST_RUN_GAMES, importPgnIntoProfile, syncProfile, syncStateKey, type SyncError } from '../services/sync';
import {
  buildSession,
  computePracticeCounts,
  evaluateTrainingMove,
  judgeMove,
  judgeRefutationMove,
  recordGrade,
  type PracticeCounts,
  type SessionCounts,
  type SessionOptions,
} from '../services/training';

export type { BackupPreview } from '../db/backup';
export type { PracticeCounts } from '../services/training';

export type Notice = {
  kind: 'info' | 'error' | 'success';
  text: string;
  action?: { label: string; run(): void };
  /**
   * 'job': about a profile's download or analysis (per-account sync errors, rate limits, partial
   * analyses, another tab busy), with that profile's id.
   */
  topic?: 'job';
  profileId?: string;
  /**
   * Set only when a ProgressCard of `profileId` showing the same state renders this key (its
   * finishedState key, 'other-tab', or PAUSE_KEY for a rate-limit pause); the UI may then drop the
   * notice as a duplicate.
   */
  dedupeKey?: string;
};

/**
 * The dedupe key of a rate-limit notice whose pause a ProgressCard of that profile shows ("Lichess asked
 * us to pause", counting down): the card registers it while it shows the pause.
 */
export const PAUSE_KEY = 'pause';

/** Scouted players: games fetched per account (their recent repertoire is what matters). */
export const SCOUT_GAMES = 500;
/** Auto-sync on open when the last sync is older than this. */
export const AUTO_SYNC_AFTER_MS = 6 * 3_600_000;
const FILTERS_KEY = 'ca:filters';
const CLOCK_TICK_MS = 60_000;
const DAY_MS = 86_400_000;
const MAX_LOGGED_ERRORS = 10;
/**
 * While another tab is said to run a job, this tab checks the job lock this often: a tab that is
 * closed or crashes mid-job never says it is done, but the browser releases its lock.
 */
export const OTHER_TAB_POLL_MS = 5_000;
/**
 * During an analysis, the mistakes found reach the `mistakes` signal at most this often (each update
 * re-filters every mistake and re-renders every view of them); the database is written more often.
 */
export const MISTAKES_MERGE_MS = 1_000;

// ── Signals ───────────────────────────────────────────────────────────────

export const ready: Signal<boolean> = signal(false);
export const settings: Signal<Settings> = signal(DEFAULT_SETTINGS);
export const filters: Signal<ViewFilters> = signal(DEFAULT_FILTERS);
export const profiles: Signal<Profile[]> = signal([]);
export const selfProfile: ReadonlySignal<Profile | null> = computed(
  () => profiles.value.find(p => p.kind === 'self') ?? null,
);
export const scoutProfiles: ReadonlySignal<Profile[]> = computed(() => profiles.value.filter(p => p.kind === 'opponent'));
/** Self profile's mistakes, all statuses. */
export const mistakes: Signal<Mistake[]> = signal([]);
export const reviews: Signal<Map<string, ReviewState>> = signal(new Map());
/** Self profile's games (for stats and the Openings page). */
export const games: Signal<StoredGame[]> = signal([]);
export const syncProgress: Signal<SyncProgress | null> = signal(null);
export const analysisProgress: Signal<AnalysisProgress | null> = signal(null);
export const busy: ReadonlySignal<boolean> = computed(
  () => syncProgress.value?.phase === 'running' || ['preparing', 'evaluating'].includes(analysisProgress.value?.phase ?? ''),
);
/** Another tab holds the job lock. */
export const otherTabBusy: Signal<boolean> = signal(false);
/**
 * Whose job the other tab runs (its 'job-started' message names the profile); null when no other tab is
 * busy, or when that isn't known (this tab opened mid-job, or only found the job lock taken).
 */
export const otherTabProfile: Signal<string | null> = signal(null);
export const notice: Signal<Notice | null> = signal(null);
/** Non-null when a new app version is waiting; call it to reload into the update. */
export const updateAvailable: Signal<null | (() => void)> = signal(null);

/** Current time for time-dependent views (snoozes, due cards); ticks every minute. */
const clock = signal(Date.now());
/** New positions started on `day` (local 'YYYY-MM-DD'), as loadNewToday last counted them. */
const startedNew = signal<{ day: string; count: number }>({ day: '', count: 0 });
/**
 * New positions started today (own profile, local day; prep drills do not count): the daily allowance is
 * newPerDay − newToday. It follows the minute clock: once the day of the last count has passed (a tab
 * left open overnight), nothing has been started today yet, so it is 0 until the next count.
 */
export const newToday: ReadonlySignal<number> = computed(() => {
  const started = startedNew.value;
  return started.day === localDay(clock.value) ? started.count : 0;
});
/** settings.newPerDay alone: saving an unrelated setting does not recompute the counts. */
const newPerDay = computed(() => settings.value.newPerDay);

/** Self profile's active mistakes under the current view filters, sorted. */
export const visibleMistakes: ReadonlySignal<ViewMistake[]> = computed(() => {
  const list = applyFilters(mistakes.value, filters.value, clock.value);
  if (filters.value.sort !== 'due') return list;
  // Reviewed cards by due time, then never-reviewed ones (applyFilters already ordered those by impact).
  const due = (m: ViewMistake): number => reviews.value.get(m.id)?.due ?? Infinity;
  return [...list].sort((a, b) => due(a) - due(b));
});

export type TrainingCounts = SessionCounts;

/**
 * Everything the Practice overview counts (self profile, default filters), in the app's only
 * default-filter pass (it follows the minute clock): reviews due, new positions still allowed today,
 * never-reviewed (`unseen`), reviewed and not due (`upToDate`, with the earliest `nextDue`) and all
 * trainable positions.
 */
export const practiceCounts: ReadonlySignal<PracticeCounts> = computed(() =>
  computePracticeCounts(mistakes.value, reviews.value, clock.value, { newToday: newToday.value, newPerDay: newPerDay.value }),
);

/**
 * What training offers now (self profile, default filters), derived from practiceCounts: reviews due
 * (`dueReviews`), new positions still allowed today (`newAvailable`), and their sum (`total`, the
 * cards a session without a size limit would hold).
 */
export const trainingCounts: ReadonlySignal<TrainingCounts> = computed(() => {
  const c = practiceCounts.value;
  return { dueReviews: c.dueReviews, newAvailable: c.newAvailable, total: c.total };
});

/** trainingCounts.total: due reviews plus today's remaining new cards (not only reviews). */
export const dueCount: ReadonlySignal<number> = computed(() => trainingCounts.value.total);

// ── Dependencies (injectable for tests) ───────────────────────────────────

export interface StoreTestDeps {
  fetchImpl?: typeof fetch;
  pool?: PoolLike;
  book?: OpeningBook;
  now?: () => number;
}

let deps: StoreTestDeps = {};
let enginePool: EnginePool | null = null;

const now = (): number => deps.now?.() ?? Date.now();

/** settings.engineWorkers (never more than the cores), or the automatic size. */
function poolSize(): number {
  const wanted = settings.value.engineWorkers;
  if (!(wanted > 0)) return defaultPoolSize();
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency > 0 ? navigator.hardwareConcurrency : 4;
  return Math.min(Math.floor(wanted), cores);
}

/** The engine pool: a lazy singleton, re-created (when idle) after the worker count setting changed. */
function getPool(): PoolLike {
  if (deps.pool) return deps.pool;
  if (enginePool && enginePool.size !== poolSize() && enginePool.busyCount === 0) {
    enginePool.terminate();
    enginePool = null;
  }
  enginePool ??= new EnginePool({ size: poolSize(), createWorker: () => createStockfishWorker() });
  return enginePool;
}

// ── Errors and notices ────────────────────────────────────────────────────

/**
 * An account that does not exist, is closed, or whose site cannot be reached at all; `kind` and
 * `account` are read by the UI's error copy.
 */
export class AccountError extends Error {
  override readonly name = 'AccountError';
  constructor(
    readonly kind: Extract<SourceErrorKind, 'not-found' | 'closed' | 'network'>,
    readonly account: Account,
    message: string,
  ) {
    super(message);
  }
}

const recentErrors: { at: number; context: string; message: string }[] = [];

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function logError(context: string, err: unknown): void {
  recentErrors.push({ at: now(), context, message: messageOf(err) });
  if (recentErrors.length > MAX_LOGGED_ERRORS) recentErrors.shift();
}

/** For fire-and-forget jobs: errors become a notice (cancellations stay silent). */
function reportError(context: string): (err: unknown) => void {
  return err => {
    if (isAbortError(err)) return;
    logError(context, err);
    notice.value = { kind: 'error', text: messageOf(err) };
  };
}

const platformName = (p: Account['platform']): string => (p === 'lichess' ? 'Lichess' : 'Chess.com');

function syncErrorText(e: SyncError): string {
  const site = platformName(e.account.platform);
  const who = `“${e.account.username}”`;
  switch (e.kind) {
    case 'not-found':
      return `No ${site} account ${who}.`;
    case 'closed':
      return `The ${site} account ${who} is closed.`;
    case 'rate-limited':
      return `${site} asked us to slow down; try again later.`;
    case 'network':
      return `Couldn’t reach ${site} for ${who}; check your connection or ad-blocker.`;
    default:
      return `${site} ${who}: ${e.message}`;
  }
}

// ── Loading ───────────────────────────────────────────────────────────────

function tick(): void {
  clock.value = now();
}

/** Local calendar day, 'YYYY-MM-DD'. */
function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * New cards started today (local day) = own mistakes whose first attempt was today. Derived from the
 * attempts, so it survives a backup restore; prep drills on scouted players do not count. Publishes the
 * count with its day (see newToday) and returns it.
 */
async function loadNewToday(): Promise<number> {
  const today = localDay(now());
  const count = await countStartedOn(selfProfile.value?.id, today);
  startedNew.value = { day: today, count };
  return count;
}

/** How many of the profile's mistakes had their first attempt on `day` (local 'YYYY-MM-DD'). */
async function countStartedOn(profileId: string | undefined, day: string): Promise<number> {
  const firstAttempt = new Map<string, number>();
  const attempts = profileId ? await repo.getAttempts(profileId) : [];
  for (const a of attempts) if (!firstAttempt.has(a.mistakeId)) firstAttempt.set(a.mistakeId, a.at);
  return [...firstAttempt.values()].filter(at => localDay(at) === day).length;
}

/**
 * Reads settings, profiles and the own profile's data, then publishes them in one batch: no view sees
 * the new profiles with the old (or no) mistakes in between, so a reload never flashes an empty state.
 */
async function reloadAll(): Promise<void> {
  const [nextSettings, nextProfiles] = await Promise.all([repo.getSettings(), repo.listProfiles()]);
  const self = nextProfiles.find(p => p.kind === 'self');
  const today = localDay(now());
  const [ms, rs, gs, count] = await Promise.all([
    self ? repo.getMistakes(self.id) : [],
    self ? repo.getReviews(self.id) : [],
    self ? repo.getGames(self.id) : [],
    countStartedOn(self?.id, today),
  ]);
  batch(() => {
    settings.value = nextSettings;
    profiles.value = nextProfiles;
    mistakes.value = ms;
    reviews.value = new Map(rs.map(r => [r.mistakeId, r]));
    games.value = gs;
    startedNew.value = { day: today, count };
  });
}

async function reloadProfiles(): Promise<void> {
  profiles.value = await repo.listProfiles();
}

function storage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function sessionStore(): Storage | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
  } catch {
    return undefined;
  }
}

/** Persisted filters merged over the defaults; fields of the wrong type are ignored. */
function loadFilters(): ViewFilters {
  let parsed: unknown;
  try {
    parsed = JSON.parse(storage()?.getItem(FILTERS_KEY) ?? 'null');
  } catch {
    return DEFAULT_FILTERS;
  }
  if (typeof parsed !== 'object' || parsed === null) return DEFAULT_FILTERS;
  const out: Record<string, unknown> = { ...DEFAULT_FILTERS };
  for (const [key, def] of Object.entries(DEFAULT_FILTERS)) {
    const value = (parsed as Record<string, unknown>)[key];
    const ok = Array.isArray(def) ? Array.isArray(value) : key === 'opening' ? value === null || typeof value === 'string' : typeof value === typeof def;
    if (ok) out[key] = value;
  }
  return out as unknown as ViewFilters;
}

function saveFilters(f: ViewFilters): void {
  try {
    storage()?.setItem(FILTERS_KEY, JSON.stringify(f));
  } catch {
    // Storage full or blocked: filters still work for this session.
  }
}

// ── Job queue ─────────────────────────────────────────────────────────────

interface QueuedJob {
  key: string;
  profileId: string;
  controller: AbortController;
  promise: Promise<void>;
}

let jobTail: Promise<void> = Promise.resolve();
let importCounter = 0;
const jobs = new Map<string, QueuedJob>();
let currentJob: QueuedJob | null = null;
/** An analysis that failed while the page was hidden (a frozen tab can lose its workers) resumes on return. */
let resumeOnVisible: string | null = null;

/** Another tab is busy (with `profileId`'s job, when known), or no other tab is. */
function setOtherTab(busy: boolean, profileId: string | null = null): void {
  batch(() => {
    otherTabBusy.value = busy;
    otherTabProfile.value = busy ? profileId : null;
  });
}

/**
 * Runs `work` after the jobs queued before it, holding the cross-tab job lock (another tab running a
 * job → `otherTabBusy` and nothing runs: a sync or analysis is then left to that tab, while a `mustRun`
 * job such as a file import rejects, so the user's request is never dropped silently), a wake lock and
 * a persisted job record (an interrupted analysis resumes on the next start). A job requested again
 * while queued or running shares that run.
 */
function enqueue(kind: string, profileId: string, work: (signal: AbortSignal) => Promise<void>, opts: { mustRun?: boolean } = {}): Promise<void> {
  const key = `${kind}:${profileId}`;
  const existing = jobs.get(key);
  if (existing) return existing.promise;
  const controller = new AbortController();
  const job: QueuedJob = { key, profileId, controller, promise: Promise.resolve() };
  job.promise = jobTail.then(async () => {
    try {
      if (controller.signal.aborted) throw abortError();
      currentJob = job;
      const ran = await withJobLock(async () => {
        await runLocked(profileId, () => work(controller.signal));
        return true;
      });
      if (ran === null) {
        // Whose job it is stays what that tab said, if it said so (the lock only says "taken").
        setOtherTab(true, otherTabBusy.peek() ? otherTabProfile.peek() : null);
        if (opts.mustRun) throw new Error('Busy in another tab; try again when it finishes.');
        // The ProgressCard shows "Analyzing in another tab" (key 'other-tab') meanwhile.
        notice.value = {
          kind: 'info',
          text: 'Analyzing in another tab.',
          topic: 'job',
          profileId,
          dedupeKey: 'other-tab',
        };
      }
    } finally {
      if (currentJob === job) currentJob = null;
      if (jobs.get(key) === job) jobs.delete(key);
    }
  });
  jobs.set(key, job);
  jobTail = job.promise.catch(() => undefined);
  return job.promise;
}

async function runLocked(profileId: string, work: () => Promise<void>): Promise<void> {
  setOtherTab(false);
  broadcastJob({ type: 'job-started', profileId });
  // Everything after 'job-started' is inside the try: a failing job-record write (storage full, the
  // database closed) must still release the wake lock and tell the other tabs the job is over.
  let releaseWakeLock = (): void => undefined;
  try {
    releaseWakeLock = await holdWakeLock();
    await repo.setMeta('job', { profileId, startedAt: now() });
    await work();
  } finally {
    releaseWakeLock();
    await repo.deleteMeta('job').catch(() => undefined);
    broadcastJob({ type: 'job-done', profileId });
  }
}

export function cancelJobs(): void {
  for (const job of jobs.values()) job.controller.abort();
  jobs.clear();
  currentJob?.controller.abort();
  resumeOnVisible = null;
}

/**
 * Cancels the profile's jobs (those of the given kind only, e.g. 'refresh') and waits until the running
 * one has settled, so none of its last writes (a stored chunk, buffered mistakes) can land after the
 * caller deletes the profile's rows. Queued jobs only need the abort: they stop before writing anything.
 */
async function stopJobsOf(profileId: string, kind?: string): Promise<void> {
  const matches = (job: QueuedJob): boolean => job.profileId === profileId && (kind === undefined || job.key === `${kind}:${profileId}`);
  for (const [key, job] of jobs) {
    if (!matches(job)) continue;
    job.controller.abort();
    // Forgotten, so the same job requested again (e.g. a refresh for new accounts) really runs.
    jobs.delete(key);
  }
  const running = currentJob && matches(currentJob) ? currentJob : null;
  running?.controller.abort();
  if (resumeOnVisible === profileId) resumeOnVisible = null;
  await running?.promise.catch(() => undefined);
}

// ── Jobs ──────────────────────────────────────────────────────────────────

/**
 * The settings that change analysis results, as a key; a re-analysis without new games is needed when
 * the current settings' key differs from the key of the settings the last complete run used.
 */
function analysisKeyOf(s: Pick<Settings, 'openingPlies' | 'preset' | 'depthOverride'>): string {
  const { triage, confirm } = presetDepths(s);
  return `${ENGINE_ID}|${s.openingPlies}|${triage}|${confirm}`;
}

/**
 * Meta row saying "the last analysis covered every stored game with these settings and completed".
 * It is removed whenever games change or an analysis starts, so an analysis that was cancelled, cut
 * short by closing the tab, or left positions unevaluated runs again at the next refresh.
 */
const analysisKeyMeta = (profileId: string): string => `analysisKey:${profileId}`;

function markAnalysisStale(profileId: string): Promise<void> {
  return repo.deleteMeta(analysisKeyMeta(profileId));
}

/** Syncs the profile's accounts; returns the games added and whether every account failed. */
async function runSync(profileId: string, limit: number, signal: AbortSignal, perAccount?: number): Promise<{ added: number; allFailed: boolean }> {
  let result: Awaited<ReturnType<typeof syncProfile>>;
  try {
    result = await syncProfile(profileId, {
      signal,
      limit,
      ...(perAccount === undefined ? {} : { perAccount }),
      fetchImpl: deps.fetchImpl,
      now,
      onProgress: p => (syncProgress.value = p),
    });
  } catch (err) {
    // An aborted sync may still have stored games before it stopped.
    await markAnalysisStale(profileId).catch(() => undefined);
    throw err;
  }
  // How the sync ended, as the ProgressCard reads it (taken before anything else can change it).
  const ended = syncProgress.value?.profileId === profileId ? syncProgress.value : null;
  if (result.added > 0) await markAnalysisStale(profileId);
  const accounts = (await repo.getProfile(profileId))?.accounts.length ?? 0;
  const allFailed = accounts > 0 && result.errors.length >= accounts;
  const [first, ...more] = result.errors;
  if (first) {
    for (const e of result.errors) logError(`sync ${e.account.platform}`, new Error(e.message));
    // The ProgressCard shows a failed sync (phase 'error') as `s${error}`, its first error, and a rate
    // limit that stopped every account (phase 'cooldown') as its pause, key PAUSE_KEY. That stands for
    // this notice only when it was the only error: a sync that partly worked ends 'done', and then this
    // notice is the only signal.
    const only = more.length === 0;
    const cardFailed = only && ended?.phase === 'error' && ended.error === first.message;
    const cardPaused = only && ended?.phase === 'cooldown';
    const dedupeKey = cardFailed ? `s${first.message}` : cardPaused ? PAUSE_KEY : undefined;
    notice.value = {
      kind: 'error',
      text: result.errors.map(syncErrorText).join(' '),
      topic: 'job',
      profileId,
      ...(dedupeKey === undefined ? {} : { dedupeKey }),
    };
  }
  if (profileId === selfProfile.value?.id && result.added > 0) games.value = await repo.getGames(profileId);
  await reloadProfiles();
  return { added: result.added, allFailed };
}

function mergeIntoMistakes(ms: Iterable<Mistake>): void {
  const byId = new Map(mistakes.value.map(m => [m.id, m]));
  for (const m of ms) byId.set(m.id, m);
  mistakes.value = [...byId.values()];
}

/**
 * Mistakes streamed by a running analysis, merged into the signal at most once per MISTAKES_MERGE_MS:
 * the first batch at once, later ones collected and merged together when the interval has passed
 * (every merge recomputes the filtered views over all mistakes, so merging each batch would cost more
 * and more as a run goes on). `cancel` drops what is pending: the run's end reloads from the database.
 */
function throttledMerge(accept: () => boolean): { add(ms: readonly Mistake[]): void; cancel(): void } {
  const pending = new Map<string, Mistake>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = -Infinity;
  const flush = (): void => {
    timer = null;
    last = performance.now();
    if (pending.size > 0 && accept()) mergeIntoMistakes(pending.values());
    pending.clear();
  };
  return {
    add(ms) {
      if (!accept()) return;
      for (const m of ms) pending.set(m.id, m);
      if (timer !== null) return;
      const wait = last + MISTAKES_MERGE_MS - performance.now();
      if (wait <= 0) flush();
      else timer = setTimeout(flush, wait);
    },
    cancel() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      pending.clear();
    },
  };
}

async function runAnalysis(profileId: string, signal: AbortSignal): Promise<void> {
  const isSelf = (): boolean => profileId === selfProfile.value?.id;
  await markAnalysisStale(profileId);
  // The run uses the settings as they are now, and only these are recorded as analysed: Settings can
  // be changed while it runs, and such a change must still apply at the next refresh.
  const used = await repo.getSettings();
  const merge = throttledMerge(isSelf);
  let complete = false;
  try {
    ({ complete } = await analyzeProfile(profileId, {
      pool: getPool(),
      book: deps.book,
      signal,
      settings: used,
      now,
      onProgress: p => (analysisProgress.value = p),
      onMistakes: ms => merge.add(ms),
      onPositionError: (fen, err) => logError(`analysis ${fen}`, err),
    }));
  } catch (err) {
    if (!isAbortError(err) && typeof document !== 'undefined' && document.hidden) resumeOnVisible = profileId;
    throw err;
  } finally {
    merge.cancel();
    if (isSelf()) mistakes.value = await repo.getMistakes(profileId);
  }
  if (complete) await repo.setMeta(analysisKeyMeta(profileId), analysisKeyOf(used));
  else {
    // The run finished without some positions; say so. Where a ProgressCard shows this run, it shows
    // the same (key `d${startedAt}`): the notice can then be dropped as a duplicate.
    const run = analysisProgress.value?.profileId === profileId ? analysisProgress.value : null;
    const detail = run?.error;
    notice.value = {
      kind: 'error',
      text: detail ?? 'Some positions couldn’t be checked.',
      topic: 'job',
      profileId,
      ...(run?.phase === 'done' && detail ? { dedupeKey: `d${run.startedAt}` } : {}),
    };
  }
  await reloadProfiles();
  // Asked once, after the first analysis (some browsers show a prompt); Settings shows the result.
  if (settings.value.storagePersisted === undefined) {
    settings.value = await repo.saveSettings({ storagePersisted: await requestPersistentStorage() });
  }
}

async function needsAnalysis(profileId: string, added: number): Promise<boolean> {
  if (added > 0) return true;
  // Nothing to analyse (e.g. the first sync failed): leave the profile "never analysed", so the next
  // refresh is still a quick first pass and the UI says there are no games rather than no mistakes.
  if ((await repo.countGames(profileId)) === 0) return false;
  const profile = await repo.getProfile(profileId);
  if (!profile?.lastAnalysisAt) return true;
  return (await repo.getMeta<string>(analysisKeyMeta(profileId))) !== analysisKeyOf(settings.value);
}

/** Sync then analyse. A profile's first run fetches the newest 300 games, analyses, backfills, analyses again. */
async function refreshJob(profileId: string, signal: AbortSignal): Promise<void> {
  const profile = await repo.getProfile(profileId);
  if (!profile) return;
  const perAccount = settings.value.gamesPerAccount;
  if (profile.kind === 'opponent') {
    const scoutGames = Math.min(perAccount, SCOUT_GAMES);
    const { added } = await runSync(profileId, scoutGames, signal, scoutGames);
    if (await needsAnalysis(profileId, added)) await runAnalysis(profileId, signal);
    return;
  }
  // Never analysed (rather than "no games"): a first sync interrupted after some games keeps the quick
  // first pass when it resumes.
  const firstRun = profile.lastAnalysisAt === undefined;
  const firstLimit = firstRun ? Math.min(FIRST_RUN_GAMES, perAccount) : perAccount;
  const first = await runSync(profileId, firstLimit, signal);
  if (await needsAnalysis(profileId, first.added)) await runAnalysis(profileId, signal);
  // The backfill would only repeat a failure that hit every account (already reported).
  if (firstRun && perAccount > FIRST_RUN_GAMES && !first.allFailed) {
    const { added: more } = await runSync(profileId, perAccount, signal);
    if (await needsAnalysis(profileId, more)) await runAnalysis(profileId, signal);
  }
}

async function targetProfile(profileId?: string): Promise<Profile | null> {
  if (profileId === undefined) return selfProfile.value;
  return profiles.value.find(p => p.id === profileId) ?? (await repo.getProfile(profileId)) ?? null;
}

function enqueueRefresh(profileId: string): Promise<void> {
  return enqueue('refresh', profileId, signal => refreshJob(profileId, signal));
}

/** Starts a refresh in the background; failures become a notice. */
function startRefresh(profileId: string, context: string): void {
  enqueueRefresh(profileId).catch(reportError(context));
}

/** Sync then analyse (self profile by default). First run: newest 300 → analyse → backfill → analyse. */
export async function refresh(profileId?: string): Promise<void> {
  const profile = await targetProfile(profileId);
  if (!profile) return;
  await enqueueRefresh(profile.id);
}

export async function analyze(profileId?: string): Promise<void> {
  const profile = await targetProfile(profileId);
  if (!profile) return;
  await enqueue('analyze', profile.id, signal => runAnalysis(profile.id, signal));
}

// ── Accounts and profiles ─────────────────────────────────────────────────

const sameAccount = (a: Account, b: Account): boolean =>
  a.platform === b.platform && a.username.trim().toLowerCase() === b.username.trim().toLowerCase();

function cleanAccounts(accounts: readonly Account[]): Account[] {
  const out: Account[] = [];
  for (const a of accounts) {
    const username = a.username.trim();
    if (username && !out.some(b => sameAccount(a, b))) out.push({ platform: a.platform, username });
  }
  return out;
}

/**
 * Checks that the account exists and is open, and returns it with the site's spelling. A site that
 * cannot be reached at all (offline, CORS, an ad-blocker: fetch itself fails, after its retries) is an
 * AccountError of kind 'network', since its games could not be downloaded either. Other failures (rate
 * limit, server error, unexpected answer) accept the account as typed, with a notice.
 */
async function validateAccount(a: Account): Promise<Account> {
  const site = platformName(a.platform);
  try {
    const user =
      a.platform === 'lichess'
        ? await lichessUser(a.username, { fetchImpl: deps.fetchImpl })
        : await chesscomUser(a.username, { fetchImpl: deps.fetchImpl });
    if (!user) throw new AccountError('not-found', a, `No ${site} account “${a.username}”.`);
    if (user.closed) throw new AccountError('closed', a, `The ${site} account “${a.username}” is closed.`);
    return { platform: a.platform, username: user.username };
  } catch (err) {
    if (err instanceof AccountError || isAbortError(err)) throw err;
    if (err instanceof SourceError && err.kind === 'network') {
      logError(`validate ${a.platform}`, err);
      throw new AccountError('network', a, `Couldn’t reach ${site} to look up “${a.username}”.`);
    }
    logError(`validate ${a.platform}`, err);
    notice.value = { kind: 'info', text: `Couldn’t check the ${site} account “${a.username}”; continuing anyway.` };
    return a;
  }
}

async function validateAccounts(accounts: readonly Account[]): Promise<Account[]> {
  const cleaned = cleanAccounts(accounts);
  if (cleaned.length === 0) throw new Error('Enter a Lichess or Chess.com username.');
  return Promise.all(cleaned.map(validateAccount));
}

/**
 * New accounts for an existing profile: a removed account's sync state and games go (e.g. a mistyped
 * username that belonged to someone else), and so do all games of a platform that has no account left.
 * When that leaves no games, the mistakes found in them go too (reviewed ones become dormant).
 */
async function replaceAccounts(profile: Profile, accounts: Account[]): Promise<void> {
  const removed = profile.accounts.filter(a => !accounts.some(b => sameAccount(a, b)));
  const added = accounts.filter(a => !profile.accounts.some(b => sameAccount(a, b)));
  // A running refresh read the old account list: it would store a removed account's games again after
  // the delete, and it would never download an added account (a refresh requested afterwards would only
  // share that run). Stopped and forgotten, the refresh the caller starts next uses the new accounts.
  // A removal stops every job of the profile (an analysis would write mistakes of deleted games); an
  // addition only the refresh (a PGN import or an analysis is still valid).
  if (removed.length > 0) await stopJobsOf(profile.id);
  else if (added.length > 0) await stopJobsOf(profile.id, 'refresh');
  let deleted = 0;
  for (const old of removed) {
    await repo.deleteSyncState(syncStateKey(profile.id, old));
    deleted += await repo.deleteGamesOfAccount(profile.id, old);
    if (!accounts.some(b => b.platform === old.platform)) deleted += await repo.deleteGamesOfPlatform(profile.id, old.platform);
  }
  const patch: Partial<Profile> = {};
  if (deleted > 0) {
    // Games remain: the next refresh re-analyses them, and that complete run reconciles the mistakes.
    await markAnalysisStale(profile.id);
    if ((await repo.countGames(profile.id)) === 0) {
      // No games left (the new account has none yet, or its first sync fails): no analysis will run, so
      // the removed games' mistakes are reconciled now, and the profile starts over as never analysed
      // (the next refresh is a quick first pass).
      await repo.reconcileMistakes(profile.id, new Set());
      patch.lastAnalysisAt = undefined;
    }
  }
  const defaultName = profile.accounts[0]?.username;
  const name = !defaultName || profile.name === defaultName ? accounts[0]!.username : profile.name;
  await repo.updateProfile(profile.id, { ...patch, accounts, name });
}

/** Validates the accounts exist, creates/updates the self profile and starts refresh(). */
export async function setupSelf(accounts: Account[]): Promise<Profile> {
  const validated = await validateAccounts(accounts);
  let self = selfProfile.value;
  if (self?.demo) {
    // The example data must not mix with the user's own games.
    await stopJobsOf(self.id);
    await repo.deleteProfile(self.id);
    self = null;
  }
  let profileId: string;
  if (self) {
    await replaceAccounts(self, validated);
    profileId = self.id;
  } else {
    profileId = (await repo.ensureSelfProfile({ name: validated[0]!.username, accounts: validated, aliases: [] }, now())).id;
  }
  await reloadAll();
  startRefresh(profileId, 'refresh');
  return selfProfile.value!;
}

export async function updateSelfAccounts(accounts: Account[]): Promise<void> {
  const self = selfProfile.value;
  if (!self) {
    await setupSelf(accounts);
    return;
  }
  const validated = await validateAccounts(accounts);
  await replaceAccounts(self, validated);
  await reloadAll();
  startRefresh(self.id, 'refresh');
}

export async function addScout(input: { name?: string; accounts: Account[] }): Promise<Profile> {
  const validated = await validateAccounts(input.accounts);
  const name = input.name?.trim() || validated[0]!.username;
  const profile = await repo.createProfile({ name, kind: 'opponent', accounts: validated, aliases: [] }, now());
  await reloadProfiles();
  startRefresh(profile.id, 'scout');
  return profile;
}

export async function removeProfile(id: string): Promise<void> {
  await stopJobsOf(id);
  await repo.deleteProfile(id);
  await repo.deleteMeta(analysisKeyMeta(id));
  await reloadAll();
}

// ── PGN import ────────────────────────────────────────────────────────────

/** Scan a PGN file's player names (for "Which of these is you?"). */
export function scanPgn(file: Blob): Promise<{ name: string; games: number }[]> {
  return scanPgnFileNames(file, 10);
}

/**
 * Imports a PGN file into the self profile (created when there is none) or `profileId`. Resolves once
 * the games are stored; the analysis then runs as a background job (progress in analysisProgress).
 */
export async function importPgn(file: Blob, opts: { aliases?: string[]; asColor?: Color; profileId?: string }): Promise<void> {
  let profile = await targetProfile(opts.profileId);
  if (!profile && opts.profileId !== undefined) throw new Error('That profile no longer exists.');
  // The bundled example's data must not mix with real games (it is deleted as a whole): your own file
  // replaces it, as your own accounts do (setupSelf).
  if (profile?.demo) {
    if (opts.profileId !== undefined) throw new Error('The example report can’t take your games.');
    await stopJobsOf(profile.id);
    await repo.deleteProfile(profile.id);
    profile = null;
  }
  profile ??= await repo.ensureSelfProfile({ name: opts.aliases?.[0]?.trim() || 'Me', accounts: [], aliases: [] }, now());
  await repo.addAliases(profile.id, opts.aliases ?? []);
  await reloadAll();
  const profileId = profile.id;
  let analyse = false;
  // Every file is its own job (only identical sync/analysis requests share a run).
  await enqueue(`import#${++importCounter}`, profileId, async signal => {
    let r: Awaited<ReturnType<typeof importPgnIntoProfile>>;
    try {
      r = await importPgnIntoProfile(profileId, file, { signal, asColor: opts.asColor, onProgress: p => (syncProgress.value = p) });
    } catch (err) {
      // Games read before a cancellation or a read error are kept.
      await markAnalysisStale(profileId).catch(() => undefined);
      throw err;
    }
    if (r.added > 0) await markAnalysisStale(profileId);
    const parts = [`Imported ${r.added} game${r.added === 1 ? '' : 's'}`];
    if (r.duplicates > 0) parts.push(`${r.duplicates} already stored`);
    if (r.skipped > 0) parts.push(`${r.skipped} skipped (variants or no moves)`);
    if (r.unmatched > 0) parts.push(`${r.unmatched} not yours`);
    notice.value = { kind: r.added > 0 ? 'success' : 'info', text: `${parts.join(' · ')}.` };
    if (profileId === selfProfile.value?.id) games.value = await repo.getGames(profileId);
    analyse = await needsAnalysis(profileId, r.added);
  }, { mustRun: true });
  if (analyse) enqueue('analyze', profileId, signal => runAnalysis(profileId, signal)).catch(reportError('analysis'));
}

// ── Mistakes, settings, filters ───────────────────────────────────────────

function applyPatch(m: Mistake, patch: repo.MistakePatch, at: number): Mistake {
  const next: Mistake = { ...m, ...patch, updatedAt: at };
  for (const [key, value] of Object.entries(patch)) if (value === undefined) delete (next as unknown as Record<string, unknown>)[key];
  return next;
}

export async function setMistakeStatus(
  id: string,
  status: MistakeStatus,
  opts?: { reason?: 'repertoire' | 'other'; snoozeDays?: number },
): Promise<void> {
  const at = now();
  const snooze = opts?.snoozeDays !== undefined && opts.snoozeDays > 0;
  const patch: repo.MistakePatch = {
    status,
    ignoreReason: status === 'ignored' ? opts?.reason ?? 'other' : undefined,
    // Snoozing keeps the status; any other change (restore, master, ignore) ends a snooze.
    snoozedUntil: snooze ? at + opts.snoozeDays! * DAY_MS : undefined,
  };
  await repo.patchMistake(id, patch, at);
  mistakes.value = mistakes.value.map(m => (m.id === id ? applyPatch(m, patch, at) : m));
  tick();
}

/** Saves settings; a new worker count applies from the next engine use while the pool is idle. */
export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  settings.value = await repo.saveSettings(patch);
}

export function setFilters(patch: Partial<ViewFilters>): void {
  filters.value = { ...filters.value, ...patch };
  saveFilters(filters.value);
}

export function getMistakeByShortId(shortId: string): Mistake | undefined {
  return mistakes.value.find(m => m.shortId === shortId);
}

// ── Training ──────────────────────────────────────────────────────────────

/** Session kinds of the own profile: see startSession. */
export type SessionMode = 'mixed' | 'review' | 'learn';

const SESSION_INCLUDE: Record<SessionMode, NonNullable<SessionOptions['include']>> = { mixed: 'both', review: 'due', learn: 'new' };

/**
 * Builds a session for the self profile (or a scout prep drill when profileId is an opponent), at
 * most settings.sessionSize cards, parents before their children:
 * - 'mixed' (default): due reviews (oldest due first), then new positions within today's allowance
 *   (newPerDay − newToday);
 * - 'review': due reviews only;
 * - 'learn': new positions only, within today's allowance; with `beyondDailyLimit` the positions
 *   already started today are not counted, so up to min(newPerDay, sessionSize) new positions.
 * Prep drills ignore `mode` and `beyondDailyLimit`.
 */
export async function startSession(
  opts: { profileId?: string; filters?: Partial<ViewFilters>; mode?: SessionMode; beyondDailyLimit?: boolean } = {},
): Promise<SessionCard[]> {
  tick();
  const profile = await targetProfile(opts.profileId);
  if (!profile) return [];
  const size = settings.value.sessionSize;
  if (profile.kind === 'opponent') {
    // Prep drill: their leaks with a known punishment, by impact; no daily new-card limit.
    const [ms, rs] = await Promise.all([repo.getMistakes(profile.id), repo.getReviews(profile.id)]);
    const drill = ms.filter(m => m.refutation !== undefined);
    return buildSession(drill.length > 0 ? drill : ms, rs, now(), { size, newToday: 0, newPerDay: size, filters: opts.filters });
  }
  const mode = opts.mode ?? 'mixed';
  const startedToday = await loadNewToday();
  return buildSession(mistakes.value, [...reviews.value.values()], now(), {
    size,
    newToday: mode === 'learn' && opts.beyondDailyLimit === true ? 0 : startedToday,
    newPerDay: settings.value.newPerDay,
    filters: opts.filters,
    include: SESSION_INCLUDE[mode],
  });
}

/** Judges a move (standard UCI) for a card; evaluates unknown moves with the engine (interactive priority). */
export async function submitMove(card: SessionCard, uci: string, signal?: AbortSignal): Promise<MoveVerdict> {
  const m = card.mistake;
  const depth = presetDepths(settings.value).confirm;
  const owner = profiles.value.find(p => p.id === m.profileId);
  if (owner?.kind === 'opponent' && m.refutation) return judgeRefutationMove(getPool(), m, uci, depth, signal);
  const key = `${ENGINE_ID}|${m.posKey}`;
  const cached = (await repo.getEvals([key])).get(key);
  const known = judgeMove(m, uci, cached);
  if (known.kind !== 'unknown') return known;
  const verdict = await evaluateTrainingMove(getPool(), m, uci, depth, signal);
  const move = normalizeUci(m.fen, uci);
  if (verdict.kind === 'correct' && move && move !== m.bestMove && !m.acceptable.includes(move)) {
    const acceptable = [...m.acceptable, move];
    mistakes.value = mistakes.value.map(x => (x.id === m.id ? { ...x, acceptable } : x));
  }
  return verdict;
}

export async function gradeCard(card: SessionCard, grade: Grade): Promise<ReviewState> {
  const at = now();
  const isSelf = card.mistake.profileId === selfProfile.value?.id;
  // The card may be graded again within a session (a retry): build on the latest review state.
  const previous = (isSelf ? reviews.value.get(card.mistake.id) : undefined) ?? card.review;
  const review = await recordGrade({ ...card, review: previous }, grade, at);
  if (isSelf) {
    reviews.value = new Map(reviews.value).set(review.mistakeId, review);
    // The attempt just stored may have started a new card.
    if (previous === undefined) await loadNewToday();
  }
  tick();
  return review;
}

/** Attempts per day for the last `days` days (heatmap) and the current daily streak. */
export async function practiceStats(days = 91): Promise<{ byDay: { day: string; total: number; correct: number }[]; streak: number }> {
  const self = selfProfile.value;
  if (!self) return { byDay: [], streak: 0 };
  const perDay = new Map<string, { total: number; correct: number }>();
  for (const a of await repo.getAttempts(self.id)) {
    const day = localDay(a.at);
    const entry = perDay.get(day) ?? { total: 0, correct: 0 };
    entry.total++;
    if (a.grade !== 'again') entry.correct++;
    perDay.set(day, entry);
  }
  const today = new Date(now());
  const dayBack = (n: number): string => localDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - n, 12).getTime());
  const byDay = Array.from({ length: Math.max(0, days) }, (_, i) => {
    const day = dayBack(days - 1 - i);
    return { day, ...(perDay.get(day) ?? { total: 0, correct: 0 }) };
  });
  // The streak counts back from today, or from yesterday while today has no attempt yet.
  const start = perDay.has(dayBack(0)) ? 0 : 1;
  let streak = 0;
  while (perDay.has(dayBack(start + streak))) streak++;
  return { byDay, streak };
}

// ── Scout ─────────────────────────────────────────────────────────────────

export async function loadScout(profileId: string): Promise<{ profile: Profile; mistakes: Mistake[]; games: StoredGame[] }> {
  const profile = await repo.getProfile(profileId);
  if (!profile) throw new Error('This scouted player no longer exists.');
  const [ms, gs] = await Promise.all([repo.getMistakes(profileId), repo.getGames(profileId)]);
  return { profile, mistakes: ms, games: gs };
}

// ── Data ──────────────────────────────────────────────────────────────────

export async function exportData(): Promise<Blob> {
  const file = await exportBackup({ now: now() });
  settings.value = await repo.saveSettings({ lastBackupAt: now() });
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

/** PGN of the visible mistakes (Lichess study / Chessable importable). */
export async function exportMistakesPgn(): Promise<Blob> {
  const pgn = mistakesToPgn(visibleMistakes.value, { profileName: selfProfile.value?.name ?? 'Me', now: now() });
  return new Blob([pgn], { type: 'application/x-chess-pgn' });
}

/** Throws when a restore would race a job: one of this tab's (running or queued) or another tab's (it holds the job lock). */
async function assertNoJobs(): Promise<void> {
  const busyHere = (): boolean => currentJob !== null || jobs.size > 0;
  const waitHere = 'Wait for the current download or analysis to finish.';
  if (busyHere()) throw new Error(waitHere);
  const held = await isJobLockHeld();
  // Checked again: a job queued here while the lock was queried would write into the restored data,
  // and a lock it holds is this tab's, not another tab's.
  if (busyHere()) throw new Error(waitHere);
  // This tab runs no job, so a held lock means another tab's job, which would keep writing into the restored data.
  if (held) throw new Error('Busy in another tab; wait for it to finish or close it.');
}

/**
 * Reads and checks a backup file once (the checks of importData: no job running here or in another
 * tab, valid JSON, a valid v3 or legacy v2 backup) without writing anything; throws a friendly Error.
 * Returns what the file holds and `restore()`, which writes the already-parsed data: it checks the
 * jobs again first (and throws if one started meanwhile), clears the earlier jobs' progress (their
 * outcomes were about the data it replaced), reloads, marks the own profile for analysis when a
 * legacy backup merged games into it, and sets the notice "Backup restored: N mistakes, N games.".
 */
export async function previewBackup(file: Blob): Promise<{ preview: BackupPreview; restore(): Promise<{ mistakes: number; games: number }> }> {
  await assertNoJobs();
  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    throw new Error('This file is not a Chess Analyzer backup.');
  }
  const parsed = parseBackup(json, { now: now() });
  return {
    preview: parsed.preview,
    async restore() {
      await assertNoJobs();
      const { mistakes: m, games: g } = await parsed.write();
      // How the earlier downloads and analyses ended (failed, stopped, partial, paused) was about the data the
      // backup just replaced or merged into: the progress cards start afresh, as after a reload (unless a job
      // was queued meanwhile, which reports its own progress).
      if (currentJob === null && jobs.size === 0) {
        syncProgress.value = null;
        analysisProgress.value = null;
      }
      await reloadAll();
      // A legacy backup's games were merged into the own profile: the next update analyzes them as well.
      const self = selfProfile.value;
      if (parsed.preview.merges && g > 0 && self) await markAnalysisStale(self.id);
      notice.value = { kind: 'success', text: `Backup restored: ${m} ${m === 1 ? 'mistake' : 'mistakes'}, ${g} ${g === 1 ? 'game' : 'games'}.` };
      return { mistakes: m, games: g };
    },
  };
}

/** Replaces all data with a backup (v3, or merges a legacy v2 backup into the own profile): previewBackup, then restore(). */
export async function importData(file: Blob): Promise<void> {
  const { restore } = await previewBackup(file);
  await restore();
}

/** Cached evaluation of a position by this engine build (eval chips); undefined if never analyzed here. */
export async function positionEval(posKey: string): Promise<PositionEval | undefined> {
  const key = `${ENGINE_ID}|${posKey}`;
  return (await repo.getEvals([key])).get(key);
}

export interface DataInventory {
  /** Every profile (the own profile first, then the others by creation time) with its rows: games, mistakes (any status), review states. */
  profiles: { id: string; name: string; kind: 'self' | 'opponent'; accounts: Account[]; demo?: boolean; games: number; mistakes: number; reviews: number }[];
  /** navigator.storage: bytes used and available, and whether the storage is persistent (absent = unknown). */
  storage: { usage?: number; quota?: number; persisted?: boolean };
  /** ms of the last backup created here (exportData). */
  lastBackupAt?: number;
}

/** navigator.storage's estimate and persistence; fields the browser cannot tell are left out. */
async function storageState(): Promise<DataInventory['storage']> {
  const api = typeof navigator === 'undefined' ? undefined : navigator.storage;
  const out: DataInventory['storage'] = {};
  try {
    const persisted = await api?.persisted?.();
    if (persisted !== undefined) out.persisted = persisted;
  } catch {
    // not available (or blocked): unknown
  }
  try {
    const estimate = await api?.estimate?.();
    if (estimate?.usage !== undefined) out.usage = estimate.usage;
    if (estimate?.quota !== undefined) out.quota = estimate.quota;
  } catch {
    // not available (or blocked): unknown
  }
  return out;
}

/**
 * What this browser holds (Your data, the delete dialog): each profile with its row counts (counted on
 * the profileId indexes), the storage estimate and persistence (the browser's answer, else the result
 * of the request after the first analysis), and when the last backup was created. Rejects when the
 * database cannot be read.
 */
export async function dataInventory(): Promise<DataInventory> {
  const [list, stored, browser] = await Promise.all([repo.listProfiles(), repo.getSettings(), storageState()]);
  // listProfiles orders by creation time only: a player scouted before the own profile was set up (or
  // restored from a backup in that order) would otherwise come first. The sort is stable.
  const ordered = [...list].sort((a, b) => Number(b.kind === 'self') - Number(a.kind === 'self'));
  const profiles = await Promise.all(
    ordered.map(async p => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      accounts: p.accounts,
      ...(p.demo === true ? { demo: true } : {}),
      ...(await repo.profileCounts(p.id)),
    })),
  );
  if (browser.persisted === undefined && stored.storagePersisted !== undefined) browser.persisted = stored.storagePersisted;
  return { profiles, storage: browser, ...(stored.lastBackupAt === undefined ? {} : { lastBackupAt: stored.lastBackupAt }) };
}

/** Keys of the app's browser storage that survive clearData: the Lichess rate-limit cooldown (it expires by itself). */
const KEPT_STORAGE_KEYS: ReadonlySet<string> = new Set([LICHESS_COOLDOWN_KEY]);

/** Removes every `ca:` key from localStorage and sessionStorage except KEPT_STORAGE_KEYS. */
function clearAppStorage(): void {
  for (const area of [storage(), sessionStore()]) {
    try {
      if (!area) continue;
      const keys: string[] = [];
      for (let i = 0; i < area.length; i++) {
        const key = area.key(i);
        if (key !== null && key.startsWith('ca:') && !KEPT_STORAGE_KEYS.has(key)) keys.push(key);
      }
      for (const key of keys) area.removeItem(key);
    } catch {
      // Blocked storage: nothing of ours can be in it.
    }
  }
}

/**
 * Deletes everything: jobs are cancelled, every table (settings and the eval cache included) is
 * cleared, and so is every `ca:` key in localStorage and sessionStorage (filters, visits,
 * shortcuts, filtersHidden, …) except `ca:lichessCooldownUntil`.
 */
export async function clearData(): Promise<void> {
  cancelJobs();
  await jobTail;
  await clearAllData();
  clearAppStorage();
  filters.value = DEFAULT_FILTERS;
  syncProgress.value = null;
  analysisProgress.value = null;
  await reloadAll();
}

/**
 * Loads `${BASE_URL}demo/demo.json` (a v3 backup). Without an own profile it becomes the (demo) own
 * profile, which setupSelf later replaces; next to a real own profile it is added as a scouted player,
 * so the user's data is never touched. Loading it again replaces the earlier copy.
 */
export async function loadDemo(): Promise<void> {
  const base = import.meta.env?.BASE_URL ?? '/';
  const url = `${base.endsWith('/') ? base : `${base}/`}demo/demo.json`;
  const res = await (deps.fetchImpl ?? fetch)(url);
  if (!res.ok) throw new Error(`The example report could not be loaded (HTTP ${res.status}).`);
  const json: unknown = await res.json();
  const self = selfProfile.value;
  const fileIds = new Set(
    typeof json === 'object' && json !== null && Array.isArray((json as { profiles?: unknown }).profiles)
      ? ((json as { profiles: { id?: unknown }[] }).profiles).map(p => p.id)
      : [],
  );
  const keepKind = !self || fileIds.has(self.id);
  await importBackup(json, { mode: 'merge', demo: true, ...(keepKind ? {} : { asKind: 'opponent' as const }) });
  await reloadAll();
}

export async function diagnostics(): Promise<Record<string, unknown>> {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number });
  let persisted: boolean | undefined;
  let estimate: { usage?: number; quota?: number } | undefined;
  try {
    persisted = await nav?.storage?.persisted?.();
    const e = await nav?.storage?.estimate?.();
    if (e) estimate = { usage: e.usage, quota: e.quota };
  } catch {
    // storage API unavailable
  }
  let counts: Record<string, number> | string;
  try {
    counts = await repo.tableCounts();
  } catch (err) {
    counts = `unavailable: ${messageOf(err)}`;
  }
  return {
    version: APP_VERSION,
    userAgent: nav?.userAgent,
    hardwareConcurrency: nav?.hardwareConcurrency,
    deviceMemory: nav?.deviceMemory,
    webAssembly: typeof WebAssembly !== 'undefined',
    engine: ENGINE_ID,
    enginePoolSize: deps.pool?.size ?? enginePool?.size ?? poolSize(),
    analysisDepths: presetDepths(settings.value),
    storagePersisted: persisted,
    storageEstimate: estimate,
    counts,
    profiles: profiles.value.map(p => ({ kind: p.kind, accounts: p.accounts.length, lastSyncAt: p.lastSyncAt, lastAnalysisAt: p.lastAnalysisAt, demo: p.demo === true })),
    settings: settings.value,
    lastErrors: [...recentErrors],
  };
}

// ── init ──────────────────────────────────────────────────────────────────

/** Accounts from a deep link: `#/?lichess=NAME&chesscom=NAME` (or the same in the query string). */
export function deepLinkAccounts(hash: string, search = ''): Account[] {
  const fromHash = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  const out: Account[] = [];
  for (const query of [fromHash, search.replace(/^\?/, '')]) {
    const params = new URLSearchParams(query);
    for (const platform of ['lichess', 'chesscom'] as const) {
      const username = params.get(platform)?.trim();
      if (username) out.push({ platform, username });
    }
  }
  return cleanAccounts(out);
}

async function handleDeepLink(): Promise<void> {
  if (typeof location === 'undefined') return;
  const accounts = deepLinkAccounts(location.hash, location.search);
  if (accounts.length === 0) return;
  try {
    history.replaceState(null, '', `${location.pathname}#/`);
  } catch {
    // ignore: the link is handled either way
  }
  const self = selfProfile.value;
  if (!self || self.demo) {
    await setupSelf(accounts);
    return;
  }
  const same = self.accounts.length === accounts.length && accounts.every(a => self.accounts.some(b => sameAccount(a, b)));
  if (same) return;
  const names = accounts.map(a => a.username).join(' / ');
  notice.value = {
    kind: 'info',
    text: `This link is for ${names}, not ${self.name}.`,
    action: { label: `Analyze ${names} instead`, run: () => void setupSelf(accounts).catch(reportError('deep link')) },
  };
}

/** On open: resume an interrupted job, or sync when the last sync is old enough. */
async function autoStart(): Promise<void> {
  const self = selfProfile.value;
  const interrupted = await repo.getMeta<{ profileId: string }>('job');
  const syncDue = self && settings.value.autoSync && self.accounts.length > 0 && (!self.lastSyncAt || now() - self.lastSyncAt > AUTO_SYNC_AFTER_MS);
  if (self && syncDue) await refresh(self.id);
  else if (interrupted && profiles.value.some(p => p.id === interrupted.profileId)) await analyze(interrupted.profileId);
}

let initPromise: Promise<void> | null = null;
/** Deep link and auto-sync, started by init without blocking it. */
let startup: Promise<void> = Promise.resolve();
const teardown: (() => void)[] = [];

/**
 * Clears otherTabBusy once no tab holds the job lock any more: a tab closed, crashed or discarded
 * mid-job never broadcasts 'job-done', but the browser releases its lock. Nothing is cleared while this
 * tab runs a job, or when the lock cannot be queried (then only 'job-done' clears it).
 */
async function recheckOtherTab(): Promise<void> {
  if (!otherTabBusy.value || currentJob !== null) return;
  if ((await queryJobLock()) !== false) return;
  if (!otherTabBusy.value || currentJob !== null) return;
  setOtherTab(false);
  // That tab may have stored games and mistakes before it went away.
  await reloadAll();
}

function listenToEnvironment(): void {
  teardown.push(
    onJobBroadcast(msg => {
      setOtherTab(msg.type === 'job-started', msg.profileId);
      if (msg.type === 'job-done') void reloadAll().catch(reportError('reload'));
    }),
  );
  // Polls only while another tab is said to be busy (no Web Lock waiter: it would compete with this
  // tab's own `ifAvailable` requests for the lock).
  let poll: ReturnType<typeof setInterval> | null = null;
  const stopPoll = (): void => {
    if (poll !== null) clearInterval(poll);
    poll = null;
  };
  teardown.push(
    otherTabBusy.subscribe(busyElsewhere => {
      if (!busyElsewhere) stopPoll();
      else poll ??= setInterval(() => void recheckOtherTab().catch(reportError('reload')), OTHER_TAB_POLL_MS);
    }),
    stopPoll,
  );
  if (typeof window !== 'undefined') {
    const timer = setInterval(tick, CLOCK_TICK_MS);
    teardown.push(() => clearInterval(timer));
  }
  if (typeof document !== 'undefined') {
    const onVisible = (): void => {
      if (document.visibilityState !== 'visible') return;
      tick();
      // Timers are throttled in hidden tabs: check at once whether the other tab's job is still running.
      void recheckOtherTab().catch(reportError('reload'));
      const id = resumeOnVisible;
      resumeOnVisible = null;
      if (id) void analyze(id).catch(reportError('resume'));
    };
    document.addEventListener('visibilitychange', onVisible);
    teardown.push(() => document.removeEventListener('visibilitychange', onVisible));
  }
}

async function doInit(): Promise<void> {
  try {
    const db = getDb();
    db.on('versionchange', () => {
      // Dexie closes this connection so the other tab can upgrade the database.
      notice.value = {
        kind: 'info',
        text: 'A newer version is open in another tab; reload to keep working.',
        action: { label: 'Reload', run: () => location.reload() },
      };
    });
    await db.open();
    await reloadAll();
  } catch (err) {
    logError('init', err);
    notice.value = { kind: 'error', text: 'This browser won’t let the app save data; try a normal window.' };
    ready.value = true;
    return;
  }
  filters.value = loadFilters();
  tick();
  listenToEnvironment();
  setOtherTab(await isJobLockHeld());
  ready.value = true;
  startup = handleDeepLink()
    .catch(reportError('deep link'))
    .then(() => autoStart())
    .catch(reportError('auto sync'));
}

/** Loads db, settings and the self profile's data; handles deep links; auto-syncs when due. Idempotent. */
export function init(): Promise<void> {
  initPromise ??= doInit();
  return initPromise;
}

// ── Test hooks ────────────────────────────────────────────────────────────

/** Tests: inject fakes (fetch, engine pool, opening book, clock). */
export function __setTestDeps(d: StoreTestDeps): void {
  deps = { ...d };
  tick();
}

/** Tests: cancel jobs, forget init and reset every signal. */
export async function __resetForTests(): Promise<void> {
  await startup;
  cancelJobs();
  await __jobsIdle();
  for (const off of teardown.splice(0)) off();
  initPromise = null;
  startup = Promise.resolve();
  enginePool?.terminate();
  enginePool = null;
  recentErrors.length = 0;
  ready.value = false;
  settings.value = DEFAULT_SETTINGS;
  filters.value = DEFAULT_FILTERS;
  profiles.value = [];
  mistakes.value = [];
  reviews.value = new Map();
  games.value = [];
  syncProgress.value = null;
  analysisProgress.value = null;
  setOtherTab(false);
  notice.value = null;
  startedNew.value = { day: '', count: 0 };
  deps = {};
  tick();
}

/** Tests: wait until init's background start and every queued job (including jobs queued by jobs) have settled. */
export async function __jobsIdle(): Promise<void> {
  await startup;
  for (let tail = jobTail; ; tail = jobTail) {
    await tail;
    if (tail === jobTail) return;
  }
}
