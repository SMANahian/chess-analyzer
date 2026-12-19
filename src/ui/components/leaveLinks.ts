// Links that leave a running practice session: the shell's (brand, tabs, Your data, footer) and
// Practice's own (the other kinds of session). A click asks shellSlots.leaveGuard first, which answers
// with the leave dialog once the answers given so far are saved.
import type { JSX } from 'preact';
import { navigate } from '../router';
import { inAppTarget, isPlainLeftClick } from './shell';
import { leaveGuard, type LeaveGuard } from './shellSlots';

/** The leave guard that is asking right now, so a second click doesn't ask twice. */
let guarding: LeaveGuard | null = null;

/**
 * A click handler for a container of links. Plain left clicks only: modifier clicks keep their native
 * behaviour, and links that open a new tab or leave the app are never held back.
 */
export function guardLinks(e: JSX.TargetedMouseEvent<HTMLElement>): void {
  const guard = leaveGuard.peek();
  if (!guard || !isPlainLeftClick(e) || !(e.target instanceof Element)) return;
  const link = e.target.closest('a[href]');
  const to = link ? inAppTarget({ href: link.getAttribute('href'), target: link.getAttribute('target') }) : null;
  if (!to) return;
  e.preventDefault();
  if (guarding === guard) return;
  guarding = guard;
  new Promise<boolean>(resolve => resolve(guard(to)))
    .catch((err: unknown) => {
      // A broken guard must not trap the user on the page.
      console.error('Leave guard failed', err);
      return true;
    })
    .then(leave => {
      if (leave) navigate(to);
    })
    .finally(() => {
      if (guarding === guard) guarding = null;
    });
}
