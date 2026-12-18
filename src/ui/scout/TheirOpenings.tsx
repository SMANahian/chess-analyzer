// "Their openings" under the report (spec §4.7): their most played opening families as White and as
// Black, from the openings book (no engine), with the share of their games, their score and how many
// of their listed mistakes fall in each.
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { openingsSummary } from '../../core/filters';
import { loadOpeningBook, type OpeningBook } from '../../core/openings';
import type { Color, Mistake, StoredGame } from '../../core/types';
import * as store from '../../state/store';
import { messageOf } from '../components/errors';
import { colorName, formatCount, formatPercent, plural } from '../components/format';
import { Segmented } from '../components/forms';
import { groupFamilies } from '../components/leakView';
import { SkeletonRows } from '../components/Skeleton';
import { mainColor, openingGamesText, openingRows } from './scoutView';

export interface TheirOpeningsProps {
  games: readonly StoredGame[];
  /** Their listed mistakes (all of them, not the report's filters). */
  listed: readonly Mistake[];
}

export function TheirOpenings({ games, listed }: TheirOpeningsProps): JSX.Element | null {
  const [book, setBook] = useState<OpeningBook | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [color, setColor] = useState<Color>(() => mainColor(games));
  useEffect(() => {
    let live = true;
    loadOpeningBook()
      .then(b => {
        if (live) setBook(b);
      })
      .catch((err: unknown) => {
        if (live) setFailed(messageOf(err));
      });
    return () => {
      live = false;
    };
  }, []);
  const plies = store.settings.value.openingPlies;
  const summary = useMemo(() => (book ? openingsSummary(games, book, plies) : []), [games, book, plies]);
  const rows = useMemo(() => openingRows(groupFamilies(summary.filter(r => r.color === color)), listed, color), [summary, listed, color]);
  if (games.length === 0) return null;
  const white = games.filter(g => g.color === 'white').length;
  const counts: Record<Color, number> = { white, black: games.length - white };
  return (
    <section class="card their-openings" aria-labelledby="their-openings-title">
      <div class="card-head">
        <h2 id="their-openings-title">Their openings</h2>
      </div>
      <Segmented<Color>
        label="Their color"
        hideLabel
        options={(['white', 'black'] as const).map(c => ({ value: c, label: `As ${colorName(c)} (${formatCount(counts[c])})` }))}
        value={color}
        onChange={setColor}
      />
      {failed ? (
        <p class="muted small">The openings book didn’t load ({failed}).</p>
      ) : !book ? (
        <SkeletonRows rows={4} label="Loading their openings" />
      ) : rows.length === 0 ? (
        <p class="muted small">No named openings in their games as {colorName(color)}.</p>
      ) : (
        <ol class="game-rows their-openings-rows">
          {rows.map(r => (
            <li class="game-row opening-row" key={r.name}>
              <span class="opening-name">
                <strong>{r.name}</strong> <span class="opening-eco">{r.eco}</span>
              </span>
              <span class="opening-games">{openingGamesText(r)}</span>
              <span class="opening-score">Score {formatPercent(r.score)}</span>
              <span class="opening-mistakes">{r.mistakes > 0 ? plural(r.mistakes, 'mistake') : null}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
