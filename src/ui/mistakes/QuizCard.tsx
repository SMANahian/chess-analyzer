// The Quiz card (spec §4.5.8; OM src/practice/GameQuiz.tsx, OM:57–59): unscored, every answer checked
// through store.submitMove (never gradeCard, so no review is written). Correct and playable answers can
// advance automatically; the timer pauses while focus or the pointer is inside the card.
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { MoveVerdict } from '../../core/types';
import * as store from '../../state/store';
import { Badge } from '../components/Badge';
import { colorName, moveLabel, sideToMove } from '../components/format';
import { MoveInput } from '../components/MoveInput';
import { focusIfIdle, usedKeyboardLast } from '../components/keyboard';
import { useAutoAdvance } from '../components/useAutoAdvance';
import { advanceMs, autoNextText, betterMoves } from './mistakesView';

export const QUIZ_TITLE_ID = 'quiz-title';

export type QuizPhase =
  | { phase: 'await' }
  | { phase: 'checking'; uci: string; typed: boolean; slow: boolean }
  | { phase: 'result'; uci: string; typed: boolean; verdict: Exclude<MoveVerdict, { kind: 'unknown' }> }
  | { phase: 'failed'; uci: string; typed: boolean };

export interface QuizCardProps {
  /** The mistake shown (resets the card). */
  positionKey: string;
  /** The position asked about. */
  fen: string;
  /** The better move and the other good ones, for "Better: …" after a wrong answer (two at most). */
  best: string;
  others: readonly string[];
  state: QuizPhase;
  onMove(uci: string): void;
  onTryAgain(): void;
  onNext(): void;
  /** The last mistake of the list. */
  last: boolean;
  /** More mistakes may still arrive (the analysis is running). */
  waiting: boolean;
  onRestart(): void;
}

export function QuizCard(props: QuizCardProps): JSX.Element {
  const { positionKey, fen, best, others, state, onMove, onTryAgain, onNext, last, waiting, onRestart } = props;
  const s = store.settings.value;
  const [paused, setPaused] = useState({ focus: false, pointer: false });
  const tryAgain = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const good = state.phase === 'result' && (state.verdict.kind === 'correct' || state.verdict.kind === 'low-confidence');
  const auto = good && s.autoNext && !last;
  const delay = advanceMs(s.advanceDelay);
  useAutoAdvance(auto && !paused.focus && !paused.pointer ? delay : null, onNext);

  const wrong = state.phase === 'result' && (state.verdict.kind === 'habit' || state.verdict.kind === 'wrong');
  const typedWrong = wrong && state.typed;
  useEffect(() => {
    if (typedWrong) tryAgain.current?.focus();
  }, [typedWrong, positionKey]);
  // A typed answer's field goes away with the verdict: focus moves to the heading, so Enter goes on.
  const typedGood = good && state.typed;
  useEffect(() => {
    if (typedGood) document.getElementById(QUIZ_TITLE_ID)?.focus({ preventScroll: true });
  }, [typedGood, positionKey]);
  // The next mistake (or Try again) asks again: a keyboard user who was answering gets the field back.
  const asking = state.phase === 'await';
  useEffect(() => {
    if (asking && usedKeyboardLast()) focusIfIdle(input.current, card.current);
  }, [asking, positionKey]);

  const side = colorName(sideToMove(fen));
  let title = `${side} to move`;
  let tone = '';
  // Short lines under the heading, as in OpenMoves ("In your repertoire · Bc4"): the moves in bold.
  const lines: { key: string; body: ComponentChildren }[] = [];
  const say = (key: string, body: ComponentChildren = key): void => void lines.push({ key, body });
  if (state.phase === 'checking') {
    if (state.slow) say(`Checking ${moveLabel(fen, state.uci)}…`);
  } else if (state.phase === 'failed') {
    say('Couldn’t check that move. Try another.');
  } else if (state.phase === 'result') {
    const move = moveLabel(fen, state.uci);
    const v = state.verdict;
    if (v.kind === 'correct') {
      title = `Correct · ${move}`;
      tone = 'quiz-correct';
    } else if (v.kind === 'low-confidence') {
      title = `Playable · ${move}`;
      tone = 'quiz-playable';
      say('best', <>Best: <strong class="move">{moveLabel(fen, best)}</strong>.</>);
    } else {
      title = `Incorrect · ${move}`;
      tone = 'quiz-wrong';
      const [first, second] = betterMoves(fen, best, others);
      if (v.kind === 'habit') say('Your usual move.');
      say(
        'better',
        <>
          Better: <strong class="move">{first}</strong>
          {second ? (
            <>
              {' or '}
              <strong class="move">{second}</strong>
            </>
          ) : null}
          .
        </>,
      );
    }
    if (good) {
      if (last) say(waiting ? 'Waiting for more mistakes…' : 'Last mistake.');
      else if (auto) say(autoNextText(delay));
    }
  }

  return (
    <section
      ref={card}
      class="card quiz-card"
      aria-labelledby={QUIZ_TITLE_ID}
      onFocusIn={() => setPaused(p => ({ ...p, focus: true }))}
      onFocusOut={e => {
        const next = e.relatedTarget;
        if (!(next instanceof Node && e.currentTarget.contains(next))) setPaused(p => ({ ...p, focus: false }));
      }}
      onPointerEnter={() => setPaused(p => ({ ...p, pointer: true }))}
      onPointerLeave={() => setPaused(p => ({ ...p, pointer: false }))}
    >
      <div>
        <Badge tone="new">Unscored</Badge>
      </div>
      <div class="quiz-live" aria-live="polite">
        <h2 id={QUIZ_TITLE_ID} class={tone || undefined} tabIndex={-1}>
          {title}
        </h2>
        {lines.map(line => (
          <p class="quiz-text" key={line.key}>
            {line.body}
          </p>
        ))}
      </div>
      {state.phase === 'await' || state.phase === 'checking' || state.phase === 'failed' ? (
        <MoveInput fen={fen} onSubmit={onMove} readOnly={state.phase === 'checking'} busy={state.phase === 'checking'} inputRef={input} />
      ) : null}
      {wrong ? (
        <button ref={tryAgain} type="button" class="btn primary block" onClick={onTryAgain}>
          Try again
        </button>
      ) : null}
      {good && last && !waiting ? (
        <button type="button" class="btn block" onClick={onRestart}>
          Restart quiz
        </button>
      ) : null}
    </section>
  );
}
