// Pure model of one trainer card (spec §4.4.4–4.4.5): what the board shows and answers (cardSpec), how
// the board gets to the position (routePlan and its pacing), warm-up checks, the attempt with its fixed
// grading table, the tally and the schedule line. No DOM and no store: Trainer.tsx runs the effects.
import { playUci, posFromFen, posKey, replay, type ReplayStep } from '../../core/chess';
import { autoGrade, type AttemptOutcome } from '../../core/srs';
import {
  START_REPLAY_PLIES,
  type Color,
  type Grade,
  type Mistake,
  type MoveVerdict,
  type ReviewState,
  type RevealAfter,
  type Score,
  type SessionCard,
  type StartMode,
} from '../../core/types';
import { plural } from './format';

// ── The card ────────────────────────────────────────────────────────────

export interface CardSpec {
  /** Position the user plays from. */
  fen: string;
  /** posKey of `fen`. */
  posKey: string;
  userColor: Color;
  /** Moves from the standard start to `fen`. */
  path: string[];
  /** The opponent's move that led to `fen` (highlighted). */
  lastMove?: string;
  /** The move a hint points at and a reveal shows. */
  best: string;
  /** Engine line from `fen`, starting with `best`. */
  bestLine: string[];
  /** The best move's score (side to move at `fen`). */
  bestScore: Score;
  /** Other moves known to be fine at `fen`. */
  acceptable: string[];
  /** The user's own habit (self cards); undefined in prep drills. */
  habit?: string;
  /** The habit move and the engine's punishment, from `fen`. */
  habitLine?: string[];
  /** A prep drill: punish a scouted player's habit (m.refutation). */
  prep: boolean;
}

const opposite = (c: Color): Color => (c === 'white' ? 'black' : 'white');

/**
 * Self cards: the mistake's position, answer = best move. Prep drills (a scouted player's mistake with
 * a refutation): the position after *their* habit move, from your side, answer = the refutation.
 */
export function cardSpec(m: Mistake): CardSpec {
  const r = m.refutation;
  if (r) {
    return {
      fen: r.fen,
      posKey: r.posKey,
      userColor: opposite(m.color),
      path: [...m.path, m.move],
      lastMove: m.move,
      best: r.bestMove,
      bestLine: r.bestLine,
      bestScore: r.score,
      acceptable: r.acceptable,
      prep: true,
    };
  }
  return {
    fen: m.fen,
    posKey: m.posKey,
    userColor: m.color,
    path: m.path,
    lastMove: m.path[m.path.length - 1],
    best: m.bestMove,
    bestLine: m.bestLine,
    bestScore: m.scoreBest,
    acceptable: m.acceptable,
    habit: m.move,
    habitLine: m.playedLine,
    prep: false,
  };
}

/**
 * The warm-up's flagged moves: `${posKey}|${uci}` of every recorded mistake of `profileId` (any status
 * or kind), taken from the mistake ids with the profile prefix removed, except the card's own.
 */
export function flaggedKeysOf(ms: readonly Mistake[], profileId: string, exceptId?: string): Set<string> {
  const keys = new Set<string>();
  const prefix = `${profileId}|`;
  for (const m of ms) if (m.id !== exceptId && m.id.startsWith(prefix)) keys.add(m.id.slice(prefix.length));
  return keys;
}

// ── Route to the position ──────────────────────────────────────────────

/** Moves the board plays by itself. */
export interface AutoStep {
  kind: 'auto';
  /** 'replay': several moves (heading "Replay" with a progress bar); 'reply': the opponent's one move. */
  label: 'replay' | 'reply';
  fromFen: string;
  ucis: string[];
  /** Path index of the first move. */
  ply: number;
  /** Twice the playback speed (the moves before a warm-up's first turn). */
  fast: boolean;
}

/** A warm-up turn: play the move from your game. */
export interface TurnStep {
  kind: 'turn';
  /** The position, you to move. */
  fen: string;
  /** Path index of the move to play. */
  ply: number;
  /** The move from the game. */
  uci: string;
  /** posKey after that move: any move reaching it is accepted (warmupAccepts). */
  nextKey: string;
  /** 1-based number among the plan's turns. */
  turn: number;
}

export type RouteStep = AutoStep | TurnStep;

export interface RoutePlan {
  /** The start mode used: prep drills never warm up (replay3), a warm-up without turns is replay3, an illegal path is direct. */
  mode: StartMode;
  steps: RouteStep[];
  /** Warm-up turns among the steps. */
  turns: number;
}

