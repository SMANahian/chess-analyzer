// The report's Filters card (spec §4.7): "They play" and the search. Local to the report (never the
// global Mistakes filters); the list is always sorted by impact.
import type { JSX } from 'preact';
import type { ViewFilters } from '../../core/types';
import { Segmented } from '../components/forms';
import { COLOR_OPTIONS, SearchBox } from '../mistakes/FiltersPanel';
import { isFiltered, type ScoutFilters } from './scoutView';

export interface TheirFiltersProps {
  value: ScoutFilters;
  onChange(patch: Partial<ScoutFilters>): void;
}

export function TheirFilters({ value, onChange }: TheirFiltersProps): JSX.Element {
  return (
    <section class="card filters-card" aria-labelledby="their-filters-title">
      <div class="card-title-row">
        <h2 id="their-filters-title">Filters</h2>
        {isFiltered(value) ? (
          <button type="button" class="link small" aria-label="Clear the filters" onClick={() => onChange({ color: 'both', query: '' })}>
            Clear
          </button>
        ) : null}
      </div>
      <Segmented<ViewFilters['color']> label="They play" options={COLOR_OPTIONS} value={value.color} onChange={color => onChange({ color })} />
      <SearchBox query={value.query} label="Search move or opening" onSearch={query => onChange({ query })} />
    </section>
  );
}
