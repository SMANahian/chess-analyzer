// The board pages' layout (Practice, Mistakes, Scout, Openings), as on Lichess's analysis board: a
// column left of the board, the board in the middle (the same size in the same place on every page)
// and a column on its right. Phones get one column: the board and what is under it, the right column,
// `below`, then the left column. Styles: styles/layout.css (.board-page).
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useMediaQuery } from './hooks';
import { JobSurfaceShown } from './notices';

/** The one-column layout's query (styles/layout.css uses the same width). */
export const PHONE_QUERY = '(max-width: 800px)';

export interface BoardPageProps {
  /** Left of the board: the page's title, its mode switch and its setup (games, filters, settings). */
  side: ComponentChildren;
  /** The board and what belongs under it (the line, ‹ ›, the card about the position). */
  board: ComponentChildren;
  /** Right of the board: what the board asks or shows (the question, the list). */
  panel: ComponentChildren;
  /** Under the board column's content; on phones after the right column (the games of a position). */
  below?: ComponentChildren;
  /** The board stays in view while the page scrolls (default). Off where a tall column sits under it. */
  sticky?: boolean;
  class?: string;
}

export function BoardPage({ side, board, panel, below, sticky = true, class: cls }: BoardPageProps): JSX.Element {
  return (
    <div class={['board-page', below ? 'has-below' : '', cls].filter(Boolean).join(' ')}>
      <div class="board-side">{side}</div>
      <div class={sticky ? 'board-col sticky' : 'board-col'}>
        {board}
        {below ? <div class="board-below">{below}</div> : null}
      </div>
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

export interface SetupFoldProps {
  /** The fold's name on phones ("Games and filters"). */
  label: string;
  /** Each new value opens the fold (a link asked for something in it). */
  openRequest?: number;
  children: ComponentChildren;
}

/**
 * The left column's setup: shown as it is on wider screens; folded on phones, where the column comes
 * last. While folded, the job card in it registers nothing, so its notices still show as toasts.
 */
export function SetupFold({ label, openRequest = 0, children }: SetupFoldProps): JSX.Element {
  const narrow = useMediaQuery(PHONE_QUERY);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (openRequest > 0) setOpen(true);
  }, [openRequest]);
  if (!narrow) return <>{children}</>;
  return (
    <details class="setup-fold" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>{label}</summary>
      <div class="setup-body">
        <JobSurfaceShown.Provider value={open}>{children}</JobSurfaceShown.Provider>
      </div>
    </details>
  );
}

/** A titled card (settings) that a phone can fold away, open at first; wider screens always show it. */
export function Foldable({ title, class: cls, children }: { title: string; class: string; children: ComponentChildren }): JSX.Element {
  const narrow = useMediaQuery(PHONE_QUERY);
  if (!narrow) {
    return (
      <section class={cls}>
        <h2>{title}</h2>
        {children}
      </section>
    );
  }
  return (
    <details class={cls} open>
      <summary>{title}</summary>
      {children}
    </details>
  );
}

export interface LineNavProps {
  /** null: at the start. */
  onPrev: (() => void) | null;
  /** null: at the end. */
  onNext: (() => void) | null;
}

/**
 * ‹ › under the board: one move back or forward along the line shown. aria-disabled rather than disabled
 * at either end, so the button keeps the focus after the step that reached it.
 */
export function LineNav({ onPrev, onNext }: LineNavProps): JSX.Element {
  return (
    <div class="line-nav">
      <button type="button" class="btn xs step" aria-label="Previous move" title="Previous move" aria-disabled={!onPrev} onClick={() => onPrev?.()}>
        ‹
      </button>
      <button type="button" class="btn xs step" aria-label="Next move" title="Next move" aria-disabled={!onNext} onClick={() => onNext?.()}>
        ›
      </button>
    </div>
  );
}
