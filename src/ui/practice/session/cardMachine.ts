// The card loop as a pure reducer (spec §4.4.4): route to the position (replays, opponent replies and
// warm-up turns), the question, the engine's verdict, the red flash, the habit's refutation, the replay
// on R, and done. Trainer.tsx holds the state, runs the timers, replays and engine calls each phase asks
// for, and feeds their results back as actions. Async actions carry the card's `seq` and the `phaseId`
// they belong to, so a late result for an earlier phase is ignored.
import { playUci, posFromFen, posKey, START_FEN } from '../../../core/chess';
import type { LineEval, MoveVerdict, RevealAfter, StartMode } from '../../../core/types';
import { arrowFromUci, type BoardArrow, type BoardMark } from '../../components/Board';
import {
  afterVerdict,
  cardSpec,
  fenAfterStep,
  newAttempt,
  REFUTATION_PLIES,
  revealThreshold,
  routePlan,
  warmupAccepts,
  withHelp,
  type Attempt,
  type AutoStep,
  type CardSpec,
  type RoutePlan,
  type TurnStep,
} from '../../components/trainFlow';
import type { QueueItem } from '../sessionQueue';

/** What the board is doing. */
export type Phase =
  /** plan.steps[step], an AutoStep, plays by itself. */
  | { k: 'auto' }
  /** plan.steps[step], a warm-up turn, waits for your move. */
  | { k: 'turn' }
  /** The question. */
  | { k: 'ask' }
  /** The engine judges `uci`; `slow` once it took long enough to say so. */
  | { k: 'checking'; uci: string; slow: boolean }
  /** The red flash on a wrong move, then `then`. */
  | { k: 'flash'; uci: string; then: 'ask' | 'turn' | 'refute' }
  /** The habit's refutation plays (`again`: "Watch the refutation again", from the position). */
  | { k: 'refute'; uci: string; again: boolean }
  /** The refutation's final position stays a moment. */
  | { k: 'hold'; uci: string }
  /** R: the moves so far replay from the start, then `back` resumes. */
  | { k: 'replay'; back: Phase }
  | { k: 'done' };

/** The last thing that went wrong, as shown under the heading. */
export type Feedback =
  | { k: 'wrong'; uci: string; loss: number; line?: LineEval }
  | { k: 'habit'; uci: string }
  | { k: 'unknown'; uci: string }
  /** Another move while the answer is shown ("Play the move shown: …"). */
  | { k: 'not-shown'; uci: string }
  | { k: 'warm-miss'; uci: string };

export interface TurnState {
  misses: number;
  help: 0 | 1 | 2;
  /** The game's move is shown (H twice, Show move, or the reveal threshold). */
  shown: boolean;
}

export interface CardState {
  /** The card's number in the session. */
  seq: number;
  item: QueueItem;
  spec: CardSpec;
  plan: RoutePlan;
  /** Counts phase changes: keys the effects a phase runs. */
  phaseId: number;
  /** Index into plan.steps; plan.steps.length once at the question. */
  step: number;
  phase: Phase;
  attempt: Attempt;
  /** Failures that show the answer (display only). */
  threshold: number;
  turnThreshold: number;
  turn: TurnState;
  /** Warm-up misses on this card (counted, never graded). */
  warmMisses: number;
  feedback: Feedback | null;
  /** The move that finished the card, and its verdict. */
  played: string | null;
  verdict: MoveVerdict | null;
  /** Done: the move of the continuation the board shows (0 = the move played). */
  lineIndex: number;
}

export interface CardOptions {
  seq: number;
  item: QueueItem;
  mode: StartMode;
  guided: boolean;
  revealAfter: RevealAfter;
  flaggedKeys?: ReadonlySet<string>;
}

const NEW_TURN: TurnState = { misses: 0, help: 0, shown: false };

/** A position never graded before: new, or a retry after a guided first look. */
export const neverGraded = (item: QueueItem): boolean => item.card.isNew && (item.retry === null || item.retry === 'full');

export function initCard(o: CardOptions): CardState {
  const spec = cardSpec(o.item.card.mistake);
  const plan = routePlan(spec, o.mode, { flaggedKeys: o.flaggedKeys });
  const base: CardState = {
    seq: o.seq,
    item: o.item,
    spec,
    plan,
    phaseId: 0,
    step: 0,
    phase: { k: 'ask' },
    attempt: newAttempt(o.guided),
    threshold: revealThreshold(o.revealAfter, { neverGraded: neverGraded(o.item) }),
    turnThreshold: revealThreshold(o.revealAfter, { neverGraded: false }),
    turn: NEW_TURN,
    warmMisses: 0,
    feedback: null,
    played: null,
    verdict: null,
    lineIndex: 0,
  };
  return toStep(base, 0);
}

