import { describe, expect, it } from 'vitest';
import { START_FEN } from '../../core/chess';
import type { Mistake, Outcome } from '../../core/types';
import {
  boardLabel,
  defaultSide,
  explorerLine,
  foldedRows,
  keepLine,
  MIN_SHOWN,
  MIN_VARIATIONS,
  mistakesByMove,
  movesParam,
  nextStep,
  openingLines,
  parseMoves,
  positionLine,
  resultsAfter,
  resultShares,
  resultsLabel,
  shareText,
  sideOf,
  stepAnnouncement,
  variationName,
} from './openingsView';

describe('the line in the URL', () => {
  it('parses ?moves= and keeps the legal prefix', () => {
    expect(parseMoves(undefined)).toEqual([]);
    expect(parseMoves('')).toEqual([]);
    expect(parseMoves('e2e4, C7C5,,g1f3')).toEqual(['e2e4', 'c7c5', 'g1f3']);
    const line = explorerLine(['e2e4', 'c7c5', 'e2e4', 'g1f3']);
    expect(line.path).toEqual(['e2e4', 'c7c5']);
    expect(line.fens).toHaveLength(3);
    expect(line.fens[0]).toBe(START_FEN);
    expect(line.keys).toHaveLength(3);
    expect(line.keys[2]).toBe('rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -');
    expect(movesParam(line.path)).toBe('e2e4,c7c5');
    expect(movesParam([])).toBe('');
  });

  it('normalises castling to standard UCI', () => {
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1h1'];
    expect(explorerLine(moves).path.at(-1)).toBe('e1g1');
  });

  it('labels the board position', () => {
    expect(boardLabel([], START_FEN)).toBe('Starting position. White to move.');
    const line = explorerLine(['e2e4', 'c7c5']);
    expect(boardLabel(line.path, line.fens[2]!)).toBe('Position after 1…c5. White to move.');
  });

  it('keeps the line walked so far while the board steps back along it', () => {
    const line = ['e2e4', 'c7c5', 'g1f3'];
    expect(keepLine(line, ['e2e4'])).toBe(line);
    expect(keepLine(line, [])).toBe(line);
    expect(keepLine(line, line)).toBe(line);
    expect(keepLine(line, ['e2e4', 'e7e5'])).toEqual(['e2e4', 'e7e5']);
    expect(keepLine(line, [...line, 'd7d6'])).toEqual([...line, 'd7d6']);
  });

  it('steps forward along the kept line, else to the most played move', () => {
    const line = ['e2e4', 'c7c5', 'g1f3'];
    expect(nextStep(line, ['e2e4'], 'e7e5')).toBe('c7c5');
    expect(nextStep(line, line, 'd7d6')).toBe('d7d6');
    expect(nextStep(line, line, undefined)).toBeUndefined();
    expect(nextStep([], [], 'e2e4')).toBe('e2e4');
  });

  it('announces a step with the opening name and the numbers', () => {
    const line = explorerLine(['e2e4', 'c7c5']);
    expect(stepAnnouncement('Sicilian Defense', line.path, line.fens[2]!, 50, 0.57)).toBe(
      'Sicilian Defense. Position after 1…c5. White to move. 50 games, you score 57%.',
    );
    expect(stepAnnouncement(undefined, [], START_FEN, 1, null)).toBe('Starting position. White to move. 1 game.');
  });
});

describe('side', () => {
  const games = (white: number, black: number) => [
    ...Array.from({ length: white }, () => ({ color: 'white' as const })),
    ...Array.from({ length: black }, () => ({ color: 'black' as const })),
  ];
  it('defaults to the colour with more games, White on a tie', () => {
    expect(defaultSide(games(3, 5))).toBe('black');
    expect(defaultSide(games(5, 3))).toBe('white');
    expect(defaultSide(games(4, 4))).toBe('white');
    expect(defaultSide([])).toBe('white');
  });
  it('reads ?side= when valid', () => {
    expect(sideOf('black', games(5, 0))).toBe('black');
    expect(sideOf('purple', games(0, 5))).toBe('black');
    expect(sideOf(undefined, games(5, 1))).toBe('white');
  });
});

describe('the line to each opening', () => {
  const key = (moves: string): string => explorerLine(moves.split(' ')).keys.at(-1)!;
  const names = new Map([
    [key('e2e4 c7c5'), 'Sicilian Defense'],
    [key('e2e4 c7c5 g1f3 d7d6'), 'Sicilian Defense: Modern Variations'],
  ]);
  const book = { lookup: (k: string) => (names.has(k) ? { eco: 'B50', name: names.get(k)! } : undefined) };
  const game = (moves: string, color: 'white' | 'black' = 'white') => ({ color, moves });

  it('takes the line most of your games played to reach a family and a variation first', () => {
    const games = [
      game('e2e4 c7c5 g1f3 d7d6 d2d4'),
      game('e2e4 c7c5 g1f3 d7d6'),
      game('g1f3 c7c5 e2e4 d7d6'),
      game('g1f3 c7c5 e2e4 d7d6', 'black'),
      game('g1f3 c7c5 e2e4 d7d6', 'black'),
      game('g1f3 c7c5 e2e4 d7d6', 'black'),
    ];
    const lines = openingLines(games, 'white', book, 12);
    expect(lines.get('Sicilian Defense')).toEqual(['e2e4', 'c7c5']);
    expect(lines.get('Sicilian Defense: Modern Variations')).toEqual(['e2e4', 'c7c5', 'g1f3', 'd7d6']);
    expect(openingLines(games, 'black', book, 12).get('Sicilian Defense')).toEqual(['g1f3', 'c7c5', 'e2e4', 'd7d6']);
  });

  it('prefers the shorter line on a tie, then the first one seen', () => {
    const lines = openingLines([game('g1f3 c7c5 e2e4 d7d6'), game('e2e4 c7c5 g1f3 d7d6')], 'white', book, 12);
    expect(lines.get('Sicilian Defense')).toEqual(['e2e4', 'c7c5']);
    expect(lines.get('Sicilian Defense: Modern Variations')).toEqual(['g1f3', 'c7c5', 'e2e4', 'd7d6']);
  });

  it('looks no further than the opening plies and stops at an illegal move', () => {
    expect([...openingLines([game('e2e4 c7c5 g1f3 d7d6')], 'white', book, 2).keys()]).toEqual(['Sicilian Defense']);
    expect(openingLines([game('e2e4 e2e4 c7c5')], 'white', book, 12).size).toBe(0);
    expect(openingLines([game('')], 'white', book, 12).size).toBe(0);
  });
});

