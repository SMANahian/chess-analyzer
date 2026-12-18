// The Mistakes workspace (OM src/practice/DepartureBoard.tsx, GameQuiz.tsx): the filters
// column, then Prev / "Mistake N of M" / Next, the board, the info card (or the Quiz card) and the
// ranking, with the lower cards under them. Shared by your mistakes and a scouted player's report
// (`subject`). The page owns the data, the selection (the URL) and the mode.
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { sanOf } from '../../core/chess';
import type { Mistake, PositionEval, ViewFilters } from '../../core/types';
import * as store from '../../state/store';
import type { BoardController, BoardMark } from '../components/Board';
import { isShortcut } from '../components/gestures';
import { shortcutsOn } from '../components/keyboard';
import { changeStatus, type StatusAction } from '../components/leakActions';
import { tabOf, type LeakTab } from '../components/leakView';
import { useLineCursor } from '../components/LineView';
import { nextTargetKind } from '../components/NextButton';
import { JobSurfaceShown } from '../components/notices';
import { useBoardSound } from '../sound';
import { BoardColumn } from './BoardColumn';
import { boardModelOf, type BoardModel, type Subject } from './boardModel';
import { INFO_TITLE_ID, ScoutInfoCard, SelfInfoCard, type LearnResult } from './InfoCard';
import { alsoFine, learnMove, neighbourAfter, pageKey, stepRow, type RankRow } from './mistakesView';
import { PositionNav } from './PositionNav';
import { QuizCard, type QuizPhase } from './QuizCard';
import { RankingList } from './RankingList';
import { StateCard } from './StateCard';

export type Mode = 'learn' | 'quiz';

/** How long a move that isn't one of the lines stays on the Learn board (red) before it goes back. */
export const LEARN_FLASH_MS = 600;
/** A quiz answer still being checked after this long says so ("Checking 6…g5 with Stockfish…"). */
const SLOW_CHECK_MS = 300;

export interface RankingSlot {
  title: string;
  /** Under the title (the Show select). */
  controls?: ComponentChildren;
  /** What the card says without rows (an empty bucket); the states otherwise speak in the info column. */
  empty?: ComponentChildren;
  /** Skeleton rows: the analysis runs and nothing is found yet. */
  loading: boolean;
  /** Changes with the list (bucket, filters): the ranking goes back to its first page. */
  resetKey: string;
  /** No card at all: there is nothing to rank in any bucket, and the info column says why. */
  hidden?: boolean;
}

export interface MistakeWorkspaceProps {
  subject: Subject;
  /** The profile the mistakes belong to (Scout drill links). */
  profileId: string;
  rows: readonly RankRow[];
  /** The mistake shown; it may be outside `rows` (another bucket, or hidden by the filters). */
  selected: Mistake | null;
  /** Games with the habit, and games that reached the position, for the shown mistake. */
  counts: { k: number; n: number };
  /** Selects a mistake (replace navigation); null for none. */
  onSelect(shortId: string | null): void;
  mode: Mode;
  /** The bucket the rows come from ('active' for a scouted player). */
  tab: LeakTab;
  /** The filters column's cards; null: no column (Quiz, phones). */
  filters: ComponentChildren | null;
  /** Hide filters: the column stays in the page (aria-controls) but hidden, and the board grid widens. */
  filtersHidden?: boolean;
  ranking: RankingSlot;
  sort: ViewFilters['sort'];
  analyzing: boolean;
  /** A centred line over the board (states). */
  boardStatus?: string | null;
  /** In place of the info card while no mistake is shown (states). */
  placeholder?: ComponentChildren;
  /** The cards under the workspace (Learn only). */
  lower?: ComponentChildren;
  now: number;
}

type Keyed<T> = { key: string; value: T };

