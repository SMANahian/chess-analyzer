// Slots the app shell renders and pages fill. They hold data, not JSX, so the shell never renders
// stale elements and nothing sets state during render.
import { signal, type Signal } from '@preact/signals';

/** The page's own controls in the header: the sound switch on Practice. */
export interface PageControls {
  /** Board sounds are on (the toggle's aria-pressed). */
  sound: boolean;
  onToggleSound(): void;
}

/**
 * Asked before a shell link (header, tabs, Your data, footer; plain left clicks only) leaves the page.
 * Resolves true to follow the link. Practice sets it while a position waits to be repeated.
 */
export type LeaveGuard = (href: string) => Promise<boolean>;

/** A one-off line at the top of <main> on the page at `path` ("Club rival removed."). */
export interface PageNote {
  text: string;
  /** Route path the note belongs to (Route.path, e.g. '/'); the shell clears it on the next path change. */
  path: string;
}

export const pageControls: Signal<PageControls | null> = signal(null);
export const leaveGuard: Signal<LeaveGuard | null> = signal(null);
export const pageNote: Signal<PageNote | null> = signal(null);
