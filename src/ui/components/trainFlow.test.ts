import { describe, expect, it } from 'vitest';
import { START_FEN, playUci, posFromFen, posKey } from '../../core/chess';
import { REVEAL_AFTER_OPTIONS, type Grade, type Mistake, type MoveVerdict, type ReviewState, type RevealAfter, type StartMode } from '../../core/types';
import {
  advanceDelay,
  afterVerdict,
  cardSpec,
  cleanSolve,
  fenAfterStep,
  flaggedKeysOf,
  gradeAttempt,
  isGraded,
  newAttempt,
  nextDueText,
  playbackDelay,
  practiceCards,
  replayDelay,
  revealThreshold,
  routePlan,
  scheduleText,
  tallyOf,
  untilText,
  warmupAccepts,
  withHelp,
  type Attempt,
  type AutoStep,
  type TurnStep,
} from './trainFlow';

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const PATH = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5'];
const fenOf = (ucis: readonly string[], from = START_FEN): string => ucis.reduce((fen, uci) => playUci(fen, uci)!, from);
const keyOf = (fen: string): string => posKey(posFromFen(fen)!);
const FEN = fenOf(PATH);
/** `${posKey}|${uci}` of the move at `ply` of PATH. */
const flag = (ply: number): string => `${keyOf(fenOf(PATH.slice(0, ply)))}|${PATH[ply]}`;

function mistake(p: Partial<Mistake> = {}): Mistake {
  return {
    id: 'p|k|f6d5',
    shortId: 's1',
    profileId: 'p',
    color: 'black',
    posKey: 'k',
    fen: FEN,
    ply: 9,
    path: PATH,
    move: 'f6d5',
    kind: 'mistake',
    count: 3,
    positionCount: 4,
    occurrences: [],
    bestMove: 'c6a5',
    acceptable: ['c6a5'],
    bestLine: ['c6a5', 'c4b5'],
    playedLine: ['f6d5', 'g5f7'],
    scoreBest: { cp: -20 },
    scorePlayed: { cp: -130 },
    winLoss: 10,
    severity: 'mistake',
    confidence: 'normal',
    impact: 1,
    lastPlayedAt: NOW,
    lastOutcome: 'habit',
    fixedStreak: 0,
    evalDepth: 14,
    engine: 'sf19-lite@1',
    status: 'active',
    createdAt: NOW,
    updatedAt: NOW,
    ...p,
  };
}

const review = (p: Partial<ReviewState> = {}): ReviewState => ({ mistakeId: 'p|k|f6d5', profileId: 'p', due: NOW, interval: 3, ease: 2.5, reps: 2, lapses: 0, ...p });

const BEST: MoveVerdict = { kind: 'correct', best: true };
const LOW: MoveVerdict = { kind: 'low-confidence', loss: 6 };
const WRONG: MoveVerdict = { kind: 'wrong', loss: 20 };
const HABIT: MoveVerdict = { kind: 'habit' };

describe('cardSpec', () => {
  it('asks for the best move in the mistake position, from the player side', () => {
    const spec = cardSpec(mistake());
    expect(spec).toMatchObject({ fen: FEN, posKey: 'k', userColor: 'black', lastMove: 'e4d5', best: 'c6a5', habit: 'f6d5', prep: false });
    expect(spec.habitLine).toEqual(['f6d5', 'g5f7']);
  });
  it('turns a scouted mistake into a prep drill after their habit move', () => {
    const after = playUci(FEN, 'f6d5')!;
    const spec = cardSpec(
      mistake({ refutation: { fen: after, posKey: 'x', bestMove: 'g5f7', bestLine: ['g5f7', 'e8f7'], score: { cp: 150 }, acceptable: ['d1f3'], depth: 14 } }),
    );
    expect(spec).toMatchObject({ fen: after, posKey: 'x', userColor: 'white', lastMove: 'f6d5', best: 'g5f7', acceptable: ['d1f3'], prep: true });
    expect(spec.path).toEqual([...PATH, 'f6d5']);
    expect(spec.habit).toBeUndefined();
  });
});

describe('flaggedKeysOf', () => {
  it('takes every mistake of the profile by id, without the profile prefix, except the card itself', () => {
    const ms = [mistake({ id: 'p|k1|e2e4' }), mistake({ id: 'p|k2|g1f3', status: 'mastered' }), mistake({ id: 'q|k3|d2d4' }), mistake({ id: 'p|k|f6d5' })];
    expect([...flaggedKeysOf(ms, 'p', 'p|k|f6d5')]).toEqual(['k1|e2e4', 'k2|g1f3']);
  });
});

