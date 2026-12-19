// The Filters card in the left column: search, color, which list to show, and More filters for the
// rest. Every change applies live through store.setFilters; the filters are global and persisted.
import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as store from '../../state/store';
import type { Severity, Speed, ViewFilters } from '../../core/types';
import { formatCount, speedName } from '../components/format';
import { Choice, Segmented, Toggle } from '../components/forms';
import { debounce } from '../components/hooks';
import {
  LEAK_TABS,
  RANGE_MONTHS,
  clearedFilters,
  filterChipList,
  monthsOfSince,
  openingOptions,
  sinceForMonths,
  toggleSpeed,
  type LeakTab,
  type RangeMonths,
} from '../components/leakView';
import { bucketOption, moreFiltersText, presentSpeeds } from './mistakesView';

/** The search applies (and is saved) once typing pauses this long, not on every keystroke. */
export const SEARCH_DEBOUNCE_MS = 150;

export const COLOR_OPTIONS: readonly { value: ViewFilters['color']; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
];

const RANGE_LABEL: Readonly<Record<RangeMonths, string>> = { 0: 'All time', 3: 'Last 3 months', 6: 'Last 6 months', 12: 'Last 12 months' };
const RANGES = RANGE_MONTHS.map(value => ({ value, label: RANGE_LABEL[value] }));
const MIN_GAMES = [2, 3, 4, 5, 6, 7, 8, 9, 10].map(value => ({ value, label: `${value} games` }));
const SEVERITIES: readonly { value: Severity; label: string }[] = [
  { value: 'inaccuracy', label: '?! and worse' },
  { value: 'mistake', label: '? and ??' },
  { value: 'blunder', label: '?? only' },
];

export interface FiltersPanelProps {
  now: number;
  /** The list shown (Show: active, mastered, repertoire, snoozed) and how many each holds. */
  tab: LeakTab;
  counts: Readonly<Record<LeakTab, number>>;
  onTab(tab: LeakTab): void;
}

export function FiltersPanel({ now, tab, counts, onTab }: FiltersPanelProps): JSX.Element {
  const f = store.filters.value;
  const present = useMemo(() => presentSpeeds(store.games.value), [store.games.value]);
  const active = filterChipList(f, present, now);
  const more = active.filter(c => c.key !== 'color').length;
  const any = active.length > 0 || f.query.trim() !== '';
  return (
    <section class="card filters-card" aria-labelledby="filters-title">
      <div class="card-title-row">
        <h2 id="filters-title">Filters</h2>
        {any ? (
          <button type="button" class="link small" onClick={() => store.setFilters({ ...clearedFilters(f), query: '' })}>
            Clear
          </button>
        ) : null}
      </div>
      <SearchBox query={f.query} label="Search move or opening" onSearch={query => store.setFilters({ query })} />
      <Segmented<ViewFilters['color']> label="Color" hideLabel full options={COLOR_OPTIONS} value={f.color} onChange={color => store.setFilters({ color })} />
      <Choice<LeakTab> label="Show" value={tab} options={LEAK_TABS.map(t => ({ value: t, label: bucketOption(t, counts[t]) }))} onChange={onTab} />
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
        <fieldset class="check-group">
          <legend class="field-label">Time controls</legend>
          {present.map(sp => (
            <label class="check" key={sp}>
              <input type="checkbox" checked={speedOn(sp)} onChange={() => store.setFilters({ speeds: toggleSpeed(f.speeds, sp, present) })} />
              <span>{speedName(sp)}</span>
            </label>
          ))}
        </fieldset>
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
    <input
      class="input"
      type="search"
      aria-label={label}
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
  );
}
