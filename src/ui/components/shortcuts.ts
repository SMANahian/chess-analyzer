// The keyboard map (spec §8.2), shown by ShortcutsDialog and by Help → Keyboard shortcuts.

export interface Shortcut {
  /** Where the keys work, in the words the dialog shows. Rows with the same `where` are adjacent. */
  where: string;
  /** The keys as shown: key names separated by spaces; "or" and "/" are plain words (see keyParts). */
  keys: string;
  action: string;
  /** A single-key shortcut, which follows the "Single-key shortcuts" setting (WCAG 2.1.4). */
  single: boolean;
}

export const SHORTCUTS: readonly Shortcut[] = [
  { where: 'Anywhere', keys: '?', action: 'Show keyboard shortcuts', single: true },
  { where: 'Anywhere', keys: 'Esc', action: 'Close dialog or menu', single: false },
  { where: 'Practice', keys: '→ ↓ Enter', action: 'Next, See results or Finish', single: false },
  { where: 'Practice', keys: 'Space', action: 'Next, See results or Finish', single: true },
  { where: 'Practice', keys: 'Space or R', action: 'Skip automatic moves', single: true },
  { where: 'Practice', keys: 'R', action: 'Replay, or stop the replay', single: true },
  { where: 'Practice', keys: 'H', action: 'Hint, then the move', single: true },
  { where: 'Practice', keys: 'Enter', action: 'Play the typed move', single: false },
  { where: 'Mistakes and Scout', keys: '→ Enter', action: 'Next mistake', single: false },
  { where: 'Mistakes and Scout', keys: '←', action: 'Previous mistake', single: false },
  { where: 'Mistakes and Scout', keys: '↓', action: 'Next mistake, in the workspace', single: false },
  { where: 'Mistakes and Scout', keys: 'Space', action: 'Next mistake, in the workspace', single: true },
  { where: 'Mistakes and Scout', keys: 'J / K', action: 'Next / previous mistake', single: true },
  { where: 'Mistakes and Scout', keys: 'F', action: 'Flip the board', single: true },
  { where: 'Mistakes and Scout', keys: 'Enter', action: 'Play the typed move', single: false },
  { where: 'Mistakes list', keys: '↑ ↓ ← → Home End', action: 'Select a mistake', single: false },
  { where: 'Boards with a line', keys: '← →', action: 'Step through the line', single: false },
  { where: 'Boards with a line', keys: 'Home End', action: 'Start or end of the line', single: false },
  { where: 'Buttons and menus', keys: '← → ↑ ↓ Home End', action: 'Move between items', single: false },
  { where: 'Promotion', keys: 'Esc', action: 'Cancel', single: false },
];

/** Words in `Shortcut.keys` that are not key names. */
const JOINERS = new Set(['or', '/']);

/** Splits a `keys` string for display: key names (shown as <kbd>) and joining words. */
export function keyParts(keys: string): { text: string; key: boolean }[] {
  return keys
    .split(' ')
    .filter(Boolean)
    .map(text => ({ text, key: !JOINERS.has(text) }));
}

/** The rows grouped by `where`, in table order. With `singleOn` false, single-key rows are dropped. */
export function shortcutGroups(singleOn = true, rows: readonly Shortcut[] = SHORTCUTS): { where: string; rows: Shortcut[] }[] {
  const groups: { where: string; rows: Shortcut[] }[] = [];
  for (const row of rows) {
    if (row.single && !singleOn) continue;
    const last = groups[groups.length - 1];
    if (last?.where === row.where) last.rows.push(row);
    else groups.push({ where: row.where, rows: [row] });
  }
  return groups;
}