describe('routePlan', () => {
  const black = { path: PATH, userColor: 'black' as const, prep: false };
  const auto = (plan: { steps: readonly unknown[] }, i = 0): AutoStep => plan.steps[i] as AutoStep;

  it('direct shows the position at once', () => {
    expect(routePlan(black, 'direct')).toEqual({ mode: 'direct', steps: [], turns: 0 });
  });

  it('replay1 and replay3 auto-play the last 2 and 6 plies, ending on the position', () => {
    for (const [mode, n] of [['replay1', 2], ['replay3', 6]] as const) {
      const plan = routePlan(black, mode);
      expect(plan.mode).toBe(mode);
      expect(plan.steps).toHaveLength(1);
      const step = auto(plan);
      expect(step).toMatchObject({ kind: 'auto', label: 'replay', ucis: PATH.slice(-n), ply: PATH.length - n, fast: false });
      expect(fenAfterStep(step)).toBe(FEN);
    }
  });

  it('replays clamp to the path length; one ply is a reply, none is nothing', () => {
    const short = { path: ['e2e4', 'e7e5', 'g1f3'], userColor: 'black' as const, prep: false };
    expect(auto(routePlan(short, 'replay3'))).toMatchObject({ fromFen: START_FEN, ucis: short.path, label: 'replay' });
    expect(auto(routePlan({ ...short, path: ['e2e4'] }, 'replay1'))).toMatchObject({ label: 'reply', ucis: ['e2e4'] });
    expect(routePlan({ ...short, path: [], userColor: 'white' }, 'replay3').steps).toEqual([]);
  });

  it('watch plays the whole path from the start', () => {
    const plan = routePlan(black, 'watch');
    expect(plan.mode).toBe('watch');
    expect(auto(plan)).toMatchObject({ fromFen: START_FEN, ucis: PATH, ply: 0, label: 'replay' });
  });

  it('prep drills never warm up', () => {
    const plan = routePlan({ ...black, prep: true }, 'warmup');
    expect(plan.mode).toBe('replay3');
    expect(auto(plan).ucis).toEqual(PATH.slice(-6));
  });

  it('an illegal path goes direct in every mode', () => {
    const bad = { path: ['e2e4', 'e2e4'], userColor: 'white' as const, prep: false };
    for (const mode of ['replay1', 'replay3', 'watch', 'warmup', 'direct'] as StartMode[]) expect(routePlan(bad, mode)).toEqual({ mode: 'direct', steps: [], turns: 0 });
  });

  it('warm-up without flagged moves: every one of your plies is a turn, every reply auto-plays', () => {
    const plan = routePlan(black, 'warmup');
    expect(plan.mode).toBe('warmup');
    expect(plan.turns).toBe(4);
    expect(plan.steps.map(s => `${s.kind}:${s.ply}`)).toEqual(['auto:0', 'turn:1', 'auto:2', 'turn:3', 'auto:4', 'turn:5', 'auto:6', 'turn:7', 'auto:8']);
    expect(auto(plan)).toMatchObject({ label: 'reply', ucis: ['e2e4'], fast: false });
    const first = plan.steps[1] as TurnStep;
    expect(first).toMatchObject({ uci: 'e7e5', turn: 1, fen: fenOf(PATH.slice(0, 1)), nextKey: keyOf(fenOf(PATH.slice(0, 2))) });
    expect((plan.steps[7] as TurnStep).turn).toBe(4);
  });

  it('warm-up starts after the last flagged ply; the plies before it play at 2×', () => {
    // Your 2…Nc6 (ply 3) is a recorded mistake: plies 0–3 auto-play fast, then 3.Bc4 is a reply.
    const plan = routePlan(black, 'warmup', { flaggedKeys: new Set([flag(3), flag(0)]) });
    expect(plan.mode).toBe('warmup');
    expect(plan.turns).toBe(2);
    expect(plan.steps.map(s => `${s.kind}:${s.ply}`)).toEqual(['auto:0', 'auto:4', 'turn:5', 'auto:6', 'turn:7', 'auto:8']);
    expect(auto(plan)).toMatchObject({ label: 'replay', fromFen: START_FEN, ucis: PATH.slice(0, 4), fast: true });
    expect(auto(plan, 1)).toMatchObject({ label: 'reply', ucis: ['f1c4'], fast: false });
    expect(plan.steps[2]).toMatchObject({ kind: 'turn', uci: 'g8f6', turn: 1 });
  });

  it('a flagged opponent ply does not count (only your own moves are flagged)', () => {
    const plan = routePlan(black, 'warmup', { flaggedKeys: new Set([flag(6)]) });
    expect(plan.turns).toBe(4);
  });

  it('a warm-up with no turns left behaves like replay3', () => {
    const plan = routePlan(black, 'warmup', { flaggedKeys: new Set([flag(7)]) });
    expect(plan.mode).toBe('replay3');
    expect(plan.turns).toBe(0);
    expect(auto(plan).ucis).toEqual(PATH.slice(-6));
  });

  it('as White the first turn is the first move', () => {
    const plan = routePlan({ path: PATH.slice(0, 8), userColor: 'white', prep: false }, 'warmup');
    expect(plan.steps[0]).toMatchObject({ kind: 'turn', ply: 0, uci: 'e2e4', fen: START_FEN, turn: 1 });
    expect(plan.turns).toBe(4);
  });
});

