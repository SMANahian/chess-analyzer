import { describe, expect, it } from 'vitest';
import type { AnalysisProgress, SyncProgress } from '../../core/types';
import {
  ANNOUNCE_MIN_MS,
  finishedState,
  jobPillText,
  jobStep,
  jobView,
  nextAnnouncement,
  otherTabJobShown,
  syncErrorLine,
  syncMessageDetail,
  type Announcement,
  type JobView,
} from './ProgressCard';

const NOW = 1_800_000_000_000;
const sync = (p: Partial<SyncProgress>): SyncProgress => ({ profileId: 'self', phase: 'running', fetched: 0, added: 0, ...p });
const analysis = (p: Partial<AnalysisProgress>): AnalysisProgress => ({
  profileId: 'self',
  phase: 'evaluating',
  gamesUsed: 300,
  totalPositions: 310,
  donePositions: 41,
  weightDone: 600,
  weightTotal: 1000,
  cacheHits: 0,
  engineEvals: 41,
  mistakesFound: 41,
  startedAt: NOW - 10_000,
  ...p,
});

describe('finishedState: what Retry / Resume restarts', () => {
  it('a scouted player’s failed download retries that player, not the own profile', () => {
    const f = finishedState(sync({ profileId: 'scout-1', phase: 'error', error: 'Couldn’t reach Lichess.', errorKind: 'network' }), null);
    expect(f?.retry).toEqual({ kind: 'refresh', profileId: 'scout-1' });
    expect(f?.tone).toBe('danger');
    expect(f?.suggestPgn).toBe(true);
  });

  it('a failed analysis only re-runs the analysis of its profile', () => {
    const f = finishedState(sync({ profileId: 'scout-2', phase: 'done' }), analysis({ profileId: 'scout-2', phase: 'error', error: 'Engine crashed' }));
    expect(f?.retry).toEqual({ kind: 'analyze', profileId: 'scout-2' });
    expect(f?.text).toBe('Engine crashed');
  });

  it('resumes a cancelled download with a refresh and a cancelled analysis with an analysis', () => {
    expect(finishedState(sync({ profileId: 'scout-3', phase: 'cancelled' }), null)?.retry).toEqual({ kind: 'refresh', profileId: 'scout-3' });
    const f = finishedState(sync({ phase: 'done' }), analysis({ profileId: 'self', phase: 'cancelled' }));
    expect(f?.retry).toEqual({ kind: 'analyze', profileId: 'self' });
    expect(f?.retryLabel).toBe('Resume');
  });

  it('an analysis that finished with positions it could not check says so, with its own dismiss key', () => {
    const a = analysis({ profileId: 'scout-4', phase: 'done', error: '3 positions couldn’t be checked.' });
    const f = finishedState(null, a);
    expect(f).toMatchObject({ tone: 'info', key: `d${a.startedAt}`, retry: { kind: 'analyze', profileId: 'scout-4' } });
    expect(f?.text).toBe('3 positions couldn’t be checked.');
  });

  it('is null after a clean finish', () => {
    expect(finishedState(sync({ phase: 'done' }), analysis({ phase: 'done' }))).toBeNull();
  });
});

