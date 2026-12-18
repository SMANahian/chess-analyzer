// The task card (`section.card.drill-task`): the context badge, the heading (#task-heading, the page's
// one h1), at most one line under it, then the action: hint buttons and the move field, or Next.
import type { JSX, RefObject } from 'preact';
import { useState } from 'preact/hooks';
import { Badge } from '../components/Badge';
import { LineView } from '../components/LineView';
import { MoveInput } from '../components/MoveInput';
import { NextButton } from '../components/NextButton';
import { ProgressBar } from '../components/Progress';
import { Spinner } from '../components/Spinner';
import { scheduleText, type Schedule } from '../components/trainFlow';
import { answerShown, currentTurn, doneLine, type CardAction, type CardState } from './session/cardMachine';
import { badgeOf, doneFact, headingOf, lineOf, type TaskContext } from './session/taskView';

export type NextLabel = 'Next' | 'See results' | 'Finish';

export interface TaskCardProps {
  s: CardState;
  ctx: TaskContext;
  /** What finishing the card did to the schedule (done only). */
  schedule: Schedule | null;
  now: number;
  nextLabel: NextLabel;
  /** Moves shown so far by a running replay or refutation. */
  progress: { label: string; value: number; max: number } | null;
  /** Next's page-wide keys are off (a dialog or the settings are open). */
  keysSuspended: boolean;
  send(a: CardAction): void;
  onNext(): void;
  inputRef: RefObject<HTMLInputElement>;
  nextRef: RefObject<HTMLDivElement>;
  /** The card itself (the focus scope for the move field and Next). */
  cardRef: RefObject<HTMLElement>;
}