export type CardAction =
  /** The board finished (or skipped) the phase's moves: an auto step, the refutation or the replay. */
  | { type: 'played'; seq: number; phaseId: number; skipped: boolean }
  /** The flash or the hold is over. */
  | { type: 'timer'; seq: number; phaseId: number }
  | { type: 'verdict'; seq: number; phaseId: number; verdict: MoveVerdict }
  | { type: 'slow'; seq: number; phaseId: number }
  /** A move from the board or the move field (standard UCI). */
  | { type: 'move'; uci: string }
  | { type: 'hint' }
  | { type: 'show' }
  | { type: 'replay' }
  | { type: 'watch-refutation' }
  | { type: 'skip-warmup' }
  | { type: 'line'; index: number };

const go = (s: CardState, patch: Partial<CardState> & { phase: Phase }): CardState => ({ ...s, ...patch, phaseId: s.phaseId + 1 });

/** Enters plan.steps[step], or the question past the last step. */
function toStep(s: CardState, step: number): CardState {
  const target = s.plan.steps[step];
  if (!target) return go(s, { step: s.plan.steps.length, phase: { k: 'ask' }, feedback: null });
  return go(s, { step, phase: { k: target.kind }, turn: NEW_TURN, feedback: null });
}

const stale = (s: CardState, a: { seq: number; phaseId: number }): boolean => a.seq !== s.seq || a.phaseId !== s.phaseId;

/** The same position after both moves (another castling encoding counts). */
function sameMove(fen: string, a: string, b: string): boolean {
  if (a === b) return true;
  const after = playUci(fen, b);
  const pos = after ? posFromFen(after) : undefined;
  return pos !== undefined && warmupAccepts(fen, a, posKey(pos));
}

/** The answer is on the board: a guided first look, Show move, or the reveal threshold. */
export const answerShown = (s: CardState): boolean => s.attempt.guided || s.attempt.help === 2 || s.attempt.autoShown;

export function currentTurn(s: CardState): TurnStep | undefined {
  const step = s.plan.steps[s.step];
  return step?.kind === 'turn' ? step : undefined;
}

export function currentAuto(s: CardState): AutoStep | undefined {
  const step = s.plan.steps[s.step];
  return step?.kind === 'auto' ? step : undefined;
}

