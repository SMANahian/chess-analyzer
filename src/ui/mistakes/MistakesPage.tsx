// Mistakes (`#/leaks`, `#/leaks/<shortId>`): your recurring mistakes on the board page, as OpenMoves'
// Review mistakes. The URL holds the selection (replace navigation) and the list (`?tab=`);
// `?opening=&color=` set the filters and `?games=` brings Your games into view, then go.
import '../styles/mistakes.css';
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Profile, ViewFilters } from '../../core/types';
import * as store from '../../state/store';
import { AnalysisSettings } from '../components/AnalysisSettings';
import { PageHead, SetupFold } from '../components/BoardPage';
import { Segmented } from '../components/forms';
import { useAction, useNow } from '../components/hooks';
import { clearedFilters, filterChipList, monthsOfSince, parseLeakTab, sinceForMonths, sinceNeedsReanchor, tabList, type LeakTab } from '../components/leakView';
import { href, navigate, type PageProps, type Route } from '../router';
import { FiltersPanel } from './FiltersPanel';
import { GamesCard } from './GamesCard';
import { BUCKET_LABEL, EMPTY_BUCKET, SORT_OPTION_LABEL, countsOf, jobState, listState, presentSpeeds, rankRows, sortLabel, type ListState } from './mistakesView';
import { StateCard } from './StateCard';
import { MistakeWorkspace, MODES, type Mode } from './Workspace';
import { YourGames, useGamesRequest, type GamesRequest } from './YourGamesCard';

export default function MistakesPage({ route }: PageProps): JSX.Element | null {
  const self = store.selfProfile.value;
  // Without an own profile the shell shows "No games yet" instead of this page.
  return self ? <Mistakes route={route} self={self} /> : null;
}

/** A "last N months" filter is a rolling window: move a stored date that has drifted. */
function useRollingSince(now: number): void {
  const since = store.filters.value.since;
  useEffect(() => {
    if (sinceNeedsReanchor(since, now)) store.setFilters({ since: sinceForMonths(monthsOfSince(since, now), now) });
  }, [since, now]);
}

/**
 * `?opening=&color=` (from Openings) set the filters; `?games=1|settings|pgn` asks for Your games. Both
 * are handled once and stripped from the URL in one replace.
 */
function useQueryRequests(route: Route, onGames: (kind: GamesRequest['kind']) => void): void {
  const { opening, color, games } = route.query;
  useEffect(() => {
    if (opening === undefined && color === undefined && games === undefined) return;
    if (opening !== undefined || color !== undefined) {
      store.setFilters({
        ...(opening !== undefined ? { opening: opening || null } : {}),
        ...(color === 'white' || color === 'black' || color === 'both' ? { color } : {}),
      });
    }
    if (games !== undefined) onGames(games === 'settings' ? 'settings' : games === 'pgn' ? 'pgn' : 'card');
    const rest = { ...route.query, opening: undefined, color: undefined, games: undefined };
    navigate(href('leaks', route.id, rest), { replace: true });
  }, [opening, color, games]);
}

const SORTS = Object.keys(SORT_OPTION_LABEL) as ViewFilters['sort'][];

/** The list's order, right of its title. */
function SortSelect({ sort }: { sort: ViewFilters['sort'] }): JSX.Element {
  return (
    <select class="sort-select" aria-label="Sort" value={sort} onChange={e => store.setFilters({ sort: e.currentTarget.value as ViewFilters['sort'] })}>
      {SORTS.map(s => (
        <option key={s} value={s}>
          {sortLabel(s)}
        </option>
      ))}
    </select>
  );
}

