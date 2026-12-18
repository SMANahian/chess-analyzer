// Progress bars (spec §5.5 `.progress`): a plain bar with a value, and the stacked "learned" bar of the
// Practice overview and Scout cards (ported from OpenMoves' SlotCard LearnBar).
import type { JSX } from 'preact';
import { plural } from './format';

export interface ProgressBarProps {
  /** Done so far; null shows an indeterminate bar. */
  value: number | null;
  max: number;
  /** Accessible name ("Moves replayed", "Refutation", "Analysis progress"). */
  label: string;
  class?: string;
}

const share = (part: number, total: number): number => (total > 0 ? Math.min(100, Math.max(0, (part / total) * 100)) : 0);

export function ProgressBar({ value, max, label, class: cls }: ProgressBarProps): JSX.Element {
  const known = value !== null;
  return (
    <div
      class={`progress${known ? '' : ' indeterminate'}${cls ? ` ${cls}` : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={known ? 0 : undefined}
      aria-valuemax={known ? max : undefined}
      aria-valuenow={known ? Math.min(max, Math.max(0, value)) : undefined}
    >
      <div class="progress-fill" style={known ? { width: `${share(value, max)}%` } : undefined} />
    </div>
  );
}

export interface LearnBarProps {
  /** Reviewed and not due. */
  upToDate: number;
  due: number;
  /** All trainable positions (the rest are new). */
  total: number;
}

/** "12 of 40 up to date, 4 due" as the bar's name. */
export const learnBarLabel = ({ upToDate, due, total }: LearnBarProps): string =>
  `${upToDate} of ${plural(total, 'position')} up to date, ${due} due`;

/** Green for up to date, amber for due, the track for new positions. */
export function LearnBar(props: LearnBarProps): JSX.Element {
  const { upToDate, due, total } = props;
  return (
    <div class="progress stacked" role="img" aria-label={learnBarLabel(props)}>
      <div class="progress-fill" style={{ width: `${share(upToDate, total)}%` }} />
      <div class="progress-fill due" style={{ width: `${share(due, total)}%` }} />
    </div>
  );
}
