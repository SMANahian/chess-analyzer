// Slots the app shell renders and feature pages fill (spec §2.3, §3.2, §3.4). They hold data, not JSX,
// so the shell never renders stale elements and nothing sets state during render.
import { signal, type Signal } from '@preact/signals';

/** The session topbar's controls while a practice session runs (P2 sets it in useLayoutEffect, clears it on unmount). */
export interface SessionBar {
  /** The session kind only: 'Review', 'Learn', 'Extra practice', 'One position', 'Prep drill vs Club rival'. */
  label: string;
  /** The example profile: the chip reads "Example · Review". */
  example: boolean;
  /** Board sounds are on (the toggle's aria-pressed). */
  sound: boolean;
  onToggleSound(): void;
  /** End session; left out once the session is complete (its card has Finish), which hides the button. */
  onEnd?(): void;
}

/**
 * Asked before a shell link (header, tabs, Your data, footer; plain left clicks only) leaves the page.
 * Resolves true to follow the link. P2 sets it while a session has answers that aren't complete.
 */
export type LeaveGuard = (href: string) => Promise<boolean>;

/** A one-off line at the top of <main> on the page at `path` ("Session ended. 3 of 10 positions practiced."). */
export interface PageNote {
  text: string;
  /** Route path the note belongs to (Route.path, e.g. '/'); the shell clears it on the next path change. */
  path: string;
}

export const sessionBar: Signal<SessionBar | null> = signal(null);
export const leaveGuard: Signal<LeaveGuard | null> = signal(null);
export const pageNote: Signal<PageNote | null> = signal(null);
