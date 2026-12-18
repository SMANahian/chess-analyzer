import { describe, expect, it } from 'vitest';
import { START_FEN } from '../../core/chess';
import type { AnalysisProgress, SyncProgress } from '../../core/types';
import { arrowFromUci, replayFrames } from './Board';
import { evalParts, evalSpoken } from './EvalText';
import { isPgnFile } from './PgnImport';
import { jobView } from './ProgressCard';

const NOW = 1_800_000_000_000;

const sync = (p: Partial<SyncProgress>): SyncProgress => ({ profileId: 'p', phase: 'running', fetched: 0, added: 0, ...p });
const analysis = (p: Partial<AnalysisProgress>): AnalysisProgress => ({
  profileId: 'p',
  phase: 'evaluating',
  gamesUsed: 300,
  totalPositions: 310,
  donePositions: 41,
  weightDone: 600,
  weightTotal: 1000,
  cacheHits: 0,
  engineEvals: 41,
  mistakesFound: 3,
  startedAt: NOW - 10_000,
  ...p,
});

describe('jobView', () => {
  it('is null when idle or finished', () => {
    expect(jobView(null, null, NOW)).toBeNull();
    expect(jobView(sync({ phase: 'done' }), analysis({ phase: 'done' }), NOW)).toBeNull();
  });

  it('shows download progress with a Lichess ETA', () => {
    const v = jobView(sync({ account: { platform: 'lichess', username: 'hero' }, fetched: 100, expected: 300, added: 90 }), null, NOW);
    expect(v?.title).toBe('Downloading your Lichess games');
    expect(v?.detail).toBe('100 of 300 games · 90 new');
    expect(v?.fraction).toBeCloseTo(1 / 3);
    expect(v?.eta).toBe('about 10 s'); // 200 games at 20/s
    expect(v?.profileId).toBe('p');
  });

  it('says “their games” for a scouted player', () => {
    const s = sync({ profileId: 'rival', account: { platform: 'chesscom', username: 'Rival' }, fetched: 40 });
    expect(jobView(s, null, NOW, { selfId: 'p' })?.title).toBe('Downloading their Chess.com games');
    expect(jobView(s, null, NOW, { selfId: 'rival' })?.title).toBe('Downloading your Chess.com games');
  });

  it('counts down a rate-limit pause (nothing resumes by itself, so it says when to try again, then offers it)', () => {
    const paused = sync({ phase: 'cooldown', cooldownUntil: NOW + 45_000, account: { platform: 'lichess', username: 'x' } });
    const v = jobView(paused, null, NOW);
    expect(v?.title).toBe('Lichess asked us to pause');
    expect(v?.detail).toBe('Try again in 45 s');
    expect(v?.fraction).toBeNull();
    // The download has ended: there is nothing to cancel, and no spinner or bar.
    expect(v).toMatchObject({ cancellable: false, paused: true });
    expect(v?.retry).toBeUndefined();
    const over = jobView(paused, null, NOW + 50_000);
    expect(over?.detail).toBe('');
    expect(over?.retry).toEqual({ kind: 'refresh', profileId: 'p' });
  });

  it('shows analysis progress by weight, with the mistakes found and ETA, and no explanatory note', () => {
    const v = jobView(null, analysis({ etaMs: 4 * 60_000 }), NOW, { selfId: 'p', leaksShown: 3 });
    expect(v?.detail).toBe('60% · 3 mistakes found');
    expect(v?.note).toBeUndefined();
    expect(v?.fraction).toBeCloseTo(0.6);
    expect(v?.eta).toBe('about 4 min');
  });

  it('counts findings, not listed mistakes, for a scouted player', () => {
    const v = jobView(null, analysis({ profileId: 'rival' }), NOW, { selfId: 'p', leaksShown: 3 });
    expect(v?.detail).toBe('60% · 3 findings');
    expect(v?.note).toBeUndefined();
  });

  it('has an indeterminate preparing phase', () => {
    expect(jobView(null, analysis({ phase: 'preparing' }), NOW)?.fraction).toBeNull();
  });
});

describe('board helpers', () => {
  it('builds arrows from standard UCI', () => {
    expect(arrowFromUci('e1g1', 'best')).toEqual({ from: 'e1', to: 'g1', color: 'best' });
    expect(arrowFromUci('e7e8q', 'habit')).toEqual({ from: 'e7', to: 'e8', color: 'habit' });
    expect(arrowFromUci('junk', 'red')).toBeUndefined();
    expect(arrowFromUci(undefined, 'red')).toBeUndefined();
  });
  it('computes replay frames and stops at an illegal move', () => {
    const frames = replayFrames(START_FEN, ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7', 'e8e7']);
    expect(frames).toHaveLength(8); // start + 7 legal moves; e8e7 after mate is illegal
    expect(frames[0]).toMatchObject({ fen: START_FEN, turn: 'white', check: false });
    expect(frames[7]).toMatchObject({ lastMove: 'h5f7', turn: 'black', check: true });
    expect(replayFrames('bad fen', ['e2e4'])).toEqual([]);
  });
});

describe('EvalText', () => {
  it('spells out what each number means for screen readers, without the arrow', () => {
    const parts = evalParts({ from: { cp: 37 }, to: { cp: 310 }, sideToMove: 'white', user: 'black' });
    expect(evalSpoken(parts)).toBe('You: −0.37 with the best move, −3.10 after this move (clearly worse)');
    // What is seen: the two numbers and an arrow.
    expect(parts.filter(p => p.only !== 'sr').map(p => p.text).join('')).toBe('You: −0.37 → −3.10 (clearly worse)');
  });
  it('reads a single score as it is shown', () => {
    expect(evalSpoken(evalParts({ from: { cp: 30 }, sideToMove: 'white', user: 'white', who: 'Them' }))).toBe('Them: +0.30 (about equal)');
  });
});

describe('isPgnFile', () => {
  it('takes what the file picker offers: a .pgn file (any type) or plain text', () => {
    expect(isPgnFile({ name: 'games.PGN', type: '' })).toBe(true);
    expect(isPgnFile({ name: 'lichess_hero.pgn', type: 'application/octet-stream' })).toBe(true);
    expect(isPgnFile({ name: 'export.txt', type: 'text/plain' })).toBe(true);
    expect(isPgnFile({ name: 'x', type: 'application/x-chess-pgn' })).toBe(true);
    expect(isPgnFile({ name: 'chess-analyzer-backup-2026-12-18.json', type: 'application/json' })).toBe(false);
    expect(isPgnFile({ name: 'board.png', type: 'image/png' })).toBe(false);
  });
});
