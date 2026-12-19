// The board pages' layout (Practice, Mistakes, Scout, Openings), as on Lichess's analysis board: a
// column left of the board, the board in the middle (sticky, the same size in the same place on every
// page) and a column on its right. Phones get one column: the board, the right column, the left one.
// Styles: styles/layout.css (.board-page).
import type { ComponentChildren, JSX } from 'preact';

export interface BoardPageProps {
  /** Left of the board: the page's title, its mode switch and its setup (games, filters, settings). */
  side: ComponentChildren;
  /** The board and what belongs under it (the line, ‹ ›). */
  board: ComponentChildren;
  /** Right of the board: what the board asks or shows (the question, the list). */
  panel: ComponentChildren;
  class?: string;
}

export function BoardPage({ side, board, panel, class: cls }: BoardPageProps): JSX.Element {
  return (
    <div class={cls ? `board-page ${cls}` : 'board-page'}>
      <div class="board-side">{side}</div>
      <div class="board-col sticky">{board}</div>
      <div class="panel-col">{panel}</div>
    </div>
  );
}

/** The page's title, with what switches the whole page under it (Learn | Quiz). */
export function PageHead({ title, children }: { title: ComponentChildren; children?: ComponentChildren }): JSX.Element {
  return (
    <div class="page-head">
      <h1>{title}</h1>
      {children}
    </div>
  );
}

export interface LineNavProps {
  /** null: at the start. */
  onPrev: (() => void) | null;
  /** null: at the end. */
  onNext: (() => void) | null;
}

/** ‹ › under the board: one move back or forward along the line shown. Keys: ← →. */
export function LineNav({ onPrev, onNext }: LineNavProps): JSX.Element {
  return (
    <div class="line-nav">
      <button type="button" class="btn xs step" aria-label="Previous move" title="Previous move (←)" disabled={!onPrev} onClick={() => onPrev?.()}>
        ‹
      </button>
      <button type="button" class="btn xs step" aria-label="Next move" title="Next move (→)" disabled={!onNext} onClick={() => onNext?.()}>
        ›
      </button>
    </div>
  );
}
