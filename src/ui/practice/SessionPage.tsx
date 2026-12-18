// #/train: builds the session the route asks for, then runs the Trainer. Every query change (a completion
// card's session button replaces the URL) builds a new session. While building it shows the trainer's
// skeleton; a session that can't start shows a short empty state with one way on.
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { applyFilters } from '../../core/filters';
import { DEFAULT_FILTERS, START_MODES, type Mistake, type SessionCard, type StartMode } from '../../core/types';
import { messageOf } from '../components/errors';
import { ProgressCard } from '../components/ProgressCard';
import { isPlainLeftClick } from '../components/shell';
import { SkeletonBoard } from '../components/Skeleton';
import { Spinner } from '../components/Spinner';
import { practiceCards } from '../components/trainFlow';
import { href, navigate, type PageProps } from '../router';
import { unlockForSession } from '../sound';
import * as store from '../../state/store';
import '../styles/practice.css';
import '../styles/trainer.css';
import { sessionKindOf, type SessionKind } from './sessionQueue';
import { Trainer, type TrainerSession } from './Trainer';
import { sessionButtons, statusLine } from './practiceView';

type Query = Readonly<Record<string, string>>;

type Empty =
  | { k: 'leak-missing'; prep: boolean; scoutId?: string }
  | { k: 'scout-missing' }
  | { k: 'scout-empty'; scoutId: string }
  | { k: 'nothing' }
  | { k: 'analyzing' };

type Built = { k: 'ready'; session: TrainerSession } | { k: 'empty'; empty: Empty };

type State = { k: 'loading' } | Built | { k: 'failed'; message: string };

const LABELS: Readonly<Record<Exclude<SessionKind, 'prep' | 'one-prep'>, string>> = {
  mixed: 'Practice',
  review: 'Review',
  learn: 'Learn',
  'learn-more': 'Learn',
  extra: 'Extra practice',
  one: 'One position',
};

const startOf = (query: Query): StartMode | undefined => START_MODES.find(m => m === query.start);

/** Where Finish and End session go (spec §2.2 `from`). */
export function exitHrefOf(query: Query): string {
  if (query.from === 'leaks') return query.leak && !query.scout ? href('leaks', query.leak) : href('leaks');
  if (query.from === 'scout') return query.scout ? href('scout', query.scout, query.leak ? { m: query.leak } : undefined) : href('scout');
  return href('home');
}

const cardOf = (m: Mistake): SessionCard => {
  const review = store.reviews.peek().get(m.id);
  return review ? { mistake: m, review, isNew: false } : { mistake: m, isNew: true };
};

/** Builds the session for `query` from the store (spec §4.4.4 step 1). */
async function buildSession(query: Query): Promise<Built> {
  const kind = sessionKindOf(query);
  const base = { kind, start: startOf(query), exitHref: exitHrefOf(query), example: store.selfProfile.peek()?.demo === true };
  const ready = (cards: SessionCard[], rest: Partial<TrainerSession> & { label: string }): Built =>
    cards.length > 0 ? { k: 'ready', session: { ...base, cards, ...rest } } : { k: 'empty', empty: emptyFor(kind, query) };

  if (kind === 'prep' || kind === 'one-prep') {
    const id = query.scout ?? '';
    const profile = store.profiles.peek().find(p => p.id === id && p.kind === 'opponent');
    if (!profile) return { k: 'empty', empty: { k: 'scout-missing' } };
    const label = `Prep drill vs ${profile.name}`;
    // Due and new drills (each with its review state); their mistakes that have a punishment only.
    const drills = (await store.startSession({ profileId: id })).filter(c => c.mistake.refutation !== undefined);
    if (kind === 'prep') return ready(drills, { label, scoutName: profile.name });
    let scout: Awaited<ReturnType<typeof store.loadScout>>;
    try {
      scout = await store.loadScout(id);
    } catch {
      return { k: 'empty', empty: { k: 'scout-missing' } };
    }
    const m = scout.mistakes.find(x => x.shortId === query.leak);
    if (!m) return { k: 'empty', empty: { k: 'leak-missing', prep: true, scoutId: id } };
    // The store doesn't read an opponent's review state outside a session: a position that isn't new or
    // due (or beyond the session's size) is practiced unscored, so its schedule is never reset.
    const found = drills.find(c => c.mistake.id === m.id);
    return ready([found ?? { mistake: m, isNew: false }], { label, scoutName: profile.name, unscored: !found });
  }

  const label = LABELS[kind];
  switch (kind) {
    case 'one': {
      const m = store.getMistakeByShortId(query.leak ?? '');
      if (!m) return { k: 'empty', empty: { k: 'leak-missing', prep: false } };
      return ready([cardOf(m)], { label });
    }
    case 'extra': {
      const ms = store.mistakes.peek();
      const byId = new Map(ms.map(m => [m.id, m]));
      const listed = applyFilters(ms, DEFAULT_FILTERS, Date.now())
        .map(v => byId.get(v.id))
        .filter((m): m is Mistake => m !== undefined);
      return ready(practiceCards(listed, store.reviews.peek(), store.settings.peek().sessionSize), { label });
    }
    default: {
      const mode = kind === 'learn-more' ? 'learn' : kind;
      return ready(await store.startSession({ mode, beyondDailyLimit: kind === 'learn-more' }), { label });
    }
  }
}

