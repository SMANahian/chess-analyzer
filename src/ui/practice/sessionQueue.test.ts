import { describe, expect, it } from 'vitest';
import type { Mistake, ReviewState, SessionCard } from '../../core/types';
import { afterVerdict, newAttempt, withHelp, type Attempt } from '../components/trainFlow';
import {
  advance,
  hasRetries,
  insertRetry,
  isGuided,
  isSinglePosition,
  retriesLeft,
  retryFor,
  retryGrade,
  scoredKind,
  sessionKindOf,
  settle,
  startModeFor,
  startQueue,
  type Queue,
  type QueueItem,
  type SessionKind,
} from './sessionQueue';

const NOW = 1_800_000_000_000;

const mistake = (id: string): Mistake => ({ id, shortId: id, profileId: 'p' }) as Mistake;
const review = (id: string, p: Partial<ReviewState> = {}): ReviewState => ({ mistakeId: id, profileId: 'p', due: NOW, interval: 3, ease: 2.5, reps: 2, lapses: 0, ...p });
const fresh = (id: string): SessionCard => ({ mistake: mistake(id), isNew: true });
const due = (id: string): SessionCard => ({ mistake: mistake(id), review: review(id), isNew: false });

/** Attempts as the trainer finishes them. */
const A = {
  clean: (): Attempt => afterVerdict(newAttempt(), { kind: 'correct', best: true }).attempt,
  guided: (): Attempt => afterVerdict(newAttempt(true), { kind: 'correct', best: true }).attempt,
  playable: (): Attempt => afterVerdict(newAttempt(), { kind: 'low-confidence', loss: 6 }).attempt,
  hinted: (): Attempt => afterVerdict(withHelp(newAttempt(), 1), { kind: 'correct', best: true }).attempt,
  oneWrong: (): Attempt => afterVerdict(afterVerdict(newAttempt(), { kind: 'wrong', loss: 20 }).attempt, { kind: 'correct', best: true }).attempt,
  habit: (): Attempt => afterVerdict(afterVerdict(newAttempt(), { kind: 'habit' }).attempt, { kind: 'correct', best: true }).attempt,
  shown: (): Attempt => afterVerdict(withHelp(newAttempt(), 2), { kind: 'correct', best: true }).attempt,
};

const ids = (q: Queue): string[] => [q.current, ...q.upcoming].filter((i): i is QueueItem => i !== null).map(i => `${i.card.mistake.id}${i.retry ? '*' : ''}`);

/** Finishes the current item with `attempt` (inserting its retry) and moves on. */
const finish = (q: Queue, attempt: Attempt): Queue => advance(insertRetry(q, q.current ? retryFor(q, q.current, attempt) : null));

describe('session kinds', () => {
  it('reads the kind from the route', () => {
    expect(sessionKindOf({})).toBe('mixed');
    expect(sessionKindOf({ mode: 'review' })).toBe('review');
    expect(sessionKindOf({ mode: 'learn' })).toBe('learn');
    expect(sessionKindOf({ mode: 'learn', more: '1' })).toBe('learn-more');
    expect(sessionKindOf({ mode: 'extra' })).toBe('extra');
    expect(sessionKindOf({ leak: 'abc', mode: 'review' })).toBe('one');
    expect(sessionKindOf({ scout: 'p2' })).toBe('prep');
    expect(sessionKindOf({ scout: 'p2', leak: 'abc' })).toBe('one-prep');
  });
  it('knows which kinds retry, score and end without a completion card', () => {
    expect((['learn', 'learn-more', 'mixed'] as SessionKind[]).every(hasRetries)).toBe(true);
    expect((['review', 'extra', 'one', 'prep', 'one-prep'] as SessionKind[]).some(hasRetries)).toBe(false);
    expect(scoredKind('extra')).toBe(false);
    expect(scoredKind('one')).toBe(true);
    expect(isSinglePosition('one') && isSinglePosition('one-prep') && !isSinglePosition('prep')).toBe(true);
  });
  it('guides only the first look of new positions in Learn, Learn more and mixed, when the setting is on', () => {
    const item: QueueItem = { card: fresh('a'), retry: null };
    expect(isGuided('learn', item, true)).toBe(true);
    expect(isGuided('mixed', item, true)).toBe(true);
    expect(isGuided('learn', item, false)).toBe(false);
    expect(isGuided('one', item, true)).toBe(false);
    expect(isGuided('mixed', { card: due('b'), retry: null }, true)).toBe(false);
    expect(isGuided('learn', { card: fresh('a'), retry: 'full' }, true)).toBe(false);
  });
  it('picks the start mode per item', () => {
    const s = { newStart: 'warmup' as const, reviewStart: 'replay1' as const };
    expect(startModeFor('learn', { card: fresh('a'), retry: null }, s)).toBe('warmup');
    expect(startModeFor('learn', { card: fresh('a'), retry: 'full' }, s)).toBe('replay1');
    expect(startModeFor('mixed', { card: fresh('a'), retry: null }, s)).toBe('warmup');
    expect(startModeFor('mixed', { card: due('b'), retry: null }, s)).toBe('replay1');
    expect(startModeFor('one', { card: fresh('a'), retry: null }, s)).toBe('warmup');
    expect(startModeFor('one', { card: due('b'), retry: null }, s)).toBe('replay1');
    for (const kind of ['review', 'extra', 'prep', 'one-prep'] as SessionKind[]) expect(startModeFor(kind, { card: fresh('a'), retry: null }, s)).toBe('replay1');
  });
});