const DIRECT: RoutePlan = { mode: 'direct', steps: [], turns: 0 };

/**
 * How the board reaches the card's position (spec §4.4.4 step 2), frozen per card:
 * - direct: the position at once;
 * - replay1 / replay3: the last 2 / 6 plies of the path auto-play (clamped to its length);
 * - watch: the whole path auto-plays from the start;
 * - warmup: the plies up to your last flagged ply (a move that is one of your recorded mistakes) auto-play
 *   at 2×; then each of your plies is a turn and each reply auto-plays. Without turns it is replay3.
 */
export function routePlan(
  spec: Pick<CardSpec, 'path' | 'userColor' | 'prep'>,
  mode: StartMode,
  opts: { flaggedKeys?: ReadonlySet<string> } = {},
): RoutePlan {
  const { path } = spec;
  const steps = replay(path, path.length, true);
  if (steps.length < path.length) return DIRECT;
  const wanted: StartMode = spec.prep && mode === 'warmup' ? 'replay3' : mode;
  switch (wanted) {
    case 'direct':
      return DIRECT;
    case 'replay1':
    case 'replay3':
      return { mode: wanted, steps: lastPlies(steps, path, START_REPLAY_PLIES[wanted]), turns: 0 };
    case 'watch':
      return { mode: 'watch', steps: lastPlies(steps, path, path.length), turns: 0 };
    case 'warmup':
      return warmupPlan(steps, path, spec.userColor, opts.flaggedKeys ?? new Set<string>());
  }
}

function lastPlies(steps: readonly ReplayStep[], path: readonly string[], plies: number): RouteStep[] {
  const n = Math.min(Math.max(0, Math.floor(plies)), path.length);
  if (n === 0) return [];
  const start = path.length - n;
  return [{ kind: 'auto', label: n === 1 ? 'reply' : 'replay', fromFen: steps[start]!.fen, ucis: path.slice(start), ply: start, fast: false }];
}

function keyAfter(steps: readonly ReplayStep[], i: number): string {
  const next = steps[i + 1];
  if (next) return next.key;
  const step = steps[i]!;
  const after = playUci(step.fen, step.uci);
  const pos = after ? posFromFen(after) : undefined;
  return pos ? posKey(pos) : '';
}

function warmupPlan(steps: readonly ReplayStep[], path: readonly string[], user: Color, flagged: ReadonlySet<string>): RoutePlan {
  let lastFlagged = -1;
  steps.forEach((s, i) => {
    if (s.turn === user && flagged.has(`${s.key}|${s.uci}`)) lastFlagged = i;
  });
  const from = lastFlagged + 1;
  if (!steps.slice(from).some(s => s.turn === user)) {
    return { mode: 'replay3', steps: lastPlies(steps, path, START_REPLAY_PLIES.replay3), turns: 0 };
  }
  const out: RouteStep[] = [];
  if (from > 0) out.push({ kind: 'auto', label: 'replay', fromFen: steps[0]!.fen, ucis: path.slice(0, from), ply: 0, fast: true });
  let turn = 0;
  for (let i = from; i < steps.length; i++) {
    const s = steps[i]!;
    if (s.turn === user) out.push({ kind: 'turn', fen: s.fen, ply: i, uci: s.uci, nextKey: keyAfter(steps, i), turn: ++turn });
    else out.push({ kind: 'auto', label: 'reply', fromFen: s.fen, ucis: [s.uci], ply: i, fast: false });
  }
  return { mode: 'warmup', steps: out, turns: turn };
}

/**
 * A warm-up move is accepted when it is legal and reaches `nextKey`, the position after the game's
 * move: compared by position, so another encoding of the move, or a board reached by another move
 * order, still counts.
 */
export function warmupAccepts(fen: string, uci: string, nextKey: string): boolean {
  const after = playUci(fen, uci);
  const pos = after ? posFromFen(after) : undefined;
  return pos !== undefined && posKey(pos) === nextKey;
}

/** The position after the path move that `step` covers last (what the board shows once it has played). */
export function fenAfterStep(step: AutoStep): string {
  let fen = step.fromFen;
  for (const uci of step.ucis) fen = playUci(fen, uci) ?? fen;
  return fen;
}

// ── Pacing ──────────────────────────────────────────────────────────────

/** Speeds outside (0, ∞) count as 1. */
const safeSpeed = (speed: number): number => (Number.isFinite(speed) && speed > 0 ? speed : 1);

