import { describe, expect, it } from 'vitest';
import { lineStats, mainLine, movesAfter } from './openingTree';
import type { Color, Outcome, StoredGame } from './types';

let seq = 0;
function game(color: Color, moves: string, outcome: Outcome = 'win'): StoredGame {
  seq++;
  return {
    key: `p|lichess:g${seq}`,
    profileId: 'p',
    platform: 'lichess',
    sourceId: `g${seq}`,
    contentKey: `k${seq}`,
    playedAt: seq,
    color,
    opponent: 'someone',
    speed: 'blitz',
    rated: true,
    outcome,
    moves,
  };
}

const GAMES: StoredGame[] = [
  game('white', 'e2e4 c7c5 g1f3', 'win'),
  game('white', 'e2e4 c7c5 b1c3', 'loss'),
  game('white', 'e2e4 e7e5 g1f3', 'draw'),
  game('white', 'd2d4 d7d5', 'win'),
  game('white', 'e2e4', 'unknown'),
  game('black', 'e2e4 c7c5 g1f3', 'loss'),
  game('black', 'e2e4 e7e6', 'win'),
];

describe('movesAfter', () => {
  it('counts the first moves of your games as one colour, most played first', () => {
    expect(movesAfter(GAMES, 'white', [])).toEqual([
      { uci: 'e2e4', games: 4, score: 0.5 },
      { uci: 'd2d4', games: 1, score: 1 },
    ]);
  });

  it('counts the moves after a line by prefix and scores them from your side', () => {
    expect(movesAfter(GAMES, 'white', ['e2e4'])).toEqual([
      { uci: 'c7c5', games: 2, score: 0.5 },
      { uci: 'e7e5', games: 1, score: 0.5 },
    ]);
    expect(movesAfter(GAMES, 'white', ['e2e4', 'c7c5'])).toEqual([
      { uci: 'g1f3', games: 1, score: 1 },
      { uci: 'b1c3', games: 1, score: 0 },
    ]);
    expect(movesAfter(GAMES, 'black', ['e2e4'])).toEqual([
      { uci: 'e7e6', games: 1, score: 1 },
      { uci: 'c7c5', games: 1, score: 0 },
    ]);
  });

  it('leaves unknown results out of the score', () => {
    const games = [game('white', 'e2e4 e7e5', 'unknown'), game('white', 'e2e4 e7e5', 'unknown')];
    expect(movesAfter(games, 'white', [])).toEqual([{ uci: 'e2e4', games: 2, score: null }]);
  });

  it('matches whole moves, not a part of one', () => {
    const games = [game('white', 'e2e4 e7e5'), game('white', 'e2e3 e7e5')];
    expect(movesAfter(games, 'white', ['e2e4']).map(m => m.uci)).toEqual(['e7e5']);
  });

  it('returns nothing for no games, a line nobody played or a line where the games end', () => {
    expect(movesAfter([], 'white', [])).toEqual([]);
    expect(movesAfter([], 'black', ['e2e4'])).toEqual([]);
    expect(movesAfter(GAMES, 'white', ['h2h4'])).toEqual([]);
    expect(movesAfter(GAMES, 'white', ['d2d4', 'd7d5'])).toEqual([]);
  });

  it('follows a new games array (the colour split is cached per array)', () => {
    const games = [game('white', 'c2c4')];
    expect(movesAfter(games, 'white', [])).toEqual([{ uci: 'c2c4', games: 1, score: 1 }]);
    const more = [...games, game('white', 'c2c4', 'loss')];
    expect(movesAfter(more, 'white', [])).toEqual([{ uci: 'c2c4', games: 2, score: 0.5 }]);
  });

  it('takes under 5 ms for 10,000 games', () => {
    const firsts = ['e2e4', 'd2d4', 'c2c4', 'g1f3'];
    const replies = ['c7c5', 'e7e5', 'e7e6', 'c7c6', 'd7d5', 'g8f6'];
    const thirds = ['g1f3', 'b1c3', 'd2d4', 'f1c4', 'c2c3'];
    const outcomes: Outcome[] = ['win', 'loss', 'draw', 'unknown'];
    const big: StoredGame[] = [];
    for (let i = 0; i < 10_000; i++) {
      const tail = 'a7a6 b2b3 b7b6 g2g3 g7g6 f1g2 f8g7 e1g1 e8g8 c1b2 c8b7 a2a3 h7h6 h2h3 a6a5 a3a4 h6h5 h3h4';
      const line = `${firsts[i % 4]} ${replies[(i * 7) % 6]} ${thirds[(i * 3) % 5]} ${tail}`;
      big.push(game(i % 3 === 0 ? 'black' : 'white', line, outcomes[i % 4]));
    }
    movesAfter(big, 'white', []); // builds the colour split once
    let best = Infinity;
    for (let run = 0; run < 5; run++) {
      const t0 = performance.now();
      movesAfter(big, 'white', []);
      movesAfter(big, 'white', ['e2e4', 'c7c5']);
      best = Math.min(best, (performance.now() - t0) / 2);
    }
    expect(best).toBeLessThan(5);
    expect(movesAfter(big, 'white', []).reduce((n, m) => n + m.games, 0)).toBe(big.filter(g => g.color === 'white').length);
  });
});

describe('lineStats', () => {
  it('counts the games that reached a line, including those whose moves end there', () => {
    expect(lineStats(GAMES, 'white', [])).toEqual({ games: 5, score: 0.625 });
    expect(lineStats(GAMES, 'white', ['e2e4'])).toEqual({ games: 4, score: 0.5 });
    expect(lineStats(GAMES, 'white', ['d2d4', 'd7d5'])).toEqual({ games: 1, score: 1 });
    expect(lineStats(GAMES, 'black', ['e2e4', 'e7e6'])).toEqual({ games: 1, score: 1 });
    expect(lineStats([], 'white', [])).toEqual({ games: 0, score: null });
  });
});

describe('mainLine', () => {
  it('follows the most played move at each step', () => {
    expect(mainLine(GAMES, 'white', [])).toEqual(['e2e4', 'c7c5', 'g1f3']);
    expect(mainLine(GAMES, 'white', ['d2d4'])).toEqual(['d7d5']);
    expect(mainLine(GAMES, 'white', ['h2h4'])).toEqual([]);
    expect(mainLine(GAMES, 'white', [], 1)).toEqual(['e2e4']);
  });
});
