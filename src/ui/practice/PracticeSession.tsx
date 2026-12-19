// Practice's session: builds the one the route asks for (#/ mixes the due and new positions; #/train?…
// one kind, one position or a prep drill), then runs the Trainer. When there is nothing to ask, the same
// board page says why (PracticeEnd), and builds the session again once positions arrive.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { applyFilters } from '../../core/filters';
import { DEFAULT_FILTERS, START_MODES, type Mistake, type Profile, type SessionCard, type StartMode } from '../../core/types';
import { messageOf } from '../components/errors';
import { useAction, useNow } from '../components/hooks';
import { practiceCards } from '../components/trainFlow';
import { href } from '../router';
import * as store from '../../state/store';
import { EndActions, PracticeEnd } from './PracticeEnd';
import { yourGamesRequest } from './PracticeSide';
import { replacesSession, SessionLinks, useSessionButtons } from './SessionLinks';
import { sessionKindOf, type SessionKind } from './sessionQueue';
import { Trainer, type TrainerSession } from './Trainer';
import { statusLine } from './practiceView';
import { usePracticePhase } from './usePracticePhase';

type Query = Readonly<Record<string, string>>;

type Empty =
  | { k: 'leak-missing'; scoutName?: string }
  | { k: 'scout-missing' }
  | { k: 'scout-empty'; scoutName: string }
  /** Nothing to ask the own profile: its phase decides what the page says. */
  | { k: 'own' };

type Built = { k: 'ready'; session: TrainerSession } | { k: 'empty'; empty: Empty };

type State = { k: 'loading' } | Built | { k: 'failed'; message: string };

const startOf = (query: Query): StartMode | undefined => START_MODES.find(m => m === query.start);

/** Where a one-position session goes when it is done (the `from` query param). */
export function exitHrefOf(query: Query): string {
  if (query.from === 'leaks') return query.leak && !query.scout ? href('leaks', query.leak) : href('leaks');
  if (query.from === 'scout') return query.scout ? href('scout', query.scout, query.leak ? { m: query.leak } : undefined) : href('scout');
  return href('home');
}

const cardOf = (m: Mistake): SessionCard => {
  const review = store.reviews.peek().get(m.id);
  return review ? { mistake: m, review, isNew: false } : { mistake: m, isNew: true };
};

/** Builds the session for `query` from the store. */
async function buildSession(query: Query): Promise<Built> {
  const kind = sessionKindOf(query);
  const base = { kind, start: startOf(query), exitHref: exitHrefOf(query) };
  const ready = (cards: SessionCard[], rest: Partial<TrainerSession> = {}, empty: Empty = { k: 'own' }): Built =>
    cards.length > 0 ? { k: 'ready', session: { ...base, cards, ...rest } } : { k: 'empty', empty };

  if (kind === 'prep' || kind === 'one-prep') {
    const id = query.scout ?? '';
    const profile = store.profiles.peek().find(p => p.id === id && p.kind === 'opponent');
    if (!profile) return { k: 'empty', empty: { k: 'scout-missing' } };
    const scoutName = profile.name;
    // Due and new drills (each with its review state); their mistakes that have a punishment only.
    const drills = (await store.startSession({ profileId: id })).filter(c => c.mistake.refutation !== undefined);
    if (kind === 'prep') return ready(drills, { scoutName }, { k: 'scout-empty', scoutName });
    let scout: Awaited<ReturnType<typeof store.loadScout>>;
    try {
      scout = await store.loadScout(id);
    } catch {
      return { k: 'empty', empty: { k: 'scout-missing' } };
    }
    const m = scout.mistakes.find(x => x.shortId === query.leak);
    if (!m) return { k: 'empty', empty: { k: 'leak-missing', scoutName } };
    // The store doesn't read an opponent's review state outside a session: a position that isn't new or
    // due (or beyond the session's size) is practiced unscored, so its schedule is never reset.
    const found = drills.find(c => c.mistake.id === m.id);
    return ready([found ?? { mistake: m, isNew: false }], { scoutName, unscored: !found });
  }

  switch (kind) {
    case 'one': {
      const m = store.getMistakeByShortId(query.leak ?? '');
      return m ? ready([cardOf(m)]) : { k: 'empty', empty: { k: 'leak-missing' } };
    }
    case 'extra': {
      const ms = store.mistakes.peek();
      const byId = new Map(ms.map(m => [m.id, m]));
      const listed = applyFilters(ms, DEFAULT_FILTERS, Date.now())
        .map(v => byId.get(v.id))
        .filter((m): m is Mistake => m !== undefined);
      return ready(practiceCards(listed, store.reviews.peek(), store.settings.peek().sessionSize));
    }
    default: {
      const mode = kind === 'learn-more' ? 'learn' : kind;
      return ready(await store.startSession({ mode, beyondDailyLimit: kind === 'learn-more' }));
    }
  }
}

