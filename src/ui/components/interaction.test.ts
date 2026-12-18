// Pure pieces of the UI's interaction fixes: confirmation guards, key handling, focus on navigation,
// page titles, search debounce, memoised props and the status toasts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageTitle } from '../pageTitle';
import { parseHash } from '../router';
import { MIN_CONFIRM_MS, confirmStep, isDeliberateClick } from './buttons';
import { CHARACTER_SHORTCUTS, isKeyShortcut } from './gestures';
import { debounce } from './hooks';
import { statusToastText } from './leakActions';
import { shallowEqual } from './memo';
import { NO_TRAINING, safeRead } from './safe';
import { focusesMain } from './shell';

const NOW = Date.UTC(2026, 9, 8, 12);

describe('two-step delete (ConfirmButton)', () => {
  it('a first click only arms it', () => {
    expect(confirmStep(null, NOW, 1)).toBe('arm');
  });
  it('the second click of a double-click, or one right after arming, does nothing', () => {
    expect(confirmStep(NOW, NOW + 120, 2)).toBe('ignore');
    expect(confirmStep(NOW, NOW + 120, 1)).toBe('ignore');
    expect(confirmStep(NOW, NOW + MIN_CONFIRM_MS - 1, 0)).toBe('ignore'); // auto-repeated Enter
  });
  it('a separate click later confirms (mouse or keyboard)', () => {
    expect(confirmStep(NOW, NOW + MIN_CONFIRM_MS, 1)).toBe('confirm');
    expect(confirmStep(NOW, NOW + 2000, 0)).toBe('confirm');
  });
  it('the dialog’s destructive button ignores clicks right after it opened and repeated clicks', () => {
    expect(isDeliberateClick(NOW, NOW + 100, 1)).toBe(false);
    expect(isDeliberateClick(NOW, NOW + 900, 2)).toBe(false);
    expect(isDeliberateClick(NOW, NOW + 900, 1)).toBe(true);
    expect(isDeliberateClick(NOW, NOW + 900, 0)).toBe(true);
  });
});

describe('app shell', () => {
  it('reads through a failing view with a fallback instead of throwing', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(
      safeRead(() => {
        throw new TypeError('Cannot read properties of null (reading "filter")');
      }, NO_TRAINING),
    ).toBe(NO_TRAINING);
    expect(safeRead(() => 7, 0)).toBe(7);
    err.mockRestore();
  });
  it('moves focus to <main> on a page change, but not between mistakes of the Mistakes page', () => {
    expect(focusesMain(parseHash('#/'), parseHash('#/leaks'))).toBe(true);
    expect(focusesMain(parseHash('#/leaks'), parseHash('#/leaks/abc'))).toBe(false);
    expect(focusesMain(parseHash('#/leaks/abc'), parseHash('#/leaks/def'))).toBe(false);
    expect(focusesMain(parseHash('#/leaks/abc'), parseHash('#/train?leak=abc'))).toBe(true);
    expect(focusesMain(parseHash('#/leaks'), parseHash('#/leaks?tab=mastered'))).toBe(false);
    expect(focusesMain(parseHash('#/scout'), parseHash('#/scout/p1'))).toBe(true);
    expect(focusesMain(parseHash('#/scout/p1'), parseHash('#/scout/p1?m=abc'))).toBe(false);
    expect(focusesMain(parseHash('#/scout/p1'), parseHash('#/scout/p2'))).toBe(true);
  });
  it('leaves focus to pages that focus their own target (?games=, ?settings=, ?deleted=)', () => {
    expect(focusesMain(parseHash('#/'), parseHash('#/leaks?games=pgn'))).toBe(false);
    expect(focusesMain(parseHash('#/train'), parseHash('#/leaks?games=1'))).toBe(false);
    expect(focusesMain(parseHash('#/settings'), parseHash('#/?settings=1'))).toBe(false);
    expect(focusesMain(parseHash('#/data'), parseHash('#/?deleted=1'))).toBe(false);
    expect(focusesMain(parseHash('#/data'), parseHash('#/?lichess=someone'))).toBe(true);
  });
  it('titles every view', () => {
    expect(pageTitle(parseHash('#/'), { hasProfile: false })).toBe('Chess Analyzer — find and fix your opening mistakes');
    expect(pageTitle(parseHash('#/'), { hasProfile: true })).toBe('Practice — Chess Analyzer');
    expect(pageTitle(parseHash('#/train?leak=x'), { hasProfile: true })).toBe('Practice — Chess Analyzer');
    expect(pageTitle(parseHash('#/leaks'), { hasProfile: true })).toBe('Mistakes — Chess Analyzer');
    expect(pageTitle(parseHash('#/leaks/x'), { hasProfile: true, leak: '2…c4??' })).toBe('2…c4?? · Mistakes — Chess Analyzer');
    expect(pageTitle(parseHash('#/openings'), { hasProfile: true })).toBe('Openings — Chess Analyzer');
    expect(pageTitle(parseHash('#/scout'), { hasProfile: false })).toBe('Scout — Chess Analyzer');
    expect(pageTitle(parseHash('#/scout/p1'), { hasProfile: true, scout: 'Magnus' })).toBe('Magnus · Scout — Chess Analyzer');
    expect(pageTitle(parseHash('#/data'), { hasProfile: true })).toBe('Your data — Chess Analyzer');
    expect(pageTitle(parseHash('#/settings'), { hasProfile: true })).toBe('Settings — Chess Analyzer');
    expect(pageTitle(parseHash('#/about'), { hasProfile: false })).toBe('Help — Chess Analyzer');
    expect(pageTitle(parseHash('#/nope'), { hasProfile: true })).toBe('Page not found — Chess Analyzer');
  });
});

