// Practice home: what Connect and the overview show, as pure functions.
import type { Account, Mistake, Profile, ReviewState } from '../../core/types';
import type { PracticeCounts } from '../../state/store';
import { formatCount, platformName, plural } from '../components/format';
import { untilText } from '../components/trainFlow';
import { href } from '../router';

const DAY = 86_400_000;
/** The storage note asks for a backup when the last one is older than this. */
export const BACKUP_REMINDER_MS = 14 * DAY;

// ── Connect ─────────────────────────────────────────────────────────────

/** The accounts typed on Connect (trimmed; empty fields left out). */
export function accountsFrom(lichess: string, chesscom: string): Account[] {
  const out: Account[] = [];
  if (lichess.trim()) out.push({ platform: 'lichess', username: lichess.trim() });
  if (chesscom.trim()) out.push({ platform: 'chesscom', username: chesscom.trim() });
  return out;
}

/**
 * With exactly one username typed, the offer to use it on the other site too ("Use “X” on Chess.com"):
 * the site whose field is empty, and the name. null when both or neither are filled.
 */
export function sameNameOffer(lichess: string, chesscom: string): { platform: Account['platform']; name: string } | null {
  const l = lichess.trim();
  const c = chesscom.trim();
  if (l && !c) return { platform: 'chesscom', name: l };
  if (c && !l) return { platform: 'lichess', name: c };
  return null;
}

/** A file dropped on Connect: a backup (.json) opens the restore dialog, anything else starts the PGN flow. */
export function dropKind(file: Pick<File, 'name' | 'type'>): 'backup' | 'pgn' {
  return /\.json$/i.test(file.name) || file.type === 'application/json' ? 'backup' : 'pgn';
}

// ── Overview head ───────────────────────────────────────────────────────

/**
 * The fact line under the player's name: "TestHero on Lichess · 120 games", "Example report · 500 games".
 * The count is left out at 0 (no games yet, or still loading).
 */
export function subLine(p: Pick<Profile, 'accounts' | 'demo'>, games: number): string {
  const head = p.demo
    ? ['Example report']
    : p.accounts.length === 0
      ? ['Imported from PGN']
      : p.accounts.map(a => `${a.username} on ${platformName(a.platform)}`);
  return (games > 0 ? [...head, plural(games, 'game')] : head).join(' · ');
}

/** "Update games" is offered for profiles with accounts, never for the example. */
export const canUpdateGames = (p: Pick<Profile, 'accounts' | 'demo'>): boolean => !p.demo && p.accounts.length > 0;

// ── Progress card ───────────────────────────────────────────────────────

export interface SessionOptions {
  sessionSize: number;
  newPerDay: number;
  newToday: number;
}

export type SessionKind = 'review' | 'learn' | 'more' | 'extra';

export interface SessionButton {
  kind: SessionKind;
  /** "Review 4 positions", "Learn 5 of 33 new positions", "Learn 5 more", "Extra practice · 10 positions". */
  label: string;
  href: string;
}

/** The session buttons in order: Review, then Learn (or Learn more), else Extra practice. */
export function sessionButtons(c: PracticeCounts, o: SessionOptions): SessionButton[] {
  const size = Math.max(1, o.sessionSize);
  const allowance = Math.max(0, o.newPerDay - o.newToday);
  const out: SessionButton[] = [];
  if (c.dueReviews > 0) {
    const n = Math.min(c.dueReviews, size);
    out.push({
      kind: 'review',
      label: n < c.dueReviews ? `Review ${formatCount(n)} of ${formatCount(c.dueReviews)} positions` : `Review ${plural(n, 'position')}`,
      href: href('train', undefined, { mode: 'review' }),
    });
  }
  if (c.unseen > 0 && o.newPerDay > 0) {
    if (allowance > 0) {
      const n = Math.min(c.unseen, allowance, size);
      out.push({
        kind: 'learn',
        label: c.unseen > n ? `Learn ${formatCount(n)} of ${formatCount(c.unseen)} new positions` : `Learn ${plural(n, 'new position')}`,
        href: href('train', undefined, { mode: 'learn' }),
      });
    } else {
      out.push({
        kind: 'more',
        label: `Learn ${formatCount(Math.min(c.unseen, size, o.newPerDay))} more`,
        href: href('train', undefined, { mode: 'learn', more: '1' }),
      });
    }
  }
  if (out.length === 0 && c.trainable > 0) {
    out.push({
      kind: 'extra',
      label: `Extra practice · ${plural(Math.min(c.trainable, size), 'position')}`,
      href: href('train', undefined, { mode: 'extra' }),
    });
  }
  return out;
}

