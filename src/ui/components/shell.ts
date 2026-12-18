// Pure rules of the app shell, kept out of app.tsx so they can be unit-tested.
import type { Route } from '../router';

/** Query params whose page focuses its own target after navigation. */
const SELF_FOCUS_QUERY = ['games', 'settings', 'deleted'] as const;

/**
 * Whether a navigation from `prev` to `next` moves focus to <main> (and scrolls to the top). Not when
 * the path is unchanged (only the query changed), when the Mistakes selection changes (leaks → leaks),
 * when a Scout report replaces its own selection, or when the target page focuses its own target
 * (`?games=`, `?settings=`, `?deleted=`).
 */
export function focusesMain(prev: Route, next: Route): boolean {
  if (prev.path === next.path) return false;
  if (prev.name === 'leaks' && next.name === 'leaks') return false;
  if (prev.name === 'scout' && next.name === 'scout' && prev.id === next.id) return false;
  return !SELF_FOCUS_QUERY.some(key => key in next.query);
}

export interface UpdatePromptState {
  /** A new service worker is waiting (store.updateAvailable is set). */
  available: boolean;
  /** Closed by the user during this page load. */
  dismissed: boolean;
  busy: boolean;
  otherTabBusy: boolean;
  /** A practice session runs (shellSlots.sessionBar is set): reloading would drop it. */
  sessionActive: boolean;
}

/** The "new version" prompt shows only while nothing would be lost by reloading. */
export function updatePromptVisible(s: UpdatePromptState): boolean {
  return s.available && !s.dismissed && !s.busy && !s.otherTabBusy && !s.sessionActive;
}

/** The four tools in the header; Your data and Help are links, not tabs. */
export type ToolTab = 'practice' | 'mistakes' | 'openings' | 'scout';

/** The tab marked current for a route: a prep drill (#/train?scout=) belongs to Scout. */
export function toolTabOf(r: Pick<Route, 'name' | 'query'>): ToolTab | null {
  switch (r.name) {
    case 'home':
      return 'practice';
    case 'train':
      return r.query.scout ? 'scout' : 'practice';
    case 'leaks':
      return 'mistakes';
    case 'openings':
      return 'openings';
    case 'scout':
      return 'scout';
    default:
      return null;
  }
}

/** The Practice tab's count of due reviews: hidden at 0, "99+" above 99. */
export function tabCountText(due: number): string | null {
  if (!Number.isFinite(due) || due < 1) return null;
  return due > 99 ? '99+' : String(Math.floor(due));
}

/** The tab's accessible name while it shows a count: "Practice, 4 due" (null without a count). */
export function tabCountName(label: string, due: number): string | null {
  return tabCountText(due) === null ? null : `${label}, ${Math.floor(due)} due`;
}

/** The count's width class (layout.css picks the tray's one-column step by it): one digit, two, or "99+". */
export function tabCountSize(text: string): 's' | 'm' | 'l' {
  return text.length <= 1 ? 's' : text.length === 2 ? 'm' : 'l';
}

/** The parts of a click that decide whether the shell may handle it (a MouseEvent, or a fake in tests). */
export interface ClickLike {
  button: number;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  defaultPrevented: boolean;
}

/** A plain left click: modifier clicks (new tab, new window, download) keep their native behaviour. */
export function isPlainLeftClick(e: ClickLike): boolean {
  return e.button === 0 && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.defaultPrevented;
}

/**
 * The in-app hash a shell link goes to ('#/leaks'), or null for links that don't leave the page: other
 * origins, files shipped with the build and links that open a new tab.
 */
export function inAppTarget(link: { href: string | null; target?: string | null }): string | null {
  if (!link.href || (link.target && link.target !== '_self')) return null;
  return link.href.startsWith('#/') ? link.href : null;
}
