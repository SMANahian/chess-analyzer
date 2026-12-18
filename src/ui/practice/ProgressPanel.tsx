// The overview's Progress card (OM src/practice/PracticeScreen.tsx:349–375): counts,
// the learn bar, the start options and the session buttons. Before anything can be practiced: one line
// and at most one button.
import type { JSX } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import type { Profile } from '../../core/types';
import { formatCount } from '../components/format';
import { useAction, useNow } from '../components/hooks';
import { LearnBar } from '../components/Progress';
import { recordVisit } from '../components/visits';
import { href } from '../router';
import { unlockForSession } from '../sound';
import * as store from '../../state/store';
import { StartOptions } from './StartOptions';
import { factsLine, fixedInRecentGames, progressFacts, sessionButtons, sinceVisit, statusParts, type ProgressPhase } from './practiceView';

export function ProgressPanel({ phase, profile }: { phase: ProgressPhase; profile: Profile }): JSX.Element {
  return (
    <section class="card practice-progress" aria-labelledby="progress-h" aria-busy={phase === 'loading' ? 'true' : undefined}>
      <h2 id="progress-h">Progress</h2>
      {phase === 'ready' ? <Ready /> : <Empty phase={phase} profile={profile} />}
    </section>
  );
}

function Ready(): JSX.Element {
  const c = store.practiceCounts.value;
  const s = store.settings.value;
  const newToday = store.newToday.value;
  const ms = store.mistakes.value;
  const now = useNow(60_000);
  // "Since last visit" compares with the previous visit at least 6 h ago (0: none).
  const [previous] = useState(() => recordVisit(Date.now()).previous);
  const facts = useMemo(() => {
    const since = previous > 0 ? sinceVisit(ms, previous) : null;
    return factsLine(fixedInRecentGames(ms, now), since && { fixed: since.fixed.length, repeated: since.repeated.length });
  }, [ms, previous, now]);
  const buttons = sessionButtons(c, { sessionSize: s.sessionSize, newPerDay: s.newPerDay, newToday });
  // One muted line of facts under the buttons (OM:38 shows only counts, options and buttons).
  const line = progressFacts(statusParts(c, s, now), facts);
  return (
    <>
      <p class="practice-counts" aria-live="polite">
        <span class="practice-count due">
          <strong>{formatCount(c.dueReviews)}</strong> due
        </span>
        <span class="practice-count">
          <strong>{formatCount(c.unseen)}</strong> new
        </span>
        <span class="practice-count learned">
          <strong>{formatCount(c.upToDate)}</strong> up to date
        </span>
      </p>
      <LearnBar upToDate={c.upToDate} due={c.dueReviews} total={c.trainable} />
      <StartOptions />
      {buttons.length > 0 ? (
        <div class="session-buttons">
          {buttons.map((b, i) => (
            <a key={b.kind} class={i === 0 ? 'btn primary big' : 'btn'} href={b.href} onClick={() => unlockForSession()}>
              {b.label}
              <span aria-hidden="true"> →</span>
            </a>
          ))}
        </div>
      ) : null}
      {line ? <p class="practice-facts">{line}</p> : null}
    </>
  );
}

function Empty({ phase, profile }: { phase: Exclude<ProgressPhase, 'ready'>; profile: Profile }): JSX.Element {
  const [run, pending] = useAction();
  const busy = store.busy.value || store.otherTabBusy.value;
  switch (phase) {
    case 'loading':
      // The games and mistakes are on their way (a moment at start-up): keep the room, say nothing.
      return <div class="practice-loading" aria-hidden="true" />;
    case 'running':
      return <p class="practice-empty">No positions yet.</p>;
    case 'no-games':
      return (
        <div class="practice-empty">
          <p>No games yet.</p>
          <a class="btn" href={href('leaks', undefined, { games: 'pgn' })}>
            Upload a PGN file
          </a>
        </div>
      );
    case 'not-analyzed':
      return (
        <div class="practice-empty">
          <p>Not analyzed yet.</p>
          <button
            type="button"
            class="btn primary"
            disabled={pending || busy}
            // With accounts: download new games first (and the rest of the first run's games), then analyze.
            onClick={() => void run(() => (profile.accounts.length > 0 ? store.refresh() : store.analyze()))}
          >
            Analyze now
          </button>
        </div>
      );
    case 'none-found':
      return (
        <div class="practice-empty">
          <p>No recurring mistakes found.</p>
          <a class="btn" href={href('leaks', undefined, { games: 'settings' })}>
            Analysis settings
          </a>
        </div>
      );
    case 'nothing-left':
      return (
        <div class="practice-empty">
          <p>Nothing to practice.</p>
          <a class="btn" href={href('leaks')}>
            Open Mistakes
          </a>
        </div>
      );
  }
}