/**
 * The status facts about sessions (none: []): "New positions are off" when new positions exist but the
 * daily number is 0, and "Next review in 3 hours" when nothing is due.
 */
export function statusParts(c: PracticeCounts, o: Pick<SessionOptions, 'newPerDay'>, now: number): string[] {
  const parts: string[] = [];
  if (c.unseen > 0 && o.newPerDay <= 0) parts.push('New positions are off');
  if (c.dueReviews === 0 && c.nextDue !== undefined) parts.push(`Next review ${untilText(c.nextDue, now)}`);
  return parts;
}

/** statusParts as sentences ('' for none), for the trainer's "Nothing to practice" card: "Next review in 3 hours." */
export function statusLine(c: PracticeCounts, o: Pick<SessionOptions, 'newPerDay'>, now: number): string {
  return statusParts(c, o, now)
    .map(p => `${p}.`)
    .join(' ');
}

/**
 * The Progress card's one muted line under the session buttons: the status facts, then factsLine's
 * ("Next review in 10 minutes · 4 fixed in your recent games"); '' when there is nothing to say.
 */
export function progressFacts(status: readonly string[], facts: string): string {
  return [...status, facts].filter(Boolean).join(' · ');
}

/**
 * What the Progress card shows:
 * - `ready`: counts, start options and session buttons (Settings and Browse show too);
 * - `loading`: the profile's data isn't known yet (starting up, or just loaded): no text;
 * - `running`: a job of this profile runs (or another tab analyzes) and nothing is ready yet;
 * - `no-games`, `not-analyzed`, `none-found` (analyzed, nothing recurring) and `nothing-left`
 *   (everything mastered, ignored or snoozed): one line and one button.
 */
export type ProgressPhase = 'ready' | 'loading' | 'running' | 'no-games' | 'not-analyzed' | 'none-found' | 'nothing-left';

export interface PhaseInput {
  trainable: number;
  /** Nothing is known yet and no job has run since the page opened. */
  loading: boolean;
  /** A job runs, or ran a moment ago (jobs hand over to each other with short gaps). */
  running: boolean;
  games: number;
  analyzed: boolean;
  /** Mistakes the player set aside (mastered, ignored or snoozed). */
  setAside: number;
}

export function progressPhase(i: PhaseInput): ProgressPhase {
  if (i.trainable > 0) return 'ready';
  if (i.loading) return 'loading';
  if (i.running) return 'running';
  if (i.games === 0) return 'no-games';
  if (!i.analyzed) return 'not-analyzed';
  return i.setAside > 0 ? 'nothing-left' : 'none-found';
}

/**
 * The self profile's lists are known: start-up has finished and they hold something, or they were
 * loaded after the page opened (`arrived`) for an analyzed profile. The store publishes a profile a
 * moment before its games and mistakes, and a new profile's empty lists only mean its first job is
 * about to start.
 */
export function dataKnown(i: { booting: boolean; games: number; mistakes: number; arrived: boolean; analyzed: boolean }): boolean {
  if (i.booting) return false;
  return i.games > 0 || i.mistakes > 0 || (i.arrived && i.analyzed);
}

/**
 * An empty state may show: nothing runs, and either nothing has run for a while (`quiet`) or, before
 * any job was seen, the data is known.
 */
export function settledState(i: { running: boolean; quiet: boolean; known: boolean; sawJob: boolean }): boolean {
  return !i.running && (i.quiet || (i.known && !i.sawJob));
}

/**
 * Another tab runs a job that may be this profile's: it is busy, and its job is this profile's or whose it
 * is isn't known (a tab opened mid-job only finds the job lock taken). A scouted player's job in another
 * tab is not the own profile's first run.
 */
export function otherTabJobFor(profileId: string, other: { busy: boolean; profileId: string | null }): boolean {
  return other.busy && (other.profileId === null || other.profileId === profileId);
}

