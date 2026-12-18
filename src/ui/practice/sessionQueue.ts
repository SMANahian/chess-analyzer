// The order of a practice session (spec §4.4.2 and §4.4.5): one pass through the session's positions,
// plus at most one retry for each new position in Learn, Learn more and mixed sessions, and the policy
// that decides what a retry saves. Pure and unit-tested; Trainer.tsx holds the queue in state.
import type { Grade, ReviewState, SessionCard, StartMode } from '../../core/types';
import { gradeAttempt, tallyOf, type Attempt } from '../components/trainFlow';

/** Session kinds by route: `#/train` is mixed; `?mode=`, `?leak=` and `?scout=` give the others. */
export type SessionKind = 'mixed' | 'review' | 'learn' | 'learn-more' | 'extra' | 'one' | 'prep' | 'one-prep';

/**
 * How a retry is graded: 'full' after a guided first look (its first saved grade), 'success-only' after
 * an again (a failed retry isn't saved), 'none' after a hard ("Retry: not scored").
 */
export type RetryPolicy = 'full' | 'success-only' | 'none';

export interface QueueItem {
  card: SessionCard;
  /** null for a position's first attempt; the policy for a retry. */
  retry: RetryPolicy | null;
}

export interface Queue {
  kind: SessionKind;
  /** The position on screen; null once the round has run out. */
  current: QueueItem | null;
  upcoming: QueueItem[];
  /** Positions that already got their one retry. */
  retried: ReadonlySet<string>;
  /** Positions in the session (retries add none). */
  total: number;
}

export function sessionKindOf(query: Readonly<Record<string, string | undefined>>): SessionKind {
  if (query.scout) return query.leak ? 'one-prep' : 'prep';
  if (query.leak) return 'one';
  switch (query.mode) {
    case 'review':
      return 'review';
    case 'learn':
      return query.more === '1' ? 'learn-more' : 'learn';
    case 'extra':
      return 'extra';
    default:
      return 'mixed';
  }
}

/** One-position sessions end with Finish and a page note instead of a completion card. */
export const isSinglePosition = (kind: SessionKind): boolean => kind === 'one' || kind === 'one-prep';

/** Kinds where new positions get a guided first look and a retry (OpenMoves retries only in Learn). */
export const hasRetries = (kind: SessionKind): boolean => kind === 'learn' || kind === 'learn-more' || kind === 'mixed';

/** Whether a kind's first attempts change the schedule at all (extra practice never does). */
export const scoredKind = (kind: SessionKind): boolean => kind !== 'extra';

export function startQueue(kind: SessionKind, cards: readonly SessionCard[]): Queue {
  const items = cards.map((card): QueueItem => ({ card, retry: null }));
  return { kind, current: items[0] ?? null, upcoming: items.slice(1), retried: new Set(), total: items.length };
}

/** Moves on to the next item (null when the round has run out). */
export function advance(q: Queue): Queue {
  const [next = null, ...rest] = q.upcoming;
  return { ...q, current: next, upcoming: rest };
}

/** "Show new positions first": a new position's first look in Learn, Learn more or mixed starts with the answer shown. */
export function isGuided(kind: SessionKind, item: QueueItem, showNewAnswer: boolean): boolean {
  return showNewAnswer && hasRetries(kind) && item.retry === null && item.card.isNew;
}

/** The start mode for an item: retries, reviews, extra practice and prep drills use reviewStart; new positions newStart. */
export function startModeFor(kind: SessionKind, item: QueueItem, s: { newStart: StartMode; reviewStart: StartMode }): StartMode {
  if (item.retry !== null) return s.reviewStart;
  switch (kind) {
    case 'learn':
    case 'learn-more':
      return s.newStart;
    case 'mixed':
    case 'one':
      return item.card.isNew ? s.newStart : s.reviewStart;
    default:
      return s.reviewStart;
  }
}

export interface Retry {
  /** Other positions before it comes back. */
  gap: number;
  policy: RetryPolicy;
}

/**
 * The retry a finished first attempt earns (new positions in Learn, Learn more and mixed only):
 * - a guided first look comes back after 3 others and is graded fully;
 * - an again comes back after 2 others if Missed, 3 if Shown, and is graded only if it succeeds;
 * - a hard after a hint or one wrong move comes back after 3 if Shown, 2 if Missed, unscored;
 * - good or easy, or a hard that is only due to a playable move, don't come back.
 */
export function retryFor(q: Pick<Queue, 'kind' | 'retried'>, item: QueueItem, attempt: Attempt, previous?: ReviewState): Retry | null {
  if (!hasRetries(q.kind) || item.retry !== null || !item.card.isNew || q.retried.has(item.card.mistake.id)) return null;
  if (attempt.guided) return { gap: 3, policy: 'full' };
  const gap = tallyOf(attempt) === 'missed' ? 2 : 3;
  const grade = gradeAttempt(attempt, previous);
  if (grade === 'again') return { gap, policy: 'success-only' };
  if (grade === 'hard' && (attempt.failures > 0 || attempt.help > 0)) return { gap, policy: 'none' };
  return null;
}

/**
 * Puts the current item's retry `gap` positions later. Gaps shrink near the end: with fewer positions
 * left it goes last, and with none left it comes next. A position retries at most once per session.
 */
export function insertRetry(q: Queue, retry: Retry | null): Queue {
  const current = q.current;
  if (!current || !retry || current.retry !== null) return q;
  const id = current.card.mistake.id;
  if (q.retried.has(id)) return q;
  const upcoming = [...q.upcoming];
  upcoming.splice(Math.min(Math.max(0, retry.gap), upcoming.length), 0, { card: current.card, retry: retry.policy });
  return { ...q, upcoming, retried: new Set(q.retried).add(id) };
}

/** Retries still to come (the current one counts until it is finished). */
export function retriesLeft(q: Queue, currentFinished: boolean): number {
  const upcoming = q.upcoming.filter(i => i.retry !== null).length;
  return upcoming + (q.current?.retry != null && !currentFinished ? 1 : 0);
}

/** The grade a retry saves under its policy. */
export function retryGrade(policy: RetryPolicy, grade: Grade | null): Grade | null {
  if (grade === null) return null;
  switch (policy) {
    case 'full':
      return grade;
    case 'success-only':
      return grade === 'again' ? null : grade;
    case 'none':
      return null;
  }
}

/** Why finishing an item saved nothing (each has its schedule line). */
export type Unsaved = 'first-look' | 'retry-unscored' | 'retry-failed' | 'unscored';

/**
 * What finishing an item saves. First attempts: a guided look saves nothing; so does a first attempt
 * that isn't `scored` (extra practice, one position that isn't new or due); otherwise the attempt's
 * grade. Retries follow their policy (never isGraded).
 */
export function settle(item: QueueItem, attempt: Attempt, scored: boolean, previous?: ReviewState): { grade: Grade } | { grade: null; unsaved: Unsaved } {
  const grade = gradeAttempt(attempt, previous);
  if (item.retry === null) {
    if (grade === null) return { grade: null, unsaved: 'first-look' };
    return scored ? { grade } : { grade: null, unsaved: 'unscored' };
  }
  const saved = retryGrade(item.retry, grade);
  if (saved !== null) return { grade: saved };
  return { grade: null, unsaved: item.retry === 'success-only' ? 'retry-failed' : 'retry-unscored' };
}
