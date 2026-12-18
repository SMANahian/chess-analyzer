// A small engine score from the viewer's side ("+0.31", "−1.20", "#3"), as in OpenMoves' branch panel.
// Screen readers hear words ("about equal for you"), never a bare number.
import type { JSX } from 'preact';
import { scoreForColor } from '../../core/winrate';
import type { Color, Score } from '../../core/types';
import { evalWords, scoreFor } from './format';

export interface EvalChipProps {
  /** Side-to-move score. */
  score: Score;
  sideToMove: Color;
  /** Whose side the number is from (the user, or the scouted player). */
  viewer: Color;
  /** Colors the chip by our verdict on the move it belongs to. */
  grade?: 'best' | 'dubious' | 'bad';
  /** Not evaluated yet: shows "…". */
  pending?: boolean;
  title?: string;
}

/** The chip's text and spoken name: "+0.31" / "Engine: +0.31, about equal"; mates are spoken in words only. */
export function evalChipText(score: Score, sideToMove: Color, viewer: Color): { text: string; spoken: string } {
  const text = scoreFor(score, sideToMove, viewer);
  const words = evalWords(scoreForColor(score, sideToMove, viewer));
  return { text, spoken: score.mate !== undefined ? `Engine: ${words}` : `Engine: ${text}, ${words}` };
}

export function EvalChip({ score, sideToMove, viewer, grade, pending = false, title }: EvalChipProps): JSX.Element {
  const cls = `eval-chip${grade ? ` q-${grade}` : ''}${pending ? ' pending' : ''}`;
  if (pending) {
    return (
      <span class={cls} title={title} role="img" aria-label="Evaluation pending">
        …
      </span>
    );
  }
  const { text, spoken } = evalChipText(score, sideToMove, viewer);
  return (
    <span class={cls} title={title ?? `Engine: ${text}`} role="img" aria-label={spoken}>
      {text}
    </span>
  );
}