describe('results after a position', () => {
  const game = (moves: string, outcome: Outcome, color: 'white' | 'black' = 'white') => ({ color, moves, outcome });
  const games = [
    game('e2e4 c7c5 g1f3', 'win'),
    game('e2e4 c7c5', 'loss'),
    game('e2e4 e7e5', 'draw'),
    game('e2e4', 'win'),
    game('d2d4 d7d5', 'unknown'),
    game('e2e4 c7c5', 'win', 'black'),
  ];

  it('counts White wins, draws and Black wins by the next move, from your side', () => {
    expect(resultsAfter(games, 'white', [])).toEqual(new Map([['e2e4', { white: 2, draws: 1, black: 1 }]]));
    expect(resultsAfter(games, 'white', ['e2e4'])).toEqual(
      new Map([
        ['c7c5', { white: 1, draws: 0, black: 1 }],
        ['e7e5', { white: 0, draws: 1, black: 0 }],
      ]),
    );
    expect(resultsAfter(games, 'black', ['e2e4']).get('c7c5')).toEqual({ white: 0, draws: 0, black: 1 });
    expect(resultsAfter(games, 'white', ['d2d4']).size).toBe(0);
  });

  it('turns them into the bar and its label', () => {
    expect(resultShares(undefined)).toBeNull();
    expect(resultShares({ white: 0, draws: 0, black: 0 })).toBeNull();
    const s = resultShares({ white: 2, draws: 1, black: 1 })!;
    expect(s).toEqual({ white: 0.5, draws: 0.25, black: 0.25 });
    expect(resultsLabel(s)).toBe('White wins 50%, draws 25%, Black wins 25%');
  });
});

describe('row copy', () => {
  it('gives the share of the games from here', () => {
    expect(shareText(41, 66)).toBe('62%');
    expect(shareText(1, 1)).toBe('100%');
    expect(shareText(1, 240)).toBe('<1%');
    expect(shareText(0, 0)).toBe('0%');
  });
  it('puts the code and the games under the name', () => {
    expect(positionLine('B90', 212)).toBe('B90 · 212 games');
    expect(positionLine(undefined, 1)).toBe('1 game');
    expect(positionLine('', 2)).toBe('2 games');
  });
  it('shortens variation names under their family', () => {
    expect(variationName('Sicilian Defense', 'Sicilian Defense: Najdorf Variation')).toBe('Najdorf Variation');
    expect(variationName('Sicilian Defense', 'Sicilian Defense')).toBe('Sicilian Defense');
    expect(variationName('Italian Game', 'Ruy Lopez')).toBe('Ruy Lopez');
  });
});

describe('rows shown', () => {
  const rows = [20, 15, 9, 7, 5, 4, 3, 2, 2, 1, 3, 1].map((games, i) => ({ name: `F${i}`, games }));
  it('folds families after the first eight with fewer than three games', () => {
    expect(foldedRows(rows).map(f => f.name)).toEqual(['F8', 'F9', 'F11']);
    expect(rows.length - foldedRows(rows).length).toBeGreaterThanOrEqual(MIN_SHOWN);
    expect(foldedRows([])).toEqual([]);
  });
  it('folds variations after the first three with fewer than three games', () => {
    expect(foldedRows(rows.slice(6), MIN_VARIATIONS).map(f => f.name)).toEqual(['F9', 'F11']);
  });
});

describe('mistakesByMove', () => {
  const m = (over: Partial<Mistake>): Mistake =>
    ({ id: 'x', shortId: 'x', posKey: 'k', move: 'e2e4', color: 'white', status: 'active', ...over }) as Mistake;
  it('indexes your listed mistakes of one colour by position and move (no dormant or snoozed ones)', () => {
    const now = 1_000;
    const map = mistakesByMove(
      [
        m({ id: 'a', posKey: 'k1', move: 'g1f3' }),
        m({ id: 'b', posKey: 'k2', color: 'black' }),
        m({ id: 'c', posKey: 'k3', status: 'mastered' }),
        m({ id: 'd', posKey: 'k4', snoozedUntil: now + 1 }),
        m({ id: 'e', posKey: 'k5', snoozedUntil: now - 1 }),
        m({ id: 'f', posKey: 'k6', dormant: true }),
      ],
      'white',
      now,
    );
    expect([...map.keys()]).toEqual(['k1|g1f3', 'k5|e2e4']);
    expect(map.get('k1|g1f3')?.id).toBe('a');
  });
});
