// The ranking card (OM .position-ranking / .departure-groups): one button row per mistake
// with roving tabindex (↑ ↓ ← → Home End select and focus), 50 rows at a time (the selected row always
// rendered) and the live "In progress" label; the list's name says the sort order. On phones the list is
// a sideways strip.
import { Fragment, type ComponentChildren, type JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ViewFilters } from '../../core/types';
import { formatCount, localDate } from '../components/format';
import { habitLabel, type LeakTab } from '../components/leakView';
import { SEVERITY_WORD } from '../components/SeverityPill';
import { SkeletonRows } from '../components/Skeleton';
import { ROW_PAGE, rowContexts, rowLine2, rowSpeech, rowTitle, rowsToRender, sortLabel, type RankRow } from './mistakesView';

export interface RankingListProps {
  title: string;
  rows: readonly RankRow[];
  tab: LeakTab;
  /** The shown mistake's id. */
  selectedId: string | null;
  onSelect(shortId: string): void;
  sort: ViewFilters['sort'];
  analyzing: boolean;
  /** Under the title: the Show select (own mistakes). */
  controls?: ComponentChildren;
  /** What the card says when there are no rows; without it (and without controls) an empty list shows no card. */
  empty?: ComponentChildren;
  /** Skeleton rows (the analysis is running and nothing is found yet). */
  loading?: boolean;
  /** Changes when the list is a different one (bucket, filters): back to the first page. */
  resetKey: string;
}

const rowSelector = (shortId: string): string => `.ranking-row[data-short-id="${CSS.escape(shortId)}"]`;

/** Scrolls the list (not the page) so the row is visible: vertically, or sideways in the phone strip. */
function reveal(list: HTMLElement, row: HTMLElement): void {
  const box = list.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  if (list.scrollWidth > list.clientWidth + 1) {
    if (r.left < box.left) list.scrollLeft -= box.left - r.left;
    else if (r.right > box.right) list.scrollLeft += r.right - box.right;
    return;
  }
  if (r.top < box.top) list.scrollTop -= box.top - r.top;
  else if (r.bottom > box.bottom) list.scrollTop += r.bottom - box.bottom;
}

export function RankingList(props: RankingListProps): JSX.Element | null {
  const { title, rows, tab, selectedId, onSelect, sort, analyzing, controls, empty, loading = false, resetKey } = props;
  const [page, setPage] = useState({ key: resetKey, limit: ROW_PAGE });
  const limit = page.key === resetKey ? page.limit : ROW_PAGE;
  const listRef = useRef<HTMLOListElement>(null);
  const focusAfter = useRef<string | null>(null);
  const selectedIndex = rows.findIndex(r => r.m.id === selectedId);
  const shown = rowsToRender(rows.length, limit, selectedIndex);
  const contexts = rowContexts(rows);
  const tabStop = selectedIndex >= 0 ? selectedIndex : 0;

  useLayoutEffect(() => {
    const list = listRef.current;
    const row = rows[selectedIndex];
    if (!list || !row) return;
    const el = list.querySelector<HTMLElement>(rowSelector(row.m.shortId));
    if (el) reveal(list, el);
    if (focusAfter.current === row.m.shortId) {
      focusAfter.current = null;
      el?.focus({ preventScroll: true });
    }
  }, [selectedId, selectedIndex, rows.length]);

  useEffect(() => {
    if (page.key !== resetKey) setPage({ key: resetKey, limit: ROW_PAGE });
  }, [resetKey]);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const from = e.target instanceof Element ? e.target.closest<HTMLElement>('.ranking-row') : null;
    if (!from) return;
    const i = rows.findIndex(r => r.m.shortId === from.dataset.shortId);
    let next = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = Math.min(rows.length - 1, i + 1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = Math.max(0, i - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = rows.length - 1;
    else return;
    e.preventDefault();
    const row = rows[next];
    if (!row || next === i) return;
    if (next >= shown) setPage({ key: resetKey, limit: Math.max(limit, next + 1) });
    focusAfter.current = row.m.shortId;
    onSelect(row.m.shortId);
  };

  const left = rows.length - shown;
  if (rows.length === 0 && !loading && !controls && !empty) return null;
  return (
    <section class="card ranking" aria-labelledby="ranking-title">
      <div class="ranking-head">
        <h2 id="ranking-title">{title}</h2>
        {analyzing ? <span class="live-label">In progress</span> : null}
      </div>
      {controls}
      {loading ? (
        <SkeletonRows rows={4} label="Looking for mistakes" />
      ) : rows.length === 0 ? (
        empty ? <div class="ranking-empty">{empty}</div> : null
      ) : (
        <ol class="ranking-rows" ref={listRef} aria-label={`${title}, ${sortLabel(sort).toLowerCase()}`} onKeyDown={onKeyDown}>
          {rows.slice(0, shown).map((r, i) => {
            const selected = r.m.id === selectedId;
            const parts = rowLine2(r, tab);
            // Named by its content (what either layout shows) plus the sr-only words (rowSpeech).
            const say = rowSpeech(r, tab);
            return (
              <li key={r.m.id}>
                <button
                  type="button"
                  class="game-row ranking-row"
                  data-short-id={r.m.shortId}
                  data-depth={r.depth > 0 ? String(Math.min(r.depth, 3)) : undefined}
                  aria-pressed={selected}
                  title={rowTitle(r.m)}
                  tabIndex={i === tabStop ? 0 : -1}
                  onClick={() => onSelect(r.m.shortId)}
                >
                  <span class="row-index">{i + 1}.</span>
                  <span class="row-main">
                    <span class="row-line1">
                      <span class="row-habit">{habitLabel(r.m)}</span>
                      <span class="sr-only row-sev-sr">{say.severity}</span>
                      <span class="sr-only">{say.color}</span>
                      <span class="row-context">{contexts.get(r.m.id)}</span>
                    </span>
                    <span class="row-line2">
                      {parts.map((p, j) => (
                        <Fragment key={j}>
                          {j > 0 ? ' · ' : ''}
                          <span class={p.tone ? `tone-${p.tone}` : undefined}>{p.text}</span>
                        </Fragment>
                      ))}
                    </span>
                    <span class="row-sev">
                      {r.m.kind === 'book' ? 'Book choice' : SEVERITY_WORD[r.m.severity]}
                      {say.stripSeverity ? <span class="sr-only">{say.stripSeverity}</span> : null} · {formatCount(r.k)} of {formatCount(r.n)}
                      <span class="sr-only">{say.stripCount}</span>
                    </span>
                    <span class="row-strip-meta">
                      <span class="sr-only">{say.stripDate}</span>
                      {localDate(r.m.lastPlayedAt)}
                    </span>
                  </span>
                  <span class="row-count">
                    {formatCount(r.k)} of {formatCount(r.n)}
                    <span class="sr-only">{say.wideCount}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {left > 0 && !loading ? (
        <button type="button" class="btn ghost small ranking-more" onClick={() => setPage({ key: resetKey, limit: limit + ROW_PAGE })}>
          Show {Math.min(left, ROW_PAGE)} more <span class="faint num">· {formatCount(left)} not shown</span>
        </button>
      ) : null}
    </section>
  );
}
