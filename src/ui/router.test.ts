import { describe, expect, it } from 'vitest';
import { href, parseHash } from './router';

describe('parseHash', () => {
  it('maps empty and root hashes to home', () => {
    expect(parseHash('')).toEqual({ name: 'home', query: {}, path: '/' });
    expect(parseHash('#')).toEqual({ name: 'home', query: {}, path: '/' });
    expect(parseHash('#/')).toEqual({ name: 'home', query: {}, path: '/' });
  });

  it('parses pages, ids and query strings', () => {
    expect(parseHash('#/leaks')).toMatchObject({ name: 'leaks', path: '/leaks' });
    expect(parseHash('#/leaks/')).toMatchObject({ name: 'leaks', path: '/leaks' });
    expect(parseHash('#/leaks/abc123def0')).toEqual({ name: 'leaks', id: 'abc123def0', query: {}, path: '/leaks/abc123def0' });
    expect(parseHash('#/scout/p%7C1?tab=prep')).toEqual({ name: 'scout', id: 'p|1', query: { tab: 'prep' }, path: '/scout/p|1' });
    expect(parseHash('#/?lichess=hero&chesscom=Hero%20X')).toEqual({
      name: 'home',
      query: { lichess: 'hero', chesscom: 'Hero X' },
      path: '/',
    });
    expect(parseHash('#settings')).toMatchObject({ name: 'settings' });
    expect(parseHash('#/settings')).toEqual({ name: 'settings', query: {}, path: '/settings' });
  });

  it('parses Your data and Help', () => {
    expect(parseHash('#/data')).toEqual({ name: 'data', query: {}, path: '/data' });
    expect(parseHash('#/about')).toEqual({ name: 'about', query: {}, path: '/about' });
  });

  it('keeps the queries pages act on and then strip', () => {
    expect(parseHash('#/leaks?games=settings')).toEqual({ name: 'leaks', query: { games: 'settings' }, path: '/leaks' });
    expect(parseHash('#/leaks?games=pgn').query).toEqual({ games: 'pgn' });
    expect(parseHash('#/?settings=1')).toEqual({ name: 'home', query: { settings: '1' }, path: '/' });
    expect(parseHash('#/?deleted=1')).toEqual({ name: 'home', query: { deleted: '1' }, path: '/' });
    expect(parseHash('#/train?mode=learn&more=1&from=leaks').query).toEqual({ mode: 'learn', more: '1', from: 'leaks' });
    expect(parseHash('#/scout/p1?m=abc')).toEqual({ name: 'scout', id: 'p1', query: { m: 'abc' }, path: '/scout/p1' });
  });

  it('rejects unknown pages and ids on pages without ids', () => {
    expect(parseHash('#/nope').name).toBe('not-found');
    expect(parseHash('#/train/extra').name).toBe('not-found');
    expect(parseHash('#/leaks/a/b').name).toBe('not-found');
    expect(parseHash('#/data/x').name).toBe('not-found');
    expect(parseHash('#/settings/x').name).toBe('not-found');
    expect(parseHash('#/scout/a/b').name).toBe('not-found');
    expect(parseHash('#/practice').name).toBe('not-found');
  });

  it('survives malformed escapes', () => {
    expect(parseHash('#/leaks/%E0%A4%A')).toMatchObject({ name: 'leaks', id: '%E0%A4%A' });
  });
});

describe('href', () => {
  it('builds hrefs that parse back', () => {
    expect(href('home')).toBe('#/');
    expect(href('data')).toBe('#/data');
    expect(href('leaks', undefined, { games: 'pgn' })).toBe('#/leaks?games=pgn');
    expect(href('leaks', 'abc')).toBe('#/leaks/abc');
    expect(href('home', undefined, { lichess: 'x y', chesscom: undefined, other: '' })).toBe('#/?lichess=x+y');
    const h = href('scout', 'p|1', { tab: 'prep' });
    expect(parseHash(h)).toMatchObject({ name: 'scout', id: 'p|1', query: { tab: 'prep' } });
  });
});
