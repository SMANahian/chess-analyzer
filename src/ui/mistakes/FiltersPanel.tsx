// The Filters card (spec §4.5.4; OM .filters in games.css): search, color and sort, the active-filter
// chips with ✕, and "More filters" for the rest. Every change applies live through store.setFilters;
// the filters are global and persisted, so the page subtitle counts them too.
import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as store from '../../state/store';
import type { Severity, Speed, ViewFilters } from '../../core/types';
import { formatCount, speedName } from '../components/format';
import { Choice, Segmented, Toggle } from '../components/forms';
import { debounce } from '../components/hooks';
import { Icon } from '../components/Icon';
import {
  RANGE_MONTHS,
  clearedFilters,
  filterChipList,
  monthsOfSince,
  openingOptions,
  sinceForMonths,
  toggleSpeed,
  type RangeMonths,
} from '../components/leakView';
import { SORT_OPTION_LABEL, moreFiltersText, presentSpeeds } from './mistakesView';

/** The search applies (and is saved) once typing pauses this long, not on every keystroke. */
export const SEARCH_DEBOUNCE_MS = 150;

export const COLOR_OPTIONS: readonly { value: ViewFilters['color']; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
];

const SORTS = (Object.keys(SORT_OPTION_LABEL) as ViewFilters['sort'][]).map(value => ({ value, label: SORT_OPTION_LABEL[value] }));
const RANGE_LABEL: Readonly<Record<RangeMonths, string>> = { 0: 'All time', 3: 'Last 3 months', 6: 'Last 6 months', 12: 'Last 12 months' };
const RANGES = RANGE_MONTHS.map(value => ({ value, label: RANGE_LABEL[value] }));
const MIN_GAMES = [2, 3, 4, 5, 6, 7, 8, 9, 10].map(value => ({ value, label: `${value} games` }));
const SEVERITIES: readonly { value: Severity; label: string }[] = [
  { value: 'inaccuracy', label: '?! and worse' },
  { value: 'mistake', label: '? and ??' },
  { value: 'blunder', label: '?? only' },
];

export function FiltersPanel({ now }: { now: number }): JSX.Element {
  const f = store.filters.value;
  const present = useMemo(() => presentSpeeds(store.games.value), [store.games.value]);
  const chips = filterChipList(f, present, now);
  const more = chips.filter(c => c.key !== 'color').length;
  return (
    <section class="card filters-card" aria-labelledby="filters-title">
      <div class="card-title-row">
        <h2 id="filters-title">Filters</h2>
        {chips.length > 0 ? (
          <button type="button" class="link small" aria-label={`Clear all ${chips.length} filters`} onClick={() => store.setFilters(clearedFilters(f))}>
            Clear ({formatCount(chips.length)})
          </button>
        ) : null}
      </div>
      {chips.length > 0 ? (
        <ul class="filter-chips" aria-label="Active filters">
          {chips.map(c => (
            <li class="filter-chip" key={c.key}>
              <span>{c.label}</span>
              <button type="button" aria-label={`Remove filter: ${c.label}`} title="Remove this filter" onClick={() => store.setFilters(c.clear)}>
                <Icon name="close" size={12} strokeWidth={2.4} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <SearchBox query={f.query} label="Search move or opening" onSearch={query => store.setFilters({ query })} />
      <Segmented<ViewFilters['color']> label="Color" options={COLOR_OPTIONS} value={f.color} onChange={color => store.setFilters({ color })} />
      <Choice<ViewFilters['sort']> label="Sort" value={f.sort} options={SORTS} onChange={sort => store.setFilters({ sort })} />
      <MoreFilters f={f} present={present} now={now} active={more} />
    </section>
  );
}

function MoreFilters({ f, present, now, active }: { f: ViewFilters; present: readonly Speed[]; now: number; active: number }): JSX.Element {
  const openings = useMemo(() => openingOptions(store.mistakes.value.filter(m => m.status === 'active')), [store.mistakes.value]);
  const openingChoices = [
    { value: '', label: 'All openings' },
    ...(f.opening && !openings.some(o => o.value === f.opening) ? [{ value: f.opening, label: f.opening }] : []),
    ...openings.map(o => ({ value: o.value, label: `${o.value} (${formatCount(o.count)})` })),
  ];
  const speedOn = (sp: Speed): boolean => f.speeds.length === 0 || f.speeds.includes(sp);
  // Starts open when filters in it are active; after that it stays as the user leaves it.
  const [startOpen] = useState(active > 0);
  return (
    <details class="more-filters" open={startOpen}>
      <summary>{moreFiltersText(active)}</summary>
      <div class="more-filters-body">
        <div class="field" role="group" aria-labelledby="time-controls-label">
          <span class="field-label" id="time-controls-label">
            Time controls
          </span>
          <div class="speed-chips">
            {present.map(sp => (
              <button
                key={sp}
                type="button"
                class={`chip${speedOn(sp) ? ' on' : ''}`}
                aria-pressed={speedOn(sp)}
                onClick={() => store.setFilters({ speeds: toggleSpeed(f.speeds, sp, present) })}
              >
                {speedOn(sp) ? <Icon name="check" size={14} strokeWidth={2.4} /> : null}
                {speedName(sp)}
              </button>
            ))}
          </div>
        </div>
        <Choice<RangeMonths>
          label="Games played in"
          value={monthsOfSince(f.since, now)}
          options={RANGES}
          onChange={months => store.setFilters({ since: sinceForMonths(months, now) })}
        />
        <Choice<number> label="Played in at least" value={f.minGames} options={MIN_GAMES} onChange={minGames => store.setFilters({ minGames })} />
        <Choice<Severity> label="Severity" value={f.minSeverity} options={SEVERITIES} onChange={minSeverity => store.setFilters({ minSeverity })} />
        <Choice<string> label="Opening" value={f.opening ?? ''} options={openingChoices} onChange={opening => store.setFilters({ opening: opening || null })} />
        <Toggle checked={f.ratedOnly} onChange={ratedOnly => store.setFilters({ ratedOnly })} label="Rated games only" />
        <Toggle checked={f.showLowConfidence} onChange={showLowConfidence => store.setFilters({ showLowConfidence })} label="Show borderline mistakes" />
        <Toggle checked={f.showBook} onChange={showBook => store.setFilters({ showBook })} label="Show book choices" />
      </div>
    </details>
  );
}

/** The text search: shown as typed, applied once typing pauses (SEARCH_DEBOUNCE_MS). */
export function SearchBox({ query, label, onSearch }: { query: string; label: string; onSearch(query: string): void }): JSX.Element {
  const [text, setText] = useState(query);
  const typing = useRef(false);
  const latest = useRef(onSearch);
  latest.current = onSearch;
  const apply = useMemo(
    () =>
      debounce((q: string) => {
        typing.current = false;
        latest.current(q);
      }, SEARCH_DEBOUNCE_MS),
    [],
  );
  useEffect(() => () => apply.flush(), [apply]);
  // A query changed elsewhere (cleared, or restored) shows here unless the user is typing.
  useEffect(() => {
    if (!typing.current) setText(query);
  }, [query]);
  return (
    <label class="search-field">
      <span class="sr-only">{label}</span>
      <Icon name="search" size={16} class="search-icon" />
      <input
        class="input"
        type="search"
        placeholder={label}
        value={text}
        autoComplete="off"
        spellcheck={false}
        onInput={e => {
          typing.current = true;
          setText(e.currentTarget.value);
          apply(e.currentTarget.value);
        }}
        onKeyDown={e => {
          if (e.key === 'Enter') apply.flush();
        }}
      />
    </label>
  );
}
