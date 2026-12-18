// Browse positions (spec §4.3; OM:07, OM src/practice/MoveList.tsx): every position you can practice, by
// impact. A row starts that one position; View opens it in Mistakes. The list is built only while open.
import type { JSX } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { applyFilters } from '../../core/filters';
import { DEFAULT_FILTERS } from '../../core/types';
import { formatCount } from '../components/format';
import { useNow } from '../components/hooks';
import { habitLabel, openingLine } from '../components/leakView';
import { href } from '../router';
import { unlockForSession } from '../sound';
import * as store from '../../state/store';
import { BROWSE_PAGE, BROWSE_STATUS_LABEL, browseHref, browseStatus } from './practiceView';

type StartOverride = 'direct' | 'warmup' | undefined;

const STARTS: readonly { value: StartOverride; label: string }[] = [
  { value: undefined, label: 'Use settings' },
  { value: 'direct', label: 'Go straight' },
  { value: 'warmup', label: 'Warm up' },
];

export function BrowsePositions({ count }: { count: number }): JSX.Element {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<StartOverride>(undefined);
  return (
    <section class="card browse-positions">
      <button type="button" class="browse-head" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span>
          Browse positions <span class="muted">({formatCount(count)})</span>
        </span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open ? (
        <>
          <div class="browse-start" role="group" aria-labelledby="browse-start-label">
            <span id="browse-start-label">For this position only</span>
            {STARTS.map(s => (
              <button
                key={s.label}
                type="button"
                class={start === s.value ? 'chip on' : 'chip'}
                aria-pressed={start === s.value}
                onClick={() => setStart(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <BrowseList start={start} />
        </>
      ) : null}
    </section>
  );
}

function BrowseList({ start }: { start: StartOverride }): JSX.Element {
  const ms = store.mistakes.value;
  const reviews = store.reviews.value;
  const now = useNow(60_000);
  const [shown, setShown] = useState(BROWSE_PAGE);
  const list = useMemo(() => applyFilters(ms, DEFAULT_FILTERS, now), [ms, now]);
  const more = Math.min(BROWSE_PAGE, list.length - shown);
  return (
    <div class="browse-scroll">
      <ol class="browse-rows">
        {list.slice(0, shown).map((m, i) => {
          const status = browseStatus(reviews.get(m.id), now);
          const label = habitLabel(m);
          const opening = openingLine(m);
          const word = BROWSE_STATUS_LABEL[status];
          return (
            <li key={m.id} class="browse-row">
              <a
                class="browse-item"
                href={browseHref(m.shortId, start)}
                aria-label={`Practice ${label}, ${opening}, ${word.toLowerCase()}`}
                onClick={() => unlockForSession()}
              >
                <span class={`browse-dot ${status}`} aria-hidden="true" />
                <span class="browse-no">{i + 1}</span>
                <span class="browse-move">{label}</span>
                <span class="browse-opening">{opening}</span>
                <span class={`browse-status ${status}`}>{word}</span>
              </a>
              <a class="link browse-view" href={href('leaks', m.shortId)} aria-label={`View ${label} in Mistakes`}>
                View
              </a>
            </li>
          );
        })}
      </ol>
      {more > 0 ? (
        <button type="button" class="link browse-more" onClick={() => setShown(n => n + BROWSE_PAGE)}>
          Show {more} more
        </button>
      ) : null}
    </div>
  );
}