describe('warmupAccepts', () => {
  const at = fenOf(PATH.slice(0, 4)); // 1.e4 e5 2.Nf3 Nc6, White to play 3.Bc4
  const nextKey = keyOf(fenOf(PATH.slice(0, 5)));

  it('accepts the game move and rejects others', () => {
    expect(warmupAccepts(at, 'f1c4', nextKey)).toBe(true);
    expect(warmupAccepts(at, 'f1b5', nextKey)).toBe(false);
    expect(warmupAccepts(at, 'e1e3', nextKey)).toBe(false); // illegal
  });

  it('accepts a move that reaches the same position by another move order (a transposition)', () => {
    const transposed = fenOf(['g1f3', 'b8c6', 'e2e4', 'e7e5']);
    expect(transposed).not.toBe(at);
    expect(warmupAccepts(transposed, 'f1c4', nextKey)).toBe(true);
  });

  it('accepts castling in either encoding', () => {
    const before = fenOf(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']);
    const castled = keyOf(playUci(before, 'e1g1')!);
    expect(warmupAccepts(before, 'e1g1', castled)).toBe(true);
    expect(warmupAccepts(before, 'e1h1', castled)).toBe(true);
  });
});

describe('pacing', () => {
  it('ports OpenMoves playbackDelay: first 260, last two 440, others by length, all ÷ speed', () => {
    expect(playbackDelay(0, 10, 1)).toBe(260);
    expect(playbackDelay(8, 10, 1)).toBe(440);
    expect(playbackDelay(9, 10, 1)).toBe(440);
    expect(playbackDelay(10, 10, 1)).toBe(260);
    expect(playbackDelay(4, 10, 1)).toBe(340);
    expect(playbackDelay(4, 20, 1)).toBe(260);
    expect(playbackDelay(2, 6, 1)).toBe(360);
    expect(playbackDelay(4, 10, 2)).toBe(170);
    expect(playbackDelay(0, 10, 0.5)).toBe(520);
  });
  it('replayDelay maps move i of n, twice as fast for the moves before a warm-up', () => {
    const d = replayDelay(1);
    expect([0, 1, 2, 3, 4, 5].map(i => d(i, 6))).toEqual([260, 360, 360, 360, 440, 440]);
    expect(replayDelay(1, true)(0, 6)).toBe(130);
    expect(replayDelay(Number.NaN)(0, 6)).toBe(260);
  });
});

describe('revealThreshold', () => {
  it('automatic: 1 on a position never graded, 2 otherwise; fixed values as set; 0 never', () => {
    expect(revealThreshold('auto', { neverGraded: true })).toBe(1);
    expect(revealThreshold('auto', { neverGraded: false })).toBe(2);
    expect(revealThreshold(1, { neverGraded: false })).toBe(1);
    expect(revealThreshold(2, { neverGraded: true })).toBe(2);
    expect(revealThreshold(0, { neverGraded: true })).toBe(Infinity);
  });
});

describe('attempt flow', () => {
  it('a correct or playable move finishes; unknown changes nothing', () => {
    expect(afterVerdict(newAttempt(), BEST)).toEqual({ attempt: { ...newAttempt(), tries: 1, last: 'correct' }, next: 'done' });
    expect(afterVerdict(newAttempt(), LOW).attempt.last).toBe('low-confidence');
    expect(afterVerdict(newAttempt(), { kind: 'unknown' })).toEqual({ attempt: newAttempt(), next: 'ignore' });
  });
  it('failures retry until the threshold, then reveal (display only)', () => {
    const one = afterVerdict(newAttempt(), WRONG, 2);
    expect(one.next).toBe('retry');
    expect(one.attempt).toMatchObject({ failures: 1, tries: 1, autoShown: false });
    const two = afterVerdict(one.attempt, HABIT, 2);
    expect(two.next).toBe('reveal');
    expect(two.attempt).toMatchObject({ failures: 2, habit: true, autoShown: true });
    expect(afterVerdict(newAttempt(), WRONG, Infinity).next).toBe('retry');
  });
  it('a move already shown on request is not revealed again', () => {
    const r = afterVerdict(withHelp(newAttempt(), 2), WRONG, 1);
    expect(r.next).toBe('retry');
    expect(r.attempt.autoShown).toBe(false);
  });
  it('help only goes up', () => {
    expect(withHelp(withHelp(newAttempt(), 2), 1).help).toBe(2);
    expect(withHelp(newAttempt(), 1).help).toBe(1);
  });
  it('cleanSolve: the first try, no help, no guidance', () => {
    expect(cleanSolve(afterVerdict(newAttempt(), BEST).attempt)).toBe(true);
    expect(cleanSolve(afterVerdict(newAttempt(true), BEST).attempt)).toBe(false);
    expect(cleanSolve(afterVerdict(withHelp(newAttempt(), 1), BEST).attempt)).toBe(false);
    expect(cleanSolve(afterVerdict(newAttempt(), LOW).attempt)).toBe(false);
  });
});

describe('grading matrix (spec §4.4.5)', () => {
  interface Case {
    failures: number;
    help: 0 | 1 | 2;
    habit: boolean;
    low: boolean;
    guided: boolean;
  }

  /** The fixed table, first matching row. */
  const expected = (c: Case): Grade | null => {
    if (c.guided) return null;
    if (c.habit || c.failures >= 2 || c.help === 2) return 'again';
    if (c.low || c.failures === 1 || c.help === 1) return 'hard';
    return 'good';
  };

  /** Plays the case through afterVerdict with the threshold `revealAfter` gives, as the trainer does. */
  const play = (c: Case, revealAfter: RevealAfter, neverGraded: boolean): Attempt => {
    const threshold = revealThreshold(revealAfter, { neverGraded });
    let a = newAttempt(c.guided);
    if (c.help > 0) a = withHelp(a, c.help === 2 ? 2 : 1);
    for (let i = 0; i < c.failures; i++) a = afterVerdict(a, c.habit && i === 0 ? HABIT : WRONG, threshold).attempt;
    return afterVerdict(a, c.low ? LOW : BEST, threshold).attempt;
  };

  const cases: Case[] = [];
  for (const failures of [0, 1, 2, 3])
    for (const help of [0, 1, 2] as const)
      for (const habit of [false, true])
        for (const low of [false, true])
          for (const guided of [false, true]) if (!habit || failures > 0) cases.push({ failures, help, habit, low, guided });

  it('covers every combination', () => {
    expect(cases).toHaveLength(4 * 3 * 2 * 2 * 2 - 3 * 2 * 2);
  });

  for (const c of cases) {
    const name = `failures ${c.failures}, help ${c.help}${c.habit ? ', habit' : ''}${c.low ? ', playable' : ''}${c.guided ? ', guided' : ''} → ${expected(c) ?? 'not graded'}`;
    it(name, () => {
      const grades = new Set<Grade | null>();
      for (const revealAfter of REVEAL_AFTER_OPTIONS)
        for (const neverGraded of [true, false]) {
          const grade = gradeAttempt(play(c, revealAfter, neverGraded));
          expect(grade, `revealAfter ${String(revealAfter)}`).toBe(expected(c));
          grades.add(grade);
        }
      expect(grades.size).toBe(1);
    });
  }

  it('the automatic reveal changes what is shown, never the grade', () => {
    const c: Case = { failures: 1, help: 0, habit: false, low: false, guided: false };
    expect(play(c, 1, true).autoShown).toBe(true);
    expect(play(c, 2, true).autoShown).toBe(false);
    expect(gradeAttempt(play(c, 1, true))).toBe(gradeAttempt(play(c, 2, true)));
  });

  it('a clean answer is easy after a good or easy review with an interval of 3 days or more', () => {
    const clean = afterVerdict(newAttempt(), BEST).attempt;
    expect(gradeAttempt(clean, review({ lastGrade: 'good', interval: 4 }))).toBe('easy');
    expect(gradeAttempt(clean, review({ lastGrade: 'easy', interval: 3 }))).toBe('easy');
    expect(gradeAttempt(clean, review({ lastGrade: 'good', interval: 2 }))).toBe('good');
    expect(gradeAttempt(clean, review({ lastGrade: 'hard', interval: 9 }))).toBe('good');
    expect(gradeAttempt(clean)).toBe('good');
    // Help or a failure never becomes easy.
    expect(gradeAttempt(afterVerdict(withHelp(newAttempt(), 1), BEST).attempt, review({ lastGrade: 'good', interval: 9 }))).toBe('hard');
  });
});

describe('tallyOf', () => {
  it('Missed after any failure, Shown after help or guidance, else Recalled', () => {
    expect(tallyOf(afterVerdict(newAttempt(), BEST).attempt)).toBe('recalled');
    expect(tallyOf(afterVerdict(newAttempt(), LOW).attempt)).toBe('recalled');
    expect(tallyOf(afterVerdict(newAttempt(true), BEST).attempt)).toBe('shown');
    expect(tallyOf(afterVerdict(withHelp(newAttempt(), 1), BEST).attempt)).toBe('shown');
    expect(tallyOf({ ...newAttempt(), autoShown: true, last: 'correct', tries: 1 })).toBe('shown');
    expect(tallyOf(afterVerdict(newAttempt(true), WRONG).attempt)).toBe('missed');
    expect(tallyOf(afterVerdict(withHelp(newAttempt(), 2), HABIT).attempt)).toBe('missed');
  });
});

describe('schedule and timing copy', () => {
  it('untilText rounds to minutes, hours or days', () => {
    expect(untilText(NOW + 10 * MINUTE, NOW)).toBe('in 10 minutes');
    expect(untilText(NOW + 20_000, NOW)).toBe('in 1 minute');
    expect(untilText(NOW + 4 * 60 * MINUTE, NOW)).toBe('in 4 hours');
    expect(untilText(NOW + 24 * 60 * MINUTE, NOW)).toBe('in 1 day');
    expect(untilText(NOW + 3 * 24 * 60 * MINUTE + 5 * MINUTE, NOW)).toBe('in 3 days');
  });
  it('scheduleText for every outcome', () => {
    expect(scheduleText({ kind: 'graded', grade: 'good', due: NOW + 3 * 24 * 60 * MINUTE }, NOW)).toBe('Next review in 3 days.');
    expect(scheduleText({ kind: 'graded', grade: 'again', due: NOW + 10 * MINUTE }, NOW)).toBe('You’ll see this again in 10 minutes.');
    expect(scheduleText({ kind: 'first-look' }, NOW)).toBe('');
    expect(scheduleText({ kind: 'retry-unscored' }, NOW)).toBe('Not scored.');
    expect(scheduleText({ kind: 'retry-failed' }, NOW)).toBe('You’ll see this again in 10 minutes.');
    expect(scheduleText({ kind: 'unscored' }, NOW)).toBe('Not scored.');
  });
  it('nextDueText for the completion rows', () => {
    expect(nextDueText({ kind: 'graded', grade: 'good', due: NOW + 24 * 60 * MINUTE }, NOW)).toBe('in 1 day');
    expect(nextDueText({ kind: 'retry-failed' }, NOW)).toBe('in 10 minutes');
    expect(nextDueText({ kind: 'first-look' }, NOW)).toBe('not scored');
  });
  it('advanceDelay: a chosen delay wins; Automatic waits 800 ms after Recalled, 1350 ms otherwise', () => {
    expect(advanceDelay(0, 'recalled')).toBe(800);
    expect(advanceDelay(0, 'shown')).toBe(1350);
    expect(advanceDelay(0, 'missed')).toBe(1350);
    expect(advanceDelay(2000, 'recalled')).toBe(2000);
  });
});

describe('sessions', () => {
  it('grades new and due cards, not early practice', () => {
    expect(isGraded({ mistake: mistake(), isNew: true }, NOW)).toBe(true);
    expect(isGraded({ mistake: mistake(), review: review({ due: NOW - 1 }), isNew: false }, NOW)).toBe(true);
    expect(isGraded({ mistake: mistake(), review: review({ due: NOW + 1000 }), isNew: false }, NOW)).toBe(false);
  });
  it('practices the soonest-due cards first, then unseen ones in list order', () => {
    const a = mistake({ id: 'a' });
    const b = mistake({ id: 'b' });
    const c = mistake({ id: 'c' });
    const reviews = new Map([
      ['b', review({ mistakeId: 'b', due: NOW + 5000 })],
      ['c', review({ mistakeId: 'c', due: NOW + 1000 })],
    ]);
    const cards = practiceCards([a, b, c], reviews, 10);
    expect(cards.map(x => [x.mistake.id, x.isNew])).toEqual([
      ['c', false],
      ['b', false],
      ['a', true],
    ]);
    expect(practiceCards([a, b, c], reviews, 1)).toHaveLength(1);
  });
});