export function TaskCard({ s, ctx, schedule, now, nextLabel, progress, keysSuspended, send, onNext, inputRef, nextRef, cardRef }: TaskCardProps): JSX.Element {
  const { phase, spec } = s;
  const done = phase.k === 'done';
  const badge = badgeOf(s, ctx);
  const heading = headingOf(s);
  const line = lineOf(s, ctx);
  const turn = currentTurn(s);
  // A wrong move's 600 ms flash keeps the controls in place (disabled), so nothing jumps and a typed
  // move keeps focus; the habit's flash leads to the refutation, which hides them.
  const flashBack = phase.k === 'flash' && phase.then !== 'refute';
  const onTurn = turn !== undefined && (phase.k === 'turn' || (flashBack && phase.then === 'turn'));
  const asking = phase.k === 'ask' || phase.k === 'checking' || (flashBack && phase.then === 'ask');
  const busy = phase.k === 'checking' || phase.k === 'flash';
  const opening = s.item.card.mistake.openingName;

  // Hint buttons: questions and warm-up turns, until the move is shown.
  const hintLevel = onTurn ? s.turn.help : s.attempt.help;
  const showHints = (onTurn && !s.turn.shown) || (asking && !answerShown(s));
  // Move entry: the question (5, 7–12, 17, 18) and every warm-up turn (15, 16), so a turn can be played
  // without a pointer: the board takes no keys (WCAG 2.1.1).
  const entryFen = onTurn && turn ? turn.fen : spec.fen;
  const showEntry = asking || onTurn;
  const continuation = done && !ctx.prep && s.verdict?.kind !== 'low-confidence' ? doneLine(s) : [];
  const doneText = done ? [doneFact(s, ctx), schedule && !ctx.prep ? scheduleText(schedule, now) : ''].filter(Boolean).join(' · ') : '';

  return (
    <section
      class="card drill-task"
      aria-labelledby="task-heading"
      ref={cardRef}
      data-short-id={s.item.card.mistake.shortId}
      data-phase={phase.k}
      data-retry={s.item.retry ?? undefined}
    >
      {/* The live region holds the task only: the controls below stay out of it, so typing
          (the Play button appearing) or a phase change doesn't read out buttons. */}
      <div class="drill-live" aria-live="polite">
        <div class="drill-context">
          <Badge tone={badge.tone}>{badge.text}</Badge>
          {badge.extra ? <span>{badge.extra}</span> : null}
          {done && opening ? <span title={opening}>{opening}</span> : null}
        </div>
        <h1 id="task-heading" class={heading.tone === 'learned' ? 'learned-text' : heading.tone === 'playable' ? 'playable-text' : undefined}>
          {heading.text}
        </h1>
        {line ? (
          <p class={`drill-line-text ${line.tone === 'error' ? 'error' : 'muted'}`} role={line.tone === 'status' ? 'status' : undefined}>
            {line.spinner ? <Spinner label="" size={16} /> : null}
            {line.text}
          </p>
        ) : null}
        {/* Right under the heading, as OpenMoves' "Next review …" (OM src/practice/Trainer.tsx:684). */}
        {doneText ? <p class="muted schedule">{doneText}</p> : null}
      </div>
      {progress ? <ProgressBar class="replay-progress" value={progress.value} max={progress.max} label={progress.label} /> : null}
      {phase.k === 'ask' && s.feedback?.k === 'habit' ? (
        <button type="button" class="link watch-again" title="Watch the refutation again" onClick={() => send({ type: 'watch-refutation' })}>
          <span aria-hidden="true">↻</span> Watch again
        </button>
      ) : null}
      {done ? (
        <>
          {continuation.length > 1 ? (
            <LineView
              startFen={spec.fen}
              ucis={continuation}
              current={s.lineIndex}
              onSelect={index => send({ type: 'line', index })}
              lead="best"
              label="How it continues"
              maxPlies={6}
            />
          ) : null}
          <div class="drill-next" ref={nextRef}>
            <NextButton class="btn primary" onClick={onNext} positionKey={`${s.seq}`} suspended={keysSuspended} title="Next position">
              {nextLabel}
              {nextLabel === 'Finish' ? null : <span aria-hidden="true"> →</span>}
            </NextButton>
          </div>
        </>
      ) : (
        <>
          {showHints ? (
            <div class="row-actions">
              <button
                type="button"
                class="btn"
                title={hintLevel === 0 ? 'Hint (H)' : 'Show move (H)'}
                aria-keyshortcuts="H"
                onClick={() => send({ type: 'hint' })}
                disabled={busy}
              >
                {hintLevel === 0 ? 'Hint' : 'Show move'}{' '}
                <kbd class="kbd-hint" aria-hidden="true">
                  H
                </kbd>
              </button>
              {hintLevel === 0 ? (
                <button type="button" class="btn ghost" onClick={() => send({ type: 'show' })} disabled={busy}>
                  Show move
                </button>
              ) : null}
            </div>
          ) : null}
          {showEntry ? (
            <MoveEntry
              key={`${s.seq}:${entryFen}`}
              fen={entryFen}
              busy={busy}
              checking={phase.k === 'checking'}
              inputRef={inputRef}
              onSubmit={uci => send({ type: 'move', uci })}
            />
          ) : null}
        </>
      )}
    </section>
  );
}

/** The compact move field; on coarse pointers it waits behind a "Type a move" link. */
interface MoveEntryProps {
  fen: string;
  /** Not accepting a move right now (checking, or the flash): read-only, so focus stays. */
  busy: boolean;
  /** The engine is judging the move (aria-busy). */
  checking: boolean;
  inputRef: RefObject<HTMLInputElement>;
  onSubmit(uci: string): void;
}

function MoveEntry({ fen, busy, checking, inputRef, onSubmit }: MoveEntryProps): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <div class={`move-entry${open ? ' open' : ''}`}>
      <button
        type="button"
        class="link move-entry-reveal"
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => inputRef.current?.focus());
        }}
      >
        Type a move
      </button>
      <MoveInput fen={fen} compact readOnly={busy} busy={checking} inputRef={inputRef} onSubmit={onSubmit} />
    </div>
  );
}
