import { describe, expect, it } from 'vitest';
import type { Mistake, Occurrence } from '../../core/types';
import type { PracticeCounts } from '../../state/store';
import {
  BACKUP_REMINDER_MS,
  accountsFrom,
  browseHref,
  browseStatus,
  canUpdateGames,
  dataKnown,
  dropKind,
  factsLine,
  fixedInRecentGames,
  otherTabJobFor,
  progressFacts,
  progressPhase,
  sameNameOffer,
  settledState,
  sessionButtons,
  setAsideCount,
  showsExtras,
  showsStorageNote,
  sinceVisit,
  statusLine,
  statusParts,
  subLine,
  type PhaseInput,
} from './practiceView';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 18, 12);

function counts(p: Partial<PracticeCounts> = {}): PracticeCounts {
  const c = { dueReviews: 0, unseen: 0, upToDate: 0, ...p };
  return { newAvailable: 0, total: c.dueReviews, trainable: c.dueReviews + c.unseen + c.upToDate, ...c };
}

const OPTS = { sessionSize: 10, newPerDay: 5, newToday: 0 };

const labels = (c: PracticeCounts, o = OPTS): string[] => sessionButtons(c, o).map(b => b.label);

describe('sessionButtons', () => {
  it('reviews every due position, or a session’s worth of them', () => {
    expect(labels(counts({ dueReviews: 4 }))).toEqual(['Review 4 positions']);
    expect(labels(counts({ dueReviews: 1 }))).toEqual(['Review 1 position']);
    expect(labels(counts({ dueReviews: 23 }))).toEqual(['Review 10 of 23 positions']);
    expect(labels(counts({ dueReviews: 1234 }), { ...OPTS, sessionSize: 30 })).toEqual(['Review 30 of 1,234 positions']);
  });

  it('learns new positions up to the daily allowance and the session size', () => {
    expect(labels(counts({ unseen: 5 }))).toEqual(['Learn 5 new positions']);
    expect(labels(counts({ unseen: 1 }))).toEqual(['Learn 1 new position']);
    expect(labels(counts({ unseen: 33 }))).toEqual(['Learn 5 of 33 new positions']);
    expect(labels(counts({ unseen: 33 }), { ...OPTS, newToday: 3 })).toEqual(['Learn 2 of 33 new positions']);
    expect(labels(counts({ unseen: 33 }), { sessionSize: 5, newPerDay: 20, newToday: 0 })).toEqual(['Learn 5 of 33 new positions']);
  });

  it('offers “Learn N more” once today’s new positions are done', () => {
    expect(labels(counts({ unseen: 33 }), { ...OPTS, newToday: 5 })).toEqual(['Learn 5 more']);
    expect(labels(counts({ unseen: 2 }), { ...OPTS, newToday: 9 })).toEqual(['Learn 2 more']);
    expect(labels(counts({ unseen: 33 }), { sessionSize: 3, newPerDay: 5, newToday: 5 })).toEqual(['Learn 3 more']);
  });

  it('shows Review first, then Learn', () => {
    expect(labels(counts({ dueReviews: 4, unseen: 33, upToDate: 27 }))).toEqual(['Review 4 positions', 'Learn 5 of 33 new positions']);
  });

  it('offers no Learn button when new positions are off', () => {
    expect(labels(counts({ dueReviews: 2, unseen: 33 }), { ...OPTS, newPerDay: 0 })).toEqual(['Review 2 positions']);
  });

  it('falls back to unscored extra practice when nothing else is offered', () => {
    expect(labels(counts({ upToDate: 27 }))).toEqual(['Extra practice · 10 positions']);
    expect(labels(counts({ upToDate: 1 }))).toEqual(['Extra practice · 1 position']);
    expect(labels(counts({ unseen: 8, upToDate: 2 }), { ...OPTS, newPerDay: 0 })).toEqual(['Extra practice · 10 positions']);
    expect(labels(counts())).toEqual([]);
  });

  it('routes each button to its session mode', () => {
    const route = (c: PracticeCounts, o = OPTS): string[] => sessionButtons(c, o).map(b => `${b.kind} ${b.href}`);
    expect(route(counts({ dueReviews: 4, unseen: 33 }))).toEqual(['review #/train?mode=review', 'learn #/train?mode=learn']);
    expect(route(counts({ unseen: 33 }), { ...OPTS, newToday: 5 })).toEqual(['more #/train?mode=learn&more=1']);
    expect(route(counts({ upToDate: 3 }))).toEqual(['extra #/train?mode=extra']);
  });
});

