// A scouted player's games and mistakes (store.loadScout) for Scout. The
// report reads them again every 4 s while their job runs, so new mistakes show up as they're found,
// and whenever their download or analysis finishes. A reload that changed nothing keeps the old
// objects, so the board isn't reset under the user.
import { useEffect, useState } from 'preact/hooks';
import type { Mistake, Profile, StoredGame } from '../../core/types';
import * as store from '../../state/store';
import { messageOf } from '../components/errors';
import { isWorking, sameScoutData } from './scoutView';

/** While their analysis runs, the report is read again this often. */
export const LIVE_RELOAD_MS = 4000;

export interface ScoutData {
  profile: Profile;
  mistakes: Mistake[];
  games: StoredGame[];
}

export interface ScoutLoad {
  data: ScoutData | null;
  /** Why the report couldn't be read (the player was removed, storage failed). */
  error: string | null;
  reload(): void;
}

export function useScout(profileId: string): ScoutLoad {
  const [data, setData] = useState<ScoutData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const profile = store.profiles.value.find(p => p.id === profileId);
  const working = isWorking(store.syncProgress.value, store.analysisProgress.value, profileId);
  useEffect(() => {
    let live = true;
    store
      .loadScout(profileId)
      .then(next => {
        if (!live) return;
        setData(prev => (prev && sameScoutData(prev, next) ? prev : next));
        setError(null);
      })
      .catch((err: unknown) => {
        if (live) setError(messageOf(err));
      });
    return () => {
      live = false;
    };
  }, [profileId, tick, profile?.lastSyncAt, profile?.lastAnalysisAt, profile?.name, working]);
  useEffect(() => {
    if (!working) return;
    const id = setInterval(() => setTick(t => t + 1), LIVE_RELOAD_MS);
    return () => clearInterval(id);
  }, [working]);
  return { data, error, reload: () => setTick(t => t + 1) };
}