/** Settings and Browse positions appear once there is something to practice. */
export const showsExtras = (phase: ProgressPhase): boolean => phase === 'ready';

/** Mistakes the player set aside: mastered, ignored, or snoozed until later. */
export function setAsideCount(ms: readonly Mistake[], now: number): number {
  let n = 0;
  for (const m of ms) if (m.status !== 'active' || (m.snoozedUntil !== undefined && m.snoozedUntil > now)) n++;
  return n;
}

/**
 * Practiced positions whose latest game had the better move: listed under the default filters (active,
 * not dormant or snoozed, no book move, no borderline mistake, played in 2+ games) and last outcome fixed.
 */
export function fixedInRecentGames(ms: readonly Mistake[], now: number): number {
  let n = 0;
  for (const m of ms) {
    const listed = m.status === 'active' && !m.dormant && !(m.snoozedUntil !== undefined && m.snoozedUntil > now);
    if (listed && m.kind !== 'book' && m.confidence !== 'low' && m.count >= 2 && m.lastOutcome === 'fixed') n++;
  }
  return n;
}

const lastSeen = (m: Mistake): number => Math.max(m.occurrences[0]?.t ?? 0, m.lastPlayedAt);

/** Mistakes met again in games played after `since` (0 = no previous visit): fixed or repeated, newest first. */
export function sinceVisit(ms: readonly Mistake[], since: number): { fixed: Mistake[]; repeated: Mistake[] } {
  const fixed: Mistake[] = [];
  const repeated: Mistake[] = [];
  if (since <= 0) return { fixed, repeated };
  for (const m of ms) {
    if (m.kind !== 'mistake' || m.status === 'ignored' || lastSeen(m) <= since) continue;
    if (m.lastOutcome === 'fixed') fixed.push(m);
    else if (m.lastOutcome === 'habit') repeated.push(m);
  }
  const recent = (a: Mistake, b: Mistake): number => lastSeen(b) - lastSeen(a);
  return { fixed: fixed.sort(recent), repeated: repeated.sort(recent) };
}

/**
 * The muted facts under the buttons, as numbers: "4 fixed in your recent games · Since last visit:
 * 2 fixed, 5 repeated". Parts with nothing to say are left out ('' when both are).
 */
export function factsLine(fixedRecent: number, since: { fixed: number; repeated: number } | null): string {
  const parts: string[] = [];
  if (fixedRecent > 0) parts.push(`${formatCount(fixedRecent)} fixed in your recent games`);
  if (since && since.fixed + since.repeated > 0) {
    const counts = [since.fixed > 0 ? `${formatCount(since.fixed)} fixed` : '', since.repeated > 0 ? `${formatCount(since.repeated)} repeated` : ''];
    parts.push(`Since last visit: ${counts.filter(Boolean).join(', ')}`);
  }
  return parts.join(' · ');
}

// ── Browse positions ────────────────────────────────────────────────────

export type BrowseStatus = 'new' | 'due' | 'up-to-date';

export const BROWSE_STATUS_LABEL: Readonly<Record<BrowseStatus, string>> = { new: 'New', due: 'Due', 'up-to-date': 'Up to date' };

export function browseStatus(review: Pick<ReviewState, 'due'> | undefined, now: number): BrowseStatus {
  if (!review) return 'new';
  return review.due <= now ? 'due' : 'up-to-date';
}

/** Rows rendered at first, and added by each "Show 50 more". */
export const BROWSE_PAGE = 50;

/** The trainer link of one position, with the "For this position only" start override. */
export function browseHref(shortId: string, start: 'direct' | 'warmup' | undefined): string {
  return href('train', undefined, { leak: shortId, start, from: 'home' });
}

// ── Storage note ────────────────────────────────────────────────────────

export interface StorageNoteInput {
  persisted: boolean | undefined;
  mistakes: number;
  lastBackupAt: number | undefined;
  demo: boolean;
  now: number;
}

/** The browser may clear unpersisted storage: ask for a backup when there is something to lose. */
export function showsStorageNote(i: StorageNoteInput): boolean {
  if (i.persisted !== false || i.demo || i.mistakes === 0) return false;
  return i.lastBackupAt === undefined || i.now - i.lastBackupAt > BACKUP_REMINDER_MS;
}
