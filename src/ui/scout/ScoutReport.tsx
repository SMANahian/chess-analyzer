// A scouted player's report (`#/scout/<id>?m=<shortId>`; spec §4.7): the Mistakes workspace seen from
// your side — the board shows the position after their habit, oriented to your color, with the green
// punishment arrow. "Their games" and the report's own filters fill the column; "Their games from this
// position" and "Their openings" sit under it. The report reads their data again while their job runs.
import type { JSX } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import * as store from '../../state/store';
import { useAction, useMediaQuery, useNow } from '../components/hooks';
import { MoreMenu } from '../components/MoreMenu';
import { SkeletonBoard, SkeletonRows } from '../components/Skeleton';
import { pageNote } from '../components/shellSlots';
import { GamesCard } from '../mistakes/GamesCard';
import { GamesFiltersSheet } from '../mistakes/GamesFiltersSheet';
import { FiltersToggle, ModeTray, useFiltersHidden } from '../mistakes/HeadControls';
import { PHONE_QUERY, countsOf, jobState, plainRows } from '../mistakes/mistakesView';
import { StateCard } from '../mistakes/StateCard';
import { MistakeWorkspace, type Mode } from '../mistakes/Workspace';
import { href, navigate, type Route } from '../router';
import { unlockForSession } from '../sound';
import { scoutMenuItems } from './PlayerCard';
import {
  NO_SCOUT_FILTERS,
  isFiltered,
  isWorking,
  reportSubtitle,
  scoutState,
  theirMistakes,
  viewFilters,
  type ScoutFilters,
  type ScoutState,
} from './scoutView';
import { TheirFilters } from './TheirFilters';
import { TheirGamesCard } from './TheirGamesCard';
import { TheirOpenings } from './TheirOpenings';
import { useScout, type ScoutData } from './useScout';

export function ScoutReport({ route, profileId }: { route: Route; profileId: string }): JSX.Element {
  const { data, error, reload } = useScout(profileId);
  const exists = store.profiles.value.some(p => p.id === profileId);
  // A removed player can't come back: no Try again then, only the way back.
  if (error && (!data || !exists)) return <ReportError message={error} onRetry={exists ? reload : undefined} />;
  if (!data) return <ReportSkeleton />;
  return <Report route={route} data={data} />;
}