describe('statusLine', () => {
  it('says when the next review is due, only when nothing is due now', () => {
    expect(statusLine(counts({ upToDate: 3, nextDue: NOW + 3 * HOUR }), OPTS, NOW)).toBe('Next review in 3 hours.');
    expect(statusLine(counts({ upToDate: 3, nextDue: NOW + 2 * DAY }), OPTS, NOW)).toBe('Next review in 2 days.');
    expect(statusLine(counts({ dueReviews: 1, upToDate: 3, nextDue: NOW + HOUR }), OPTS, NOW)).toBe('');
    expect(statusLine(counts({ unseen: 4 }), OPTS, NOW)).toBe('');
  });

  it('says when new positions are off', () => {
    expect(statusLine(counts({ dueReviews: 2, unseen: 4 }), { newPerDay: 0 }, NOW)).toBe('New positions are off.');
    expect(statusLine(counts({ unseen: 4, upToDate: 1, nextDue: NOW + 10 * 60_000 }), { newPerDay: 0 }, NOW)).toBe(
      'New positions are off. Next review in 10 minutes.',
    );
    expect(statusLine(counts({ upToDate: 1, nextDue: NOW + HOUR }), { newPerDay: 0 }, NOW)).toBe('Next review in 1 hour.');
  });

  it('gives the same facts without full stops, for the overview’s facts line', () => {
    expect(statusParts(counts({ unseen: 4, upToDate: 1, nextDue: NOW + 10 * 60_000 }), { newPerDay: 0 }, NOW)).toEqual([
      'New positions are off',
      'Next review in 10 minutes',
    ]);
    expect(statusParts(counts({ dueReviews: 1, unseen: 4 }), OPTS, NOW)).toEqual([]);
  });
});

describe('progressFacts', () => {
  it('puts the status facts and the other facts on one line', () => {
    expect(progressFacts(['Next review in 10 minutes'], '4 fixed in your recent games')).toBe('Next review in 10 minutes · 4 fixed in your recent games');
    expect(progressFacts(['New positions are off', 'Next review in 1 hour'], '')).toBe('New positions are off · Next review in 1 hour');
    expect(progressFacts([], 'Since last visit: 5 repeated')).toBe('Since last visit: 5 repeated');
    expect(progressFacts([], '')).toBe('');
  });
});

describe('progressPhase (first run and empty states)', () => {
  const input = (p: Partial<PhaseInput> = {}): PhaseInput => ({ trainable: 0, loading: false, running: false, games: 0, analyzed: false, setAside: 0, ...p });

  it('is ready as soon as one position can be practiced, even while the analysis runs', () => {
    expect(progressPhase(input({ trainable: 1, running: true, games: 120 }))).toBe('ready');
    expect(progressPhase(input({ trainable: 12, games: 400, analyzed: true }))).toBe('ready');
    expect(progressPhase(input({ trainable: 3, loading: true }))).toBe('ready');
  });

  it('shows nothing while the data isn’t known yet, never a wrong empty state', () => {
    expect(progressPhase(input({ loading: true, running: true }))).toBe('loading');
    expect(progressPhase(input({ loading: true, running: true, analyzed: true }))).toBe('loading');
  });

  it('waits while a job runs and nothing is ready yet', () => {
    expect(progressPhase(input({ running: true }))).toBe('running');
    expect(progressPhase(input({ running: true, games: 300, analyzed: true }))).toBe('running');
  });

  it('names what is missing once nothing runs', () => {
    expect(progressPhase(input())).toBe('no-games');
    expect(progressPhase(input({ games: 120 }))).toBe('not-analyzed');
    expect(progressPhase(input({ games: 120, analyzed: true }))).toBe('none-found');
    expect(progressPhase(input({ games: 120, analyzed: true, setAside: 3 }))).toBe('nothing-left');
  });

  it('shows Settings and Browse positions only once there is something to practice', () => {
    expect(showsExtras('ready')).toBe(true);
    for (const phase of ['loading', 'running', 'no-games', 'not-analyzed', 'none-found', 'nothing-left'] as const) expect(showsExtras(phase)).toBe(false);
  });
});

