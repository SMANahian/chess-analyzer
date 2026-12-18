// "Your openings as White": your games grouped by opening family and variation (openingsSummary +
// groupFamilies), with your score and a link to the mistakes in each.
import type { JSX } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { applyFilters, openingsSummary } from '../../core/filters';
import type { OpeningBook } from '../../core/openings';
import type { Color, ViewMistake } from '../../core/types';
import * as store from '../../state/store';
import { colorName, plural } from '../components/format';
import { useNow } from '../components/hooks';
import { groupFamilies, inOpening, type Family } from '../components/leakView';
import { SkeletonRows } from '../components/Skeleton';
import { href } from '../router';
import { rowText, splitFamilies, variationName } from './openingsView';

export interface FamiliesProps {
  side: Color;
  /** undefined while the book loads, null when it failed. */
  book: OpeningBook | null | undefined;
  onRetry(): void;
}

const countIn = (ms: readonly ViewMistake[], name: string): number => ms.filter(m => inOpening(m, name)).length;

/** Keyed by side by the page, so open families and "Show more" start over on the other side. */
export function Families({ side, book, onRetry }: FamiliesProps): JSX.Element {
  const games = store.games.value;
  const plies = store.settings.value.openingPlies;
  const now = useNow(60_000);
  const rows = useMemo(() => (book ? openingsSummary(games, book, plies) : []), [games, book, plies]);
  const families = useMemo(() => groupFamilies(rows.filter(r => r.color === side)), [rows, side]);
  // Mistakes under your filters, whatever the colour and opening filters say (the links set those).
  const counted = useMemo(
    () => applyFilters(store.mistakes.value, { ...store.filters.value, opening: null, color: side }, now),
    [store.mistakes.value, store.filters.value, side, now],
  );
  const total = useMemo(() => games.filter(g => g.color === side).length, [games, side]);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const { main, rest } = splitFamilies(families);
  const shown = showAll ? families : main;

  const toggle = (name: string): void => {
    const next = new Set(open);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setOpen(next);
  };

  let body: JSX.Element;
  if (book === undefined) body = <SkeletonRows rows={4} label="Loading the openings book" />;
  else if (book === null) {
    body = (
      <div class="families-error">
        <p class="error">Couldn’t load opening names.</p>
        <button type="button" class="btn small" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  } else if (families.length === 0) body = <p class="muted">No named openings yet.</p>;
  else {
    body = (
      <>
        <ol class="family-rows">
          {shown.map(f => (
            <FamilyRow key={f.name} f={f} total={total} side={side} counted={counted} open={open.has(f.name)} onToggle={() => toggle(f.name)} />
          ))}
        </ol>
        {rest.length > 0 ? (
          <button type="button" class="link small families-more" onClick={() => setShowAll(x => !x)}>
            {showAll ? 'Show fewer' : `Show ${rest.length} more`}
          </button>
        ) : null}
      </>
    );
  }
  return (
    <section class="card families" aria-labelledby="families-title">
      <h2 id="families-title">Your openings as {colorName(side)}</h2>
      {body}
    </section>
  );
}

interface FamilyRowProps {
  f: Family;
  total: number;
  side: Color;
  counted: readonly ViewMistake[];
  open: boolean;
  onToggle(): void;
}

function FamilyRow({ f, total, side, counted, open, onToggle }: FamilyRowProps): JSX.Element {
  const expandable = f.variations.length > 1 || f.variations[0]?.name !== f.name;
  const listId = `variations-${side}-${f.name.replace(/[^A-Za-z0-9]+/g, '-')}`;
  return (
    <li class="family-row">
      <div class="family-line">
        {expandable ? (
          <button type="button" class="family-toggle" aria-expanded={open} aria-controls={open ? listId : undefined} onClick={onToggle}>
            {f.name}
          </button>
        ) : (
          <span class="family-name">{f.name}</span>
        )}
        <span class="family-eco">{f.eco}</span>
        <span class="family-stats">{rowText(f.games, total, f.score)}</span>
        <MistakesLink name={f.name} side={side} count={countIn(counted, f.name)} />
      </div>
      {open && expandable ? (
        <ul id={listId} class="variation-rows">
          {f.variations.map(v => (
            <li key={v.name} class="family-line variation-row">
              <span class="family-name">{variationName(f.name, v.name)}</span>
              <span class="family-eco">{v.eco}</span>
              <span class="family-stats">{rowText(v.games, total, v.score)}</span>
              <MistakesLink name={v.name} side={side} count={countIn(counted, v.name)} />
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function MistakesLink({ name, side, count }: { name: string; side: Color; count: number }): JSX.Element {
  if (count === 0) return <span class="family-mistakes" />;
  return (
    <a class="family-mistakes" href={href('leaks', undefined, { opening: name, color: side })} aria-label={`${plural(count, 'mistake')} in ${name}`}>
      {plural(count, 'mistake')}
      <span aria-hidden="true"> →</span>
    </a>
  );
}