describe('retries', () => {
  const learn = (n = 6): Queue => startQueue('learn', Array.from({ length: n }, (_, i) => fresh(String.fromCharCode(97 + i))));

  it('only new positions in learn and mixed sessions come back', () => {
    const mixed = startQueue('mixed', [due('r'), fresh('a'), fresh('b'), fresh('c'), fresh('d')]);
    expect(retryFor(mixed, mixed.current!, A.habit())).toBeNull(); // a review in a mixed session
    const next = advance(mixed);
    expect(retryFor(next, next.current!, A.habit())).toEqual({ gap: 2, policy: 'success-only' });
    for (const kind of ['review', 'extra', 'prep', 'one', 'one-prep', 'learn-more'] as SessionKind[]) {
      const q = startQueue(kind, [fresh('a'), fresh('b')]);
      const expected = kind === 'learn-more' ? { gap: 3, policy: 'full' } : null;
      expect(retryFor(q, q.current!, A.guided()), kind).toEqual(expected);
    }
  });

  it('gaps: 3 after a guided look or a Shown answer, 2 after a Missed one', () => {
    const q = learn();
    const item = q.current!;
    expect(retryFor(q, item, A.guided())).toEqual({ gap: 3, policy: 'full' });
    expect(retryFor(q, item, A.shown())).toEqual({ gap: 3, policy: 'success-only' });
    expect(retryFor(q, item, A.habit())).toEqual({ gap: 2, policy: 'success-only' });
    expect(retryFor(q, item, A.hinted())).toEqual({ gap: 3, policy: 'none' });
    expect(retryFor(q, item, A.oneWrong())).toEqual({ gap: 2, policy: 'none' });
  });

  it('good, easy and a playable hard never come back', () => {
    const q = learn();
    expect(retryFor(q, q.current!, A.clean())).toBeNull();
    expect(retryFor(q, q.current!, A.playable())).toBeNull();
    expect(retryFor(q, q.current!, A.clean(), review('a', { lastGrade: 'good', interval: 9 }))).toBeNull();
  });

  it('the retry comes back after the gap', () => {
    expect(ids(finish(learn(), A.guided()))).toEqual(['b', 'c', 'd', 'a*', 'e', 'f']);
    expect(ids(finish(learn(), A.habit()))).toEqual(['b', 'c', 'a*', 'd', 'e', 'f']);
  });

  it('gaps shrink near the end: last with fewer left, next with none left', () => {
    expect(ids(finish(learn(3), A.guided()))).toEqual(['b', 'c', 'a*']);
    let q = learn(2);
    q = finish(q, A.clean());
    expect(ids(q)).toEqual(['b']);
    q = finish(q, A.guided());
    expect(ids(q)).toEqual(['b*']);
  });

  it('each position retries at most once', () => {
    let q = learn(2);
    q = finish(q, A.habit()); // a → after b
    expect(ids(q)).toEqual(['b', 'a*']);
    q = finish(q, A.clean());
    expect(retryFor(q, q.current!, A.habit())).toBeNull(); // the retry missed again: no second retry
    expect(ids(finish(q, A.habit()))).toEqual([]);
    // Inserting twice for the same position does nothing the second time.
    const once = insertRetry(learn(4), { gap: 1, policy: 'full' });
    expect(insertRetry({ ...once, current: once.current }, { gap: 1, policy: 'full' }).upcoming).toHaveLength(4);
  });

  it('counts the retries left, the current one until it is finished', () => {
    let q = finish(learn(2), A.guided());
    expect(retriesLeft(q, false)).toBe(1);
    q = advance(q);
    expect(q.current?.retry).toBe('full');
    expect(retriesLeft(q, false)).toBe(1);
    expect(retriesLeft(q, true)).toBe(0);
  });

  it('the session ends when the round runs out', () => {
    let q = learn(1);
    expect(q.total).toBe(1);
    q = finish(q, A.clean());
    expect(q.current).toBeNull();
  });
});

describe('retry grading policy', () => {
  it('full: any grade after a guided first look is saved', () => {
    expect(retryGrade('full', 'again')).toBe('again');
    expect(retryGrade('full', 'good')).toBe('good');
  });
  it('success only: good or hard is saved, a failed retry is not', () => {
    expect(retryGrade('success-only', 'good')).toBe('good');
    expect(retryGrade('success-only', 'hard')).toBe('hard');
    expect(retryGrade('success-only', 'again')).toBeNull();
  });
  it('none: never saved', () => {
    expect(retryGrade('none', 'good')).toBeNull();
    expect(retryGrade('none', 'again')).toBeNull();
  });
});

describe('settle', () => {
  const first: QueueItem = { card: fresh('a'), retry: null };
  it('first attempts: a guided look saves nothing, unscored kinds save nothing, others save the grade', () => {
    expect(settle(first, A.guided(), true)).toEqual({ grade: null, unsaved: 'first-look' });
    expect(settle(first, A.clean(), false)).toEqual({ grade: null, unsaved: 'unscored' });
    expect(settle(first, A.clean(), true)).toEqual({ grade: 'good' });
    expect(settle(first, A.habit(), true)).toEqual({ grade: 'again' });
  });
  it('retries follow their policy, whatever isGraded would say', () => {
    expect(settle({ card: fresh('a'), retry: 'full' }, A.habit(), false)).toEqual({ grade: 'again' });
    expect(settle({ card: fresh('a'), retry: 'success-only' }, A.oneWrong(), true)).toEqual({ grade: 'hard' });
    expect(settle({ card: fresh('a'), retry: 'success-only' }, A.habit(), true)).toEqual({ grade: null, unsaved: 'retry-failed' });
    expect(settle({ card: fresh('a'), retry: 'none' }, A.clean(), true)).toEqual({ grade: null, unsaved: 'retry-unscored' });
  });
});
