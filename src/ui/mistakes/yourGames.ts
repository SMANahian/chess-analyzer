// Pure helpers for Your games and the Scout a player form: the accounts typed in the fields, the
// question before a save that removes an account's games, and the PGN games line.
import type { Account, StoredGame } from '../../core/types';
import { platformName, plural } from '../components/format';

export interface AccountFields {
  lichess: string;
  chesscom: string;
}

/** The accounts the fields describe (blank fields left out, names trimmed). */
export function accountsOf(fields: AccountFields): Account[] {
  const out: Account[] = [];
  if (fields.lichess.trim()) out.push({ platform: 'lichess', username: fields.lichess.trim() });
  if (fields.chesscom.trim()) out.push({ platform: 'chesscom', username: fields.chesscom.trim() });
  return out;
}

export interface RemovalQuestion {
  title: string;
  body: string;
}

const sameAccount = (a: Account, b: Account): boolean =>
  a.platform === b.platform && a.username.trim().toLowerCase() === b.username.trim().toLowerCase();

/**
 * Saving `next` removes saved accounts, and their games with them: "Remove TestHero on Lichess?" / "Its
 * 400 games will be deleted from this browser." null when no account with games is removed.
 */
export function removalQuestion(
  saved: readonly Account[],
  next: readonly Account[],
  games: readonly Pick<StoredGame, 'platform'>[],
): RemovalQuestion | null {
  const removed = saved.filter(a => !next.some(b => sameAccount(a, b)));
  const count = games.filter(g => removed.some(a => a.platform === g.platform)).length;
  const first = removed[0];
  if (!first || count === 0) return null;
  return {
    title: removed.length === 1 ? `Remove ${first.username} on ${platformName(first.platform)}?` : `Remove ${removed.length} accounts?`,
    body: `${removed.length === 1 ? 'Its' : 'Their'} ${plural(count, 'game')} will be deleted from this browser.`,
  };
}

/** "Imported from PGN · 120 games", or '' when no game came from a PGN file. */
export function pgnText(games: readonly Pick<StoredGame, 'platform'>[]): string {
  const count = games.filter(g => g.platform === 'pgn').length;
  return count > 0 ? `Imported from PGN · ${plural(count, 'game')}` : '';
}
