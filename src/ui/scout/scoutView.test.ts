import { describe, expect, it } from 'vitest';
import { START_FEN, playUci } from '../../core/chess';
import type { Mistake, Occurrence, Refutation } from '../../core/types';
import type { Family } from '../components/leakView';
import {
  accountsLine,
  cardAccountLine,
  cardJobText,
  idleStatus,
  isFiltered,
  isWorking,
  mainColor,
  openingGamesText,
  openingRows,
  reportSubtitle,
  sameScoutData,
  scoutState,
  scoutSummary,
  summaryText,
  theirMistakes,
  viewFilters,
} from './scoutView';

const NOW = Date.UTC(2026, 11, 18, 12);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** 1.e4 e5 2.Nf3 Nc6 3.Bc4 — they play 3…Nd4?! (Black), punished by 4.Nxe5. */
const PATH = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'];
const FEN = PATH.reduce((fen, uci) => playUci(fen, uci)!, START_FEN);
const AFTER = playUci(FEN, 'c6d4')!;
const REFUTATION: Refutation = { fen: AFTER, posKey: 'after', bestMove: 'f3e5', bestLine: ['f3e5'], score: { cp: 150 }, acceptable: ['f3e5', 'f3d4'], depth: 16 };

const occ = (g: string, m: string): Occurrence => ({ g, t: NOW - DAY, s: 'blitz', r: true, o: 'loss', m });

function mistake(p: Partial<Mistake> = {}): Mistake {
  return {
    id: 'opp|key|c6d4',
    shortId: 'opp0000001',
    profileId: 'opp',
    color: 'black',
    posKey: 'key',
    fen: FEN,
    ply: 6,
    path: PATH,
    move: 'c6d4',
    kind: 'mistake',
    count: 3,
    positionCount: 4,
    occurrences: [occ('g1', 'c6d4'), occ('g2', 'c6d4'), occ('g3', 'c6d4'), occ('g4', 'g8f6')],
    bestMove: 'g8f6',
    acceptable: ['g8f6', 'f8c5'],
    bestLine: ['g8f6'],
    playedLine: ['c6d4', 'f3e5'],
    scoreBest: { cp: -20 },
    scorePlayed: { cp: -150 },
    winLoss: 12,
    severity: 'mistake',
    confidence: 'normal',
    impact: 6,
    lastPlayedAt: NOW - DAY,
    lastOutcome: 'habit',
    fixedStreak: 0,
    evalDepth: 14,
    engine: 'sf19-lite@1',
    status: 'active',
    createdAt: NOW - 30 * DAY,
    updatedAt: NOW - 30 * DAY,
    openingEco: 'C50',
    openingName: 'Italian Game: Blackburne Shilling Gambit',
    refutation: REFUTATION,
    ...p,
  };
}

describe('player card', () => {
  it('names their accounts and the last sync', () => {
    const accounts = [
      { platform: 'lichess' as const, username: 'ForkStorm433' },
      { platform: 'chesscom' as const, username: 'rival_2' },
    ];
    expect(accountsLine(accounts)).toBe('ForkStorm433 on Lichess · rival_2 on Chess.com');
    expect(cardAccountLine(accounts.slice(0, 1), NOW - 2 * HOUR, NOW, false)).toBe('ForkStorm433 on Lichess · synced 2 h ago');
    // While their job runs, the sync time would be stale.
    expect(cardAccountLine(accounts.slice(0, 1), NOW - 2 * HOUR, NOW, true)).toBe('ForkStorm433 on Lichess');
    expect(reportSubtitle(accounts.slice(0, 1), 412, NOW - 2 * HOUR, NOW)).toBe('ForkStorm433 on Lichess · 412 games · synced 2 h ago');
    expect(reportSubtitle(accounts.slice(0, 1), 0, undefined, NOW)).toBe('ForkStorm433 on Lichess · 0 games · not synced yet');
  });

  it('sums up an analyzed player', () => {
    const s = scoutSummary(412, [{ refutation: REFUTATION }, {}, { refutation: REFUTATION }]);
    expect(s).toEqual({ games: 412, mistakes: 3, drills: 2 });
    expect(summaryText(s)).toBe('412 games · 3 mistakes · 2 to drill');
    expect(summaryText({ games: 1, mistakes: 0, drills: 0 })).toBe('1 game · 0 mistakes');
  });

  it('describes their running job, then whether it waits or never ran', () => {
    const running = { profileId: 'opp', phase: 'running' as const, added: 120 };
    expect(cardJobText(running, null, 'opp')).toBe('Downloading their games · 120');
    expect(cardJobText({ ...running, added: 0 }, null, 'opp')).toBe('Downloading their games');
    expect(cardJobText({ ...running, phase: 'cooldown', account: { platform: 'lichess', username: 'x' } }, null, 'opp')).toBe(
      'Lichess asked us to pause',
    );
    const analysis = { profileId: 'opp', phase: 'evaluating' as const, weightDone: 21, weightTotal: 50 };
    expect(cardJobText(null, analysis, 'opp')).toBe('Analyzing · 42%');
    expect(cardJobText(null, { ...analysis, phase: 'preparing' }, 'opp')).toBe('Analyzing');
    expect(cardJobText(running, analysis, 'other')).toBeNull();
    expect(isWorking({ profileId: 'opp', phase: 'cooldown' }, null, 'opp')).toBe(true);
    expect(isWorking(null, { profileId: 'opp', phase: 'done' }, 'opp')).toBe(false);
    expect(idleStatus(false, true)).toBe('Queued');
    expect(idleStatus(false, false)).toBe('Not analyzed yet');
    expect(idleStatus(true, true)).toBeNull();
  });
});

