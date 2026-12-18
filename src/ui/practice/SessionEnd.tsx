// The completion card: shown when a round runs out. Finish goes back where the session started; the
// remaining session buttons follow with fresh counts; ▸ This session lists each position's result.
import type { JSX } from 'preact';
import type { Mistake } from '../../core/types';
import { isPlainLeftClick } from '../components/shell';
import { habitLabel } from '../components/leakView';
import { nextDueText, TALLY_LABELS, type Schedule, type Tally } from '../components/trainFlow';
import { navigate } from '../router';
import { unlockForSession } from '../sound';
import * as store from '../../state/store';
import { sessionButtons } from './practiceView';
import { dueLine } from './session/dueLine';
import type { SessionKind } from './sessionQueue';

export interface PositionResult {
  mistake: Mistake;
  /** By the first attempt. */
  tally: Tally;
  /** The latest saved outcome (a graded retry replaces a first look). */
  schedule: Schedule;
}

export interface SessionEndProps {
  kind: SessionKind;
  results: readonly PositionResult[];
  now: number;
  onFinish(): void;
}

export function SessionEnd({ kind, results, now, onFinish }: SessionEndProps): JSX.Element {
  const own = kind !== 'prep' && kind !== 'one-prep';
  const counts = store.practiceCounts.value;
  const s = store.settings.value;
  const options = { sessionSize: s.sessionSize, newPerDay: s.newPerDay, newToday: store.newToday.value };
  const links = own ? sessionButtons(counts, options) : [];
  return (
    <section class="card drill-task session-complete" aria-labelledby="task-heading">
      <h1 id="task-heading">{kind === 'review' ? 'Review complete' : 'Session complete'}</h1>
      {own ? <p class="muted">{dueLine(counts, now)}</p> : null}
      <button type="button" class="btn primary" autoFocus onClick={onFinish}>
        Finish
      </button>
      {links.length > 0 ? (
        <div class="row-actions session-actions">
          {links.map(l => (
            <a
              key={l.href}
              class="btn"
              href={l.href}
              onClick={e => {
                unlockForSession();
                if (!isPlainLeftClick(e)) return;
                // The finished session doesn't stay in history.
                e.preventDefault();
                navigate(l.href, { replace: true });
              }}
            >
              {l.label}
              <span aria-hidden="true"> →</span>
            </a>
          ))}
        </div>
      ) : null}
      {results.length > 0 ? (
        <details class="session-rows">
          <summary>This session ({results.length})</summary>
          <ul>
            {results.map(r => (
              <li key={r.mistake.id}>
                <span class="session-row-move">{habitLabel(r.mistake)}</span>
                <span class="session-row-opening">{r.mistake.openingName ?? 'Unnamed line'}</span>
                <span class={`session-row-tally tally-${r.tally}`}>{TALLY_LABELS[r.tally]}</span>
                <span class="session-row-due">{nextDueText(r.schedule, now)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
