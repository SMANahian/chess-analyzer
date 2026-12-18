// The Practice overview (spec §4.2, §4.3; OM:05): the player's name and one fact line, the job card,
// then Progress and Settings side by side and Browse positions under them. Until something can be
// practiced (the first run), only the job card and the Progress card show.
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Profile } from '../../core/types';
import { useAction } from '../components/hooks';
import { ProgressCard } from '../components/ProgressCard';
import { href } from '../router';
import * as store from '../../state/store';
import { BrowsePositions } from './BrowsePositions';
import { PracticeSettings } from './PracticeSettings';
import { ProgressPanel } from './ProgressPanel';
import { StorageNote } from './StorageNote';
import { canUpdateGames, progressPhase, setAsideCount, showsExtras, subLine } from './practiceView';

/** How long nothing must run before an empty state shows (jobs hand over to each other with short gaps). */
const SETTLE_MS = 1_500;

/** A job of this profile runs here (download, rate-limit pause, analysis), or another tab analyzes. */
function jobRunning(profileId: string): boolean {
  const sync = store.syncProgress.value;
  const analysis = store.analysisProgress.value;
  const syncing = sync?.profileId === profileId && (sync.phase === 'running' || sync.phase === 'cooldown');
  const analyzing = analysis?.profileId === profileId && (analysis.phase === 'preparing' || analysis.phase === 'evaluating');
  return syncing || analyzing || store.otherTabBusy.value;
}

/** True once `running` has been false for SETTLE_MS (or from the start, when `settledAtStart`). */
function useSettled(running: boolean, settledAtStart: boolean): boolean {
  const [settled, setSettled] = useState(settledAtStart && !running);
  useEffect(() => {
    if (running) {
      setSettled(false);
      return;
    }
    const id = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(id);
  }, [running]);
  return settled && !running;
}

export function Overview({ profile }: { profile: Profile }): JSX.Element {
  const games = store.games.value.length;
  const counts = store.practiceCounts.value;
  const analyzed = profile.lastAnalysisAt !== undefined;
  const running = jobRunning(profile.id);
  // A profile that was just created has neither games nor an analysis yet: wait for its first job.
  const settled = useSettled(running, analyzed || games > 0);
  const phase = progressPhase({
    trainable: counts.trainable,
    running: !settled,
    games,
    analyzed,
    setAside: counts.trainable > 0 ? 0 : setAsideCount(store.mistakes.value, Date.now()),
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
