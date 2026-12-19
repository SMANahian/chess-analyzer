// Practice when nothing is being asked, as OpenMoves' StudyEnd: the starting position, and beside it one
// card that says why, with the way on. The running job's card follows it.
import type { ComponentChildren, JSX } from 'preact';
import { START_FEN } from '../../core/chess';
import { Board } from '../components/Board';
import { BoardPage } from '../components/BoardPage';
import { ProgressCard } from '../components/ProgressCard';
import * as store from '../../state/store';
import { PracticeSide, type PracticeSideProps } from './PracticeSide';

export interface PracticeEndProps extends PracticeSideProps {
  /** The card's heading; none while the session is being built. */
  title?: string;
  /** One line under the heading. */
  line?: string;
  /** The buttons (EndActions, SessionLinks). */
  children?: ComponentChildren;
}

export function PracticeEnd({ title, line, children, ...side }: PracticeEndProps): JSX.Element {
  const s = store.settings.value;
  const self = store.selfProfile.value;
  const own = side.kind !== 'prep' && side.kind !== 'one-prep';
  return (
    <BoardPage
      class="practice-page"
      side={<PracticeSide {...side} />}
      board={<Board fen={START_FEN} coordinates={s.coordinates} label="Chess board, starting position." />}
      panel={
        <>
          <section
            class="card drill-task practice-end"
            aria-labelledby={title ? 'task-heading' : undefined}
            aria-busy={title ? undefined : 'true'}
          >
            {title ? (
              <h2 id="task-heading" tabIndex={-1} ref={focusHeading}>
                {title}
              </h2>
            ) : null}
            {line ? <p role="status">{line}</p> : null}
            {children}
          </section>
          {own && self ? <ProgressCard profileId={self.id} /> : null}
        </>
      }
    />
  );
}

/** The card's buttons in a row. */
export function EndActions({ children }: { children: ComponentChildren }): JSX.Element {
  return <div class="row-actions session-actions">{children}</div>;
}

/** The heading takes focus when nothing else has it (the finished session's Next button is gone). */
function focusHeading(node: HTMLElement | null): void {
  if (node && document.activeElement === document.body) node.focus({ preventScroll: true });
}