describe('their mistakes', () => {
  it('lists book and borderline findings too, with the report’s own filters', () => {
    const book = mistake({ id: 'opp|k2|x', shortId: 'opp0000002', kind: 'book', confidence: 'low', winLoss: 6 });
    const white = mistake({ id: 'opp|k3|y', shortId: 'opp0000003', color: 'white', winLoss: 20 });
    const all = [mistake(), book, white];
    expect(theirMistakes(all, NOW).map(m => m.shortId)).toEqual(['opp0000003', 'opp0000001', 'opp0000002']);
    expect(theirMistakes(all, NOW, { color: 'black', query: '' }).map(m => m.shortId)).toEqual(['opp0000001', 'opp0000002']);
    expect(theirMistakes(all, NOW, { color: 'both', query: 'Nd4' }).length).toBeGreaterThan(0);
    expect(viewFilters().sort).toBe('impact');
    expect(isFiltered({ color: 'both', query: '  ' })).toBe(false);
    expect(isFiltered({ color: 'white', query: '' })).toBe(true);
  });

  it('says why the report has no rows', () => {
    const base = { rows: 0, working: false, busy: false, analyzed: true, filtered: false };
    expect(scoutState({ ...base, rows: 2 })).toBe('rows');
    expect(scoutState({ ...base, working: true })).toBe('working');
    expect(scoutState({ ...base, analyzed: false, busy: true })).toBe('queued');
    expect(scoutState({ ...base, analyzed: false })).toBe('not-analyzed');
    expect(scoutState({ ...base, filtered: true })).toBe('filtered-out');
    expect(scoutState(base)).toBe('none-found');
  });

  it('keeps the old data when a reload changed nothing', () => {
    const profile = { name: 'Club rival', accounts: [{ platform: 'lichess' as const, username: 'ForkStorm433' }], lastSyncAt: NOW };
    const a = { profile, mistakes: [mistake()], games: [1, 2] };
    expect(sameScoutData(a, { profile: { ...profile }, mistakes: [mistake()], games: [1, 2] })).toBe(true);
    expect(sameScoutData(a, { ...a, games: [1, 2, 3] })).toBe(false);
    expect(sameScoutData(a, { ...a, mistakes: [mistake({ updatedAt: NOW })] })).toBe(false);
    expect(sameScoutData(a, { ...a, profile: { ...profile, lastAnalysisAt: NOW } })).toBe(false);
  });
});

describe('their openings', () => {
  const family = (name: string, games: number, score: number): Family => ({ name, eco: 'C50', games, score, variations: [] });

  it('ranks their families with share, score and listed mistakes', () => {
    const rows = openingRows([family('Italian Game', 30, 0.6), family('Sicilian Defense', 10, 0.4)], [mistake(), mistake({ color: 'white' })], 'black');
    expect(rows).toEqual([
      { name: 'Italian Game', eco: 'C50', games: 30, share: 0.75, score: 0.6, mistakes: 1 },
      { name: 'Sicilian Defense', eco: 'C50', games: 10, share: 0.25, score: 0.4, mistakes: 0 },
    ]);
    expect(openingGamesText(rows[0]!)).toBe('30 games (75%)');
    expect(openingRows([family('A', 1, 0.5), family('B', 1, 0.5)], [], 'white', 1)).toHaveLength(1);
  });

  it('starts with the color they play more', () => {
    expect(mainColor([{ color: 'black' }, { color: 'black' }, { color: 'white' }])).toBe('black');
    expect(mainColor([{ color: 'black' }, { color: 'white' }])).toBe('white');
    expect(mainColor([])).toBe('white');
  });
});