/**
 * OpenMoves' playbackDelay (src/practice/playback.ts) without its pause options: the wait in ms before
 * the move at `played` of a replay from `start` to `target`. Each wait covers the 220 ms animation;
 * the replay slows down for the last two moves.
 */
export function playbackDelay(played: number, target: number, speed: number, start = 0): number {
  const s = safeSpeed(speed);
  if (played === start) return 260 / s;
  if (played === target) return 260 / s;
  if (target - played <= 2) return 440 / s;
  return Math.max(260, Math.min(360, 3400 / (target - start))) / s;
}

/** Board.replayLine's wait before move `i` of `n` at `speed` (twice as fast with `fast`). */
export function replayDelay(speed: number, fast = false): (i: number, n: number) => number {
  const s = safeSpeed(speed) * (fast ? 2 : 1);
  return (i, n) => playbackDelay(i, n, s);
}

/** Plies of the habit line shown as the refutation (the habit and three more). */
export const REFUTATION_PLIES = 4;
/** The red flash after a wrong move, ms. */
export const FLASH_MS = 600;
/** Space and R don't skip during a card's first 400 ms (a double press of Next can't skip its replay). */
export const SKIP_GUARD_MS = 400;

/** The refutation's wait per ply: 800 ms ÷ speed. */
export const refutationDelay = (speed: number): number => 800 / safeSpeed(speed);

/** How long the refutation's final position stays: 1000 ms ÷ speed, 2000 ms with reduced motion. */
export const refutationHold = (speed: number, reducedMotion: boolean): number => (reducedMotion ? 2000 : 1000 / safeSpeed(speed));

// ── Answering ───────────────────────────────────────────────────────────

/**
 * Wrong moves after which the answer is shown (display only, never a grading input); Infinity when it
 * is shown only on request. Automatic: 1 for a position never graded before (new, or a retry after a
 * guided first look), 2 otherwise (reviews, other retries, warm-up turns).
 */
export function revealThreshold(revealAfter: RevealAfter, card: { neverGraded: boolean }): number {
  if (revealAfter === 0) return Infinity;
  if (revealAfter === 'auto') return card.neverGraded ? 1 : 2;
  return revealAfter;
}

export interface Attempt {
  /** Judged moves (unknown verdicts don't count). */
  tries: number;
  /** Wrong and habit moves. */
  failures: number;
  /** The habit was played on some try. */
  habit: boolean;
  last: AttemptOutcome | null;
  /** 1 = the piece was highlighted; 2 = the move was shown on request (Show move, or H twice). */
  help: 0 | 1 | 2;
  /** Shown after the reveal threshold: display only, never read by gradeAttempt. */
  autoShown: boolean;
  /** A first look with "Show new positions first": never graded. */
  guided: boolean;
}

export const newAttempt = (guided = false): Attempt => ({ tries: 0, failures: 0, habit: false, last: null, help: 0, autoShown: false, guided });

export type Next = 'done' | 'retry' | 'reveal' | 'ignore';

/**
 * Applies a verdict: a correct or playable move finishes; a wrong or habit move counts a failure and is
 * followed by another try, or by the answer once `threshold` failures are reached (unless it was already
 * shown on request). Unknown verdicts change nothing.
 */
export function afterVerdict(a: Attempt, v: MoveVerdict, threshold = Infinity): { attempt: Attempt; next: Next } {
  switch (v.kind) {
    case 'unknown':
      return { attempt: a, next: 'ignore' };
    case 'correct':
    case 'low-confidence':
      return { attempt: { ...a, tries: a.tries + 1, last: v.kind }, next: 'done' };
    case 'habit':
    case 'wrong': {
      const failures = a.failures + 1;
      const reveal = a.help < 2 && failures >= threshold;
      const attempt: Attempt = {
        ...a,
        tries: a.tries + 1,
        failures,
        last: v.kind,
        habit: a.habit || v.kind === 'habit',
        autoShown: a.autoShown || reveal,
      };
      return { attempt, next: reveal ? 'reveal' : 'retry' };
    }
  }
}

/** A hint (1) or the move shown on request (2); help never goes down. */
export function withHelp(a: Attempt, level: 1 | 2): Attempt {
  return a.help >= level ? a : { ...a, help: level };
}

/**
 * The grade of a finished attempt (spec §4.4.5, first matching row): a guided first look is never graded
 * (null); the habit, two failures or the move shown on request are again; a playable move, one failure or
 * a hint are hard; otherwise good, or easy after a good/easy review with an interval of 3 days or more.
 * revealAfter, autoShown, the start mode and the speed are never inputs.
 */
