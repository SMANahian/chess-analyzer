// Status actions on a recurring mistake (Mark mastered · It’s my repertoire · Snooze 30 days · Restore)
// with an Undo toast. Shared by the Mistakes workspace and the Scout report (spec §6.1).
import * as store from '../../state/store';
import type { Mistake, MistakeStatus } from '../../core/types';
import { runAction, toast } from './hooks';
import { habitLabel } from './leakView';

const DAY_MS = 86_400_000;
export const SNOOZE_DAYS = 30;

export type StatusAction = 'mastered' | 'repertoire' | 'snooze' | 'restore';

const DONE_TEXT: Readonly<Record<StatusAction, string>> = {
  mastered: 'marked as mastered.',
  repertoire: 'marked as your repertoire.',
  snooze: `snoozed for ${SNOOZE_DAYS} days.`,
  restore: 'is active again.',
};

/**
 * The toast after a status change: one short sentence naming the mistake that moved, "2…c4?? marked
 * as mastered." The mistake shown next (`next`) is no longer named (text policy: one short sentence).
 */
export function statusToastText(action: StatusAction, moved: string, next?: string): string {
  return `${moved} ${DONE_TEXT[action]}`;
}

interface Snapshot {
  status: MistakeStatus;
  ignoreReason?: Mistake['ignoreReason'];
  snoozedUntil?: number;
}

const snapshot = (m: Mistake): Snapshot => ({ status: m.status, ignoreReason: m.ignoreReason, snoozedUntil: m.snoozedUntil });

/** Puts a mistake back the way it was (status, reason, and the remaining snooze). */
function restoreSnapshot(id: string, s: Snapshot): Promise<void> {
  const left = s.snoozedUntil !== undefined ? (s.snoozedUntil - Date.now()) / DAY_MS : 0;
  return store.setMistakeStatus(id, s.status, {
    ...(s.status === 'ignored' ? { reason: s.ignoreReason ?? 'other' } : {}),
    ...(left > 0 ? { snoozeDays: left } : {}),
  });
}

export interface ChangeStatusOptions {
  /** Runs once the status is saved; returns the mistake shown next, which the toast names. */
  after?(m: Mistake, viaKeyboard: boolean): Mistake | undefined | void;
  /** Runs after Undo put the old status back. */
  undone?(m: Mistake): void;
  /** Started from the keyboard (see fromKeyboard): focus moves to the toast's Undo button. */
  viaKeyboard?: boolean;
  /** Where focus goes when the toast closes while holding focus (default: <main>). */
  returnFocus?(): HTMLElement | null;
}

/**
 * Changes a mistake's status and shows an Undo toast. Resolves false when saving failed (the error
 * toast is already shown by runAction).
 */
export async function changeStatus(m: Mistake, action: StatusAction, opts: ChangeStatusOptions = {}): Promise<boolean> {
  const before = snapshot(m);
  const viaKeyboard = opts.viaKeyboard ?? false;
  const ok = await runAction(() =>
    action === 'mastered' ? store.setMistakeStatus(m.id, 'mastered')
    : action === 'repertoire' ? store.setMistakeStatus(m.id, 'ignored', { reason: 'repertoire' })
    : action === 'snooze' ? store.setMistakeStatus(m.id, 'active', { snoozeDays: SNOOZE_DAYS })
    : store.setMistakeStatus(m.id, 'active'),
  );
  if (!ok) return false;
  const next = opts.after?.(m, viaKeyboard) ?? undefined;
  toast(
    'success',
    statusToastText(action, habitLabel(m), next ? habitLabel(next) : undefined),
    { label: 'Undo', run: () => void runAction(() => restoreSnapshot(m.id, before)).then(done => done && opts.undone?.(m)) },
    { focusAction: viaKeyboard, ...(opts.returnFocus ? { returnFocus: opts.returnFocus } : {}) },
  );
  return true;
}

/** A button pressed with Enter or Space has no pointer position: its click event has detail 0. */
export const fromKeyboard = (e: MouseEvent): boolean => e.detail === 0;