describe('dataKnown (the store publishes the profile before its games and mistakes)', () => {
  const known = (p: Partial<Parameters<typeof dataKnown>[0]> = {}): boolean =>
    dataKnown({ booting: false, games: 0, mistakes: 0, arrived: false, analyzed: false, ...p });

  it('is unknown while the app starts, whatever the lists hold', () => {
    expect(known({ booting: true })).toBe(false);
    expect(known({ booting: true, games: 500, mistakes: 37, arrived: true, analyzed: true })).toBe(false);
  });

  it('is known once the lists hold something', () => {
    expect(known({ games: 120 })).toBe(true);
    expect(known({ mistakes: 4 })).toBe(true);
  });

  it('takes loaded empty lists at their word only for an analyzed profile', () => {
    expect(known({ analyzed: true })).toBe(false);
    expect(known({ arrived: true, analyzed: true })).toBe(true);
    // A new profile: its empty lists only mean that its first download is about to start.
    expect(known({ arrived: true })).toBe(false);
  });
});

describe('settledState', () => {
  const settled = (p: Partial<Parameters<typeof settledState>[0]> = {}): boolean =>
    settledState({ running: false, quiet: false, known: false, sawJob: false, ...p });

  it('never settles while a job runs', () => {
    expect(settled({ running: true, quiet: true, known: true })).toBe(false);
  });

  it('settles at once when the data is known and no job ran yet', () => {
    expect(settled({ known: true })).toBe(true);
    expect(settled()).toBe(false);
  });

  it('waits for a quiet moment after a job, since jobs hand over with short gaps', () => {
    expect(settled({ known: true, sawJob: true })).toBe(false);
    expect(settled({ known: true, sawJob: true, quiet: true })).toBe(true);
    expect(settled({ quiet: true })).toBe(true);
  });
});

describe('otherTabJobFor', () => {
  it('counts another tab’s job of this profile, or one whose profile isn’t known', () => {
    expect(otherTabJobFor('me', { busy: true, profileId: 'me' })).toBe(true);
    expect(otherTabJobFor('me', { busy: true, profileId: null })).toBe(true);
  });

  it('ignores a scouted player’s job in another tab, and an idle other tab', () => {
    expect(otherTabJobFor('me', { busy: true, profileId: 'scout-1' })).toBe(false);
    expect(otherTabJobFor('me', { busy: false, profileId: null })).toBe(false);
    expect(otherTabJobFor('me', { busy: false, profileId: 'me' })).toBe(false);
  });
});

describe('subLine', () => {
  it('lists the accounts and the games', () => {
    const accounts = [
      { platform: 'lichess' as const, username: 'TestHero' },
      { platform: 'chesscom' as const, username: 'testhero' },
    ];
    expect(subLine({ accounts: accounts.slice(0, 1) }, 120)).toBe('TestHero on Lichess · 120 games');
    expect(subLine({ accounts }, 1)).toBe('TestHero on Lichess · testhero on Chess.com · 1 game');
    expect(subLine({ accounts }, 0)).toBe('TestHero on Lichess · testhero on Chess.com');
  });

  it('names PGN imports and the example', () => {
    expect(subLine({ accounts: [] }, 120)).toBe('Imported from PGN · 120 games');
    expect(subLine({ accounts: [], demo: true }, 500)).toBe('Example report · 500 games');
    expect(subLine({ accounts: [], demo: true }, 1500)).toBe('Example report · 1,500 games');
  });

  it('leaves out a count of 0 (no games yet, or still loading)', () => {
    expect(subLine({ accounts: [], demo: true }, 0)).toBe('Example report');
    expect(subLine({ accounts: [] }, 0)).toBe('Imported from PGN');
  });

  it('offers Update games only for accounts, never for the example', () => {
    expect(canUpdateGames({ accounts: [{ platform: 'lichess', username: 'x' }] })).toBe(true);
    expect(canUpdateGames({ accounts: [] })).toBe(false);
    expect(canUpdateGames({ accounts: [{ platform: 'lichess', username: 'x' }], demo: true })).toBe(false);
  });
});

