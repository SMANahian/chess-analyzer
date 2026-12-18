// Job-notice deduplication (spec §3.5). Every mounted ProgressCard registers the state it shows; the
// toast host drops a job notice only when a card of the same profile already shows that exact state.
import { signal, type ReadonlySignal } from '@preact/signals';
import { useLayoutEffect } from 'preact/hooks';
import type { Notice } from '../../state/store';

/** What one mounted ProgressCard shows: its finishedState key, or 'other-tab'. */
export interface JobSurface {
  profileId: string;
  key: string;
}

const surfaces = signal<readonly JobSurface[]>([]);

/** The job states currently on screen. */
export const jobSurfaces: ReadonlySignal<readonly JobSurface[]> = surfaces;

/** Registers a rendered job state; returns the function that removes it again. */
export function registerJobSurface(surface: JobSurface): () => void {
  const entry: JobSurface = { profileId: surface.profileId, key: surface.key };
  surfaces.value = [...surfaces.value, entry];
  return () => {
    surfaces.value = surfaces.value.filter(s => s !== entry);
  };
}

/**
 * Keeps `key` registered for `profileId` while the component shows it (null or no profile: nothing).
 * A layout effect: the surface registers in the same commit that renders it, so a toast the store raises
 * in the same tick (other-tab, a failed update) is dropped before it is painted or announced.
 */
export function useJobSurface(profileId: string | undefined, key: string | null): void {
  useLayoutEffect(() => {
    if (profileId === undefined || key === null) return;
    return registerJobSurface({ profileId, key });
  }, [profileId, key]);
}

/**
 * Whether `notice` repeats what a mounted card shows: it has a dedupeKey and a profileId, and a surface of
 * that same profile renders that same key. Every other notice (no key, another profile) shows normally.
 */
export function noticeCoveredBy(notice: Notice | null | undefined, list: readonly JobSurface[]): boolean {
  if (!notice?.dedupeKey || notice.profileId === undefined) return false;
  return list.some(s => s.profileId === notice.profileId && s.key === notice.dedupeKey);
}
