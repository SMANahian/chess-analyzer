// Sync + analysis progress from the store signals: what is happening, counts, a progress bar by
// importance (weight), ETA, Cancel, and "running in another tab"; after a job, the failed / stopped /
// partial states with Try again, Resume or Retry now. Copy is terse (text policy).
// Screen readers get a separate, throttled announcer (JobAnnouncer, mounted once by the app): the
// visible counters change every second and would otherwise be read out continuously.
import type { JSX } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import * as store from '../../state/store';
import type { AnalysisProgress, SourceErrorKind, SyncProgress } from '../../core/types';
import { errorLine, friendlyError } from './errors';
import { formatCountdown, formatCount, formatEta, formatPercent, plural, platformName } from './format';
import { toast, useNow } from './hooks';
import { Icon } from './Icon';
import { useJobSurface } from './notices';
import { ProgressBar } from './Progress';
import { safeRead } from './safe';
import { Spinner } from './Spinner';
import { href } from '../router';

/** Lichess streams anonymous exports at about 20 games per second. */
const LICHESS_GAMES_PER_SEC = 20;

export interface JobView {
  title: string;
  detail: string;
  /** A muted second line (no job sets one any more: the text policy keeps the card to title + data). */
  note?: string;
  /** 0..1, or null when indeterminate. */
  fraction: number | null;
  eta?: string;
  cancellable: boolean;
  /** Nothing runs (a rate-limit pause after the download ended): no spinner and no bar. */
  paused?: boolean;
  /** A button that starts the job again (the pause is over). */
  retry?: RetryTarget;
  /** The profile the job belongs to. */
  profileId: string;
}

export interface JobViewOptions {
  /** The own profile's id: other profiles are scouted players ("their games"). */
  selfId?: string;
  /** Mistakes listed under the current filters (store.visibleMistakes), for the own profile's analysis. */
  leaksShown?: number;
}

/** A PGN import reports progress without an account, with a "Reading the PGN file" message. */
const isPgnImport = (sync: SyncProgress): boolean => !sync.account && !!sync.message;

/**
 * The part of a sync message worth showing next to the counts: sync.ts appends its own estimate
 * ("(about 6 s left)") and says "Lichess: downloading games", which the title and ETA already say.
 */
export function syncMessageDetail(message: string | undefined): string {
  const text = (message ?? '').replace(/\s*\(about [^)]*left\)/, '').trim();
  return /^[\w.]+: downloading games$/.test(text) ? '' : text;
}

/** "120 of 300 games" or "120 games", plus "· 90 new" when only some of them are new. */
function gameCount(fetched: number, expected: number | undefined, added: number): string {
  const count = expected ? `${formatCount(fetched)} of ${formatCount(expected)} games` : plural(fetched, 'game');
  return added > 0 && added < fetched ? `${count} · ${formatCount(added)} new` : count;
}

