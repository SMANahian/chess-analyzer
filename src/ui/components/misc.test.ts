import { describe, expect, it } from 'vitest';
import { resolveTheme, isThemePref } from '../theme';
import { errorLine, friendlyError } from './errors';

describe('resolveTheme', () => {
  it('follows the system only for "system"', () => {
    expect(resolveTheme('system', true)).toBe('light');
    expect(resolveTheme('system', false)).toBe('dark');
    expect(resolveTheme('dark', true)).toBe('dark');
    expect(resolveTheme('light', false)).toBe('light');
  });
  it('validates stored values', () => {
    expect(isThemePref('dark')).toBe(true);
    expect(isThemePref('blue')).toBe(false);
    expect(isThemePref(null)).toBe(false);
  });
});

describe('friendlyError', () => {
  const sourceError = (kind: string, extra: Record<string, unknown> = {}): Error =>
    Object.assign(new Error(`lichess: ${kind}`), { name: 'SourceError', kind, ...extra });

  it('names the account and site when known', () => {
    const e = friendlyError(sourceError('not-found', { account: { platform: 'chesscom', username: 'Hero' } }));
    expect(e.kind).toBe('not-found');
    expect(e.platform).toBe('chesscom');
    expect(e.title).toBe('No Chess.com account “Hero”');
    expect(e.suggestPgn).toBe(false);
    // The site from the message, without an account.
    expect(friendlyError(sourceError('not-found')).title).toBe('No Lichess account with that username');
  });

  it('suggests a PGN upload for network, CORS and rate limits', () => {
    expect(friendlyError(sourceError('network')).suggestPgn).toBe(true);
    expect(friendlyError(sourceError('rate-limited')).title).toContain('Lichess asked us to slow down');
    // One sentence that says what to do (text policy); the PGN way around it is the caller's link, so
    // the sentence never repeats it (and scouted players have no PGN upload at all).
    expect(friendlyError(sourceError('rate-limited')).text).toBe('Wait a minute and try again.');
    expect(friendlyError(sourceError('network')).text).toBe('Check your connection or ad-blocker.');
    expect(friendlyError(sourceError('closed'))).toMatchObject({ title: 'This account is closed', text: '', suggestPgn: true });
    expect(friendlyError(new TypeError('Failed to fetch')).kind).toBe('network');
  });

  it('errorLine joins the title and the sentence, or ends the title when there is none', () => {
    expect(errorLine(friendlyError(sourceError('network')))).toBe('Couldn’t reach Lichess. Check your connection or ad-blocker.');
    expect(errorLine(friendlyError(sourceError('closed')))).toBe('This account is closed.');
  });

  it('handles aborts and arbitrary values', () => {
    expect(friendlyError(new DOMException('x', 'AbortError')).kind).toBe('aborted');
    expect(friendlyError('boom')).toMatchObject({ kind: 'unknown', text: 'boom' });
    expect(friendlyError(undefined).kind).toBe('unknown');
  });
});

describe('siteInfo: licences shipped with the build', () => {
  it('links relative to the app base, so they resolve under any sub-path', async () => {
    const { ENGINE_LICENSE, SHIPPED_LICENSES, shippedUrl } = await import('./siteInfo');
    expect(shippedUrl(SHIPPED_LICENSES, './')).toBe('./THIRD-PARTY-LICENSES.md');
    expect(shippedUrl(ENGINE_LICENSE, '/chess-analyzer/')).toBe('/chess-analyzer/engine/COPYING.txt');
    expect(shippedUrl(ENGINE_LICENSE, '/chess-analyzer')).toBe('/chess-analyzer/engine/COPYING.txt');
  });
});
