// The task card's words for a card state: the context badge, the heading (the first matching row wins)
// and at most one short line under it. Pure, so the copy can be read and tested in one place.
import { posFromFen, posKey } from '../../../core/chess';
import type { BadgeTone } from '../../components/Badge';
import { colorName, describePawnDrop, moveLabel, plural, sideToMove } from '../../components/format';
import { habitLabel, lastMoveLabel, punishmentOf, type Punishment } from '../../components/leakView';
import { cleanSolve } from '../../components/trainFlow';
import { answerShown, currentAuto, currentTurn, inWarmup, warmupTurnNumber, type CardState } from './cardMachine';

export interface TaskContext {
  /** A prep drill (a scouted player's mistake). */
  prep: boolean;
  /** The first attempt changes the schedule (false: extra practice, or one position that isn't new or due). */
  scored: boolean;
  /** The scouted player's name (prep drills). */
  scoutName?: string;
  /** `${posKey}|${uci}` of your recorded mistakes (a warm-up miss that is one of them says so). */
  flagged: ReadonlySet<string>;
}

export interface ContextBadge {
  tone: BadgeTone;
  text: string;
  extra?: string;
}

export function badgeOf(s: CardState, ctx: TaskContext): ContextBadge {
  if (inWarmup(s)) return { tone: 'neutral', text: 'Warm-up', extra: `Move ${warmupTurnNumber(s)} of ${s.plan.turns}` };
  if (s.item.retry !== null) return { tone: 'due', text: 'Retry' };
  if (ctx.prep) return { tone: 'neutral', text: 'Prep drill', extra: ctx.scoutName ? `vs ${ctx.scoutName}` : undefined };
  if (!ctx.scored) return { tone: 'neutral', text: 'Extra practice' };
  return s.item.card.isNew ? { tone: 'new', text: 'New' } : { tone: 'due', text: 'Review' };
}

export interface Heading {
  text: string;
  /** Done states are green; "Playable" is amber. */
  tone?: 'learned' | 'playable';
}

export interface Line {
  text: string;
  tone: 'muted' | 'error' | 'status';
  spinner?: boolean;
}

/** "Black to move". */
const toMove = (fen: string): string => `${colorName(sideToMove(fen))} to move`;

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A warm-up turn is on the board (asked, or flashing a miss). */
function onTurn(s: CardState): boolean {
  const p = s.phase;
  return currentTurn(s) !== undefined && (p.k === 'turn' || (p.k === 'flash' && p.then === 'turn'));
}

/** The habit's refutation is on the board. */
const refuting = (s: CardState): boolean => s.feedback?.k === 'habit' && (s.phase.k === 'flash' || s.phase.k === 'refute' || s.phase.k === 'hold');

/**
 * What the habit costs, never naming the best move: "Your usual 6…Nxe4 loses a piece after 7.Nxe4." /
 * "After your usual 6…Nxe4 and 7.Nxe4, you are clearly worse." With `short` (under "That’s your usual
 * 6…Nxe4"): "Loses a piece after 7.Nxe4." / "After 7.Nxe4, you are clearly worse."
 */
export function habitLine(habit: string, p: Punishment, short = false): string {
  const after = p.reply ? ` after ${p.reply}` : '';
  if (p.why) return short ? `${capitalize(p.why)}${after}.` : `Your usual ${habit} ${p.why}${after}.`;
  if (p.instead) return short ? 'Gives away part of your advantage.' : `Your usual ${habit} gives away part of your advantage.`;
  if (short) return p.reply ? `After ${p.reply}, ${p.standing}.` : `${capitalize(p.standing)}.`;
  return p.reply ? `After your usual ${habit} and ${p.reply}, ${p.standing}.` : `After your usual ${habit}, ${p.standing}.`;
}

/** "6…g5 costs 15% winning chances (≈1.7 pawns)." */
function costText(s: CardState, uci: string, loss: number, lineScore?: Parameters<typeof describePawnDrop>[1]): string {
  const pawns = lineScore ? describePawnDrop(s.spec.bestScore, lineScore) : null;
  const pct = Math.round(loss);
  return `${moveLabel(s.spec.fen, uci)} costs ${pct < 1 ? '<1' : pct}% winning chances${pawns ? ` (${pawns})` : ''}.`;
}