export function gradeAttempt(a: Attempt, previous?: ReviewState): Grade | null {
  if (a.guided) return null;
  if (a.habit || a.failures >= 2 || a.help === 2) return 'again';
  if (a.last === 'low-confidence' || a.failures === 1 || a.help === 1) return 'hard';
  return autoGrade({ outcome: 'correct', tries: 1, hinted: false, previous });
}

/** First-try success with no help and no guidance (the done heading reads "Correct · …"). */
export const cleanSolve = (a: Attempt): boolean => !a.guided && a.failures === 0 && a.help === 0 && !a.autoShown && a.last === 'correct';

// ── Tally and schedule ──────────────────────────────────────────────────

export type Tally = 'recalled' | 'shown' | 'missed';

export const TALLY_LABELS: Readonly<Record<Tally, string>> = { recalled: 'Recalled', shown: 'Shown', missed: 'Missed' };

/** One per position, by its first attempt: Missed after any failure, Shown after help or guidance, else Recalled. */
export function tallyOf(a: Attempt): Tally {
  if (a.failures > 0) return 'missed';
  if (a.guided || a.help > 0 || a.autoShown) return 'shown';
  return 'recalled';
}

/**
 * The auto-advance wait (OpenMoves playback.ts nextDelay): a chosen delay always applies; Automatic (0)
 * waits 800 ms after a Recalled answer and 1350 ms after Shown or Missed.
 */
export function advanceDelay(chosen: number, tally: Tally): number {
  if (Number.isFinite(chosen) && chosen > 0) return chosen;
  return tally === 'recalled' ? 800 : 1350;
}

/** What finishing a card did to the schedule. */
export type Schedule =
  | { kind: 'graded'; grade: Grade; due: number }
  /** A guided first look: nothing saved, the retry comes later. */
  | { kind: 'first-look' }
  /** A retry after a hard first attempt. */
  | { kind: 'retry-unscored' }
  /** A failed retry after an again: the first again stands. */
  | { kind: 'retry-failed' }
  /** Extra practice, or one position that isn't new or due. */
  | { kind: 'unscored' };

/** "in 10 minutes", "in 4 hours", "in 3 days" (at least one minute). */
export function untilText(due: number, now: number): string {
  const minutes = Math.max(1, Math.round((due - now) / 60_000));
  if (minutes < 60) return `in ${plural(minutes, 'minute')}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${plural(hours, 'hour')}`;
  return `in ${plural(Math.round(hours / 24), 'day')}`;
}

/** The done card's schedule words ('' for a guided first look: its retry comes later in the session). */
export function scheduleText(s: Schedule, now: number): string {
  switch (s.kind) {
    case 'graded':
      return s.grade === 'again' ? `You’ll see this again ${untilText(s.due, now)}.` : `Next review ${untilText(s.due, now)}.`;
    case 'first-look':
      return '';
    case 'retry-failed':
      return 'You’ll see this again in 10 minutes.';
    case 'retry-unscored':
    case 'unscored':
      return 'Not scored.';
  }
}

/** The completion card's per-position "next due": "in 1 day", "in 10 minutes" or "not scored". */
export function nextDueText(s: Schedule, now: number): string {
  switch (s.kind) {
    case 'graded':
      return untilText(s.due, now);
    case 'retry-failed':
      return 'in 10 minutes';
    default:
      return 'not scored';
  }
}

// ── Sessions ────────────────────────────────────────────────────────────

/**
 * Whether finishing this card changes the schedule (one-position sessions): a card that is new or due
 * is graded; practice on a card that isn't due yet leaves the schedule alone. Not for retries
 * (sessionQueue's retry policy decides those).
 */
export function isGraded(card: SessionCard, now: number): boolean {
  return card.isNew || card.review === undefined || card.review.due <= now;
}

/** Cards for extra practice: soonest due first (never reviewed ones by list order), `size` at most. */
export function practiceCards(ms: readonly Mistake[], reviews: ReadonlyMap<string, ReviewState>, size: number): SessionCard[] {
  const due = (m: Mistake): number => reviews.get(m.id)?.due ?? Infinity;
  return ms
    .map((m, i) => ({ m, i }))
    .sort((a, b) => due(a.m) - due(b.m) || a.i - b.i)
    .slice(0, Math.max(0, size))
    .map(({ m }) => {
      const review = reviews.get(m.id);
      return review ? { mistake: m, review, isNew: false } : { mistake: m, isNew: true };
    });
}
