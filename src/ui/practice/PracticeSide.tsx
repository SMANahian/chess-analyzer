// Practice's left column, as OpenMoves' Study (src/practice/PracticeScreen.tsx): the title; Progress (due,
// new and up to date over one bar; during a session, the other kinds of session); Practice settings; and
// ▸ Your games, open until the games are analyzed. A prep drill has its own title and the settings only.
import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { PageHead } from '../components/BoardPage';
import { formatCount } from '../components/format';
import { prefersReducedMotion } from '../components/hooks';
import { LearnBar } from '../components/Progress';
import { YourGames, YOUR_GAMES_ID } from '../mistakes/YourGamesCard';
import * as store from '../../state/store';
import { PracticeSettings } from './PracticeSettings';
import { buttonOf, SessionLinks, useSessionButtons } from './SessionLinks';
import { StorageNote } from './StorageNote';
import type { SessionKind } from './sessionQueue';

/** A new value opens ▸ Your games and brings it into view (the "Add your games" button). */
export const yourGamesRequest = signal(0);

export interface PracticeSideProps {
  /** The route's kind of session. */
  kind: SessionKind;
  /** A session of that kind is running. */
  running?: boolean;
  /** A prep drill's player, once known. */
  scoutName?: string;
  /** Answers given here couldn't be saved. */
  saveFailed?: boolean;
  onRetrySave?(): void;
}

export function PracticeSide({ kind, running = false, scoutName, saveFailed = false, onRetrySave }: PracticeSideProps): JSX.Element {
  const failed = saveFailed ? <SaveFailed onRetry={onRetrySave} /> : null;
  if (kind === 'prep' || kind === 'one-prep') {
    return (
      <>
        <PageHead title="Prep drill">{scoutName ? <p class="sub">vs {scoutName}</p> : null}</PageHead>
        {failed}
        <PracticeSettings />
      </>
    );
  }
  return (
    <>
      <PageHead title="Practice" />
      <Progress kind={running ? kind : undefined} failed={failed} />
      <PracticeSettings />
      <GamesFold />
    </>
  );
}

/** `kind`: the running session's. */
function Progress({ kind, failed }: { kind: SessionKind | undefined; failed: JSX.Element | null }): JSX.Element {
  const c = store.practiceCounts.value;
  const buttons = useSessionButtons();
  const current = buttonOf(kind);
  // During a session, only when there is another kind to switch to.
  const switchable = current !== undefined && buttons.some(b => b.kind !== current);
  return (
    <section class="card practice-progress" aria-labelledby="progress-h">
      <h2 id="progress-h">Progress</h2>
      <p class="counts" aria-live={kind ? 'off' : 'polite'}>
        <span class="count due">
          <strong>{formatCount(c.dueReviews)}</strong> due
        </span>
        <span class="count">
          <strong>{formatCount(c.unseen)}</strong> new
        </span>
        <span class="count learned">
          <strong>{formatCount(c.upToDate)}</strong> up to date
        </span>
      </p>
      <LearnBar upToDate={c.upToDate} due={c.dueReviews} total={c.trainable} />
      {switchable ? <SessionLinks buttons={buttons} filled={current} /> : null}
      {failed}
      <StorageNote demo={store.selfProfile.value?.demo === true} />
    </section>
  );
}

function SaveFailed({ onRetry }: { onRetry?: () => void }): JSX.Element {
  return (
    <p class="warn" role="alert">
      Couldn’t save your progress.{' '}
      {onRetry ? (
        <button type="button" class="link" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </p>
  );
}

/** ▸ Your games: the accounts and Upload PGN, as on Mistakes (the job card shows beside the board). */
function GamesFold(): JSX.Element | null {
  const self = store.selfProfile.value;
  const request = yourGamesRequest.value;
  const seen = useRef(request);
  // Open on the example and until the first analysis: that is where the games come from.
  const [open, setOpen] = useState(() => self?.demo === true || self?.lastAnalysisAt === undefined);
  useEffect(() => {
    if (request === seen.current) return;
    seen.current = request;
    setOpen(true);
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(YOUR_GAMES_ID);
      target?.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [request]);
  if (!self) return null;
  return (
    <details class="card live-settings practice-games" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>Your games</summary>
      <YourGames job={false} />
    </details>
  );
}
