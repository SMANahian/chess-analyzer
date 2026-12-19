// The buttons that start a kind of session ("Review 6 positions →", "Learn 5 of 31 new positions →"),
// OpenMoves' start buttons: one of them filled.
import type { JSX } from 'preact';
import { guardLinks } from '../components/leaveLinks';
import { isPlainLeftClick } from '../components/shell';
import { navigate, route } from '../router';
import { unlockForSession } from '../sound';
import * as store from '../../state/store';
import { sessionButtons, type SessionButton } from './practiceView';
import type { SessionKind } from './sessionQueue';

/** The sessions on offer now, with the current counts and settings. */
export function useSessionButtons(): SessionButton[] {
  const s = store.settings.value;
  return sessionButtons(store.practiceCounts.value, { sessionSize: s.sessionSize, newPerDay: s.newPerDay, newToday: store.newToday.value });
}

/** A link from a card with nothing to ask replaces the session in history (#/train), except on Practice's own page. */
export const replacesSession = (): boolean => route.peek().name === 'train';

/** The button a running session of `kind` is (none for a mixed session, one position or a prep drill). */
export function buttonOf(kind: SessionKind | undefined): SessionButton['kind'] | undefined {
  switch (kind) {
    case 'review':
    case 'learn':
    case 'extra':
      return kind;
    case 'learn-more':
      return 'more';
    default:
      return undefined;
  }
}

export interface SessionLinksProps {
  buttons: readonly SessionButton[];
  /** The one filled button. */
  filled?: SessionButton['kind'];
  /** The finished session doesn't stay in history. */
  replace?: boolean;
}

export function SessionLinks({ buttons, filled, replace = false }: SessionLinksProps): JSX.Element {
  return (
    // A running session asks before one of these replaces it (the leave dialog).
    <div class="row-actions session-actions" onClick={guardLinks}>
      {buttons.map(b => (
        <a
          key={b.kind}
          class={b.kind === filled ? 'btn filled' : 'btn'}
          href={b.href}
          onClick={e => {
            unlockForSession();
            if (!replace || !isPlainLeftClick(e)) return;
            e.preventDefault();
            navigate(b.href, { replace: true });
          }}
        >
          {b.label}
          <span aria-hidden="true"> →</span>
        </a>
      ))}
    </div>
  );
}
