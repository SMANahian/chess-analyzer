// The Next button and its page-wide keys (→ ↓ Space Enter), ported from OpenMoves (src/ui/NextButton.tsx):
// only a mounted, enabled, visible Next owns the keys, and it presses its own click handler so progress
// and focus follow the same path as a click. The decision is the pure nextKeyDecision (unit-tested).
import type { ButtonHTMLAttributes, JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { shortcutsOn } from './keyboard';

export type NextKey = 'ArrowRight' | 'ArrowDown' | ' ' | 'Enter';
export const NEXT_KEYS: readonly NextKey[] = ['ArrowRight', 'ArrowDown', ' ', 'Enter'];

/** Focus targets that use these keys themselves: OpenMoves' list plus ours (spec §6.1). */
export const INTERACTIVE_SELECTOR = [
  'input', 'textarea', 'select', 'summary', 'a[href]', 'audio', 'video',
  '[role=radio]', '[role=switch]', '[role=checkbox]', '[role=slider]', '[role=textbox]',
  '[role=combobox]', '[role=listbox]', '[role=menu]', '[role=tablist]', '[role=spinbutton]',
  '.context', '.game-score', '.checked-games', '.departure-groups', '.review-filters', '.live-settings',
  '.ranking', '.more-menu', '.board[data-steps]:focus',
].join(',');
const BUTTON_SELECTOR = 'button, [role=button]';
/** A move in progress on the board (chessground keeps hidden squares around, so visibility is checked too). */
export const BOARD_BUSY_SELECTOR = '.promotion, cg-board .dragging, cg-board square.selected';

/** Where the key went: a text field, a widget with its own keys, another button, this button, or anything else. */
export type NextTargetKind = 'editable' | 'interactive' | 'button' | 'self' | 'other';

export interface NextKeyInput {
  key: string;
  repeat: boolean;
  /** IME composition in progress. */
  composing: boolean;
  /** Alt, Ctrl, Meta or Shift held. */
  modifiers: boolean;
  /** The key is one of `keys`, or one of `scopedKeys.keys` with focus inside its selector (keyAllowedFor). */
  keyAllowed: boolean;
  targetKind: NextTargetKind;
  buttonEnabled: boolean;
  buttonVisible: boolean;
  /** A dialog is open and the button is not inside it. */
  dialogBlocks: boolean;
  boardBusy: boolean;
  /** The "Single-key shortcuts" setting (Space is a single-key shortcut). */
  shortcutsOn: boolean;
}

/** 'click': press Next; 'guard': let the focused control have the key but swallow its repeats; 'ignore'. */
export type NextKeyDecision = 'click' | 'ignore' | 'guard';

const isActivationKey = (key: string): boolean => key === ' ' || key === 'Enter';

export function nextKeyDecision(d: NextKeyInput): NextKeyDecision {
  if (!d.keyAllowed || d.modifiers || d.composing) return 'ignore';
  if (d.targetKind === 'editable' || d.targetKind === 'interactive') return 'ignore';
  // Space and Enter belong to the focused button, including Next's own native activation on release.
  if (isActivationKey(d.key) && d.targetKind === 'self') return 'guard';
  if (isActivationKey(d.key) && d.targetKind === 'button') return 'ignore';
  if (d.key === ' ' && !d.shortcutsOn) return 'ignore';
  if (!d.buttonEnabled || !d.buttonVisible || d.dialogBlocks || d.boardBusy) return 'ignore';
  return d.repeat ? 'guard' : 'click';
}

/** Whether `key` counts: one of `keys`, or one of `scoped.keys` while focus is inside the scope. */
export function keyAllowedFor(key: string, keys: readonly string[], scoped?: { keys: readonly string[]; inside: boolean }): boolean {
  return keys.includes(key) || (scoped !== undefined && scoped.inside && scoped.keys.includes(key));
}

/** The part of an Element that nextTargetKind reads (a fake one in unit tests). */
export interface KeyTarget {
  closest(selector: string): unknown;
  isContentEditable?: boolean;
}

/** Classifies the key's target. A focused board without data-steps (trainer, quiz) is 'other'. */
export function nextTargetKind(target: KeyTarget | null, button: unknown): NextTargetKind {
  if (!target) return 'other';
  if (target.isContentEditable) return 'editable';
  if (target.closest('input, textarea, select, [role=textbox], [role=combobox]')) return 'editable';
  if (target.closest(INTERACTIVE_SELECTOR)) return 'interactive';
  if (target === button) return 'self';
  if (target.closest(BUTTON_SELECTOR)) return 'button';
  return 'other';
}

/**
 * Ignores the repeats of a held key until it is released, even after focus moved on to Finish or a fresh
 * move field, and even after Next unmounts.
 */
export function guardHeldKey(key: string): void {
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  window.addEventListener(
    'keydown',
    e => {
      if (e.key !== key) return;
      if (e.repeat) e.preventDefault();
      else controller.abort();
    },
    options,
  );
  window.addEventListener('keyup', e => e.key === key && controller.abort(), options);
  window.addEventListener('blur', () => controller.abort(), { signal: controller.signal });
}

function isVisible(button: HTMLElement): boolean {
  return !button.closest('[inert], [hidden]') && button.getClientRects().length > 0 && getComputedStyle(button).visibility === 'visible';
}

function boardBusy(): boolean {
  for (const el of document.querySelectorAll(BOARD_BUSY_SELECTOR)) if (el.getClientRects().length > 0) return true;
  return false;
}

interface KeyOptions {
  keys: readonly NextKey[];
  scopedKeys?: { selector: string; keys: readonly NextKey[] };
}

/** The DOM adapter: reads the event and the page, then acts on nextKeyDecision. */
function onWindowKey(event: KeyboardEvent, button: HTMLButtonElement, opts: KeyOptions): void {
  if (event.defaultPrevented) return;
  const target = event.target instanceof Element ? event.target : document.activeElement;
  const decision = nextKeyDecision({
    key: event.key,
    repeat: event.repeat,
    composing: event.isComposing || event.keyCode === 229,
    modifiers: event.altKey || event.ctrlKey || event.metaKey || event.shiftKey,
    keyAllowed: keyAllowedFor(
      event.key,
      opts.keys,
      opts.scopedKeys && { keys: opts.scopedKeys.keys, inside: !!target?.closest(opts.scopedKeys.selector) },
    ),
    targetKind: nextTargetKind(target as (Element & { isContentEditable?: boolean }) | null, button),
    buttonEnabled: !button.disabled && button.getAttribute('aria-disabled') !== 'true',
    buttonVisible: isVisible(button),
    dialogBlocks: !!document.querySelector('dialog[open]') && !button.closest('dialog[open]'),
    boardBusy: boardBusy(),
    shortcutsOn: shortcutsOn.value,
  });
  if (decision === 'ignore') return;
  if (decision === 'guard') {
    if (event.repeat) event.preventDefault();
    else guardHeldKey(event.key);
    return;
  }
  event.preventDefault();
  guardHeldKey(event.key);
  button.click();
}

const KEY_NAMES: Readonly<Record<NextKey, { shown: string; aria: string }>> = {
  ArrowRight: { shown: '→', aria: 'ArrowRight' },
  ArrowDown: { shown: '↓', aria: 'ArrowDown' },
  ' ': { shown: 'Space', aria: 'Space' },
  Enter: { shown: 'Enter', aria: 'Enter' },
};

/** "→, ↓, Space or Enter". */
export function keysText(keys: readonly NextKey[]): string {
  const shown = keys.map(k => KEY_NAMES[k].shown);
  return shown.length <= 1 ? (shown[0] ?? '') : `${shown.slice(0, -1).join(', ')} or ${shown[shown.length - 1]}`;
}

/**
 * The spec writes `JSX.HTMLAttributes<HTMLButtonElement>`; Preact 10.29 keeps `disabled` and `type` in
 * ButtonHTMLAttributes (a superset), so that is what Next accepts.
 */
export type NextButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** No page-wide keys (e.g. while a replay runs). The button itself still works. */
  suspended?: boolean;
  /** The question shown; a Space released after it changed (auto-advance) does not press the new Next. */
  positionKey?: string;
  /** Page-wide keys (default all four). */
  keys?: readonly NextKey[];
  /** Keys that count only while focus is inside `selector` (Mistakes: ↓ and Space in the workspace). */
  scopedKeys?: { selector: string; keys: readonly NextKey[] };
};