export function MistakeWorkspace(props: MistakeWorkspaceProps): JSX.Element {
  const { subject, profileId, rows, selected, counts, onSelect, mode, tab, filters, filtersHidden = false, ranking, sort, analyzing, boardStatus, placeholder, lower, now } =
    props;
  const quiz = mode === 'quiz';
  const sound = useBoardSound();
  const controller = useRef<BoardController | null>(null);
  const [flipped, setFlipped] = useState(false);

  const model = useMemo<BoardModel | null>(() => (selected ? boardModelOf(selected, subject) : null), [selected, subject]);
  const key = model?.key ?? '';
  const cursor = useLineCursor(model?.path ?? [], model?.lines ?? {}, 'best', key);

  // The rows Prev / Next walk: the ranking, or in Quiz the mistakes that can be asked (Scout: with a punishment).
  const quizRows = useMemo(() => (subject === 'scout' ? rows.filter(r => r.m.refutation) : rows), [rows, subject]);
  const list = quiz ? quizRows : rows;
  const index = selected ? list.findIndex(r => r.m.id === selected.id) : -1;
  const go = (step: 1 | -1): void => {
    const row = stepRow(list, selected?.shortId, step);
    if (row) onSelect(row.m.shortId);
  };

  // Quiz asks only mistakes it can check: entering it moves to the first one when the shown one can't be asked.
  useEffect(() => {
    if (!quiz || quizRows.length === 0) return;
    if (!selected || !quizRows.some(r => r.m.id === selected.id)) onSelect(quizRows[0]!.m.shortId);
  }, [quiz, quizRows.length > 0]);

  // ── Learn ──
  const [learnState, setLearn] = useState<Keyed<LearnResult> | null>(null);
  const [markState, setMark] = useState<Keyed<BoardMark> | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  // Marks and answers belong to one mistake in one mode (the keys hide stale ones in the same render).
  const markKey = `${key}|${mode}`;
  const mark = markState?.key === markKey ? markState.value : undefined;
  const atRoot = cursor.cursor === null;
  const learnShown = learnState && learnState.key === key ? learnState.value : null;
  const learn = learnShown && learnOnCursor(learnShown, cursor.cursor) ? learnShown : null;
  // A move that isn't one of the lines answers only at the position: stepping away forgets it.
  useEffect(() => {
    if (learnShown?.kind === 'other' && !atRoot) setLearn(null);
  }, [atRoot]);
  const playable = !quiz && !!model?.learn && atRoot;

  const onLearnMove = (uci: string, typed: boolean): void => {
    // Board moves and typed moves arrive inside the user's gesture: Web Audio can start here.
    sound.unlock();
    if (!model?.learn || !atRoot) return;
    const kind = learnMove(model.learn, uci);
    sound.play(sanOf(model.rootFen, uci) || uci, kind === 'other');
    setLearn({ key, value: { key, kind, uci } });
    if (kind === 'habit') cursor.select('played', 0);
    else if (kind === 'best') cursor.select('best', 0);
    else if (kind === 'also-fine') cursor.select(`alt:${uci}`, 0);
    else {
      if (typed) controller.current?.replayLine(model.rootFen, [uci], 0);
      setMark({ key: markKey, value: { square: uci.slice(2, 4) as BoardMark['square'], tone: 'wrong' } });
      clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => {
        setMark(null);
        controller.current?.reset();
      }, LEARN_FLASH_MS);
    }
  };

  // ── Quiz ──
  const [phaseState, setPhase] = useState<Keyed<QuizPhase>>({ key: '', value: { phase: 'await' } });
  const phase: QuizPhase = phaseState.key === markKey ? phaseState.value : { phase: 'await' };
  const check = useRef<AbortController | null>(null);
  useEffect(() => {
    check.current?.abort();
    check.current = null;
    clearTimeout(flashTimer.current);
    setMark(null);
    // Leaving a mistake or a mode forgets its Learn answer (it would come back with the same mistake).
    setLearn(null);
    setPhase({ key: '', value: { phase: 'await' } });
  }, [markKey]);
  useEffect(() => () => check.current?.abort(), []);

  const onQuizMove = async (uci: string, typed: boolean): Promise<void> => {
    // Before the first await: still inside the user's gesture (the verdict's sound plays after it).
    sound.unlock();
    if (!selected || !model || (phase.phase !== 'await' && phase.phase !== 'failed')) return;
    const asked = markKey;
    const fen = model.rootFen;
    if (typed) controller.current?.replayLine(fen, [uci], 0);
    check.current?.abort();
    const ctrl = new AbortController();
    check.current = ctrl;
    setPhase({ key: asked, value: { phase: 'checking', uci, typed, slow: false } });
    const slow = setTimeout(() => {
      setPhase(p => (p.key === asked && p.value.phase === 'checking' ? { key: asked, value: { ...p.value, slow: true } } : p));
    }, SLOW_CHECK_MS);
    try {
      const verdict = await store.submitMove({ mistake: selected, isNew: false }, uci, ctrl.signal);
      if (ctrl.signal.aborted) return;
      if (verdict.kind === 'unknown') throw new Error('No verdict');
      const good = verdict.kind === 'correct' || verdict.kind === 'low-confidence';
      sound.play(sanOf(fen, uci) || uci, !good);
      setMark({ key: asked, value: { square: uci.slice(2, 4) as BoardMark['square'], tone: good ? 'right' : 'wrong' } });
      setPhase({ key: asked, value: { phase: 'result', uci, typed, verdict } });
    } catch {
      if (ctrl.signal.aborted) return;
      controller.current?.reset();
      setPhase({ key: asked, value: { phase: 'failed', uci, typed } });
    } finally {
      clearTimeout(slow);
      if (check.current === ctrl) check.current = null;
    }
  };

  const tryAgain = (): void => {
    setMark(null);
    controller.current?.reset();
    setPhase({ key: markKey, value: { phase: 'await' } });
  };

  // ── Keys: ← previous, J / K next / previous, F flip; Next handles → Enter ↓ Space ──
  const onKey = useRef<(e: KeyboardEvent) => void>(() => undefined);
  onKey.current = (e: KeyboardEvent): void => {
    if (e.shiftKey || !isShortcut(e)) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    const action = pageKey(e.key, nextTargetKind(target, null), shortcutsOn.value, !!target?.closest('[role=menu]'));
    if (!action) return;
    if (action === 'flip') {
      if (!model) return;
      e.preventDefault();
      setFlipped(f => !f);
      return;
    }
    const row = stepRow(list, selected?.shortId, action === 'next' ? 1 : -1);
    if (!row) return;
    e.preventDefault();
    onSelect(row.m.shortId);
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent): void => onKey.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // ── Status actions (your mistakes) ──
  const onStatus = (action: StatusAction, viaKeyboard: boolean): void => {
    if (!selected) return;
    const before = rows;
    void changeStatus(selected, action, {
      viaKeyboard,
      after: m => {
        const next = neighbourAfter(before, m.shortId);
        onSelect(next ? next.m.shortId : null);
        if (!viaKeyboard) requestAnimationFrame(() => document.getElementById(INFO_TITLE_ID)?.focus({ preventScroll: true }));
        return next?.m;
      },
      undone: m => onSelect(m.shortId),
      returnFocus: () => document.getElementById(INFO_TITLE_ID),
    });
  };

  const evals = usePositionEval(subject === 'self' && selected && alsoFine(selected).length > 0 ? selected.posKey : null);

  // Scout: Quiz asks only mistakes with a computed punishment (as prep drills do).
  const askable = !quiz || subject === 'self' || !!selected?.refutation;
  const side = (() => {
    if (!selected || !model) return placeholder ?? null;
    if (!askable) return <StateCard title="No punishments yet." />;
    if (quiz) {
      const r = selected.refutation;
      const best = subject === 'scout' && r ? r.bestMove : selected.bestMove;
      const others = subject === 'scout' && r ? r.acceptable.filter(u => u !== r.bestMove) : alsoFine(selected);
      const last = index >= 0 && index === quizRows.length - 1;
      return (
        <QuizCard
          positionKey={key}
          fen={model.rootFen}
          best={best}
          others={others}
          state={phase}
          onMove={uci => void onQuizMove(uci, true)}
          onTryAgain={tryAgain}
          onNext={() => go(1)}
          last={last}
          waiting={analyzing}
          onRestart={() => {
            const first = quizRows[0];
            if (!first) return;
            setPhase({ key: '', value: { phase: 'await' } });
            setMark(null);
            controller.current?.reset();
            onSelect(first.m.shortId);
          }}
        />
      );
    }
    const common = { m: selected, model, k: counts.k, n: counts.n, cursor, learn, playable, onMove: (uci: string) => onLearnMove(uci, true) };
    return subject === 'self' ? (
      <SelfInfoCard {...common} bucket={tabOf(selected, now)} now={now} evals={evals} onStatus={onStatus} />
    ) : (
      <ScoutInfoCard {...common} profileId={profileId} />
    );
  })();

  // Quiz: the board stays interactive for the whole mistake (chessground stops taking moves after one, and
  // a change of this prop would put the position back before the answer's mark is seen).
  const interactive = quiz ? !!model && askable : playable;
  return (
    <div
      class="review-workspace"
      data-filters={filters && !filtersHidden ? '' : undefined}
      data-mode={mode}
      data-subject={subject}
      data-short-id={selected?.shortId}
    >
      {filters ? (
        <aside
          id="review-filters"
          class="review-filters"
          aria-label={subject === 'self' ? 'Your games and filters' : 'Their games and filters'}
          hidden={filtersHidden}
          tabIndex={-1}
        >
          {/* Hidden, its job card shows nothing: the notice it would stand for stays a toast. */}
          <JobSurfaceShown.Provider value={!filtersHidden}>{filters}</JobSurfaceShown.Provider>
        </aside>
      ) : null}
      <div class="review-main">
        <div class="mistake-board-grid">
          <PositionNav index={index} total={list.length} onPrev={() => go(-1)} onNext={() => go(1)} positionKey={key} />
          <BoardColumn
            model={model}
            cursor={model ? cursor : null}
            mode={mode}
            flipped={flipped}
            onFlip={() => setFlipped(f => !f)}
            interactive={interactive}
            onMove={uci => (quiz ? void onQuizMove(uci, false) : onLearnMove(uci, false))}
            mark={mark}
            controller={controller}
            status={boardStatus}
          />
          <div class="mistake-side">{side}</div>
          {quiz || ranking.hidden ? null : (
            <RankingList
              title={ranking.title}
              rows={rows}
              tab={tab}
              selectedId={selected?.id ?? null}
              onSelect={onSelect}
              sort={sort}
              analyzing={analyzing}
              controls={ranking.controls}
              empty={ranking.empty}
              loading={ranking.loading}
              resetKey={ranking.resetKey}
            />
          )}
        </div>
        {quiz ? null : lower}
      </div>
    </div>
  );
}

/** Whether a Learn result still describes the board: its line is the one shown (a wrong move: the position). */
function learnOnCursor(r: LearnResult, c: { line: string } | null): boolean {
  switch (r.kind) {
    case 'habit':
      return c?.line === 'played';
    case 'best':
      return c?.line === 'best';
    case 'also-fine':
      return c?.line === `alt:${r.uci}`;
    default:
      return c === null;
  }
}

/** The cached evaluation of a position (the "Also fine" chips); undefined until read, or when never analysed here. */
function usePositionEval(posKey: string | null): PositionEval | undefined {
  const [state, setState] = useState<Keyed<PositionEval | undefined> | null>(null);
  useEffect(() => {
    if (!posKey) return;
    let live = true;
    store
      .positionEval(posKey)
      .then(value => {
        if (live) setState({ key: posKey, value });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [posKey]);
  return posKey && state?.key === posKey ? state.value : undefined;
}