export function PracticeSession({ query }: { query: Query }): JSX.Element {
  const kind = sessionKindOf(query);
  const [state, setState] = useState<State>({ k: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // With nothing to ask the own profile, positions found or set aside build the session again (so the
  // first analysis starts practice as soon as it finds something). Once a session runs, nothing replaces it.
  const waiting = state.k === 'empty' && state.empty.k === 'own';
  const trainable = store.practiceCounts.value.trainable;
  const builtWith = useRef(trainable);
  useEffect(() => {
    if (waiting && trainable !== builtWith.current) setAttempt(a => a + 1);
  }, [waiting, trainable]);

  useEffect(() => {
    let live = true;
    builtWith.current = store.practiceCounts.peek().trainable;
    buildSession(query).then(
      built => live && setState(built),
      (err: unknown) => {
        console.error('Couldn’t start practice', err);
        if (live) setState({ k: 'failed', message: messageOf(err) });
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  switch (state.k) {
    case 'loading':
      return <PracticeEnd kind={kind} />;
    case 'ready':
      return <Trainer session={state.session} />;
    case 'failed':
      return (
        <PracticeEnd kind={kind} title="Couldn’t start practice" line={state.message}>
          <EndActions>
            <button type="button" class="btn filled" onClick={() => setAttempt(a => a + 1)}>
              Try again
            </button>
          </EndActions>
        </PracticeEnd>
      );
    case 'empty':
      return <EmptyPractice kind={kind} empty={state.empty} />;
  }
}

function EmptyPractice({ kind, empty }: { kind: SessionKind; empty: Empty }): JSX.Element {
  switch (empty.k) {
    case 'leak-missing':
      return <PracticeEnd kind={kind} scoutName={empty.scoutName} title="Position not found" />;
    case 'scout-missing':
      return <PracticeEnd kind={kind} title="Player not found" />;
    case 'scout-empty':
      return <PracticeEnd kind={kind} scoutName={empty.scoutName} title="Nothing to drill yet" />;
    case 'own': {
      const self = store.selfProfile.value;
      return self ? <OwnEmpty key={self.id} kind={kind} profile={self} /> : <PracticeEnd kind={kind} title="Nothing to practice" />;
    }
  }
}

/** Why the own profile has nothing to practice, with the one way on (OM's "Nothing due right now"). */
function OwnEmpty({ kind, profile }: { kind: SessionKind; profile: Profile }): JSX.Element {
  const phase = usePracticePhase(profile);
  const buttons = useSessionButtons();
  const now = useNow(60_000);
  const [run, pending] = useAction();
  const busy = store.busy.value || store.otherTabBusy.value;
  switch (phase) {
    case 'loading':
      // The games and mistakes are on their way (a moment at start-up): keep the room, say nothing.
      return <PracticeEnd kind={kind} />;
    case 'running':
      return <PracticeEnd kind={kind} title="No positions yet" />;
    case 'no-games':
      return (
        <PracticeEnd kind={kind} title="No games yet">
          <EndActions>
            <button type="button" class="btn filled" onClick={() => yourGamesRequest.value++}>
              Add your games
            </button>
          </EndActions>
        </PracticeEnd>
      );
    case 'not-analyzed':
      return (
        <PracticeEnd kind={kind} title="Not analyzed yet">
          <EndActions>
            <button
              type="button"
              class="btn filled"
              disabled={pending || busy}
              // With accounts: download new games first (and the rest of the first run's games), then analyze.
              onClick={() => void run(() => (profile.accounts.length > 0 ? store.refresh() : store.analyze()))}
            >
              Analyze now
            </button>
          </EndActions>
        </PracticeEnd>
      );
    case 'none-found':
      return (
        <PracticeEnd kind={kind} title="No recurring mistakes found">
          <EndActions>
            <a class="btn" href={href('leaks', undefined, { games: 'settings' })}>
              Analysis settings
            </a>
          </EndActions>
        </PracticeEnd>
      );
    case 'nothing-left':
      return (
        <PracticeEnd kind={kind} title="Nothing to practice">
          <EndActions>
            <a class="btn" href={href('leaks')}>
              Open Mistakes
            </a>
          </EndActions>
        </PracticeEnd>
      );
    case 'ready':
      return (
        <PracticeEnd kind={kind} title="Nothing due right now" line={statusLine(store.practiceCounts.value, store.settings.value, now) || undefined}>
          {buttons.length > 0 ? <SessionLinks buttons={buttons} filled={buttons[0]!.kind} replace={replacesSession()} /> : null}
        </PracticeEnd>
      );
  }
}
