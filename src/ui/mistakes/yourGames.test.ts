import { describe, expect, it } from 'vitest';
import { accountStatusText, accountsOf, fieldsChanged, fieldsOf, pgnText, removalQuestion } from './yourGames';

const NOW = Date.UTC(2026, 11, 18, 12);
const HOUR = 3_600_000;

describe('Your games fields', () => {
  it('fills the fields from the saved accounts and reads them back', () => {
    const saved = fieldsOf([{ platform: 'chesscom', username: 'Rook_Lift' }]);
    expect(saved).toEqual({ lichess: '', chesscom: 'Rook_Lift' });
    expect(accountsOf({ lichess: '  TestHero ', chesscom: '' })).toEqual([{ platform: 'lichess', username: 'TestHero' }]);
    expect(accountsOf({ lichess: ' ', chesscom: '' })).toEqual([]);
  });

  it('ignores capitals and spaces when telling an edit from the saved names', () => {
    const saved = { lichess: 'TestHero', chesscom: '' };
    expect(fieldsChanged({ lichess: ' testhero ', chesscom: '' }, saved)).toBe(false);
    expect(fieldsChanged({ lichess: 'TestHero', chesscom: 'x' }, saved)).toBe(true);
    expect(fieldsChanged({ lichess: '', chesscom: '' }, saved)).toBe(true);
  });
});

describe('Your games status lines', () => {
  const accounts = [{ platform: 'lichess' as const, username: 'TestHero' }];
  const games = [{ platform: 'lichess' as const }, { platform: 'lichess' as const }, { platform: 'pgn' as const }];

  it('says what each site holds', () => {
    expect(accountStatusText('chesscom', accounts, games, NOW - 2 * HOUR, NOW)).toBe('');
    expect(accountStatusText('lichess', accounts, games, NOW - 2 * HOUR, NOW)).toBe('2 games · synced 2 h ago');
    expect(accountStatusText('lichess', accounts, games, undefined, NOW)).toBe('2 games');
    expect(accountStatusText('lichess', accounts, [], undefined, NOW)).toBe('No games yet');
    expect(accountStatusText('lichess', accounts, [], NOW - 2 * HOUR, NOW)).toBe('No games yet · synced 2 h ago');
  });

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
