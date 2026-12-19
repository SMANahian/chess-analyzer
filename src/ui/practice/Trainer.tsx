// The trainer: Practice's board page while a session runs (the left column, the board with the path,
// the task card), going through the session's queue one position at a time, then the finished card. The
// card loop is a pure reducer (session/cardMachine.ts); this component runs what each phase asks for
// (board replays, timers, the engine) and handles saves, sounds, keys, focus, auto-advance and the leave
// guard.
import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { sanOf, START_FEN } from '../../core/chess';
import { gradeReview, newReview } from '../../core/srs';
import type { SessionCard, StartMode } from '../../core/types';
import { Board, type BoardController, type Replay } from '../components/Board';
import { BoardPage } from '../components/BoardPage';
import { isKeyShortcut } from '../components/gestures';
import { prefersReducedMotion, useNow } from '../components/hooks';
import { focusIfIdle, shortcutsOn, usedKeyboardLast } from '../components/keyboard';
import { lineText, movesSoFar } from '../components/leakView';
import { ProgressCard } from '../components/ProgressCard';
import { pageNote } from '../components/shellSlots';
import {
  advanceDelay,
  FLASH_MS,
  flaggedKeysOf,
  isGraded,
  refutationDelay,
  refutationHold,
  replayDelay,
  SKIP_GUARD_MS,
  tallyOf,
  type Schedule,
  type Tally,
} from '../components/trainFlow';
import { useAutoAdvance } from '../components/useAutoAdvance';
import { navigate, parseHash } from '../router';
import { useBoardSound } from '../sound';
import * as store from '../../state/store';
import { LeaveSession, useLeaveGuard } from './LeaveSession';
import { PracticeEnd } from './PracticeEnd';
import { PracticeSide } from './PracticeSide';
import { useSoundControl } from './SessionControls';
import { replacesSession, SessionLinks, useSessionButtons } from './SessionLinks';
import { finishedLine } from './practiceView';
import { TaskCard, type NextLabel } from './TaskCard';
import {
  boardReplay,
  boardView,
  cardReducer,
  currentAuto,
  currentTurn,
  initCard,
  inWarmup,
  movesOnBoard,
  routing,
  type CardAction,
  type CardState,
} from './session/cardMachine';
import { useSaves } from './session/saves';
import { boardLabel, type TaskContext } from './session/taskView';
import { useDialogOpen } from './session/useDialogOpen';
import {
  advance,
  insertRetry,
  isGuided,
  isSinglePosition,
  retryFor,
  scoredKind,
  settle,
  startModeFor,
  startQueue,
  type Queue,
  type QueueItem,
  type SessionKind,
} from './sessionQueue';

export interface TrainerSession {
  kind: SessionKind;
  /** At least one card. */
  cards: SessionCard[];
  /** The scouted player (prep drills). */
  scoutName?: string;
  /** A one-position session whose position must not be graded (its review state is unknown). */
  unscored?: boolean;
  /** The `start` param: the first position's start mode. */
  start?: StartMode;
  /** Where a one-position session goes when it is done (with replace). */
  exitHref: string;
}

const isPrep = (kind: SessionKind): boolean => kind === 'prep' || kind === 'one-prep';

/** Engine checks that take longer than this say so ("Checking 6…g5…"). */
const SLOW_CHECK_MS = 300;

