import { describe, expect, it } from 'vitest';
import { accountsOf, pgnText, removalQuestion } from './yourGames';


describe('Your games fields', () => {
  it('reads the accounts the fields name', () => {
    expect(accountsOf({ lichess: '  TestHero ', chesscom: '' })).toEqual([{ platform: 'lichess', username: 'TestHero' }]);
    expect(accountsOf({ lichess: ' ', chesscom: '' })).toEqual([]);
  });
});

describe('Your games status lines', () => {
  const accounts = [{ platform: 'lichess' as const, username: 'TestHero' }];
  const games = [{ platform: 'lichess' as const }, { platform: 'lichess' as const }, { platform: 'pgn' as const }];

  it('asks before a save removes an account with games', () => {
    const both = [...accounts, { platform: 'chesscom' as const, username: 'Rook_Lift' }];
    const mixed = [...games, { platform: 'chesscom' as const }];
    expect(removalQuestion(accounts, [{ platform: 'lichess', username: ' testhero ' }], games)).toBeNull();
    expect(removalQuestion(accounts, [...accounts, { platform: 'chesscom', username: 'New' }], games)).toBeNull();
    expect(removalQuestion(accounts, [{ platform: 'lichess', username: 'Other' }], games)).toEqual({
      title: 'Remove TestHero on Lichess?',
      body: 'Its 2 games will be deleted from this browser.',
    });
    expect(removalQuestion(both, [], mixed)).toEqual({ title: 'Remove 2 accounts?', body: 'Their 3 games will be deleted from this browser.' });
    // An account without games goes without a question.
    expect(removalQuestion(both, accounts, games)).toBeNull();
  });

  it('counts the games imported from PGN files', () => {
    expect(pgnText(games)).toBe('Imported from PGN · 1 game');
    expect(pgnText([])).toBe('');
  });
});