export function cardReducer(s: CardState, a: CardAction): CardState {
  switch (a.type) {
    case 'played': {
      if (stale(s, a)) return s;
      const p = s.phase;
      if (p.k === 'auto') {
        if (!a.skipped) return toStep(s, s.step + 1);
        // Skipping goes to your turn: past every move the board would play by itself.
        let next = s.step + 1;
        while (s.plan.steps[next]?.kind === 'auto') next++;
        return toStep(s, next);
      }
      if (p.k === 'refute') return a.skipped ? go(s, { phase: { k: 'ask' } }) : go(s, { phase: { k: 'hold', uci: p.uci } });
      if (p.k === 'replay') return go(s, { phase: p.back });
      return s;
    }
    case 'timer': {
      if (stale(s, a)) return s;
      const p = s.phase;
      if (p.k === 'flash') {
        if (p.then === 'refute') return go(s, { phase: { k: 'refute', uci: p.uci, again: false } });
        return go(s, { phase: { k: p.then } });
      }
      if (p.k === 'hold') return go(s, { phase: { k: 'ask' } });
      return s;
    }
    case 'slow': {
      if (stale(s, a) || s.phase.k !== 'checking') return s;
      return { ...s, phase: { ...s.phase, slow: true } };
    }
    case 'verdict': {
      if (stale(s, a) || s.phase.k !== 'checking') return s;
      const uci = s.phase.uci;
      const v = a.verdict;
      const r = afterVerdict(s.attempt, v, s.threshold);
      switch (r.next) {
        case 'done':
          return go(s, { phase: { k: 'done' }, attempt: r.attempt, played: uci, verdict: v, feedback: null, lineIndex: 0 });
        case 'ignore':
          return go(s, { phase: { k: 'ask' }, feedback: { k: 'unknown', uci } });
        default:
          if (v.kind === 'habit') return go(s, { phase: { k: 'flash', uci, then: 'refute' }, attempt: r.attempt, feedback: { k: 'habit', uci } });
          return go(s, {
            phase: { k: 'flash', uci, then: 'ask' },
            attempt: r.attempt,
            feedback: v.kind === 'wrong' ? { k: 'wrong', uci, loss: v.loss, line: v.line } : { k: 'unknown', uci },
          });
      }
    }
    case 'move': {
      const p = s.phase;
      if (p.k === 'turn') {
        const t = currentTurn(s);
        if (!t) return s;
        if (warmupAccepts(t.fen, a.uci, t.nextKey)) return toStep(s, s.step + 1);
        const misses = s.turn.misses + 1;
        return go(s, {
          phase: { k: 'flash', uci: a.uci, then: 'turn' },
          turn: { ...s.turn, misses, shown: s.turn.shown || misses >= s.turnThreshold },
          warmMisses: s.warmMisses + 1,
          feedback: { k: 'warm-miss', uci: a.uci },
        });
      }
      if (p.k !== 'ask') return s;
      if (answerShown(s)) {
        if (sameMove(s.spec.fen, a.uci, s.spec.best)) {
          const verdict: MoveVerdict = { kind: 'correct', best: true };
          const attempt = afterVerdict(s.attempt, verdict, s.threshold).attempt;
          return go(s, { phase: { k: 'done' }, attempt, played: s.spec.best, verdict, feedback: null, lineIndex: 0 });
        }
        return go(s, { phase: { k: 'flash', uci: a.uci, then: 'ask' }, feedback: { k: 'not-shown', uci: a.uci } });
      }
      return go(s, { phase: { k: 'checking', uci: a.uci, slow: false }, feedback: null });
    }
    case 'hint':
    case 'show': {
      const p = s.phase;
      if (p.k === 'turn') {
        if (s.turn.shown) return s;
        const help = a.type === 'show' ? 2 : s.turn.help === 0 ? 1 : 2;
        return { ...s, turn: { ...s.turn, help, shown: help === 2 }, feedback: null };
      }
      if (p.k !== 'ask' || answerShown(s)) return s;
      const level = a.type === 'show' || s.attempt.help === 1 ? 2 : 1;
      return { ...s, attempt: withHelp(s.attempt, level), feedback: null };
    }
    case 'replay': {
      const p = s.phase;
      if ((p.k !== 'ask' && p.k !== 'turn') || movesOnBoard(s).length === 0) return s;
      return go(s, { phase: { k: 'replay', back: p } });
    }
    case 'watch-refutation': {
      if (s.phase.k !== 'ask' || s.feedback?.k !== 'habit') return s;
      return go(s, { phase: { k: 'refute', uci: s.feedback.uci, again: true } });
    }
    case 'skip-warmup': {
      if (!inWarmup(s)) return s;
      return toStep(s, s.plan.steps.length);
    }
    case 'line': {
      if (s.phase.k !== 'done') return s;
      return { ...s, lineIndex: Math.max(0, a.index) };
    }
  }
}

// ── Reading the state ───────────────────────────────────────────────────

/** Before the question: replays, replies and warm-up turns. */
export const routing = (s: CardState): boolean => s.step < s.plan.steps.length;

/** Index of the plan's first warm-up turn (−1 without one). */
const firstTurn = (s: CardState): number => s.plan.steps.findIndex(step => step.kind === 'turn');

/** In the warm-up part of the plan: from the first turn until the question. */
export function inWarmup(s: CardState): boolean {
  const first = firstTurn(s);
  return first >= 0 && s.step >= first && routing(s);
}

/** The warm-up turn being asked or coming next (1-based), for "Move 2 of 4". */
export function warmupTurnNumber(s: CardState): number {
  for (let i = s.step; i < s.plan.steps.length; i++) {
    const step = s.plan.steps[i];
    if (step?.kind === 'turn') return step.turn;
  }
  return s.plan.turns;
}

/** The moves from the start to the position the phase rests on (a running replay shows fewer). */
export function movesOnBoard(s: CardState, phase: Phase = s.phase): string[] {
  switch (phase.k) {
    case 'auto': {
      const step = currentAuto(s);
      return step ? s.spec.path.slice(0, step.ply + step.ucis.length) : s.spec.path;
    }
    case 'turn': {
      const t = currentTurn(s);
      return t ? s.spec.path.slice(0, t.ply) : s.spec.path;
    }
    case 'flash':
      return phase.then === 'turn' ? movesOnBoard(s, { k: 'turn' }) : s.spec.path;
    case 'replay':
      return movesOnBoard(s, phase.back);
    case 'done':
      return s.played ? [...s.spec.path, s.played] : s.spec.path;
    default:
      return s.spec.path;
  }
}

/** Where a running auto step started (path index), for the path text while it plays. */
export function replayStart(s: CardState): number {
  if (s.phase.k === 'auto') return currentAuto(s)?.ply ?? 0;
  return 0;
}

/** The refutation as played after the habit (the habit itself is already on the board), or with it (again). */
export function refutationLine(spec: CardSpec, habit: string): string[] {
  const line = spec.habitLine && spec.habitLine[0] === habit ? spec.habitLine.slice(0, REFUTATION_PLIES) : [habit];
  return line;
}