/** Children are the label. `title` is the base tooltip ("Next position"); the keys are appended. */
export function NextButton({
  suspended = false,
  positionKey,
  keys = NEXT_KEYS,
  scopedKeys,
  title,
  onKeyDown,
  onKeyUp,
  type = 'button',
  ...props
}: NextButtonProps): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  const spaceAt = useRef<string | undefined>(undefined);
  const opts = useRef<KeyOptions>({ keys, scopedKeys });
  opts.current = { keys, scopedKeys };
  useEffect(() => {
    if (suspended) return;
    const handle = (event: KeyboardEvent): void => {
      if (ref.current) onWindowKey(event, ref.current, opts.current);
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [suspended]);

  const active = shortcutsOn.value ? keys : keys.filter(k => k !== ' ');
  const base = typeof title === 'string' && title ? title : 'Next position';
  const ariaKeys = [...active, ...(scopedKeys?.keys ?? []).filter(k => shortcutsOn.value || k !== ' ')];
  return (
    <button
      {...props}
      type={type}
      ref={ref}
      title={active.length > 0 ? `${base} (${keysText(active)})` : base}
      aria-keyshortcuts={[...new Set(ariaKeys.map(k => KEY_NAMES[k].aria))].join(' ') || undefined}
      onKeyDown={e => {
        if (e.key === ' ' && !e.repeat) spaceAt.current = positionKey;
        if (typeof onKeyDown === 'function') onKeyDown(e);
      }}
      onKeyUp={e => {
        // Auto-advance may have moved on while Space was held: that release must not press the new Next.
        if (e.key === ' ' && spaceAt.current !== positionKey) e.preventDefault();
        if (typeof onKeyUp === 'function') onKeyUp(e);
      }}
    />
  );
}
