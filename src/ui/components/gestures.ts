// Which key events count as shortcuts: none while typing, inside a dialog or with a modifier, and
// character keys only while single-key shortcuts are on.

/** True when a key event comes from a text field (shortcuts must not fire while typing). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Single-key shortcuts only: no Ctrl/Cmd/Alt combinations, not while typing, not inside a dialog. */
export function isShortcut(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return false;
  if (isTypingTarget(e.target)) return false;
  return !(typeof Element !== 'undefined' && e.target instanceof Element && e.target.closest('dialog[open]'));
}

/** Character keys used as shortcuts (j, k, f, ?, h, r, Space): only when the user has them turned on. */
export const CHARACTER_SHORTCUTS: ReadonlySet<string> = new Set(['j', 'k', 'f', '?', 'h', 'r', ' ']);

/**
 * isShortcut, plus: a character key counts only while single-key shortcuts are on (`enabled`: the
 * "Single-key shortcuts" setting). Other keys (arrows, Escape, Enter) are not affected by the setting.
 */
export function isKeyShortcut(e: KeyboardEvent, enabled: boolean): boolean {
  if (!isShortcut(e)) return false;
  return enabled || !CHARACTER_SHORTCUTS.has(e.key);
}
