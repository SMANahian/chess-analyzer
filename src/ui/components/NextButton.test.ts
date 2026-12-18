import { describe, expect, it } from 'vitest';
import {
  INTERACTIVE_SELECTOR,
  NEXT_KEYS,
  keyAllowedFor,
  keysText,
  nextKeyDecision,
  nextTargetKind,
  type KeyTarget,
  type NextKeyInput,
} from './NextButton';

/** A press of → on the page with an enabled, visible Next and nothing in the way. */
const input = (d: Partial<NextKeyInput> = {}): NextKeyInput => ({
  key: 'ArrowRight',
  repeat: false,
  composing: false,
  modifiers: false,
  keyAllowed: true,
  targetKind: 'other',
  buttonEnabled: true,
  buttonVisible: true,
  dialogBlocks: false,
  boardBusy: false,
  shortcutsOn: true,
  ...d,
});

describe('nextKeyDecision', () => {
  it('presses Next for each of its keys on the bare page', () => {
    for (const key of NEXT_KEYS) expect(nextKeyDecision(input({ key }))).toBe('click');
  });
  it('ignores keys typed into a field or used by a widget', () => {
    expect(nextKeyDecision(input({ targetKind: 'editable' }))).toBe('ignore');
    expect(nextKeyDecision(input({ targetKind: 'editable', key: 'Enter' }))).toBe('ignore');
    expect(nextKeyDecision(input({ targetKind: 'interactive' }))).toBe('ignore');
  });
  it('leaves Space and Enter to another focused button, and guards its own native activation', () => {
    expect(nextKeyDecision(input({ targetKind: 'button', key: ' ' }))).toBe('ignore');
    expect(nextKeyDecision(input({ targetKind: 'button', key: 'Enter' }))).toBe('ignore');
    expect(nextKeyDecision(input({ targetKind: 'self', key: ' ' }))).toBe('guard');
    expect(nextKeyDecision(input({ targetKind: 'self', key: 'Enter' }))).toBe('guard');
  });
  it('arrows still press Next while another button has focus', () => {
    expect(nextKeyDecision(input({ targetKind: 'button', key: 'ArrowRight' }))).toBe('click');
    expect(nextKeyDecision(input({ targetKind: 'self', key: 'ArrowDown' }))).toBe('click');
  });
  it('does nothing while Next is disabled or hidden, a dialog is open elsewhere, or a move is in progress', () => {
    expect(nextKeyDecision(input({ buttonEnabled: false }))).toBe('ignore');
    expect(nextKeyDecision(input({ buttonVisible: false }))).toBe('ignore');
    expect(nextKeyDecision(input({ dialogBlocks: true }))).toBe('ignore');
    expect(nextKeyDecision(input({ boardBusy: true }))).toBe('ignore');
  });
  it('ignores modifier keys and IME composition', () => {
    expect(nextKeyDecision(input({ modifiers: true }))).toBe('ignore');
    expect(nextKeyDecision(input({ composing: true }))).toBe('ignore');
  });
  it('guards a held key instead of pressing Next again', () => {
    expect(nextKeyDecision(input({ repeat: true }))).toBe('guard');
    expect(nextKeyDecision(input({ repeat: true, key: ' ' }))).toBe('guard');
  });
  it('ignores Space when single-key shortcuts are off, but not the other keys', () => {
    expect(nextKeyDecision(input({ key: ' ', shortcutsOn: false }))).toBe('ignore');
    expect(nextKeyDecision(input({ key: 'Enter', shortcutsOn: false }))).toBe('click');
    expect(nextKeyDecision(input({ key: 'ArrowRight', shortcutsOn: false }))).toBe('click');
  });
  it('ignores a key outside its keys', () => {
    expect(nextKeyDecision(input({ key: 'ArrowLeft', keyAllowed: false }))).toBe('ignore');
  });
});

describe('keyAllowedFor', () => {
  const keys = ['ArrowRight', 'Enter'];
  const scoped = (inside: boolean): { keys: readonly string[]; inside: boolean } => ({ keys: ['ArrowDown', ' '], inside });
  it('counts its own keys anywhere', () => {
    expect(keyAllowedFor('ArrowRight', keys)).toBe(true);
    expect(keyAllowedFor('Enter', keys, scoped(false))).toBe(true);
    expect(keyAllowedFor('ArrowDown', keys)).toBe(false);
  });
  it('counts a scoped key only while focus is inside its selector', () => {
    expect(keyAllowedFor('ArrowDown', keys, scoped(true))).toBe(true);
    expect(keyAllowedFor(' ', keys, scoped(true))).toBe(true);
    expect(keyAllowedFor('ArrowDown', keys, scoped(false))).toBe(false);
    expect(keyAllowedFor(' ', keys, scoped(false))).toBe(false);
  });
});

/** A fake element that matches the selectors it is given (comma lists match if any part does). */
function fakeTarget(matches: readonly string[], editable = false): KeyTarget {
  return {
    isContentEditable: editable,
    closest: (selector: string) => (selector.split(',').some(s => matches.includes(s.trim())) ? {} : null),
  };
}

describe('nextTargetKind', () => {
  it('a focused trainer board (no data-steps) lets Next take the key', () => {
    const trainerBoard = fakeTarget(['.board']);
    expect(nextTargetKind(trainerBoard, {})).toBe('other');
    expect(nextKeyDecision(input({ targetKind: nextTargetKind(trainerBoard, {}) }))).toBe('click');
  });
  it('a focused stepping board (data-steps) keeps its arrow keys', () => {
    const steppingBoard = fakeTarget(['.board[data-steps]:focus']);
    expect(nextTargetKind(steppingBoard, {})).toBe('interactive');
    expect(nextKeyDecision(input({ targetKind: nextTargetKind(steppingBoard, {}) }))).toBe('ignore');
  });
  it('tells fields, widgets, Next itself and other buttons apart', () => {
    expect(nextTargetKind(fakeTarget(['input']), {})).toBe('editable');
    expect(nextTargetKind(fakeTarget([], true), {})).toBe('editable');
    expect(nextTargetKind(fakeTarget(['.ranking']), {})).toBe('interactive');
    expect(nextTargetKind(fakeTarget(['.more-menu']), {})).toBe('interactive');
    expect(nextTargetKind(fakeTarget(['[role=radio]']), {})).toBe('interactive');
    const next = fakeTarget(['button']);
    expect(nextTargetKind(next, next)).toBe('self');
    expect(nextTargetKind(fakeTarget(['button']), next)).toBe('button');
    expect(nextTargetKind(null, next)).toBe('other');
  });
  it('lists the places that use these keys themselves', () => {
    for (const s of ['.ranking', '.review-filters', '.live-settings', '.more-menu', '.board[data-steps]:focus']) {
      expect(INTERACTIVE_SELECTOR.split(',')).toContain(s);
    }
  });
});

describe('keysText', () => {
  it('names the keys in the tooltip', () => {
    expect(keysText(NEXT_KEYS)).toBe('→, ↓, Space or Enter');
    expect(keysText(['ArrowRight', 'Enter'])).toBe('→ or Enter');
    expect(keysText(['Enter'])).toBe('Enter');
    expect(keysText([])).toBe('');
  });
});
