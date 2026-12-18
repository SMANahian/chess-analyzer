import { describe, expect, it } from 'vitest';
import { START_FEN } from '../../core/chess';
import type { Mistake } from '../../core/types';
import {
  boardLabel,
  defaultSide,
  explorerLine,
  MIN_SHOWN,
  mistakesByMove,
  movesParam,
  parseMoves,
  rowParts,
  rowText,
  sideOf,
  splitFamilies,
  statsText,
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

describe('row copy', () => {
  it('counts games and scores from your side', () => {
    expect(statsText(212, 0.54)).toBe('212 games · you score 54%');
    expect(statsText(1, null)).toBe('1 game');
    expect(rowText(41, 66, 0.58)).toBe('41 games (62%) · you score 58%');
    expect(rowText(1, 0, null)).toBe('1 game (100%)');
    expect(rowText(1, 240, 0)).toBe('1 game (<1%) · you score 0%');
    expect(rowParts(41, 66, 0.58)).toEqual({ share: '41 games (62%)', score: 'you score 58%' });
    expect(rowParts(3, 4, null)).toEqual({ share: '3 games (75%)', score: null });
  });
  it('shortens variation names under their family', () => {
    expect(variationName('Sicilian Defense', 'Sicilian Defense: Najdorf Variation')).toBe('Najdorf Variation');
    expect(variationName('Sicilian Defense', 'Sicilian Defense')).toBe('Sicilian Defense');
    expect(variationName('Italian Game', 'Ruy Lopez')).toBe('Ruy Lopez');
  });
});

describe('families', () => {
  it('shows the first eight and any with three or more games', () => {
    const families = [20, 15, 9, 7, 5, 4, 3, 2, 2, 1, 3, 1].map((games, i) => ({ name: `F${i}`, games }));
    const { main, rest } = splitFamilies(families);
    expect(main.map(f => f.name)).toEqual(['F0', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F10']);
    expect(rest.map(f => f.name)).toEqual(['F8', 'F9', 'F11']);
    expect(main.length).toBeGreaterThanOrEqual(MIN_SHOWN);
    expect(splitFamilies([])).toEqual({ main: [], rest: [] });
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