/** The sync message without the site the title already names: "Chess.com: 2024/05" → "May 2024". */
function messageDetail(message: string | undefined): string {
  const text = syncMessageDetail(message).replace(/^[\w.]+: /, '');
  const month = /^(\d{4})\/(\d{2})$/.exec(text);
  if (!month) return text;
  const date = new Date(Date.UTC(Number(month[1]), Number(month[2]) - 1, 1));
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Pure: what to show for the current sync/analysis state (null when idle). */
export function jobView(sync: SyncProgress | null, analysis: AnalysisProgress | null, now: number, opts: JobViewOptions = {}): JobView | null {
  const own = (profileId: string): boolean => opts.selfId === undefined || profileId === opts.selfId;
  if (sync?.phase === 'cooldown') {
    // Every account was rate-limited and the download has ended: nothing runs, so nothing can be
    // cancelled. The countdown says when to try again, then a button does it.
    const left = (sync.cooldownUntil ?? now) - now;
    const retry: RetryTarget | undefined = left > 0 ? undefined : { kind: 'refresh', profileId: sync.profileId };
    return {
      title: `${sync.account ? platformName(sync.account.platform) : 'The site'} asked us to pause`,
      detail: left > 0 ? `Try again in ${formatCountdown(left)}` : '',
      fraction: null,
      cancellable: false,
      paused: true,
      retry,
      profileId: sync.profileId,
    };
  }
  if (sync?.phase === 'running' && isPgnImport(sync)) {
    const pct = /\((\d+)%\)/.exec(sync.message ?? '');
    return {
      title: 'Reading your PGN file',
      detail: gameCount(sync.fetched, undefined, sync.added),
      fraction: pct ? Math.min(1, Number(pct[1]) / 100) : null,
      cancellable: true,
      profileId: sync.profileId,
    };
  }
  if (sync?.phase === 'running') {
    const whose = own(sync.profileId) ? 'your' : 'their';
    const site = sync.account ? `${platformName(sync.account.platform)} ` : '';
    const expected = sync.expected && sync.expected > 0 ? sync.expected : undefined;
    const fraction = expected ? Math.min(1, sync.fetched / expected) : null;
    const etaMs =
      expected && sync.account?.platform === 'lichess' ? ((expected - sync.fetched) / LICHESS_GAMES_PER_SEC) * 1000 : undefined;
    return {
      title: `Downloading ${whose} ${site}games`,
      detail: [gameCount(sync.fetched, expected, sync.added), messageDetail(sync.message)].filter(Boolean).join(' · '),
      fraction,
      eta: formatEta(etaMs),
      cancellable: true,
      profileId: sync.profileId,
    };
  }
  if (analysis?.phase === 'preparing') {
    return {
      title: 'Finding recurring positions',
      detail: analysis.gamesUsed > 0 ? plural(analysis.gamesUsed, 'game') : '',
      fraction: null,
      cancellable: true,
      profileId: analysis.profileId,
    };
  }
  if (analysis?.phase === 'evaluating') {
    const fraction = analysis.weightTotal > 0 ? Math.min(1, analysis.weightDone / analysis.weightTotal) : null;
    const mine = opts.selfId !== undefined && analysis.profileId === opts.selfId;
    // The own profile: the mistakes its list shows (borderline and book findings are hidden by default).
    const found = mine && opts.leaksShown !== undefined ? `${plural(opts.leaksShown, 'mistake')} found` : plural(analysis.mistakesFound, 'finding');
    return {
      title: 'Checking with Stockfish',
      detail: [fraction === null ? '' : formatPercent(fraction), found].filter(Boolean).join(' · '),
      fraction,
      eta: formatEta(analysis.etaMs),
      cancellable: true,
      profileId: analysis.profileId,
    };
  }
  return null;
}

/** jobView with the store's own-profile context. */
function currentJobView(now: number): JobView | null {
  const self = store.selfProfile.value;
  return jobView(store.syncProgress.value, store.analysisProgress.value, now, {
    // No own profile: every job is a scouted player's.
    selfId: self?.id ?? '',
    leaksShown: safeRead(() => store.visibleMistakes.value.length, 0),
  });
}

/** What "Try again" / "Resume" restarts: the whole refresh, or only the analysis, of that profile. */
export interface RetryTarget {
  kind: 'refresh' | 'analyze';
  profileId: string;
}

export interface Finished {
  tone: 'danger' | 'info';
  text: string;
  /** Identifies this outcome (dismissal, job-notice deduplication): `s…`, `a…`, `c…` or `d…`. */
  key: string;
  /** The site can't be reached or the account is closed: a PGN upload is the way around it. */
  suggestPgn?: boolean;
  retry: RetryTarget;
  /** Label of the retry button. */
  retryLabel: string;
}

const STOPPED = 'Stopped. Results so far are saved.';

/** The source error kinds that friendlyError words better than the source's own message. */
const WORDED: ReadonlySet<SourceErrorKind> = new Set(['not-found', 'closed', 'rate-limited', 'network', 'http']);

/**
 * Pure: a failed download in the app's error copy, like Connect's alert and the store's notice, rather
 * than the source's raw message ("Could not reach lichess.org" → "Couldn’t reach Lichess. Check your
 * connection or ad-blocker."). Any other error keeps its message: the box's title says "Something went wrong".
 */
export function syncErrorLine(sync: Pick<SyncProgress, 'error' | 'errorKind' | 'account'>): string {
  const message = sync.error ?? '';
  const kind = sync.errorKind;
  if (!kind || !WORDED.has(kind)) return message || 'Download failed.';
  // The progress names the account it downloaded from last; with two accounts the error may be the
  // other one's, so a site the message names wins (it names the host, like "lichess.org", when it can).
  const named = friendlyError({ kind, message }).platform;
  const account = sync.account && (!named || named === sync.account.platform) ? sync.account : undefined;
  return errorLine(friendlyError(account ? { kind, message, account } : { kind, message }));
}

/** Pure: the box after a job ended badly (failed, cancelled, or finished with positions it could not check). */
export function finishedState(sync: SyncProgress | null, analysis: AnalysisProgress | null): Finished | null {
  if (sync?.phase === 'error') {
    return {
      tone: 'danger',
      text: syncErrorLine(sync),
      // The raw message, as the store's job notice names this state (its dedupeKey).
      key: `s${sync.error}`,
      suggestPgn: sync.errorKind === 'network' || sync.errorKind === 'closed',
      retry: { kind: 'refresh', profileId: sync.profileId },
      retryLabel: 'Try again',
    };
  }
  if (analysis?.phase === 'error') {
    return {
      tone: 'danger',
      text: analysis.error ?? 'Analysis failed.',
      key: `a${analysis.startedAt}`,
      retry: { kind: 'analyze', profileId: analysis.profileId },
      retryLabel: 'Try again',
    };
  }
  if (sync?.phase === 'cancelled') {
    return { tone: 'info', text: STOPPED, key: `c${analysis?.startedAt ?? 0}`, retry: { kind: 'refresh', profileId: sync.profileId }, retryLabel: 'Resume' };
  }
  if (analysis?.phase === 'cancelled') {
    return { tone: 'info', text: STOPPED, key: `c${analysis.startedAt}`, retry: { kind: 'analyze', profileId: analysis.profileId }, retryLabel: 'Resume' };
  }
  if (analysis?.phase === 'done' && analysis.error) {
    return {
      tone: 'info',
      text: analysis.error,
      key: `d${analysis.startedAt}`,
      retry: { kind: 'analyze', profileId: analysis.profileId },
      retryLabel: 'Retry now',
    };
  }
  return null;
}

/** The profile a finished state belongs to (sync before analysis, as in finishedState). */
const finishedProfile = (f: Finished): string => f.retry.profileId;

async function runRetry(target: RetryTarget): Promise<void> {
  try {
    await (target.kind === 'refresh' ? store.refresh(target.profileId) : store.analyze(target.profileId));
  } catch {
    // Errors surface through syncProgress / analysisProgress.
  }
}

/** Which first-run step is running: download, finding positions, Stockfish (the card no longer lists them). */
export type JobStep = 0 | 1 | 2;

export function jobStep(sync: SyncProgress | null, analysis: AnalysisProgress | null): JobStep | null {
  if (sync?.phase === 'running' || sync?.phase === 'cooldown') return 0;
  if (analysis?.phase === 'preparing') return 1;
  if (analysis?.phase === 'evaluating') return 2;
  return null;
}

/**
 * Pure: whether a card for `profileId` (undefined: any profile) shows "Analyzing in another tab". It does
 * while another tab is busy, unless that tab named a different profile's job (null: not known).
 */
export function otherTabJobShown(otherBusy: boolean, otherProfile: string | null, profileId: string | undefined): boolean {
  return otherBusy && (profileId === undefined || otherProfile === null || otherProfile === profileId);
}

export interface ProgressCardProps {
  /** Also show the failed / stopped / partial states after a job ends (default true). */
  showFinished?: boolean;
  /** Only this profile's job (and its finished states); other profiles' jobs render nothing. */
  profileId?: string;
  /** Title, bar and Cancel only (Mistakes › Your games). */
  compact?: boolean;
  /**
   * The first run of the own profile. Accepted for compatibility: the card no longer adds a step list
   * or a "newest games first" sentence (text policy), so it looks the same either way.
   */
  firstRun?: boolean;
}

/** Renders nothing when no job is running (and nothing finished with an error or cancellation). */
export function ProgressCard({ showFinished = true, profileId, compact = false }: ProgressCardProps): JSX.Element | null {
  const sync = store.syncProgress.value;
  const analysis = store.analysisProgress.value;
  const busy = store.busy.value;
  // A rate-limit pause counts down while nothing is busy.
  const now = useNow(1000, busy || sync?.phase === 'cooldown');
  const [dismissed, setDismissed] = useState<string | null>(null);
  const titleId = useId();
  const anyView = currentJobView(now);
  const view = anyView && (profileId === undefined || anyView.profileId === profileId) ? anyView : null;
  // Another tab's job: shown on this profile's card unless that tab said it is another profile's.
  const otherTab = !busy && otherTabJobShown(store.otherTabBusy.value, store.otherTabProfile.value, profileId);
  const finished = !otherTab && !anyView && showFinished ? finishedState(sync, analysis) : null;
  const done = finished && finished.key !== dismissed && (profileId === undefined || finishedProfile(finished) === profileId) ? finished : null;
  const surfaceProfile = profileId ?? (done ? finishedProfile(done) : (view?.profileId ?? store.selfProfile.value?.id));
  // The state this card shows, so the store's notice saying the same thing is dropped (notices.ts).
  useJobSurface(surfaceProfile, otherTab ? 'other-tab' : done ? done.key : view?.paused ? store.PAUSE_KEY : null);

  if (otherTab) {
    return (
      <section class="card progress-card" aria-labelledby={titleId}>
        <div class="progress-head">
          <Spinner label="" />
          <div class="progress-text">
            <h2 class="progress-title" id={titleId}>
              Analyzing in another tab
            </h2>
          </div>
        </div>
      </section>
    );
  }

  if (!view) {
    if (!done) return null;
    const retry = (): void => {
      setDismissed(done.key);
      void runRetry(done.retry);
    };
    const danger = done.tone === 'danger';
    return (
      <div class={danger ? 'error-box job-finished' : 'warn job-finished'} role={danger ? 'alert' : 'status'}>
        <div class="job-finished-text">
          {danger ? <p class="job-finished-title">Something went wrong</p> : null}
          <p>{done.text}</p>
        </div>
        <div class="job-finished-actions">
          <button type="button" class="btn small" onClick={retry}>
            {done.retryLabel}
          </button>
          {done.suggestPgn ? (
            <a class="btn small ghost" href={href('leaks', undefined, { games: 'pgn' })}>
              Upload a PGN file instead
            </a>
          ) : null}
          <button type="button" class="btn ghost icon small" aria-label="Dismiss" onClick={() => setDismissed(done.key)}>
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>
    );
  }

  const line = view.eta ? [view.detail, `${view.eta} left`].filter(Boolean).join(' · ') : view.detail;
  const again = view.retry;
  return (
    <section class={`card progress-card${compact ? ' compact' : ''}`} aria-labelledby={titleId}>
      <div class="progress-head">
        {view.paused ? null : <Spinner label="" />}
        <div class="progress-text">
          <h2 class="progress-title" id={titleId}>
            {view.title}
          </h2>
          {compact || !line ? null : <p class="note num">{line.charAt(0).toUpperCase() + line.slice(1)}</p>}
        </div>
        {view.cancellable ? (
          <button type="button" class="btn small ghost progress-cancel" onClick={() => cancel()}>
            Cancel
          </button>
        ) : null}
        {again ? (
          <button type="button" class="btn small progress-cancel" onClick={() => void runRetry(again)}>
            Try again
          </button>
        ) : null}
      </div>
      {view.paused ? null : (
        <ProgressBar value={view.fraction === null ? null : Math.round(view.fraction * 100)} max={100} label={view.title} />
      )}
      {!compact && view.note ? <p class="note">{view.note}</p> : null}
    </section>
  );
}

function cancel(): void {
  try {
    store.cancelJobs();
  } catch {
    // Nothing to cancel.
  }
}

// ── Screen-reader announcements ─────────────────────────────────────────

/** Coarse progress milestones are announced at most this often. */
export const ANNOUNCE_MIN_MS = 15_000;
/** A job counts as finished when nothing new started for this long (the steps of one run follow closely). */
const JOB_END_SETTLE_MS = 2_000;

export interface Announcement {
  text: string;
  /** When it was announced. */
  at: number;
  /** The phase it belongs to (the view's title). */
  phase: string;
  /** Quarter reached: 0..4 (−1 when the progress is indeterminate). */
  milestone: number;
}

/**
 * Pure: the next thing to announce, or null to stay quiet. A new phase (downloading from an account,
 * finding positions, checking them) is announced at once; inside a phase only each further 25 %,
 * and never sooner than ANNOUNCE_MIN_MS after the previous announcement.
 */
export function nextAnnouncement(prev: Announcement | null, view: Pick<JobView, 'title' | 'fraction'> | null, now: number): Announcement | null {
  if (!view) return null;
  const milestone = view.fraction === null ? -1 : Math.floor(view.fraction * 4 + 1e-9);
  if (!prev || prev.phase !== view.title) return { text: `${view.title}.`, at: now, phase: view.title, milestone };
  if (milestone > prev.milestone && milestone > 0 && now - prev.at >= ANNOUNCE_MIN_MS) {
    return { text: `${view.title}: ${milestone * 25}% done.`, at: now, phase: view.title, milestone };
  }
  return null;
}

/**
 * The only live region for jobs (mounted once, by the app shell): phase changes and coarse progress,
 * then a toast when an analysis finishes ("Analysis finished: 12 recurring mistakes found.").
 */
export function JobAnnouncer(): JSX.Element {
  const busy = store.busy.value;
  const now = useNow(1000, busy);
  const last = useRef<Announcement | null>(null);
  const next = busy ? nextAnnouncement(last.current, currentJobView(now), now) : null;
  if (next) last.current = next;
  // The analysis this busy period ran (a finished one from earlier must not be announced again).
  const running = useRef<number | null>(null);
  const progress = store.analysisProgress.value;
  if (busy && (progress?.phase === 'preparing' || progress?.phase === 'evaluating')) running.current = progress.startedAt;

  const wasBusy = useRef(busy);
  useEffect(() => {
    const ended = wasBusy.current && !busy;
    wasBusy.current = busy;
    if (!ended) return;
    // A first sync runs in steps (newest games, analysis, older games, analysis again): only the end
    // of the whole run is announced, not each pause between its steps.
    const id = setTimeout(() => {
      if (store.busy.peek()) return;
      last.current = null;
      const a = store.analysisProgress.peek();
      const self = store.selfProfile.peek();
      const ran = running.current;
      running.current = null;
      if (a?.phase !== 'done' || a.error || a.startedAt !== ran) return;
      if (self && a.profileId === self.id) {
        const n = safeRead(() => store.visibleMistakes.peek().length, 0);
        toast('success', `Analysis finished: ${n === 0 ? 'no recurring mistakes' : plural(n, 'recurring mistake')} found.`);
      } else {
        const name = store.profiles.peek().find(p => p.id === a.profileId)?.name;
        if (name) toast('success', `Analysis of ${name} finished.`);
      }
    }, JOB_END_SETTLE_MS);
    return () => clearTimeout(id);
  }, [busy]);

  return (
    <p class="sr-only" role="status">
      {busy ? (last.current?.text ?? '') : ''}
    </p>
  );
}

/** The header pill's text: "Downloading · 40%", "Importing", "Analyzing · 92%", "Busy in another tab". */
export function jobPillText(busy: boolean, sync: SyncProgress | null, view: JobView | null): { label: string; pct: string } {
  const syncing = sync?.phase === 'running' || sync?.phase === 'cooldown';
  const label = !busy ? 'Busy in another tab' : syncing ? (sync && isPgnImport(sync) ? 'Importing' : 'Downloading') : 'Analyzing';
  return { label, pct: busy && view?.fraction != null ? formatPercent(view.fraction) : '' };
}

/**
 * Compact header indicator while a job runs, linking to `#/` (or to the scouted player for their job).
 * Below 671 px only the spinner and the percentage show; aria-label carries the full text.
 */
export function JobStatusPill({ href: to }: { href?: string } = {}): JSX.Element | null {
  const busy = store.busy.value;
  if (!busy && !store.otherTabBusy.value) return null;
  const self = store.selfProfile.value;
  const sync = store.syncProgress.value;
  const view = jobView(sync, store.analysisProgress.value, Date.now(), { selfId: self?.id ?? '' });
  const { label, pct } = jobPillText(busy, sync, view);
  const target = to ?? (view && view.profileId !== self?.id ? href('scout', view.profileId) : href('home'));
  const full = pct ? `${label} · ${pct}` : label;
  return (
    <a class="job-pill" href={target} title={view?.title ?? full} aria-label={view ? `${full}: ${view.title}` : full}>
      <Spinner label="" size={14} />
      <span class="job-pill-label">{label}</span>
      {pct ? (
        <span class="num">
          <span class="job-pill-sep"> · </span>
          {pct}
        </span>
      ) : null}
    </a>
  );
}
