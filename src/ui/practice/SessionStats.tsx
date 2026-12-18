// The session's stats card (`section.card.drill-stats`): positions practiced, the Recalled / Shown /
// Missed tally by first attempt, retries left, warm-up misses and a failed save.
import type { JSX } from 'preact';
import { plural } from '../components/format';
import type { Tally } from '../components/trainFlow';

export interface SessionStatsProps {
  practiced: number;
  total: number;
  tally: Readonly<Record<Tally, number>>;
  retriesLeft: number;
  warmMisses: number;
  saveFailed: boolean;
  onRetrySave(): void;
}

export function SessionStats({ practiced, total, tally, retriesLeft, warmMisses, saveFailed, onRetrySave }: SessionStatsProps): JSX.Element {
  const extras = [
    retriesLeft > 0 ? `${plural(retriesLeft, 'retry', 'retries')} left` : null,
    warmMisses > 0 ? plural(warmMisses, 'warm-up miss', 'warm-up misses') : null,
  ].filter((x): x is string => x !== null);
  return (
    <section class="card drill-stats" aria-labelledby="stats-heading">
      <h2 id="stats-heading">
        {practiced} of {plural(total, 'position')} practiced
      </h2>
      <div class="session-tally">
        <span>
          <strong>{tally.recalled}</strong> Recalled
        </span>
        <span>
          <strong>{tally.shown}</strong> Shown
        </span>
        <span>
          <strong>{tally.missed}</strong> Missed
        </span>
      </div>
      {extras.length > 0 ? <p class="muted">{extras.join(' · ')}</p> : null}
      {saveFailed ? (
        <p class="warn">
          Couldn’t save your progress.{' '}
          <button type="button" class="link" onClick={onRetrySave}>
            Retry
          </button>
        </p>
      ) : null}
    </section>
  );
}