describe('syncErrorLine: a failed download in the app’s error copy', () => {
  const lichess = { platform: 'lichess', username: 'hero' } as const;
  const chesscom = { platform: 'chesscom', username: 'rook' } as const;

  it('words an unreachable site like Connect, not as the raw “Could not reach lichess.org”', () => {
    const failed = sync({ phase: 'error', account: lichess, error: 'Could not reach lichess.org', errorKind: 'network' });
    expect(syncErrorLine(failed)).toBe('Couldn’t reach Lichess. Check your connection or ad-blocker.');
    // The text changes; the key stays the raw message, as the store’s job notice names this state.
    expect(finishedState(failed, null)).toMatchObject({ text: 'Couldn’t reach Lichess. Check your connection or ad-blocker.', key: 'sCould not reach lichess.org' });
    expect(syncErrorLine({ error: 'api.chess.com did not answer', errorKind: 'network', account: chesscom })).toBe(
      'Couldn’t reach Chess.com. Check your connection or ad-blocker.',
    );
  });

  it('names the site of the message when the progress names the other account', () => {
    expect(syncErrorLine({ error: 'Could not reach lichess.org', errorKind: 'network', account: chesscom })).toBe(
      'Couldn’t reach Lichess. Check your connection or ad-blocker.',
    );
    expect(syncErrorLine({ error: 'lichess.org answered HTTP 404 Not Found', errorKind: 'not-found', account: chesscom })).toBe(
      'No Lichess account with that username. Check the spelling: it’s the name in your profile URL.',
    );
  });

  it('takes the site from the account when the message names none', () => {
    expect(syncErrorLine({ error: 'stream stalled', errorKind: 'network', account: lichess })).toBe('Couldn’t reach Lichess. Check your connection or ad-blocker.');
    expect(syncErrorLine({ error: 'stream stalled', errorKind: 'network' })).toBe('Couldn’t reach Lichess or Chess.com. Check your connection or ad-blocker.');
  });

  it('words a missing, closed or failing account', () => {
    expect(syncErrorLine({ error: 'lichess.org answered HTTP 404 Not Found', errorKind: 'not-found', account: lichess })).toBe(
      'No Lichess account “hero”. Check the spelling: it’s the name in your profile URL.',
    );
    expect(syncErrorLine({ error: 'api.chess.com answered HTTP 410 Gone', errorKind: 'closed', account: chesscom })).toBe('This account is closed.');
    expect(syncErrorLine({ error: 'lichess.org answered HTTP 503 Service Unavailable', errorKind: 'http', account: lichess })).toBe(
      'Lichess returned an error. Try again in a moment. (lichess.org answered HTTP 503 Service Unavailable)',
    );
  });

  it('keeps the message of any other error (the box’s title says “Something went wrong”)', () => {
    expect(syncErrorLine({ error: 'Unexpected response from lichess.org', errorKind: 'unknown', account: lichess })).toBe('Unexpected response from lichess.org');
    // A PGN import fails without a kind or an account.
    expect(syncErrorLine({ error: 'The file is empty' })).toBe('The file is empty');
    expect(syncErrorLine({})).toBe('Download failed.');
  });
});

describe('jobView copy', () => {
  it('titles a PGN import as such, with its progress from the file', () => {
    const v = jobView(sync({ fetched: 120, added: 100, message: 'Reading the PGN file (45%)' }), null, NOW);
    expect(v?.title).toBe('Reading your PGN file');
    expect(v?.detail).toBe('120 games · 100 new');
    expect(v?.fraction).toBeCloseTo(0.45);
  });

  it('does not call the first moment of a regular sync a PGN import', () => {
    expect(jobView(sync({}), null, NOW)?.title).toBe('Downloading your games');
  });

  it('shows one download estimate: the message’s own “(about N s left)” is dropped', () => {
    const v = jobView(
      sync({ account: { platform: 'lichess', username: 'hero' }, fetched: 100, expected: 220, added: 90, message: 'Lichess: downloading games (about 6 s left)' }),
      null,
      NOW,
    );
    expect(v?.detail).toBe('100 of 220 games · 90 new');
    expect(v?.detail).not.toContain('left');
    expect(v?.eta).toBe('about 5 s'); // 120 games at 20/s
  });

  it('keeps an informative message (the Chess.com month), without the site the title already names', () => {
    expect(syncMessageDetail('Chess.com: 2024/05')).toBe('Chess.com: 2024/05');
    expect(syncMessageDetail('Lichess: downloading games (about 12 s left)')).toBe('');
    expect(syncMessageDetail(undefined)).toBe('');
    const v = jobView(sync({ account: { platform: 'chesscom', username: 'x' }, fetched: 30, expected: 50, message: 'Chess.com: 2024/05' }), null, NOW);
    expect(v?.title).toBe('Downloading your Chess.com games');
    expect(v?.detail).toBe('30 of 50 games · May 2024');
  });

  it('counts the games of a first download without a redundant “new” count', () => {
    const v = jobView(sync({ account: { platform: 'lichess', username: 'hero' }, fetched: 120, expected: 300, added: 120 }), null, NOW);
    expect(v?.detail).toBe('120 of 300 games');
  });

  it('counts the mistakes the list shows for the own profile, and findings for anyone else', () => {
    expect(jobView(null, analysis({}), NOW, { selfId: 'self', leaksShown: 36 })?.detail).toBe('60% · 36 mistakes found');
    expect(jobView(null, analysis({ profileId: 'scout' }), NOW, { selfId: 'self', leaksShown: 36 })?.detail).toBe('60% · 41 findings');
    expect(jobView(null, analysis({ weightDone: 920 }), NOW, { selfId: 'self', leaksShown: 1 })?.detail).toBe('92% · 1 mistake found');
  });

  it('adds no explanatory note under the counts (text policy)', () => {
    expect(jobView(null, analysis({}), NOW, { selfId: 'self' })?.note).toBeUndefined();
    expect(jobView(null, analysis({ profileId: 'scout' }), NOW, { selfId: 'self' })?.note).toBeUndefined();
    expect(jobView(sync({ fetched: 3 }), null, NOW)?.note).toBeUndefined();
  });

  it('keeps the titles short', () => {
    expect(jobView(null, analysis({ phase: 'preparing' }), NOW)?.title).toBe('Finding recurring positions');
    expect(jobView(null, analysis({ phase: 'preparing' }), NOW)?.detail).toBe('300 games');
    expect(jobView(null, analysis({}), NOW)?.title).toBe('Checking with Stockfish');
  });
});