/** The moves a phase asks the board to play: an auto step, the refutation or the replay (R). */
export function boardReplay(s: CardState): { fromFen: string; ucis: string[]; kind: 'auto' | 'fast' | 'refute' | 'replay' } | null {
  const p = s.phase;
  if (p.k === 'auto') {
    const step = currentAuto(s);
    return step ? { fromFen: step.fromFen, ucis: step.ucis, kind: step.fast ? 'fast' : 'auto' } : null;
  }
  if (p.k === 'refute') {
    const line = refutationLine(s.spec, p.uci);
    if (p.again) return { fromFen: s.spec.fen, ucis: line, kind: 'refute' };
    return { fromFen: playUci(s.spec.fen, p.uci) ?? s.spec.fen, ucis: line.slice(1), kind: 'refute' };
  }
  if (p.k === 'replay') return { fromFen: START_FEN, ucis: movesOnBoard(s), kind: 'replay' };
  return null;
}

/** The continuation shown when done (starting with the move played). */
export function doneLine(s: CardState): string[] {
  const played = s.played;
  if (!played) return [];
  const v = s.verdict;
  if (played === s.spec.best && s.spec.bestLine[0] === played) return s.spec.bestLine;
  const pv = v && (v.kind === 'correct' || v.kind === 'low-confidence') ? v.line?.pv : undefined;
  return pv && pv[0] === played ? pv : [played];
}

export interface BoardView {
  fen: string;
  lastMove?: string;
  interactive: boolean;
  arrows: BoardArrow[];
  mark?: BoardMark;
}

const fromSquare = (uci: string): BoardMark['square'] => uci.slice(0, 2) as BoardMark['square'];
const toSquare = (uci: string): BoardMark['square'] => uci.slice(2, 4) as BoardMark['square'];
const arrows = (uci: string | undefined): BoardArrow[] => {
  const a = arrowFromUci(uci, 'best');
  return a ? [a] : [];
};

function lineFen(fen: string, ucis: readonly string[]): string {
  let out = fen;
  for (const uci of ucis) out = playUci(out, uci) ?? out;
  return out;
}

/** What the board shows for the state (props only; replays animate on top). */
export function boardView(s: CardState, phase: Phase = s.phase): BoardView {
  const { spec } = s;
  switch (phase.k) {
    case 'auto': {
      const step = currentAuto(s);
      if (!step) break;
      return { fen: fenAfterStep(step), lastMove: step.ucis[step.ucis.length - 1], interactive: false, arrows: [] };
    }
    case 'turn': {
      const t = currentTurn(s);
      if (!t) break;
      return {
        fen: t.fen,
        lastMove: t.ply > 0 ? spec.path[t.ply - 1] : undefined,
        interactive: true,
        arrows: s.turn.shown ? arrows(t.uci) : [],
        mark: !s.turn.shown && s.turn.help === 1 ? { square: fromSquare(t.uci), tone: 'hint' } : undefined,
      };
    }
    case 'checking':
      return { fen: playUci(spec.fen, phase.uci) ?? spec.fen, lastMove: phase.uci, interactive: false, arrows: [] };
    case 'flash': {
      const base = phase.then === 'turn' ? (currentTurn(s)?.fen ?? spec.fen) : spec.fen;
      return { fen: playUci(base, phase.uci) ?? base, lastMove: phase.uci, interactive: false, arrows: [], mark: { square: toSquare(phase.uci), tone: 'wrong' } };
    }
    case 'refute':
    case 'hold': {
      const line = refutationLine(spec, phase.uci);
      return { fen: lineFen(spec.fen, line), lastMove: line[line.length - 1], interactive: false, arrows: [] };
    }
    case 'replay':
      return { ...boardView(s, phase.back), interactive: false, arrows: [], mark: undefined };
    case 'done': {
      const line = doneLine(s);
      const shown = line.slice(0, Math.min(line.length, s.lineIndex + 1));
      const last = shown[shown.length - 1];
      return {
        fen: lineFen(spec.fen, shown),
        lastMove: last,
        interactive: false,
        arrows: [],
        mark: s.lineIndex === 0 && last ? { square: toSquare(last), tone: 'right' } : undefined,
      };
    }
    case 'ask':
      break;
  }
  return {
    fen: spec.fen,
    lastMove: spec.lastMove,
    interactive: true,
    arrows: answerShown(s) ? arrows(spec.best) : [],
    mark: !answerShown(s) && s.attempt.help === 1 ? { square: fromSquare(spec.best), tone: 'hint' } : undefined,
  };
}
