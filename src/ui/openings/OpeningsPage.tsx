// Openings (#/openings, spec §4.6): an explorer of your own games (no engine) driven by
// `?side=white|black&moves=e2e4,c7c5`, your openings by name, and the book choices.
import type { JSX } from 'preact';
import { useMemo } from 'preact/hooks';
import type { Color } from '../../core/types';
import * as store from '../../state/store';
import { EmptyState } from '../components/EmptyState';
import { colorName, formatCount } from '../components/format';
import { Segmented } from '../components/forms';
import { href, navigate, type PageProps } from '../router';
import '../styles/openings.css';
import { BookChoices } from './BookChoices';
import { Explorer } from './Explorer';
import { Families } from './Families';
import { explorerLine, movesParam, parseMoves, sideOf } from './openingsView';
import { useOpeningBook } from './useOpeningBook';

const SIDES: readonly Color[] = ['white', 'black'];

/** `#/openings?side=white&moves=e2e4,c7c5`, commas left as they are so the line reads in the address bar. */
function openingsHref(side: Color, path: readonly string[]): string {
  const moves = movesParam(path);
  return `${href('openings', undefined, { side })}${moves ? `&moves=${moves}` : ''}`;
}

export default function OpeningsPage({ route }: PageProps): JSX.Element {
  const games = store.games.value;
  const side = sideOf(route.query.side, games);
  const moves = route.query.moves;
  const line = useMemo(() => explorerLine(parseMoves(moves)), [moves]);
  const [bookState, retryBook] = useOpeningBook();
  const book = bookState === null ? undefined : 'book' in bookState ? bookState.book : null;
  const counts = useMemo(() => {
    const white = games.filter(g => g.color === 'white').length;
    return { white, black: games.length - white };
  }, [games]);

  const go = (path: readonly string[]): void => navigate(openingsHref(side, path), { replace: true });
  const setSide = (c: Color): void => navigate(openingsHref(c, []), { replace: true });

  if (games.length === 0) {
    return (
      <div class="openings-page">
        <div class="setup-head">
          <div class="setup-title">
            <h1>Openings</h1>
          </div>
        </div>
        <EmptyState
          title="No games yet"
          actions={
            <a class="btn primary" href={href('home')}>
              Go to Practice
            </a>
          }
        />
      </div>
    );
  }

  return (
    <div class="openings-page">
      <div class="setup-head">
        <div class="setup-title">
          <h1>Openings</h1>
        </div>
        <Segmented<Color>
          label="Side"
          hideLabel
          options={SIDES.map(c => ({ value: c, label: `As ${colorName(c)} (${formatCount(counts[c])})` }))}
          value={side}
          onChange={setSide}
        />
      </div>
      {counts[side] === 0 ? (
        <p class="muted">No games as {colorName(side)} yet.</p>
      ) : (
        <>
          <Explorer side={side} line={line} book={book} onGo={go} />
          <Families key={side} side={side} book={book} onRetry={retryBook} />
        </>
      )}
      <BookChoices side={side} />
    </div>
  );
}