export function headingOf(s: CardState): Heading {
  const { spec, phase } = s;
  if (phase.k === 'done' && s.played) {
    const played = moveLabel(spec.fen, s.played);
    if (s.verdict?.kind === 'low-confidence') return { text: `Playable · ${played}`, tone: 'playable' };
    return { text: cleanSolve(s.attempt) ? `Correct · ${played}` : played, tone: 'learned' };
  }
  if (phase.k === 'auto') {
    const step = currentAuto(s);
    if (step?.label === 'reply' && step.ucis[0]) return { text: `${colorName(sideToMove(step.fromFen))} plays ${moveLabel(step.fromFen, step.ucis[0])}` };
    return { text: 'Replay' };
  }
  if (phase.k === 'replay') return { text: 'Replay' };
  const turn = currentTurn(s);
  if (turn && onTurn(s)) {
    if (s.turn.shown) return { text: `Play ${moveLabel(turn.fen, turn.uci)}` };
    if (s.feedback?.k === 'warm-miss') return { text: 'Try again' };
    return { text: toMove(turn.fen) };
  }
  if (refuting(s) && spec.habit) return { text: `That’s your usual ${moveLabel(spec.fen, spec.habit)}` };
  if (answerShown(s)) return { text: `Play ${moveLabel(spec.fen, spec.best)}` };
  if (s.feedback?.k === 'habit' || s.feedback?.k === 'wrong') return { text: 'Try again' };
  return { text: toMove(spec.fen) };
}

/** The one line under the heading, if any (the done card's facts are `doneFact`). */
export function lineOf(s: CardState, ctx: TaskContext): Line | null {
  const { spec, phase, feedback } = s;
  const m = s.item.card.mistake;
  if (phase.k === 'done' || phase.k === 'auto' || phase.k === 'replay') return null;

  const turn = currentTurn(s);
  if (turn && onTurn(s)) {
    if (feedback?.k === 'warm-miss') {
      const pos = posFromFen(turn.fen);
      const flagged = pos !== undefined && ctx.flagged.has(`${posKey(pos)}|${feedback.uci}`);
      const missed = moveLabel(turn.fen, feedback.uci);
      return { text: flagged ? `${missed} is one of your mistakes.` : `${missed} isn’t in this line.`, tone: 'error' };
    }
    if (!s.turn.shown && s.turn.help === 1) return { text: `Move the piece on ${turn.uci.slice(0, 2)}.`, tone: 'muted' };
    return null;
  }

  if (feedback?.k === 'habit' && spec.habit) {
    return { text: habitLine(moveLabel(spec.fen, spec.habit), punishmentOf(m), refuting(s)), tone: 'error' };
  }
  if (feedback?.k === 'wrong') return { text: costText(s, feedback.uci, feedback.loss, feedback.line?.score), tone: 'error' };
  if (feedback?.k === 'not-shown') return { text: `${moveLabel(spec.fen, feedback.uci)} isn’t the move shown.`, tone: 'error' };
  if (answerShown(s)) {
    return s.attempt.guided && spec.habit ? { text: habitLine(moveLabel(spec.fen, spec.habit), punishmentOf(m)), tone: 'muted' } : null;
  }
  if (phase.k === 'checking') return phase.slow ? { text: `Checking ${moveLabel(spec.fen, phase.uci)}…`, tone: 'muted', spinner: true } : null;
  if (feedback?.k === 'unknown') return { text: `Couldn’t check ${moveLabel(spec.fen, feedback.uci)}. Try again.`, tone: 'status' };
  if (s.attempt.help === 1) return { text: `Move the piece on ${spec.best.slice(0, 2)}.`, tone: 'muted' };
  if (ctx.prep) return { text: `They play ${habitLabel(m)} in ${m.count} of ${plural(m.positionCount, 'game')}.`, tone: 'muted' };
  return null;
}

/** The done card's fact, if any: "Better: 6…e5", "Top move: 6…e5" or "Also good: 4.Nf3". */
export function doneFact(s: CardState, ctx: TaskContext): string {
  const { spec } = s;
  if (s.phase.k !== 'done' || !s.played) return '';
  const best = moveLabel(spec.fen, spec.best);
  if (s.verdict?.kind === 'low-confidence') return `Better: ${best}`;
  if (ctx.prep) {
    const others = [...new Set([spec.best, ...spec.acceptable])].filter(u => u !== s.played).map(u => moveLabel(spec.fen, u));
    return others.length > 0 ? `Also good: ${others.join(', ')}` : '';
  }
  return s.played === spec.best ? '' : `Top move: ${best}`;
}

/** "Practice position. You are Black; your opponent just played 6.Nc3." (the board's accessible name). */
export function boardLabel(s: CardState): string {
  const you = `You are ${colorName(s.spec.userColor)}`;
  const last = lastMoveLabel(s.spec.path);
  return last ? `Practice position. ${you}; your opponent just played ${last}.` : `Practice position. ${you}; the game starts here.`;
}