describe('keyboard shortcuts', () => {
  const key = (k: string, extra: Partial<KeyboardEvent> = {}): KeyboardEvent =>
    ({ key: k, defaultPrevented: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: null, ...extra }) as KeyboardEvent;

  it('has a single-character shortcut for each letter the pages use, including R (replay)', () => {
    for (const k of ['j', 'k', 'f', '?', 'h', 'r', ' ']) expect(CHARACTER_SHORTCUTS).toContain(k);
  });
  it('turns the single-character shortcuts off with the setting, and nothing else', () => {
    for (const k of CHARACTER_SHORTCUTS) {
      expect(isKeyShortcut(key(k), true)).toBe(true);
      expect(isKeyShortcut(key(k), false)).toBe(false);
    }
    expect(isKeyShortcut(key('ArrowDown'), false)).toBe(true);
    expect(isKeyShortcut(key('Escape'), false)).toBe(true);
    expect(isKeyShortcut(key('j', { ctrlKey: true }), true)).toBe(false);
  });
});

describe('mistake lists', () => {
  it('memoised rows compare their props shallowly', () => {
    const m = {};
    expect(shallowEqual({ m, k: 1, href: '#/leaks/a' }, { m, k: 1, href: '#/leaks/a' })).toBe(true);
    expect(shallowEqual({ m, k: 1 }, { m: {}, k: 1 })).toBe(false);
    expect(shallowEqual<{ m: object; k: number; tab?: string }>({ m, k: 1 }, { m, k: 1, tab: 'mastered' })).toBe(false);
  });
  it('names both mistakes after a status change', () => {
    expect(statusToastText('mastered', '2…c4??', '3…Qa5?')).toBe('Marked as mastered. 2…c4?? moved to Mastered. Now showing 3…Qa5?.');
    expect(statusToastText('restore', '2…c4??')).toBe('Back in your active mistakes. 2…c4?? moved to Active.');
    expect(statusToastText('repertoire', '5.Bc4')).toBe('Marked as your repertoire. 5.Bc4 moved to My repertoire.');
    expect(statusToastText('snooze', '2…c4??')).toBe('Snoozed for 30 days. 2…c4?? moved to Snoozed.');
  });
});

describe('search debounce', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('applies the search once typing pauses, with the last text', () => {
    const apply = vi.fn();
    const d = debounce(apply, 150);
    for (const q of ['N', 'Nx', 'Nxe', 'Nxe4']) {
      d(q);
      vi.advanceTimersByTime(60);
    }
    expect(apply).not.toHaveBeenCalled();
    vi.advanceTimersByTime(150);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith('Nxe4');
  });
  it('flush runs a pending call at once; cancel drops it', () => {
    const apply = vi.fn();
    const d = debounce(apply, 150);
    d('a');
    d.flush();
    expect(apply).toHaveBeenCalledWith('a');
    d('b');
    d.cancel();
    vi.advanceTimersByTime(500);
    expect(apply).toHaveBeenCalledTimes(1);
    d.flush(); // nothing pending
    expect(apply).toHaveBeenCalledTimes(1);
  });
});
