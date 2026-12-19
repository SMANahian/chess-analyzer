// A scouted player on Scout (`#/scout/<id>?m=<shortId>`): the Mistakes workspace seen from your side —
// the board shows the position after their habit, oriented to your color, with the green punishment
// arrow. The left column holds the player (with Prep drill), their job and the report's own filters; their
// games from the position and their openings sit under the card. It reads their data again while
// their job runs.
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Mistake, StoredGame } from '../../core/types';
import * as store from '../../state/store';
import { PageHead, SetupFold } from '../components/BoardPage';
import { Segmented } from '../components/forms';
import { useAction, useNow } from '../components/hooks';
import { ProgressCard } from '../components/ProgressCard';
import { GamesCard } from '../mistakes/GamesCard';
import { countsOf, jobState, plainRows, sortLabel } from '../mistakes/mistakesView';
import { StateCard } from '../mistakes/StateCard';
import { MistakeWorkspace, MODES, type Mode } from '../mistakes/Workspace';
import { href, navigate, type Route } from '../router';
import { unlockForSession } from '../sound';
import { PlayerCard } from './PlayerCard';
import { ScoutForm } from './ScoutForm';
import { NO_SCOUT_FILTERS, isFiltered, isWorking, scoutState, theirMistakes, viewFilters, type ScoutFilters, type ScoutState } from './scoutView';
import { TheirFilters } from './TheirFilters';
import { TheirOpenings } from './TheirOpenings';
import { useScout, type ScoutData } from './useScout';

/** The player Scout showed last in this tab (`#/scout` opens it again). */
export const lastScoutId: { current: string | null } = { current: null };

const NO_MISTAKES: Mistake[] = [];
const NO_GAMES: StoredGame[] = [];

export function ScoutReport({ route, profileId }: { route: Route; profileId: string }): JSX.Element {
  const { data, error, reload } = useScout(profileId);
  useEffect(() => {
    lastScoutId.current = profileId;
  }, [profileId]);
  if (error && !data) return <ReportError message={error} onRetry={reload} />;
  return <Report route={route} profileId={profileId} data={data} />;
}

function ReportError({ message, onRetry }: { message: string; onRetry(): void }): JSX.Element {
  return (
    <div class="start-page">
      <section class="card system-card" aria-labelledby="scout-error-title">
        <h1 id="scout-error-title">Couldn’t open this player</h1>
        <p>{message}</p>
        <button type="button" class="btn" onClick={onRetry}>
          Try again
        </button>
      </section>
    </div>
  );
}

/** `data` is null while the player's games are first read: the page shows, without a list yet. */
function Report({ route, profileId, data }: { route: Route; profileId: string; data: ScoutData | null }): JSX.Element | null {
  const profile = data?.profile ?? store.profiles.value.find(p => p.id === profileId);
  const mistakes = data?.mistakes ?? NO_MISTAKES;
  const games = data?.games ?? NO_GAMES;
  const now = useNow(60_000);
  const [mode, setMode] = useState<Mode>('learn');
  const [filters, setFilters] = useState<ScoutFilters>(NO_SCOUT_FILTERS);
  // > 0: the Scout a player form shows (each new value focuses its first field).
  const [adding, setAdding] = useState(0);
  const [run, running] = useAction();

  const sync = store.syncProgress.value;
  const analysis = store.analysisProgress.value;
  const all = useMemo(() => theirMistakes(mistakes, now), [mistakes, now]);
  const listed = useMemo(() => theirMistakes(mistakes, now, filters), [mistakes, now, filters]);
  const rows = useMemo(() => plainRows(listed, mistakes), [listed, mistakes]);
  const gamesById = useMemo(() => new Map(games.map(g => [g.key, g])), [games]);
  if (!profile) return null;
  const working = isWorking(sync, analysis, profile.id);
  const job = jobState(sync, analysis, profile.id, 'their');
  const drillable = all.some(m => m.refutation);
  const state = data
    ? scoutState({
        rows: rows.length,
        working,
        busy: store.busy.value || store.otherTabBusy.value,
        analyzed: profile.lastAnalysisAt !== undefined,
        filtered: isFiltered(filters),
      })
    : 'working';

  const asked = route.query.m;
  const byId = asked !== undefined ? mistakes.find(m => m.shortId === asked) : undefined;
  const missing = data !== null && asked !== undefined && !byId;
  const selected = byId ?? (asked === undefined ? (rows[0]?.m ?? null) : null);
  const row = selected ? rows.find(r => r.m.id === selected.id) : undefined;
  const counts = row ? { k: row.k, n: row.n } : selected ? countsOf(selected, viewFilters(filters), now) : { k: 0, n: 0 };
  const select = (shortId: string | null): void => navigate(href('scout', profile.id, shortId ? { m: shortId } : undefined), { replace: true });

  const closeForm = (): void => {
    setAdding(0);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.player-add')?.focus());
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
  ) : data ? (
    <ScoutStateCard
      state={state}
      analyzing={running}
      onAnalyze={() => void run(() => store.refresh(profile.id))}
      onClear={() => setFilters(NO_SCOUT_FILTERS)}
    />
  ) : null;

  const side = (
    <>
      <PageHead title="Scout">
        <Segmented<Mode> label="Mode" hideLabel options={MODES} value={mode} onChange={setMode} />
      </PageHead>
      <SetupFold label="Player and filters">
        {adding > 0 ? (
          <ScoutForm onCancel={closeForm} focusRequest={adding} onAdded={() => setAdding(0)} />
        ) : (
          <PlayerCard profile={profile} games={games.length} now={now} onAdd={() => setAdding(n => n + 1)}>
            {drillable ? (
              <a class="btn block" href={href('train', undefined, { scout: profile.id, from: 'scout' })} onClick={unlockForSession}>
                Prep drill
              </a>
            ) : null}
          </PlayerCard>
        )}
        <ProgressCard profileId={profile.id} />
        <TheirFilters value={filters} onChange={patch => setFilters(f => ({ ...f, ...patch }))} />
      </SetupFold>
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
    <div class="scout-page">
      <MistakeWorkspace
        subject="scout"
        profileId={profile.id}
        rows={rows}
        selected={selected}
        counts={counts}
        onSelect={select}
        mode={mode}
        tab="active"
        side={side}
        ranking={{
          title: 'Their mistakes',
          controls: <span class="muted small">{sortLabel('impact')}</span>,
          loading: state === 'working',
          resetKey: `${profile.id}|${filters.color}|${filters.query}`,
          // An empty list would be an empty card next to the state card.
          hidden: rows.length === 0 && state !== 'working',
        }}
        sort="impact"
        analyzing={job.working}
        boardStatus={selected ? null : job.text}
        placeholder={placeholder}
        lower={lower}
        now={now}
      />
    </div>
  );
}

interface ScoutStateCardProps {
  state: ScoutState;
  analyzing: boolean;
  onAnalyze(): void;
  onClear(): void;
}

/** The card under the board while their list is empty: one line and at most one button. */
function ScoutStateCard({ state, analyzing, onAnalyze, onClear }: ScoutStateCardProps): JSX.Element | null {
  switch (state) {
    case 'queued':
      return <StateCard live title="Waiting for the current job." />;
    case 'not-analyzed':
      return (
        <StateCard
          title="Not analyzed yet."
          actions={
            <button type="button" class="btn filled" disabled={analyzing} onClick={onAnalyze}>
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