function Mistakes({ route, self }: PageProps & { self: Profile }): JSX.Element {
  const now = useNow(60_000);
  const tab = parseLeakTab(route.query.tab);
  const [mode, setMode] = useState<Mode>('learn');
  const [request, setRequest] = useState<GamesRequest | null>(null);
  const [run, running] = useAction();

  const askGames = (kind: GamesRequest['kind']): void => {
    setMode('learn');
    setRequest(r => ({ kind, n: (r?.n ?? 0) + 1 }));
  };
  useQueryRequests(route, askGames);
  useRollingSince(now);
  useGamesRequest(request);

  const all = store.mistakes.value;
  const visible = store.visibleMistakes.value;
  const games = store.games.value;
  const f = store.filters.value;
  const present = useMemo(() => presentSpeeds(games), [games]);
  const filtered = filterChipList(f, present, now).length > 0 || f.query.trim() !== '';
  const rows = useMemo(() => rankRows(tab, visible, all, now), [tab, visible, all, now]);
  const gamesById = useMemo(() => new Map(games.map(g => [g.key, g])), [games]);
  const job = jobState(store.syncProgress.value, store.analysisProgress.value, self.id, 'your');
  const state = listState({
    tab,
    rows: rows.length,
    games: games.length,
    analyzed: self.lastAnalysisAt !== undefined,
    working: job.working,
    filtered,
  });

  const byId = route.id !== undefined ? store.getMistakeByShortId(route.id) : undefined;
  const missing = route.id !== undefined && !byId;
  const selected = byId ?? (route.id === undefined ? (rows[0]?.m ?? null) : null);
  const row = selected ? rows.find(r => r.m.id === selected.id) : undefined;
  const counts = row ? { k: row.k, n: row.n } : selected ? countsOf(selected, f, now) : { k: 0, n: 0 };

  const tabQuery = (t: LeakTab): Record<string, string> | undefined => (t === 'active' ? undefined : { tab: t });
  const select = (shortId: string | null): void => navigate(href('leaks', shortId ?? undefined, tabQuery(tab)), { replace: true });
  const bucketCounts: Record<LeakTab, number> = {
    active: visible.length,
    mastered: tabList(all, 'mastered', now).length,
    ignored: tabList(all, 'ignored', now).length,
    snoozed: tabList(all, 'snoozed', now).length,
  };

  const analyzeMine = (): void => void run(() => (self.accounts.length > 0 ? store.refresh() : store.analyze()));
  const clearFilters = (): void => store.setFilters({ ...clearedFilters(f), query: '' });
  const placeholder = missing ? (
    <StateCard
      title="This mistake isn’t in your list."
      actions={
        <button type="button" class="btn" onClick={() => select(null)}>
          Show the first mistake
        </button>
      }
    />
  ) : (
    <ListStateCard
      state={state}
      onOpenGames={() => askGames('card')}
      onSettings={() => askGames('settings')}
      onAnalyze={analyzeMine}
      analyzing={running}
      onClear={clearFilters}
    />
  );

  const side = (
    <>
      <PageHead title="Mistakes">
        <Segmented<Mode> label="Mode" hideLabel options={MODES} value={mode} onChange={setMode} />
      </PageHead>
      <SetupFold label="Games and filters" openRequest={request?.n ?? 0}>
        <YourGames />
        <FiltersPanel now={now} tab={tab} counts={bucketCounts} onTab={t => navigate(href('leaks', undefined, tabQuery(t)), { replace: true })} />
        <AnalysisSettings openRequest={request?.kind === 'settings' ? request.n : 0} />
      </SetupFold>
    </>
  );
  const lower = selected && games.length > 0 ? <GamesCard scout={false} m={selected} filters={f} games={gamesById} /> : null;

  return (
    <div class="mistakes-page">
      <MistakeWorkspace
        subject="self"
        profileId={self.id}
        rows={rows}
        selected={selected}
        counts={counts}
        onSelect={select}
        mode={mode}
        tab={tab}
        side={side}
        ranking={{
          title: tab === 'active' ? 'Your mistakes' : BUCKET_LABEL[tab],
          controls: <SortSelect sort={f.sort} />,
          empty: state === 'empty-bucket' && tab !== 'active' ? <p class="muted">{EMPTY_BUCKET[tab]}</p> : undefined,
          loading: state === 'working',
          resetKey: `${tab}|${JSON.stringify(f)}`,
          hidden: all.length === 0 && state !== 'working',
        }}
        sort={f.sort}
        analyzing={job.working}
        boardStatus={selected ? null : job.text}
        placeholder={placeholder}
        lower={lower}
        now={now}
      />
    </div>
  );
}

interface ListStateCardProps {
  state: ListState;
  onOpenGames(): void;
  onSettings(): void;
  onAnalyze(): void;
  analyzing: boolean;
  onClear(): void;
}

/**
 * The card under the board while the list is empty: one line and one button. A running job speaks
 * over the board and in the list instead, and an empty list in the list.
 */
function ListStateCard({ state, onOpenGames, onSettings, onAnalyze, analyzing, onClear }: ListStateCardProps): JSX.Element | null {
  switch (state) {
    case 'no-games':
      return (
        <StateCard
          title="No games yet."
          actions={
            <button type="button" class="btn filled" onClick={onOpenGames}>
              Add your games
            </button>
          }
        />
      );
    case 'not-analyzed':
      return (
        <StateCard
          title="Not analyzed yet."
          actions={
            <button type="button" class="btn filled" disabled={analyzing} onClick={onAnalyze}>
              Analyze my games
            </button>
          }
        />
      );
    case 'none-found':
      return (
        <StateCard
          title="No recurring mistakes found."
          actions={
            <button type="button" class="btn" onClick={onSettings}>
              Advanced settings
            </button>
          }
        />
      );
    case 'filtered-out':
      return (
        <StateCard
          title="No mistakes match these filters."
          actions={
            <button type="button" class="btn" onClick={onClear}>
              Clear filters
            </button>
          }
        />
      );
    default:
      return null;
  }
}
