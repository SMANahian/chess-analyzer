// The Practice overview (OM:05): the player's name and one fact line, the job card,
// then Progress and Settings side by side and Browse positions under them. Until something can be
// practiced (the first run), only the job card and the Progress card show.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Profile } from '../../core/types';
import { bootState } from '../components/diagnostics';
import { useAction } from '../components/hooks';
import { ProgressCard } from '../components/ProgressCard';
import { href } from '../router';
import * as store from '../../state/store';
import { BrowsePositions } from './BrowsePositions';
import { PracticeSettings } from './PracticeSettings';
import { ProgressPanel } from './ProgressPanel';
import { StorageNote } from './StorageNote';
import { canUpdateGames, dataKnown, otherTabJobFor, progressPhase, setAsideCount, settledState, showsExtras, subLine } from './practiceView';

/** How long nothing must run before an empty state shows (jobs hand over to each other with short gaps). */
const SETTLE_MS = 1_500;

/** A job of this profile runs here (download, rate-limit pause, analysis), or in another tab (otherTabJobFor). */
function jobRunning(profileId: string): boolean {
  const sync = store.syncProgress.value;
  const analysis = store.analysisProgress.value;
  const syncing = sync?.profileId === profileId && (sync.phase === 'running' || sync.phase === 'cooldown');
  const analyzing = analysis?.profileId === profileId && (analysis.phase === 'preparing' || analysis.phase === 'evaluating');
  const elsewhere = otherTabJobFor(profileId, { busy: store.otherTabBusy.value, profileId: store.otherTabProfile.value });
  return syncing || analyzing || elsewhere;
}

interface Settled {
  /** An empty state may show (see settledState). */
  settled: boolean;
  /** A job of this profile ran since the page opened. */
  sawJob: boolean;
}

/** Whether an empty state may show: `known` settles at once until a job runs, then SETTLE_MS of quiet does. */
function useSettled(running: boolean, known: boolean): Settled {
  const [quiet, setQuiet] = useState(false);
  const sawJob = useRef(false);
  if (running) sawJob.current = true;
  useEffect(() => {
    setQuiet(false);
    if (running) return;
    const id = setTimeout(() => setQuiet(true), SETTLE_MS);
    return () => clearTimeout(id);
  }, [running]);
  return { settled: settledState({ running, quiet, known, sawJob: sawJob.current }), sawJob: sawJob.current };
}

export function Overview({ profile }: { profile: Profile }): JSX.Element {
  const gameList = store.games.value;
  const mistakes = store.mistakes.value;
  const games = gameList.length;
  const counts = store.practiceCounts.value;
  const analyzed = profile.lastAnalysisAt !== undefined;
  const running = jobRunning(profile.id);
  // The store publishes the profile a moment before its games and mistakes (at start-up, and after
  // loading the example or a backup): until they arrive, an empty list means nothing yet.
  const [initial] = useState(() => ({ games: store.games.peek(), mistakes: store.mistakes.peek() }));
  const known = dataKnown({
    booting: bootState.value === 'loading',
    games,
    mistakes: mistakes.length,
    arrived: gameList !== initial.games || mistakes !== initial.mistakes,
    analyzed,
  });
  const { settled, sawJob } = useSettled(running, known);
  const phase = progressPhase({
    trainable: counts.trainable,
    loading: !settled && !sawJob,
    running: !settled,
    games,
    analyzed,
    setAside: counts.trainable > 0 ? 0 : setAsideCount(mistakes, Date.now()),
  });
  const extras = showsExtras(phase);
  return (
    <div class="practice-home">
      <div class="setup-head practice-head">
        <div class="setup-title">
          <h1>{profile.name}</h1>
          <p class="page-sub">{subLine(profile, games)}</p>
        </div>
        <div class="practice-actions">
          <a class="btn" href={href('leaks', undefined, { games: '1' })}>
            Manage games
          </a>
          {canUpdateGames(profile) ? <UpdateGames /> : null}
        </div>
      </div>
      <StorageNote demo={profile.demo === true} />
      <ProgressCard profileId={profile.id} firstRun={!analyzed} />
      <div class={extras ? 'practice-grid' : 'practice-grid single'}>
        <ProgressPanel phase={phase} profile={profile} />
        {extras ? <PracticeSettings /> : null}
      </div>
      {extras ? <BrowsePositions count={counts.trainable} /> : null}
    </div>
  );
}

function UpdateGames(): JSX.Element {
  const [run, pending] = useAction();
  const disabled = pending || store.busy.value || store.otherTabBusy.value;
  return (
    <button type="button" class="btn positive" disabled={disabled} onClick={() => void run(() => store.refresh())}>
      Update games
    </button>
  );
}
