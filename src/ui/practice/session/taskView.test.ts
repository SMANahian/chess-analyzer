import { describe, expect, it } from 'vitest';
import { posFromFen, posKey } from '../../../core/chess';
import { describePawnDrop } from '../../components/format';
import { habitLabel, punishmentOf, type Punishment } from '../../components/leakView';
import { cardReducer, type CardState } from './cardMachine';
import { badgeOf, boardLabel, doneFact, habitLine, headingOf, lineOf, type TaskContext } from './taskView';
import { answer, card, fenOf, item, mistake, move, PATH, played, run, timer } from './testCards';

const CTX: TaskContext = { prep: false, scored: true, flagged: new Set() };
const heading = (s: CardState): string => headingOf(s).text;
const line = (s: CardState, ctx: TaskContext = CTX): string | undefined => lineOf(s, ctx)?.text;
const HABIT_LONG = habitLine('5…Nxd5', punishmentOf(mistake()));
const HABIT_SHORT = habitLine('5…Nxd5', punishmentOf(mistake()), true);

describe('habitLine', () => {
  const why: Punishment = { why: 'loses a piece', reply: '7.Nxe4', standing: 'you are clearly worse' };
  const standing: Punishment = { why: '', reply: '7.Nxe4', standing: 'you are clearly worse' };

  it('says what the habit loses, and after which reply', () => {
    expect(habitLine('6…Nxe4', why)).toBe('Your usual 6…Nxe4 loses a piece after 7.Nxe4.');
    expect(habitLine('6…Nxe4', why, true)).toBe('Loses a piece after 7.Nxe4.');
    expect(habitLine('6…Nxe4', { ...why, reply: undefined }, true)).toBe('Loses a piece.');
  });

  it('else where it leaves you', () => {
    expect(habitLine('6…Nxe4', standing)).toBe('After your usual 6…Nxe4 and 7.Nxe4, you are clearly worse.');
    expect(habitLine('6…Nxe4', standing, true)).toBe('After 7.Nxe4, you are clearly worse.');
    expect(habitLine('6…Nxe4', { ...standing, reply: undefined })).toBe('After your usual 6…Nxe4, you are clearly worse.');
    expect(habitLine('6…Nxe4', { ...standing, reply: undefined }, true)).toBe('You are clearly worse.');
  });

  it('never names the better move', () => {
    const instead: Punishment = { why: '', reply: '7.Nxe4', standing: 'you are slightly better', instead: { best: '6…e5', standing: 'you are winning' } };
    expect(habitLine('6…Nxe4', instead)).toBe('Your usual 6…Nxe4 gives away part of your advantage.');
    expect(habitLine('6…Nxe4', instead, true)).toBe('Gives away part of your advantage.');
  });
});

describe('the task card’s words', () => {
  it('a question is its side to move and nothing else', () => {
    const s = card();
    expect(heading(s)).toBe('Black to move');
    expect(lineOf(s, CTX)).toBeNull();
    expect(badgeOf(s, CTX)).toEqual({ tone: 'new', text: 'New' });
    expect(boardLabel(s)).toBe('Practice position. You are Black; your opponent just played 5.exd5.');
  });

  it('badges: review, retry, extra practice', () => {
    expect(badgeOf(card({ item: { card: { mistake: mistake(), isNew: false }, retry: null } }), CTX).text).toBe('Review');
    expect(badgeOf(card({ item: item({ retry: 'full' }) }), CTX)).toEqual({ tone: 'due', text: 'Retry' });
    expect(badgeOf(card(), { ...CTX, scored: false }).text).toBe('Extra practice');
  });

  it('a wrong move: Try again, and what it costs', () => {
    let s = answer(card(), 'h7h6', { kind: 'wrong', loss: 20 });
    expect(heading(s)).toBe('Try again');
    expect(lineOf(s, CTX)).toEqual({ text: '5…h6 costs 20% winning chances.', tone: 'error' });
    s = run(s, timer(s));
    expect(line(s)).toBe('5…h6 costs 20% winning chances.');
    expect(line(answer(card(), 'h7h6', { kind: 'wrong', loss: 0.4 }))).toBe('5…h6 costs <1% winning chances.');
    const score = { cp: -190 };
    const priced = answer(card(), 'h7h6', { kind: 'wrong', loss: 20, line: { move: 'h7h6', score, pv: ['h7h6'], depth: 12 } });
    expect(line(priced)).toBe(`5…h6 costs 20% winning chances (${describePawnDrop({ cp: -20 }, score)}).`);
  });

  it('the habit: named while its refutation plays, then Try again', () => {
    let s = answer(card(), 'f6d5', { kind: 'habit' });
    expect(heading(s)).toBe('That’s your usual 5…Nxd5');
    expect(lineOf(s, CTX)).toEqual({ text: HABIT_SHORT, tone: 'error' });
    s = run(s, timer(s));
    expect(heading(s)).toBe('That’s your usual 5…Nxd5');
    s = run(s, played(s));
    s = run(s, timer(s));
    expect(s.phase.k).toBe('ask');
    expect(heading(s)).toBe('Try again');
    expect(line(s)).toBe(HABIT_LONG);
    expect(HABIT_LONG).not.toContain('Na5');
  });

  it('a guided first look: Play …, and what the habit costs', () => {
    const s = card({ guided: true });
    expect(heading(s)).toBe('Play 5…Na5');
    expect(lineOf(s, CTX)).toEqual({ text: HABIT_LONG, tone: 'muted' });
    const other = cardReducer(s, move('h7h6'));
    expect(heading(other)).toBe('Play 5…Na5');
    expect(lineOf(other, CTX)).toEqual({ text: '5…h6 isn’t the move shown.', tone: 'error' });
  });

  it('hints: the piece, then the move', () => {
    const hinted = run(card(), { type: 'hint' });
    expect(heading(hinted)).toBe('Black to move');
    expect(lineOf(hinted, CTX)).toEqual({ text: 'Move the piece on c6.', tone: 'muted' });
    const shown = run(hinted, { type: 'hint' });
    expect(heading(shown)).toBe('Play 5…Na5');
    expect(lineOf(shown, CTX)).toBeNull();
  });

  it('checking says so only when slow; an engine failure says to try again', () => {
    const checking = cardReducer(card(), move('h7h6'));
    expect(lineOf(checking, CTX)).toBeNull();
    const slow = cardReducer(checking, { type: 'slow', seq: checking.seq, phaseId: checking.phaseId });
    expect(lineOf(slow, CTX)).toEqual({ text: 'Checking 5…h6…', tone: 'muted', spinner: true });
    expect(lineOf(answer(card(), 'h7h6', { kind: 'unknown' }), CTX)).toEqual({ text: 'Couldn’t check 5…h6. Try again.', tone: 'status' });
  });

  it('done: Correct · move, plain after help, Playable for a low-confidence move', () => {
    const clean = answer(card(), 'c6a5', { kind: 'correct', best: true });
    expect(headingOf(clean)).toEqual({ text: 'Correct · 5…Na5', tone: 'learned' });
    expect(lineOf(clean, CTX)).toBeNull();
    expect(doneFact(clean, CTX)).toBe('');
    const helped = answer(run(card(), { type: 'hint' }), 'c6a5', { kind: 'correct', best: true });
    expect(headingOf(helped)).toEqual({ text: '5…Na5', tone: 'learned' });
    const good = answer(card(), 'd8e7', { kind: 'correct', best: false });
    expect(heading(good)).toBe('Correct · 5…Qe7');
    expect(doneFact(good, CTX)).toBe('Top move: 5…Na5');
    const low = answer(card(), 'd8e7', { kind: 'low-confidence', loss: 6 });
    expect(headingOf(low)).toEqual({ text: 'Playable · 5…Qe7', tone: 'playable' });
    expect(doneFact(low, CTX)).toBe('Better: 5…Na5');
  });

  it('replays and replies say what the board does', () => {
    expect(heading(card({ mode: 'replay3' }))).toBe('Replay');
    expect(heading(card({ mode: 'replay1' }))).toBe('Replay');
    const warm = card({ mode: 'warmup' });
    expect(heading(warm)).toBe('White plays 1.e4');
    expect(lineOf(warm, CTX)).toBeNull();
    expect(heading(run(card(), { type: 'replay' }))).toBe('Replay');
  });
});