function ReportError({ message, onRetry }: { message: string; onRetry?: () => void }): JSX.Element {
  return (
    <div class="mistakes-page scout-report">
      <section class="card scout-error" aria-labelledby="scout-error-title">
        <h1 id="scout-error-title">Couldn’t open this report</h1>
        <p>{message}</p>
        <div class="mistakes-empty-actions">
          <a class="btn primary" href={href('scout')}>
            Back to Scout
          </a>
          {onRetry ? (
            <button type="button" class="btn" onClick={onRetry}>
              Try again
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function ReportSkeleton(): JSX.Element {
  return (
    <div class="mistakes-page scout-report" aria-busy="true">
      <div class="scout-skeleton-head">
        <span class="skeleton" style={{ width: '14rem', height: '2rem' }} />
        <span class="skeleton" style={{ width: '20rem', maxWidth: '100%', height: '1rem' }} />
      </div>
      <div class="scout-skeleton">
        <SkeletonBoard />
        <SkeletonRows rows={5} label="Loading the report" />
      </div>
    </div>
  );
}

function Report({ route, data }: { route: Route; data: ScoutData }): JSX.Element {
  const { profile, mistakes, games } = data;
  const now = useNow(60_000);
  const narrow = useMediaQuery(PHONE_QUERY);
  const [mode, setMode] = useState<Mode>('learn');
  const [filters, setFilters] = useState<ScoutFilters>(NO_SCOUT_FILTERS);
  const [sheetOpen, setSheetOpen] = useState(false);
  const filtersHidden = useFiltersHidden();
  const [run, running] = useAction();

  const sync = store.syncProgress.value;
  const analysis = store.analysisProgress.value;
  const working = isWorking(sync, analysis, profile.id);
  const job = jobState(sync, analysis, profile.id, 'their');
  const all = useMemo(() => theirMistakes(mistakes, now), [mistakes, now]);
  const listed = useMemo(() => theirMistakes(mistakes, now, filters), [mistakes, now, filters]);
  const rows = useMemo(() => plainRows(listed, mistakes), [listed, mistakes]);
  const gamesById = useMemo(() => new Map(games.map(g => [g.key, g])), [games]);
  const drillable = all.some(m => m.refutation);
  const state = scoutState({
    rows: rows.length,
    working,
    busy: store.busy.value || store.otherTabBusy.value,
    analyzed: profile.lastAnalysisAt !== undefined,
    filtered: isFiltered(filters),
  });

  const asked = route.query.m;
  const byId = asked !== undefined ? mistakes.find(m => m.shortId === asked) : undefined;
  const missing = asked !== undefined && !byId;
  const selected = byId ?? (asked === undefined ? (rows[0]?.m ?? null) : null);
  const row = selected ? rows.find(r => r.m.id === selected.id) : undefined;
  const counts = row ? { k: row.k, n: row.n } : selected ? countsOf(selected, viewFilters(filters), now) : { k: 0, n: 0 };
  const select = (shortId: string | null): void =>
    navigate(href('scout', profile.id, shortId ? { m: shortId } : undefined), { replace: true });

  const patchFilters = (patch: Partial<ScoutFilters>): void => setFilters(f => ({ ...f, ...patch }));
  const learn = mode === 'learn';
  const activeFilters = (filters.color !== 'both' ? 1 : 0) + (filters.query.trim() ? 1 : 0);
  const onRemoved = (): void => {
    pageNote.value = { text: `${profile.name} removed.`, path: '/scout' };
    navigate(href('scout'), { replace: true });
  };

  const placeholder = missing ? (
    <StateCard
      title="This mistake isn’t in their list."
      actions={
        <button type="button" class="btn" onClick={() => select(null)}>
          Show the first mistake
        </button>
      }
    />
  ) : (
    <ScoutStateCard
      state={state}
      analyzing={running}
      onAnalyze={() => void run(() => store.refresh(profile.id))}
      onClear={() => setFilters(NO_SCOUT_FILTERS)}
    />
  );

  const columnCards = (
    <>
      <TheirGamesCard profile={profile} games={games} />
      <TheirFilters value={filters} onChange={patchFilters} />
    </>
  );
  const lower =
    games.length > 0 ? (
      <>
        {selected ? <GamesCard scout m={selected} filters={viewFilters(filters)} games={gamesById} /> : null}
        <TheirOpenings games={games} listed={all} />
      </>
    ) : null;

  return (
    <div class="mistakes-page scout-report">
      <a class="btn ghost small scout-back" href={href('scout')}>
        <span aria-hidden="true">←</span> All players
      </a>
      <header class="setup-head">
        <div class="setup-title">
          <h1>{profile.name}</h1>
          <p class="page-sub">{reportSubtitle(profile.accounts, games.length, profile.lastSyncAt, now)}</p>
        </div>
        <div class="setup-actions">
          <ModeTray mode={mode} onChange={setMode} />
          {learn ? (
            <FiltersToggle
              narrow={narrow}
              hidden={filtersHidden.hidden}
              onToggle={filtersHidden.toggle}
              onOpenSheet={() => setSheetOpen(true)}
              active={activeFilters}
            />
          ) : null}
          {drillable ? (
            <a class="btn primary" href={href('train', undefined, { scout: profile.id, from: 'scout' })} onClick={unlockForSession}>
              Prep drill <span aria-hidden="true">→</span>
            </a>
          ) : null}
          <MoreMenu label={`More actions for ${profile.name}`} items={scoutMenuItems(profile, onRemoved)} />
        </div>
      </header>
      <MistakeWorkspace
        subject="scout"
        profileId={profile.id}
        rows={rows}
        selected={selected}
        counts={counts}
        onSelect={select}
        mode={mode}
        tab="active"
        filters={learn && !narrow ? columnCards : null}
        filtersHidden={filtersHidden.hidden}
        ranking={{
          title: 'Their mistakes',
          loading: state === 'working',
          resetKey: `${filters.color}|${filters.query}`,
          // No bucket select here: an empty list would be an empty card under the state card.
          hidden: rows.length === 0 && state !== 'working',
        }}
        sort="impact"
        analyzing={job.working}
        boardStatus={selected ? null : job.text}
        placeholder={placeholder}
        lower={lower}
        now={now}
      />
      {narrow ? (
        <GamesFiltersSheet open={sheetOpen} onClose={() => setSheetOpen(false)} shown={listed.length} hasGames={games.length > 0}>
          {columnCards}
        </GamesFiltersSheet>
      ) : null}
    </div>
  );
}

interface ScoutStateCardProps {
  state: ScoutState;
  analyzing: boolean;
  onAnalyze(): void;
  onClear(): void;
}

/** The info column while their list is empty (spec §4.7 states): one line and at most one button. */
function ScoutStateCard({ state, analyzing, onAnalyze, onClear }: ScoutStateCardProps): JSX.Element | null {
  switch (state) {
    case 'queued':
      return <StateCard live title="Waiting for the current job." />;
    case 'not-analyzed':
      return (
        <StateCard
          title="Not analyzed yet."
          actions={
            <button type="button" class="btn primary" disabled={analyzing} onClick={onAnalyze}>
              Analyze their games
            </button>
          }
        />
      );
    case 'none-found':
      return <StateCard title="No recurring mistakes found." />;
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
