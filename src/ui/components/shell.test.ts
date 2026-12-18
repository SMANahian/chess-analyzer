import { describe, expect, it } from 'vitest';
import { parseHash } from '../router';
import { inAppTarget, isPlainLeftClick, tabCountName, tabCountSize, tabCountText, toolTabOf, updatePromptVisible, type ClickLike, type UpdatePromptState } from './shell';

const KEYS = ['available', 'dismissed', 'busy', 'otherTabBusy', 'sessionActive'] as const;

describe('updatePromptVisible', () => {
  it('shows the prompt only when a version waits and reloading would lose nothing (all 32 combinations)', () => {
    for (let bits = 0; bits < 1 << KEYS.length; bits++) {
      const state = Object.fromEntries(KEYS.map((k, i) => [k, (bits & (1 << i)) !== 0])) as unknown as UpdatePromptState;
      const expected = state.available && !state.dismissed && !state.busy && !state.otherTabBusy && !state.sessionActive;
      expect(updatePromptVisible(state), JSON.stringify(state)).toBe(expected);
    }
  });
  it('hides it during a practice session', () => {
    expect(updatePromptVisible({ available: true, dismissed: false, busy: false, otherTabBusy: false, sessionActive: true })).toBe(false);
    expect(updatePromptVisible({ available: true, dismissed: false, busy: false, otherTabBusy: false, sessionActive: false })).toBe(true);
  });
});

describe('toolTabOf', () => {
  it('marks the tool a route belongs to', () => {
    expect(toolTabOf(parseHash('#/'))).toBe('practice');
    expect(toolTabOf(parseHash('#/train?mode=review'))).toBe('practice');
    expect(toolTabOf(parseHash('#/train?scout=p1'))).toBe('scout');
    expect(toolTabOf(parseHash('#/leaks/abc'))).toBe('mistakes');
    expect(toolTabOf(parseHash('#/openings?side=white'))).toBe('openings');
    expect(toolTabOf(parseHash('#/scout/p1'))).toBe('scout');
  });
  it('marks no tab for Your data, Help, the settings redirect and unknown pages', () => {
    for (const h of ['#/data', '#/about', '#/settings', '#/nope']) expect(toolTabOf(parseHash(h))).toBeNull();
  });
});

describe('tabCountText', () => {
  it('hides the count at 0 and caps it at 99+', () => {
    expect(tabCountText(0)).toBeNull();
    expect(tabCountText(-2)).toBeNull();
    expect(tabCountText(Number.NaN)).toBeNull();
    expect(tabCountText(1)).toBe('1');
    expect(tabCountText(99)).toBe('99');
    expect(tabCountText(100)).toBe('99+');
  });
  it('names the tab with its count in one phrase, the exact number even above 99', () => {
    expect(tabCountName('Practice', 4)).toBe('Practice, 4 due');
    expect(tabCountName('Practice', 250)).toBe('Practice, 250 due');
    expect(tabCountName('Practice', 0)).toBeNull();
  });
  it('sizes the count by its text: one digit, two digits, 99+', () => {
    expect(tabCountSize(tabCountText(7)!)).toBe('s');
    expect(tabCountSize(tabCountText(42)!)).toBe('m');
    expect(tabCountSize(tabCountText(99)!)).toBe('m');
    expect(tabCountSize(tabCountText(250)!)).toBe('l');
  });
});

describe('shell links', () => {
  const click = (c: Partial<ClickLike> = {}): ClickLike => ({
    button: 0,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    defaultPrevented: false,
    ...c,
  });
  it('handles plain left clicks only', () => {
    expect(isPlainLeftClick(click())).toBe(true);
    expect(isPlainLeftClick(click({ button: 1 }))).toBe(false);
    expect(isPlainLeftClick(click({ ctrlKey: true }))).toBe(false);
    expect(isPlainLeftClick(click({ metaKey: true }))).toBe(false);
    expect(isPlainLeftClick(click({ shiftKey: true }))).toBe(false);
    expect(isPlainLeftClick(click({ altKey: true }))).toBe(false);
    expect(isPlainLeftClick(click({ defaultPrevented: true }))).toBe(false);
  });
  it('guards in-app links, not new tabs, other sites or shipped files', () => {
    expect(inAppTarget({ href: '#/leaks' })).toBe('#/leaks');
    expect(inAppTarget({ href: '#/', target: '_self' })).toBe('#/');
    expect(inAppTarget({ href: '#/about', target: '_blank' })).toBeNull();
    expect(inAppTarget({ href: 'https://github.com/SMANahian/chess-analyzer' })).toBeNull();
    expect(inAppTarget({ href: '/THIRD-PARTY-LICENSES.md' })).toBeNull();
    expect(inAppTarget({ href: '#main' })).toBeNull();
    expect(inAppTarget({ href: null })).toBeNull();
  });
});
