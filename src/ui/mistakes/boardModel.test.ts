import { describe, expect, it } from 'vitest';
import { START_FEN, playUci } from '../../core/chess';
import type { Mistake } from '../../core/types';
import { boardModelOf, opposite, scoutBoard, selfBoard } from './boardModel';

const NOW = Date.UTC(2026, 11, 18, 12);
const fenAfter = (ucis: readonly string[]): string => ucis.reduce((fen, uci) => playUci(fen, uci)!, START_FEN);

/** 1.e4 e5 2.Nf3 — Black to move; habit 2…f6?, best 2…Nc6. */
const PATH = ['e2e4', 'e7e5', 'g1f3'];
const FEN = fenAfter(PATH);
const AFTER = fenAfter([...PATH, 'f7f6']);

function mistake(p: Partial<Mistake> = {}): Mistake {
  return {
    id: 'p|key|f7f6',
    shortId: 'abc0000002',
    profileId: 'p',
    color: 'black',
    posKey: 'key',
    fen: FEN,
    ply: 3,
    path: PATH,
    move: 'f7f6',
    kind: 'mistake',
    count: 4,
    positionCount: 5,
    occurrences: [],
    bestMove: 'b8c6',
    acceptable: ['b8c6', 'g8f6', 'f7f6'],
    bestLine: ['b8c6', 'f1b5'],
    playedLine: ['f7f6', 'f3e5', 'f6e5'],
    scoreBest: { cp: -30 },
    scorePlayed: { cp: -140 },
    winLoss: 12,
    severity: 'mistake',
    confidence: 'normal',
    impact: 4,
    lastPlayedAt: NOW,
    lastOutcome: 'habit',
    fixedStreak: 0,
    evalDepth: 14,
    engine: 'sf19-lite@1',
    status: 'active',
    createdAt: NOW,
    updatedAt: NOW,
    ...p,
  };
}

describe('the workspace board', () => {
  it('shows your mistake from your side: your move dashed, the better move, their lines', () => {
    const b = selfBoard(mistake());
    expect(b.rootFen).toBe(FEN);
    expect(b.path).toEqual(PATH);
    expect(b.orientation).toBe('black');
    expect(b.arrows).toEqual([
      { from: 'f7', to: 'f6', color: 'habit' },
      { from: 'b8', to: 'c6', color: 'best' },
    ]);
    expect(b.lines.best?.ucis).toEqual(['b8c6', 'f1b5']);
    expect(b.lines.played?.ucis).toEqual(['f7f6', 'f3e5', 'f6e5']);
    // Also fine: the other acceptable moves, never the best one or the habit.
    expect(Object.keys(b.lines).filter(k => !['best', 'played'].includes(k))).toHaveLength(1);
    expect(b.learn).toEqual({ move: 'f7f6', bestMove: 'b8c6', acceptable: ['b8c6', 'g8f6', 'f7f6'] });
  });

  it('starts a line with its move when the stored line starts elsewhere', () => {
    const b = selfBoard(mistake({ bestLine: [], playedLine: ['g8f6'] }));
    expect(b.lines.best?.ucis).toEqual(['b8c6']);
    expect(b.lines.played?.ucis).toEqual(['f7f6']);
  });

  it('shows a scouted player’s mistake from your side, after their move, with the punishment', () => {
    const m = mistake({
      refutation: { fen: AFTER, posKey: 'after', bestMove: 'f3e5', bestLine: ['f3e5', 'f6e5'], score: { cp: 150 }, acceptable: ['f3e5', 'f1c4', 'f3e5'], depth: 14 },
    });
    const b = boardModelOf(m, 'scout');
    expect(b.subject).toBe('scout');
    expect(b.rootFen).toBe(AFTER);
    expect(b.path).toEqual([...PATH, 'f7f6']);
    expect(b.orientation).toBe('white');
    expect(b.arrows).toEqual([{ from: 'f3', to: 'e5', color: 'best' }]);
    expect(b.lines.best?.ucis).toEqual(['f3e5', 'f6e5']);
    expect(Object.keys(b.lines)).toHaveLength(2);
    expect(b.learn?.bestMove).toBe('f3e5');
  });

  it('without a punishment, shows their move at the position before it and can’t be played', () => {
    const b = scoutBoard(mistake());
    expect(b.rootFen).toBe(FEN);
    expect(b.arrows).toEqual([{ from: 'f7', to: 'f6', color: 'theirs' }]);
    expect(b.lines).toEqual({});
    expect(b.learn).toBeNull();
    expect(opposite('white')).toBe('black');
  });
});