describe('Connect helpers', () => {
  it('offers the one typed username for the other site', () => {
    expect(sameNameOffer(' DrNykterstein ', '')).toEqual({ platform: 'chesscom', name: 'DrNykterstein' });
    expect(sameNameOffer('', 'MagnusCarlsen')).toEqual({ platform: 'lichess', name: 'MagnusCarlsen' });
    expect(sameNameOffer('a', 'b')).toBeNull();
    expect(sameNameOffer('  ', '')).toBeNull();
  });

  it('takes the filled-in usernames, trimmed', () => {
    expect(accountsFrom('  TestHero ', '')).toEqual([{ platform: 'lichess', username: 'TestHero' }]);
    expect(accountsFrom('', 'x')).toEqual([{ platform: 'chesscom', username: 'x' }]);
    expect(accountsFrom('a', 'b')).toHaveLength(2);
    expect(accountsFrom(' ', '')).toEqual([]);
  });

  it('tells a dropped backup from a PGN file', () => {
    expect(dropKind({ name: 'chess-analyzer-backup-2026-12-17.json', type: '' })).toBe('backup');
    expect(dropKind({ name: 'backup', type: 'application/json' })).toBe('backup');
    expect(dropKind({ name: 'games.PGN', type: 'application/x-chess-pgn' })).toBe('pgn');
    expect(dropKind({ name: 'games.txt', type: 'text/plain' })).toBe('pgn');
  });
});

// ── Mistake fixtures ────────────────────────────────────────────────────
const occ = (g: string, t: number, m = 'f6d5'): Occurrence => ({ g, t, s: 'blitz', r: true, o: 'loss', m });

function mistake(p: Partial<Mistake> = {}): Mistake {
  return {
    id: 'p|key|f6d5',
    shortId: 'abc0000001',
    profileId: 'p',
    color: 'black',
    posKey: 'key',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4',
    ply: 7,
    path: [],
    move: 'f6d5',
    kind: 'mistake',
    count: 3,
    positionCount: 4,
    occurrences: [occ('g1', NOW - DAY)],
    bestMove: 'c6a5',
    acceptable: ['c6a5'],
    bestLine: [],
    playedLine: [],
    scoreBest: { cp: -20 },
    scorePlayed: { cp: -130 },
    winLoss: 10.4,
    severity: 'mistake',
    confidence: 'normal',
    impact: 5,
    lastPlayedAt: NOW - DAY,
    lastOutcome: 'habit',
    fixedStreak: 0,
    evalDepth: 14,
    engine: 'sf',
    status: 'active',
    createdAt: NOW - 30 * DAY,
    updatedAt: NOW - 30 * DAY,
    ...p,
  };
}

describe('sinceVisit', () => {
  const since = NOW - 3 * DAY;

  it('is empty without a previous visit', () => {
    expect(sinceVisit([mistake({ lastOutcome: 'fixed' })], 0)).toEqual({ fixed: [], repeated: [] });
  });

  it('sorts mistakes met again after the visit into fixed and repeated, newest first', () => {
    const fixedOld = mistake({ id: 'a', lastOutcome: 'fixed', lastPlayedAt: NOW - 2 * DAY, occurrences: [occ('g', NOW - 2 * DAY)] });
    const fixedNew = mistake({ id: 'b', lastOutcome: 'fixed', lastPlayedAt: NOW - HOUR, occurrences: [occ('g', NOW - HOUR)] });
    const repeated = mistake({ id: 'c', lastOutcome: 'habit' });
    const before = mistake({ id: 'd', lastOutcome: 'fixed', lastPlayedAt: since - HOUR, occurrences: [occ('g', since - HOUR)] });
    const other = mistake({ id: 'e', lastOutcome: 'other-bad' });
    const book = mistake({ id: 'f', kind: 'book', lastOutcome: 'habit' });
    const ignored = mistake({ id: 'g', status: 'ignored', lastOutcome: 'fixed' });
    const result = sinceVisit([fixedOld, repeated, before, fixedNew, other, book, ignored], since);
    expect(result.fixed.map(m => m.id)).toEqual(['b', 'a']);
    expect(result.repeated.map(m => m.id)).toEqual(['c']);
  });

  it('counts a mistake as met again from its newest occurrence', () => {
    const m = mistake({ lastOutcome: 'habit', lastPlayedAt: since - DAY, occurrences: [occ('g', NOW - HOUR, 'e7e5')] });
    expect(sinceVisit([m], since).repeated).toHaveLength(1);
  });
});