export function Trainer({ session }: { session: TrainerSession }): JSX.Element {
  const { kind } = session;
  const settings = store.settings.value;
  const sound = useBoardSound();
  const saves = useSaves();
  const savesRef = useRef(saves);
  savesRef.current = saves;

  /** Your recorded mistakes as `${posKey}|${uci}` (warm-ups don't ask for them, and name them). */
  const flaggedFor = (exceptId?: string): Set<string> => {
    if (isPrep(kind)) return new Set();
    const self = store.selfProfile.peek();
    return self ? flaggedKeysOf(store.mistakes.peek(), self.id, exceptId) : new Set();
  };
  const mistakesNow = store.mistakes.value;
  const flagged = useMemo(() => flaggedFor(), [mistakesNow]);

  /** Whether finishing `item` changes the schedule. Retries follow the retry table, never isGraded(). */
  const scoredItem = (item: QueueItem, at: number): boolean => {
    if (item.retry !== null) return true;
    if (!scoredKind(kind)) return false;
    if (!isSinglePosition(kind)) return true;
    return !session.unscored && isGraded(item.card, at);
  };

  // The playback speed is frozen per card: a change in ▸ Practice settings applies from the next one.
  const speedRef = useRef(settings.playbackSpeed);
  const makeCard = (item: QueueItem, seq: number, first: boolean): CardState => {
    const s = store.settings.peek();
    speedRef.current = s.playbackSpeed;
    const mode = first && session.start ? session.start : startModeFor(kind, item, s);
    return initCard({
      seq,
      item,
      mode,
      guided: isGuided(kind, item, s.showNewAnswer),
      revealAfter: s.revealAfter,
      flaggedKeys: flaggedFor(item.card.mistake.id),
    });
  };

  const [queue, setQueue] = useState<Queue>(() => startQueue(kind, session.cards));
  const queueRef = useRef(queue);
  const [card, setCard] = useState<CardState>(() => makeCard(queueRef.current.current ?? { card: session.cards[0]!, retry: null }, 1, true));
  const cardRef = useRef(card);
  /** Each position's result by its first look, by mistake id. */
  const [results, setResults] = useState<ReadonlyMap<string, Tally>>(() => new Map());
  const [doneSchedule, setDoneSchedule] = useState<{ seq: number; schedule: Schedule } | null>(null);
  const [complete, setComplete] = useState(false);
  const [replayShown, setReplayShown] = useState(0);
  const cardStartedAt = useRef(performance.now());
  const boardRef = useRef<BoardController | null>(null);
  const replayRef = useRef<Replay | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLDivElement>(null);
  const taskRef = useRef<HTMLElement>(null);
  const now = useNow(60_000);

  const leave = useLeaveGuard(results.size > 0 && !complete);
  const dialogOpen = useDialogOpen();
  const paused = leave.request !== null || dialogOpen;

  const updateQueue = (q: Queue): void => {
    queueRef.current = q;
    setQueue(q);
  };

  // ── Finishing a card ─────────────────────────────────────────────────
  const finishCard = (c: CardState): void => {
    const { item } = c;
    const m = item.card.mistake;
    const at = Date.now();
    const self = m.profileId === store.selfProfile.peek()?.id;
    // A retry builds on the grade saved earlier in the session (store.gradeCard does the same).
    const previous = (self ? store.reviews.peek().get(m.id) : undefined) ?? item.card.review;
    const outcome = settle(item, c.attempt, scoredItem(item, at), previous);
    let schedule: Schedule;
    if (outcome.grade) {
      schedule = { kind: 'graded', grade: outcome.grade, due: gradeReview(previous ?? newReview(m.id, m.profileId, at), outcome.grade, at).due };
      savesRef.current.save(item.card, outcome.grade);
    } else {
      schedule = { kind: outcome.unsaved };
    }
    setDoneSchedule({ seq: c.seq, schedule });
    if (item.retry === null) {
      setResults(r => new Map(r).set(m.id, tallyOf(c.attempt)));
      const q = queueRef.current;
      updateQueue(insertRetry(q, retryFor(q, item, c.attempt, previous)));
    }
  };
  const finishRef = useRef(finishCard);
  finishRef.current = finishCard;

  /** Sound for one of your moves. */
  const playYours = (fen: string, uci: string, wrong = false): void => sound.play(sanOf(fen, uci) || uci, wrong);

  const send = useRef((a: CardAction): void => {
    const prev = cardRef.current;
    const next = cardReducer(prev, a);
    if (next === prev) return;
    cardRef.current = next;
    setCard(next);
    // Your own moves sound as they land: an accepted warm-up move, a wrong one (slower), the answer.
    const turn = currentTurn(prev);
    if (a.type === 'move' && prev.phase.k === 'turn' && turn && next.phase.k !== 'flash') playYours(turn.fen, a.uci);
    if (next.phase.k === 'flash' && prev.phase.k !== 'flash') {
      const base = next.phase.then === 'turn' ? (currentTurn(next)?.fen ?? next.spec.fen) : next.spec.fen;
      playYours(base, next.phase.uci, true);
    }
    if (next.phase.k === 'done' && prev.phase.k !== 'done' && next.played) {
      playYours(next.spec.fen, next.played);
      finishRef.current(next);
    }
  }).current;

  // ── Moving on ────────────────────────────────────────────────────────
  const exit = (note?: string): void => {
    pageNote.value = note ? { text: note, path: parseHash(session.exitHref).path } : null;
    navigate(session.exitHref, { replace: true });
  };

  const goNext = (): void => {
    const current = cardRef.current;
    if (current.phase.k !== 'done') return;
    const q = advance(queueRef.current);
    updateQueue(q);
    setDoneSchedule(null);
    if (!q.current) {
      if (isSinglePosition(kind)) exit('Position practiced.');
      else setComplete(true);
      return;
    }
    const c = makeCard(q.current, current.seq + 1, false);
    cardRef.current = c;
    cardStartedAt.current = performance.now();
    setCard(c);
  };

  // ── What each phase runs ─────────────────────────────────────────────
  // Board replays (an auto step, the refutation, or the replay on R), from a layout effect so the board
  // never shows the props' final position first.
  useLayoutEffect(() => {
    const job = boardReplay(card);
    if (!job) return;
    const { seq, phaseId } = card;
    setReplayShown(0);
    const board = boardRef.current;
    if (!board) {
      send({ type: 'played', seq, phaseId, skipped: true });
      return;
    }
    const speed = speedRef.current;
    const r = board.replayLine(job.fromFen, job.ucis, job.kind === 'refute' ? refutationDelay(speed) : replayDelay(speed, job.kind === 'fast'));
    replayRef.current = r;
    let alive = true;
    void r.done.then(finished => {
      if (replayRef.current === r) replayRef.current = null;
      if (alive) send({ type: 'played', seq, phaseId, skipped: !finished });
    });
    return () => {
      alive = false;
      if (replayRef.current === r) {
        replayRef.current = null;
        r.skip();
      }
    };
  }, [card.seq, card.phaseId]);

  // The red flash, and the refutation's final position held a moment.
  useEffect(() => {
    const p = card.phase;
    if (p.k !== 'flash' && p.k !== 'hold') return;
    const { seq, phaseId } = card;
    const ms = p.k === 'flash' ? FLASH_MS : refutationHold(speedRef.current, prefersReducedMotion());
    const t = setTimeout(() => send({ type: 'timer', seq, phaseId }), ms);
    return () => clearTimeout(t);
  }, [card.seq, card.phaseId]);

  // The verdict on a move: cached, or Stockfish (slow ones say so after SLOW_CHECK_MS).
  useEffect(() => {
    const p = card.phase;
    if (p.k !== 'checking') return;
    const { seq, phaseId } = card;
    const controller = new AbortController();
    const slow = setTimeout(() => send({ type: 'slow', seq, phaseId }), SLOW_CHECK_MS);
    store.submitMove(card.item.card, p.uci, controller.signal).then(
      verdict => send({ type: 'verdict', seq, phaseId, verdict }),
      (err: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('Couldn’t check a practice move', err);
        send({ type: 'verdict', seq, phaseId, verdict: { kind: 'unknown' } });
      },
    );
    return () => {
      clearTimeout(slow);
      controller.abort();
    };
  }, [card.seq, card.phaseId]);

  // Focus: the move field for keyboard users when focus is idle (the question, or a warm-up turn); Next
  // once a typed move finished the card (a board move leaves focus on the board, which Next treats as neutral).
  useEffect(() => {
    const p = card.phase.k;
    if ((p === 'ask' || p === 'turn') && usedKeyboardLast()) focusIfIdle(inputRef.current, taskRef.current);
    if (p === 'done') focusIfIdle(nextRef.current?.querySelector('button'), taskRef.current);
  }, [card.seq, card.phaseId]);

  // Keys: H hint; R replay or stop it; Space or R skip a running replay, except in a card's first 400 ms.
  useEffect(() => {
    if (paused || complete) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat || !isKeyShortcut(e, shortcutsOn.value)) return;
      if (e.target instanceof Element && e.target.closest('.promotion, .live-settings')) return;
      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'r') {
        const running = replayRef.current;
        if (running) {
          e.preventDefault();
          if (performance.now() - cardStartedAt.current >= SKIP_GUARD_MS) running.skip();
          return;
        }
        if (key === 'r') {
          e.preventDefault();
          send({ type: 'replay' });
        }
        return; // Otherwise Space belongs to Next (NextButton) or the focused control.
      }
      if (key === 'h') {
        e.preventDefault();
        send({ type: 'hint' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, complete]);

  // Auto-advance, only with "Advance automatically": paused while a dialog is open.
  const done = card.phase.k === 'done';
  const tally: Tally | null = done ? tallyOf(card.attempt) : null;
  const autoDelay = tally && settings.autoNext && !paused && !complete ? advanceDelay(settings.advanceDelay, tally) : null;
  useAutoAdvance(autoDelay, goNext);

  // ── Rendering ────────────────────────────────────────────────────────
  useSoundControl();
  const buttons = useSessionButtons();
  const saveFailed = saves.failed > 0;
  const leaveDialog = leave.request ? <LeaveSession saves={saves} onStay={() => leave.answer(false)} onLeave={() => leave.answer(true)} /> : null;

  if (complete) {
    const own = !isPrep(kind);
    return (
      <PracticeEnd
        kind={kind}
        scoutName={session.scoutName}
        saveFailed={saveFailed}
        onRetrySave={saves.retry}
        title="Session finished"
        line={finishedLine(results.size, own ? store.practiceCounts.value : null, now)}
      >
        {own && buttons.length > 0 ? <SessionLinks buttons={buttons} filled={buttons[0]!.kind} replace={replacesSession()} /> : null}
      </PracticeEnd>
    );
  }

  const { spec, phase } = card;
  const view = boardView(card);
  const auto = currentAuto(card);
  const job = boardReplay(card);
  const ctx: TaskContext = { prep: isPrep(kind), scored: scoredItem(card.item, now), scoutName: session.scoutName, flagged };
  let progress: { label: string; value: number; max: number } | null = null;
  if (phase.k === 'refute' && job) progress = { label: 'Refutation', value: replayShown, max: Math.max(1, job.ucis.length) };
  else if (phase.k === 'hold') progress = { label: 'Refutation', value: 1, max: 1 };
  else if (job && ((phase.k === 'auto' && auto?.label === 'replay') || phase.k === 'replay')) {
    progress = { label: 'Moves replayed', value: replayShown, max: Math.max(1, job.ucis.length) };
  }
  const nextLabel: NextLabel = isSinglePosition(kind) ? 'Finish' : queue.upcoming.length === 0 ? 'See results' : 'Next';

  // The moves on the board so far (a running replay shows the ones it has played).
  let pathMoves: readonly string[];
  if (phase.k === 'auto' && auto) pathMoves = spec.path.slice(0, auto.ply + replayShown);
  else if (phase.k === 'replay') pathMoves = movesOnBoard(card).slice(0, replayShown);
  else pathMoves = movesOnBoard(card);
  const pathText = lineText(START_FEN, pathMoves) || 'Starting position';

  let pathLink: JSX.Element | null = null;
  if (inWarmup(card)) {
    pathLink = (
      <button type="button" class="link" title="Go straight to the position" onClick={() => send({ type: 'skip-warmup' })}>
        Skip warm-up
      </button>
    );
  } else if (phase.k === 'auto' || phase.k === 'replay') {
    pathLink = (
      <button type="button" class="link" title="Skip to your turn (R)" onClick={() => replayRef.current?.skip()}>
        Skip replay
      </button>
    );
  } else if (phase.k === 'ask' && spec.path.length > 0 && !routing(card)) {
    pathLink = (
      <button type="button" class="link" title="Replay from the start (R)" onClick={() => send({ type: 'replay' })}>
        <span aria-hidden="true">↻</span> Replay
      </button>
    );
  }

  const movesId = `train-moves-${card.seq}`;
  const self = store.selfProfile.value;
  const board = (
    <>
      <Board
        fen={view.fen}
        orientation={spec.userColor}
        interactive={view.interactive}
        onMove={uci => send({ type: 'move', uci })}
        arrows={view.arrows}
        lastMove={view.lastMove}
        mark={view.mark}
        coordinates={settings.coordinates}
        showDests={settings.showDests}
        highlightLastMove={settings.highlightLastMove}
        speed={phase.k === 'auto' && auto?.fast ? speedRef.current * 2 : speedRef.current}
        label={boardLabel(card)}
        describedBy={movesId}
        focusTarget="programmatic"
        focusAfterUserMove
        onAutoMove={(_uci, san) => {
          setReplayShown(n => n + 1);
          sound.play(san);
        }}
        controller={boardRef}
      />
      <p id={movesId} class="sr-only">
        {movesSoFar(spec.path)}
      </p>
      <PathLine text={pathText} link={pathLink} />
    </>
  );
  const panel = (
    <>
      <TaskCard
        s={card}
        ctx={ctx}
        schedule={doneSchedule && doneSchedule.seq === card.seq ? doneSchedule.schedule : null}
        now={now}
        nextLabel={nextLabel}
        progress={progress}
        keysSuspended={paused}
        send={send}
        onNext={goNext}
        inputRef={inputRef}
        nextRef={nextRef}
        cardRef={taskRef}
      />
      {!isPrep(kind) && self ? <ProgressCard profileId={self.id} /> : null}
    </>
  );
  return (
    // Every pointerdown may start Web Audio (cheap once started; nothing while sounds are off), so sounds
    // switched on later in the session still play.
    <div class="practice-session" onPointerDownCapture={() => sound.unlock()}>
      <BoardPage
        class="practice-page"
        side={<PracticeSide kind={kind} running scoutName={session.scoutName} saveFailed={saveFailed} onRetrySave={saves.retry} />}
        board={board}
        panel={panel}
      />
      {leaveDialog}
    </div>
  );
}

/** The moves so far under the board, scrolled to the latest; Replay / Skip on the right. */
function PathLine({ text, link }: { text: string; link: JSX.Element | null }): JSX.Element {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [text]);
  return (
    <div class="drill-path">
      <span ref={ref}>{text}</span>
      {link}
    </div>
  );
}