describe('first-run steps and the header pill', () => {
  it('marks the current step: download, then finding positions, then Stockfish', () => {
    expect(jobStep(sync({}), null)).toBe(0);
    expect(jobStep(sync({ phase: 'cooldown' }), null)).toBe(0);
    expect(jobStep(sync({ phase: 'done' }), analysis({ phase: 'preparing' }))).toBe(1);
    expect(jobStep(null, analysis({}))).toBe(2);
    expect(jobStep(sync({ phase: 'done' }), analysis({ phase: 'done' }))).toBeNull();
  });

  it('reads “Downloading · 40%”, “Importing”, “Analyzing · 60%” and “Busy in another tab”', () => {
    const download = sync({ account: { platform: 'lichess', username: 'hero' }, fetched: 120, expected: 300 });
    expect(jobPillText(true, download, jobView(download, null, NOW))).toEqual({ label: 'Downloading', pct: '40%' });
    const pgn = sync({ fetched: 10, message: 'Reading the PGN file' });
    expect(jobPillText(true, pgn, jobView(pgn, null, NOW))).toEqual({ label: 'Importing', pct: '' });
    expect(jobPillText(true, null, jobView(null, analysis({}), NOW))).toEqual({ label: 'Analyzing', pct: '60%' });
    expect(jobPillText(true, null, jobView(null, analysis({ phase: 'preparing' }), NOW))).toEqual({ label: 'Analyzing', pct: '' });
    expect(jobPillText(false, null, null)).toEqual({ label: 'Busy in another tab', pct: '' });
  });

  it('shows “Analyzing in another tab” on a profile’s card unless that tab named another profile’s job', () => {
    expect(otherTabJobShown(false, null, 'self')).toBe(false);
    // Any card (no profile), the profile the other tab named, or a job whose profile isn’t known.
    expect(otherTabJobShown(true, 'scout', undefined)).toBe(true);
    expect(otherTabJobShown(true, 'self', 'self')).toBe(true);
    expect(otherTabJobShown(true, null, 'self')).toBe(true);
    // A scouted player's job in another tab is not the own overview's job.
    expect(otherTabJobShown(true, 'scout', 'self')).toBe(false);
  });
});

describe('nextAnnouncement (the only live region for jobs)', () => {
  const view = (title: string, fraction: number | null): Pick<JobView, 'title' | 'fraction'> => ({ title, fraction });

  it('announces a new phase at once', () => {
    const a = nextAnnouncement(null, view('Checking with Stockfish', 0.01), NOW);
    expect(a?.text).toBe('Checking with Stockfish.');
    const b = nextAnnouncement(a, view('Finding recurring positions', null), NOW + 1000);
    expect(b?.text).toBe('Finding recurring positions.');
  });

  it('stays quiet for counter and ETA changes inside a phase', () => {
    const a = nextAnnouncement(null, view('T', 0.01), NOW)!;
    expect(nextAnnouncement(a, view('T', 0.2), NOW + 30_000)).toBeNull();
  });

  it('announces each further quarter, never sooner than ANNOUNCE_MIN_MS after the previous one', () => {
    const a = nextAnnouncement(null, view('T', 0.1), NOW)!;
    expect(nextAnnouncement(a, view('T', 0.3), NOW + ANNOUNCE_MIN_MS - 1)).toBeNull();
    expect(nextAnnouncement(a, view('T', 0.3), NOW + ANNOUNCE_MIN_MS)?.text).toBe('T: 25% done.');
  });

  it('a whole mocked onboarding (a tick per second, a result per position) gives a handful of announcements', () => {
    let last: Announcement | null = null;
    let count = 0;
    const phases: [string, number][] = [
      ['Downloading your Lichess games', 10],
      ['Finding recurring positions', 3],
      ['Checking with Stockfish', 90],
    ];
    let t = NOW;
    for (const [title, seconds] of phases) {
      for (let i = 0; i <= seconds * 3; i++) {
        t += 333;
        const next = nextAnnouncement(last, view(title, title.startsWith('Finding') ? null : i / (seconds * 3)), t);
        if (next) {
          last = next;
          count++;
        }
      }
    }
    expect(count).toBeGreaterThanOrEqual(3);
    expect(count).toBeLessThan(10);
  });
});
