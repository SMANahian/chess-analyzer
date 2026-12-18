// "Book choices": named opening moves the engine dislikes (kept out of practice), with
// "It’s my repertoire", and the ones already marked as your repertoire with Restore.
import type { JSX } from 'preact';
import { useMemo } from 'preact/hooks';
import type { Color, Mistake } from '../../core/types';
import * as store from '../../state/store';
import { plural } from '../components/format';
import { useNow } from '../components/hooks';
import { changeStatus, fromKeyboard } from '../components/leakActions';
import { habitLabel, viewOfMistake } from '../components/leakView';
import { href } from '../router';

/** After the Undo toast closes, keyboard focus comes back to the list's summary (the row it was on is gone). */
const backToSummary = (): HTMLElement | null => document.querySelector<HTMLElement>('.book-choices > summary');

export function BookChoices({ side }: { side: Color }): JSX.Element | null {
  const now = useNow(60_000);
  const all = store.mistakes.value;
  const f = store.filters.value;
  const book = useMemo(
    () => all.filter(m => m.kind === 'book' && m.status === 'active' && !m.dormant && m.color === side).sort((a, b) => b.impact - a.impact),
    [all, side],
  );
  const repertoire = useMemo(() => all.filter(m => m.status === 'ignored' && m.ignoreReason === 'repertoire' && m.color === side), [all, side]);
  if (book.length === 0 && repertoire.length === 0) return null;
  return (
    <details class="card book-choices">
      <summary>Book choices ({book.length})</summary>
      <div class="book-body">
        {book.length > 0 ? (
          <ol class="book-rows">
            {book.map(m => {
              const view = viewOfMistake(m, f, now);
              return (
                <li key={m.id} class="game-row book-row">
                  <a class="move book-move" href={href('leaks', m.shortId)}>
                    {habitLabel(m)}
                  </a>
                  <span class="book-name">{m.openingName ?? 'Unnamed line'}</span>
                  <span class="book-count">
                    {view.viewCount} of {plural(view.viewPositionCount, 'game')}
                  </span>
                  <button type="button" class="btn small" onClick={e => void changeStatus(m, 'repertoire', { viaKeyboard: fromKeyboard(e), returnFocus: backToSummary })}>
                    It’s my repertoire
                  </button>
                </li>
              );
            })}
          </ol>
        ) : null}
        {repertoire.length > 0 ? <Repertoire list={repertoire} /> : null}
      </div>
    </details>
  );
}

function Repertoire({ list }: { list: readonly Mistake[] }): JSX.Element {
  return (
    <details class="book-repertoire">
      <summary>Marked as your repertoire ({list.length})</summary>
      <ol class="book-rows">
        {list.map(m => (
          <li key={m.id} class="game-row book-row">
            <a class="move book-move" href={href('leaks', m.shortId, { tab: 'ignored' })}>
              {habitLabel(m)}
            </a>
            <span class="book-name">{m.openingName ?? 'Unnamed line'}</span>
            <span class="book-count" />
            <button type="button" class="btn small ghost" onClick={e => void changeStatus(m, 'restore', { viaKeyboard: fromKeyboard(e), returnFocus: backToSummary })}>
              Restore
            </button>
          </li>
        ))}
      </ol>
    </details>
  );
}
