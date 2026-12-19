// Your openings as White or Black (openingsSummary grouped by family), left of the board. A row takes
// the board to the line most of those games played to reach that opening; the family the board is in
// lists its variations under it.
import type { JSX } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { openingsSummary } from '../../core/filters';
import type { OpeningBook } from '../../core/openings';
import type { Color } from '../../core/types';
import * as store from '../../state/store';
import { colorName, formatCount, formatPercent } from '../components/format';
import { groupFamilies, openingFamily, type Family } from '../components/leakView';
import { isPlainLeftClick } from '../components/shell';
import { href } from '../router';
import { foldedRows, MIN_VARIATIONS, openingLines, variationName } from './openingsView';

export interface FamiliesProps {
  side: Color;
  /** undefined while the book loads, null when it failed. */
  book: OpeningBook | null | undefined;
  /** The name of the board's position (the deepest named one along its line). */
  current: string | undefined;
  /** The address of the explorer at a line. */
  lineHref(path: readonly string[]): string;
  onGo(path: readonly string[]): void;
  onRetry(): void;
}

/** Keyed by side by the page, so "Show more" starts over on the other side. */
export function Families({ side, book, current, lineHref, onGo, onRetry }: FamiliesProps): JSX.Element {
  const games = store.games.value;
  const plies = store.settings.value.openingPlies;
  const played = useMemo(() => games.filter(g => g.color === side).length, [games, side]);
  const rows = useMemo(() => (book ? openingsSummary(games, book, plies) : []), [games, book, plies]);
  const families = useMemo(() => groupFamilies(rows.filter(r => r.color === side)), [rows, side]);
  const lines = useMemo(() => (book ? openingLines(games, side, book, plies) : new Map<string, string[]>()), [games, side, book, plies]);
  const [showAll, setShowAll] = useState(false);

  if (games.length === 0) {
    return (
      <div class="openings-empty">
        <p class="muted">No games yet.</p>
        <a class="btn sm" href={href('home')}>
          Go to Practice
        </a>
      </div>
    );
  }
  if (played === 0) return <p class="muted">No games as {colorName(side)}.</p>;
  if (book === undefined) {
    return (
      <p class="muted" role="status">
        Loading…
      </p>
    );
  }
  if (book === null) {
    return (
      <div class="openings-empty">
        <p class="error">Couldn’t load opening names.</p>
        <button type="button" class="btn sm" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  if (families.length === 0) return <p class="muted">No named openings yet.</p>;

  const family = current ? openingFamily(current) : undefined;
  // The family the board is in stays listed when the others are folded away.
  const folded = foldedRows(families).filter(f => f.name !== family);
  const shown = showAll ? families : families.filter(f => !folded.includes(f));
  return (
    <div class="card openings-families">
      <table class="openings-table">
        <caption class="sr-only">Your openings as {colorName(side)}</caption>
        <thead>
          <tr>
            <th scope="col">Opening</th>
            <th scope="col" class="num">
              Games
            </th>
            <th scope="col" class="num">
              Score
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map(f => (
            <FamilyRows key={f.name} f={f} lines={lines} current={current} open={f.name === family} lineHref={lineHref} onGo={onGo} />
          ))}
        </tbody>
      </table>
      {folded.length > 0 ? (
        <button type="button" class="link small" onClick={() => setShowAll(x => !x)}>
          {showAll ? 'Show fewer' : `Show ${formatCount(folded.length)} more`}
        </button>
      ) : null}
    </div>
  );
}

interface FamilyRowsProps {
  f: Family;
  lines: ReadonlyMap<string, string[]>;
  current: string | undefined;
  /** The board is in this family: its variations show under it. */
  open: boolean;
  lineHref(path: readonly string[]): string;
  onGo(path: readonly string[]): void;
}

function FamilyRows({ f, lines, current, open, lineHref, onGo }: FamilyRowsProps): JSX.Element {
  const [showAll, setShowAll] = useState(false);
  // A variation with the family's own name is the family's row.
  const variations = open ? f.variations.filter(v => v.name !== f.name) : [];
  const folded = foldedRows(variations, MIN_VARIATIONS).filter(v => v.name !== current);
  const shown = showAll ? variations : variations.filter(v => !folded.includes(v));
  return (
    <>
      <Row name={f.name} label={f.name} games={f.games} score={f.score} path={lines.get(f.name)} current={open} lineHref={lineHref} onGo={onGo} />
      {shown.map(v => (
        <Row
          key={v.name}
          variation
          name={v.name}
          label={variationName(f.name, v.name)}
          games={v.games}
          score={v.score}
          path={lines.get(v.name)}
          current={v.name === current}
          lineHref={lineHref}
          onGo={onGo}
        />
      ))}
      {folded.length > 0 ? (
        <tr class="variation more">
          <td colSpan={3}>
            <button type="button" class="link small" onClick={() => setShowAll(x => !x)}>
              {showAll ? 'Show fewer' : `Show ${formatCount(folded.length)} more`}
            </button>
          </td>
        </tr>
      ) : null}
    </>
  );
}

interface RowProps {
  name: string;
  label: string;
  games: number;
  score: number;
  path: readonly string[] | undefined;
  current: boolean;
  variation?: boolean;
  lineHref(path: readonly string[]): string;
  onGo(path: readonly string[]): void;
}

/** The whole row goes to the line; its link is what the keyboard and "Open in new tab" use. */
function Row({ name, label, games, score, path, current, variation, lineHref, onGo }: RowProps): JSX.Element {
  const cls = [variation ? 'variation' : '', current ? 'current' : ''].filter(Boolean).join(' ');
  return (
    <tr
      class={cls || undefined}
      onClick={e => {
        if (!path || !isPlainLeftClick(e)) return;
        e.preventDefault();
        onGo(path);
      }}
    >
      <th scope="row">
        {path ? (
          <a href={lineHref(path)} aria-current={current ? 'true' : undefined} aria-label={variation ? name : undefined}>
            {label}
          </a>
        ) : (
          label
        )}
      </th>
      <td class="num">{formatCount(games)}</td>
      <td class="num">{formatPercent(score)}</td>
    </tr>
  );
}