describe('the warm-up’s words', () => {
  const turn = (s = card({ mode: 'warmup', revealAfter: 'auto' })): CardState => run(s, played(s));

  it('a turn: the badge counts it, the heading is the side to move, no line', () => {
    const s = turn();
    expect(badgeOf(s, CTX)).toEqual({ tone: 'neutral', text: 'Warm-up', extra: 'Move 1 of 4' });
    expect(heading(s)).toBe('Black to move');
    expect(lineOf(s, CTX)).toBeNull();
  });

  it('a miss: Try again and the move that isn’t in the line; one of your mistakes says so', () => {
    let s = cardReducer(turn(), move('a7a6'));
    expect(heading(s)).toBe('Try again');
    expect(lineOf(s, CTX)).toEqual({ text: '1…a6 isn’t in this line.', tone: 'error' });
    s = run(s, timer(s));
    expect(heading(s)).toBe('Try again');
    const flagged = new Set([`${posKey(posFromFen(fenOf(PATH.slice(0, 1)))!)}|a7a6`]);
    expect(line(s, { ...CTX, flagged })).toBe('1…a6 is one of your mistakes.');
  });

  it('a hint marks the piece; the reveal says which move to play', () => {
    const hinted = run(turn(), { type: 'hint' });
    expect(heading(hinted)).toBe('Black to move');
    expect(line(hinted)).toBe('Move the piece on e7.');
    const shown = run(hinted, { type: 'hint' });
    expect(heading(shown)).toBe('Play 1…e5');
    expect(lineOf(shown, CTX)).toBeNull();
  });
});

describe('prep drills', () => {
  // The scouted player (Black) plays 5…Nxd5; you are White and punish it with 6.Nxf7.
  const fen = fenOf([...PATH, 'f6d5']);
  const prep = mistake({
    refutation: { fen, posKey: 'r', bestMove: 'g5f7', bestLine: ['g5f7', 'e8f7'], score: { cp: 150 }, acceptable: ['g5f7', 'd1f3'], depth: 14 },
  });
  const ctx: TaskContext = { prep: true, scored: true, scoutName: 'Rival', flagged: new Set() };
  const s = card({ item: item({}, prep.refutation ? { refutation: prep.refutation } : {}) });

  it('the question says how often they play it', () => {
    expect(heading(s)).toBe('White to move');
    expect(line(s, ctx)).toBe(`They play ${habitLabel(prep)} in 3 of 4 games.`);
    expect(badgeOf(s, ctx)).toEqual({ tone: 'neutral', text: 'Prep drill', extra: 'vs Rival' });
  });

  it('done lists the other good moves', () => {
    const done = answer(s, 'g5f7', { kind: 'correct', best: true });
    expect(heading(done)).toBe('Correct · 6.Nxf7');
    expect(doneFact(done, ctx)).toBe('Also good: 6.Qf3');
  });
});
