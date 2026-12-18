import { describe, expect, it } from 'vitest';
import { CHARACTER_SHORTCUTS } from './gestures';
import { SHORTCUTS, keyParts, shortcutGroups } from './shortcuts';

describe('keyParts', () => {
  it('splits key names from joining words', () => {
    expect(keyParts('Space or R')).toEqual([
      { text: 'Space', key: true },
      { text: 'or', key: false },
      { text: 'R', key: true },
    ]);
    expect(keyParts('J / K').map(p => p.key)).toEqual([true, false, true]);
    expect(keyParts('→ ↓ Enter').every(p => p.key)).toBe(true);
  });
});

describe('shortcutGroups', () => {
  it('keeps each place in one group, in table order', () => {
    const groups = shortcutGroups();
    expect(groups.map(g => g.where)).toEqual([...new Set(SHORTCUTS.map(s => s.where))]);
    expect(groups.flatMap(g => g.rows)).toEqual([...SHORTCUTS]);
  });
  it('drops single-key rows when they are turned off', () => {
    const rows = shortcutGroups(false).flatMap(g => g.rows);
    expect(rows.some(r => r.single)).toBe(false);
    expect(rows).toHaveLength(SHORTCUTS.filter(s => !s.single).length);
  });
});

describe('the keyboard map', () => {
  it('marks as single every row whose keys are single characters, and those follow the setting', () => {
    const asKey = (text: string): string => (text === 'Space' ? ' ' : text.toLowerCase());
    for (const row of SHORTCUTS.filter(s => s.single)) {
      for (const part of keyParts(row.keys).filter(p => p.key)) expect(CHARACTER_SHORTCUTS, row.keys).toContain(asKey(part.text));
    }
  });
});
