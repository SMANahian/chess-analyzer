// What Practice can offer the own profile while no session runs (practiceView.progressPhase): it waits
// until the profile's games and mistakes are known and its jobs have been quiet for a moment, so an
// empty state never flashes up between a download and the analysis that follows it.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Profile } from '../../core/types';
import { bootState } from '../components/diagnostics';
import * as store from '../../state/store';
import { dataKnown, otherTabJobFor, progressPhase, setAsideCount, settledState, type ProgressPhase } from './practiceView';

/** How long nothing must run before an empty state shows (jobs hand over to each other with short gaps). */
const SETTLE_MS = 1_500;

/** A job of this profile runs here (download, rate-limit pause, analysis), or in another tab (otherTabJobFor). */
export function jobRunning(profileId: string): boolean {
  const sync = store.syncProgress.value;
  const analysis = store.analysisProgress.value;
  const syncing = sync?.profileId === profileId && (sync.phase === 'running' || sync.phase === 'cooldown');
  const analyzing = analysis?.profileId === profileId && (analysis.phase === 'preparing' || analysis.phase === 'evaluating');
  const elsewhere = otherTabJobFor(profileId, { busy: store.otherTabBusy.value, profileId: store.otherTabProfile.value });
  return syncing || analyzing || elsewhere;
}

/** Whether an empty state may show: `known` settles at once until a job runs, then SETTLE_MS of quiet does. */
function useSettled(running: boolean, known: boolean): { settled: boolean; sawJob: boolean } {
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

export function usePracticePhase(profile: Profile): ProgressPhase {
  const gameList = store.games.value;
  const mistakes = store.mistakes.value;
  const counts = store.practiceCounts.value;
  const analyzed = profile.lastAnalysisAt !== undefined;
  const running = jobRunning(profile.id);
  // The store publishes the profile a moment before its games and mistakes (at start-up, and after
  // loading the example or a backup): until they arrive, an empty list means nothing yet.
  const [initial] = useState(() => ({ games: store.games.peek(), mistakes: store.mistakes.peek() }));
  const known = dataKnown({
    booting: bootState.value === 'loading',
    games: gameList.length,
    mistakes: mistakes.length,
    arrived: gameList !== initial.games || mistakes !== initial.mistakes,
    analyzed,
  });
  const { settled, sawJob } = useSettled(running, known);
  return progressPhase({
    trainable: counts.trainable,
    loading: !settled && !sawJob,
    running: !settled,
    games: gameList.length,
    analyzed,
    setAside: counts.trainable > 0 ? 0 : setAsideCount(mistakes, Date.now()),
  });
}