function emptyFor(kind: SessionKind, query: Query): Empty {
  if (kind === 'prep' || kind === 'one-prep') return { k: 'scout-empty', scoutId: query.scout ?? '' };
  if (store.mistakes.peek().length === 0 && store.busy.peek()) return { k: 'analyzing' };
  return { k: 'nothing' };
}

export default function SessionPage({ route: r }: PageProps): JSX.Element {
  // A new query is a new session (Trainer state never carries over).
  const key = new URLSearchParams(r.query).toString();
  return <SessionLoader key={key} query={r.query} />;
}

function SessionLoader({ query }: { query: Query }): JSX.Element {
  const [state, setState] = useState<State>({ k: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // While the first analysis runs with no positions yet, the page waits for them (or for the job to end),
  // then builds once more. Only the waiting state rebuilds: a rebuild after the session started would
  // replace the running session.
  const waiting = state.k === 'empty' && state.empty.k === 'analyzing';
  const changed = waiting && (store.mistakes.value.length > 0 || !store.busy.value);
  useEffect(() => {
    if (changed) setAttempt(a => a + 1);
  }, [changed, state]);

  useEffect(() => {
    let live = true;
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
      return <TrainerSkeleton />;
    case 'ready':
      return <Trainer session={state.session} />;
    case 'failed':
      return (
        <EmptyCard title="Couldn’t start practice" body={state.message}>
          <button type="button" class="btn primary" onClick={() => setAttempt(a => a + 1)}>
            Try again
          </button>
        </EmptyCard>
      );
    case 'empty':
      return <EmptySession empty={state.empty} />;
  }
}

/** The trainer's layout while the session is built (no jump when it arrives). */
function TrainerSkeleton(): JSX.Element {
  return (
    <div class="drill-grid" aria-busy="true">
      <div class="drill-board">
        <SkeletonBoard />
      </div>
      <section class="card drill-task session-loading">
        <Spinner label="Starting practice" size={24} />
      </section>
    </div>
  );
}

function EmptyCard({ title, body, children }: { title: string; body?: string; children?: JSX.Element | (JSX.Element | null)[] | null }): JSX.Element {
  return (
    <div class="drill-grid session-end">
      <section class="card drill-task session-empty" aria-labelledby="task-heading">
        <h1 id="task-heading">{title}</h1>
        {body ? <p class="muted">{body}</p> : null}
        {children ? <div class="row-actions session-actions">{children}</div> : null}
      </section>
    </div>
  );
}

/** A link that navigates in-app (plain left clicks), keeping native behaviour for modifier clicks. */
function AppLink({ to, primary = false, startsSession = false, children }: { to: string; primary?: boolean; startsSession?: boolean; children: string }): JSX.Element {
  return (
    <a
      class={primary ? 'btn primary' : 'btn'}
      href={to}
      onClick={e => {
        if (startsSession) unlockForSession();
        if (!isPlainLeftClick(e)) return;
        e.preventDefault();
        navigate(to, { replace: true });
      }}
    >
      {children}
    </a>
  );
}

function EmptySession({ empty }: { empty: Empty }): JSX.Element {
  switch (empty.k) {
    case 'leak-missing':
      return (
        <EmptyCard title="Position not found">
          {empty.prep ? <AppLink to={href('scout', empty.scoutId)}>Back to Scout</AppLink> : <AppLink to={href('leaks')}>Go to Mistakes</AppLink>}
        </EmptyCard>
      );
    case 'scout-missing':
      return (
        <EmptyCard title="Player not found">
          <AppLink to={href('scout')}>Back to Scout</AppLink>
        </EmptyCard>
      );
    case 'scout-empty':
      return (
        <EmptyCard title="Nothing to drill yet">
          <AppLink to={href('scout', empty.scoutId || undefined)}>Back to Scout</AppLink>
        </EmptyCard>
      );
    case 'analyzing':
      return (
        <div class="drill-grid session-end">
          <h1 class="sr-only">Practice</h1>
          <ProgressCard firstRun />
          <p class="muted session-wait" role="status">
            Waiting for positions…
          </p>
        </div>
      );
    case 'nothing':
      return <NothingToPractice />;
  }
}

/** "Nothing to practice" with the overview's status line and the sessions still on offer (else Back to Practice). */
function NothingToPractice(): JSX.Element {
  const counts = store.practiceCounts.value;
  const s = store.settings.value;
  const links = sessionButtons(counts, { sessionSize: s.sessionSize, newPerDay: s.newPerDay, newToday: store.newToday.value });
  return (
    <EmptyCard title="Nothing to practice" body={statusLine(counts, s, Date.now()) || undefined}>
      {links.length > 0 ? (
        links.map(l => (
          <AppLink key={l.href} to={l.href} startsSession>
            {l.label}
          </AppLink>
        ))
      ) : (
        <AppLink to={href('home')}>Back to Practice</AppLink>
      )}
    </EmptyCard>
  );
}
