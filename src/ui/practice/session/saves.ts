// Grades saved during a session: what is in flight, what failed (the stats card offers Retry), and a
// promise that settles once everything has been written (LeaveSession waits for it).
import { useMemo, useRef, useState } from 'preact/hooks';
import type { Grade, SessionCard } from '../../../core/types';
import * as store from '../../../state/store';

interface SaveJob {
  card: SessionCard;
  grade: Grade;
}

export interface Saves {
  /** Saves in flight. */
  pending: number;
  /** Saves that failed and have not been retried. */
  failed: number;
  save(card: SessionCard, grade: Grade): void;
  /** Runs the failed saves again. */
  retry(): void;
  /** Resolves once nothing is in flight: true when every save so far succeeded. */
  settled(): Promise<boolean>;
}

export function useSaves(): Saves {
  const inflight = useRef(new Set<Promise<void>>());
  const failedJobs = useRef<SaveJob[]>([]);
  const [counts, setCounts] = useState({ pending: 0, failed: 0 });

  return useMemo(() => {
    const update = (): void => setCounts({ pending: inflight.current.size, failed: failedJobs.current.length });
    const run = (job: SaveJob): void => {
      const p: Promise<void> = store
        .gradeCard(job.card, job.grade)
        .then(
          () => undefined,
          (err: unknown) => {
            console.error('Couldn’t save a practice result', err);
            failedJobs.current.push(job);
          },
        )
        .finally(() => {
          inflight.current.delete(p);
          update();
        });
      inflight.current.add(p);
      update();
    };
    const settled = async (): Promise<boolean> => {
      while (inflight.current.size > 0) await Promise.allSettled([...inflight.current]);
      return failedJobs.current.length === 0;
    };
    return {
      pending: counts.pending,
      failed: counts.failed,
      save: (card, grade) => run({ card, grade }),
      retry: () => {
        const jobs = failedJobs.current;
        failedJobs.current = [];
        jobs.forEach(run);
        update();
      },
      settled,
    };
  }, [counts]);
}
