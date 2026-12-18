// "← Prev · Mistake 1 of 37 · Next →" above the board (spec §4.5.2; OM src/practice/DepartureBoard.tsx:216
// position-nav). Next is the screen's only NextButton: → and Enter anywhere, ↓ and Space inside the
// workspace (spec §8.2). Both ends use aria-disabled, so the buttons keep their place in the Tab order.
import type { JSX } from 'preact';
import { formatCount } from '../components/format';
import { NextButton } from '../components/NextButton';

export interface PositionNavProps {
  /** 0-based index of the shown mistake in the list, −1 when it isn't in the list. */
  index: number;
  total: number;
  onPrev(): void;
  onNext(): void;
  /** The mistake shown (resets the held-Space guard of Next). */
  positionKey?: string;
  /** Next stays live on the last item (Quiz while analyzing: more mistakes may arrive). */
  nextOnLast?: boolean;
}

/** "Mistake 1 of 37", or what the nav says when the shown mistake isn't in the list. */
export function positionText(index: number, total: number): string {
  if (index >= 0) return `Mistake ${formatCount(index + 1)} of ${formatCount(total)}`;
  return total > 0 ? 'Not in this list' : 'No mistakes';
}

export function PositionNav({ index, total, onPrev, onNext, positionKey, nextOnLast = false }: PositionNavProps): JSX.Element {
  const atFirst = index <= 0;
  const atLast = total === 0 || (index >= total - 1 && !nextOnLast);
  return (
    <nav class="position-nav" aria-label="Mistake navigation">
      <button
        type="button"
        class="btn ghost"
        aria-label="Previous mistake"
        aria-disabled={atFirst ? 'true' : undefined}
        title="Previous mistake (←)"
        onClick={() => {
          if (!atFirst) onPrev();
        }}
      >
        <span aria-hidden="true">←</span> Prev
      </button>
      <strong class="position-count" aria-live="polite">
        {positionText(index, total)}
      </strong>
      <NextButton
        class={atLast ? 'btn' : 'btn primary'}
        aria-label="Next mistake"
        title="Next mistake"
        aria-disabled={atLast ? 'true' : undefined}
        keys={['ArrowRight', 'Enter']}
        scopedKeys={{ selector: '.review-workspace', keys: ['ArrowDown', ' '] }}
        positionKey={positionKey}
        onClick={() => {
          if (!atLast) onNext();
        }}
      >
        Next <span aria-hidden="true">→</span>
      </NextButton>
    </nav>
  );
}