describe('facts', () => {
  it('counts listed positions whose latest game had the better move', () => {
    const ms = [
      mistake({ lastOutcome: 'fixed' }),
      mistake({ lastOutcome: 'fixed', confidence: 'low' }),
      mistake({ lastOutcome: 'fixed', kind: 'book' }),
      mistake({ lastOutcome: 'fixed', count: 1 }),
      mistake({ lastOutcome: 'fixed', status: 'mastered' }),
      mistake({ lastOutcome: 'fixed', dormant: true }),
      mistake({ lastOutcome: 'fixed', snoozedUntil: NOW + DAY }),
      mistake({ lastOutcome: 'fixed', snoozedUntil: NOW - DAY }),
      mistake({ lastOutcome: 'habit' }),
    ];
    expect(fixedInRecentGames(ms, NOW)).toBe(2);
  });

  it('counts what the player set aside', () => {
    const ms = [mistake(), mistake({ status: 'mastered' }), mistake({ status: 'ignored' }), mistake({ snoozedUntil: NOW + DAY }), mistake({ snoozedUntil: NOW - DAY })];
    expect(setAsideCount(ms, NOW)).toBe(3);
  });

  it('says it in numbers, leaving out what is zero', () => {
    expect(factsLine(4, { fixed: 2, repeated: 5 })).toBe('4 fixed in your recent games · Since last visit: 2 fixed, 5 repeated');
    expect(factsLine(0, { fixed: 0, repeated: 5 })).toBe('Since last visit: 5 repeated');
    expect(factsLine(3, { fixed: 0, repeated: 0 })).toBe('3 fixed in your recent games');
    expect(factsLine(1, null)).toBe('1 fixed in your recent games');
    expect(factsLine(0, null)).toBe('');
  });
});

describe('Browse positions', () => {
  it('names each position’s state', () => {
    expect(browseStatus(undefined, NOW)).toBe('new');
    expect(browseStatus({ due: NOW - 1 }, NOW)).toBe('due');
    expect(browseStatus({ due: NOW }, NOW)).toBe('due');
    expect(browseStatus({ due: NOW + DAY }, NOW)).toBe('up-to-date');
  });

  it('links one position with its start override', () => {
    expect(browseHref('abc0000001', undefined)).toBe('#/train?leak=abc0000001&from=home');
    expect(browseHref('abc0000001', 'direct')).toBe('#/train?leak=abc0000001&start=direct&from=home');
    expect(browseHref('abc0000001', 'warmup')).toBe('#/train?leak=abc0000001&start=warmup&from=home');
  });
});

describe('showsStorageNote', () => {
  const base = { persisted: false, mistakes: 12, lastBackupAt: undefined, demo: false, now: NOW };

  it('asks for a backup when the browser may clear unbacked-up mistakes', () => {
    expect(showsStorageNote(base)).toBe(true);
    expect(showsStorageNote({ ...base, lastBackupAt: NOW - BACKUP_REMINDER_MS - 1 })).toBe(true);
  });

  it('stays quiet otherwise', () => {
    expect(showsStorageNote({ ...base, persisted: true })).toBe(false);
    expect(showsStorageNote({ ...base, persisted: undefined })).toBe(false);
    expect(showsStorageNote({ ...base, mistakes: 0 })).toBe(false);
    expect(showsStorageNote({ ...base, demo: true })).toBe(false);
    expect(showsStorageNote({ ...base, lastBackupAt: NOW - DAY })).toBe(false);
  });
});
