// Pure helpers for the Your games card (spec §4.5.3): the accounts typed in the fields, whether they
// differ from the saved ones, the status line under each field, and the question before a save that
// removes an account's games.
import type { Account, OnlinePlatform, StoredGame } from '../../core/types';
import { platformName, plural, relativeTime } from '../components/format';

export interface AccountFields {
  lichess: string;
  chesscom: string;
}

/** The saved accounts as field values ('' for a site without one). */
export function fieldsOf(accounts: readonly Account[]): AccountFields {
  return {
    lichess: accounts.find(a => a.platform === 'lichess')?.username ?? '',
    chesscom: accounts.find(a => a.platform === 'chesscom')?.username ?? '',
  };
}

/** The accounts the fields describe (blank fields left out, names trimmed). */
export function accountsOf(fields: AccountFields): Account[] {
  const out: Account[] = [];
  if (fields.lichess.trim()) out.push({ platform: 'lichess', username: fields.lichess.trim() });
  if (fields.chesscom.trim()) out.push({ platform: 'chesscom', username: fields.chesscom.trim() });
  return out;
}

/** Whether the fields name other accounts than the saved ones (capitals and spaces don't count). */
export function fieldsChanged(fields: AccountFields, saved: AccountFields): boolean {
  const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
  return !same(fields.lichess, saved.lichess) || !same(fields.chesscom, saved.chesscom);
}

/**
 * The line under a site's field: "400 games · synced 2 h ago", "No games yet" before the first
 * download, or nothing without an account on that site (the empty field says so).
 */
export function accountStatusText(
  platform: OnlinePlatform,
  accounts: readonly Account[],
  games: readonly Pick<StoredGame, 'platform'>[],
  lastSyncAt: number | undefined,
  now: number,
): string {
  if (!accounts.some(a => a.platform === platform)) return '';
  const count = games.filter(g => g.platform === platform).length;
  const synced = lastSyncAt ? `synced ${relativeTime(lastSyncAt, now)}` : '';
  if (count === 0) return synced ? `No games yet · ${synced}` : 'No games yet';
  return synced ? `${plural(count, 'game')} · ${synced}` : plural(count, 'game');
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
