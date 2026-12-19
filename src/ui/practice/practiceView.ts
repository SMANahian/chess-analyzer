// Practice: what Connect, the Progress card and the cards with nothing to ask show, as pure functions.
import type { Account, Mistake } from '../../core/types';
import type { PracticeCounts } from '../../state/store';
import { formatCount, plural } from '../components/format';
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

/** statusParts as sentences ('' for none), for the "Nothing due right now" card: "Next review in 3 hours." */
export function statusLine(c: PracticeCounts, o: Pick<SessionOptions, 'newPerDay'>, now: number): string {
  return statusParts(c, o, now)
    .map(p => `${p}.`)
    .join(' ');
}

/** The finished session's line: "6 positions practiced. Next review in 10 minutes." (`counts`: the own profile's, else none). */
export function finishedLine(practiced: number, counts: Pick<PracticeCounts, 'dueReviews' | 'nextDue'> | null, now: number): string {
  const done = `${plural(practiced, 'position')} practiced.`;
  if (!counts) return done;
  if (counts.dueReviews > 0) return `${done} ${plural(counts.dueReviews, 'position')} due.`;
  return counts.nextDue !== undefined ? `${done} Next review ${untilText(counts.nextDue, now)}.` : done;
}

/**
 * What Practice says when it has nothing to ask the own profile:
 * - `ready`: there are positions, none due or new now ("Nothing due right now" and the session buttons);
 * - `loading`: the profile's data isn't known yet (starting up, or just loaded): no text;
 * - `running`: a job of this profile runs (or another tab analyzes) and nothing is ready yet;
 * - `no-games`, `not-analyzed`, `none-found` (analyzed, nothing recurring) and `nothing-left`
 *   (everything mastered, ignored or snoozed): a heading and one button.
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

/** Mistakes the player set aside: mastered, ignored, or snoozed until later. */
export function setAsideCount(ms: readonly Mistake[], now: number): number {
  let n = 0;
  for (const m of ms) if (m.status !== 'active' || (m.snoozedUntil !== undefined && m.snoozedUntil > now)) n++;
  return n;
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
