import { describe, expect, it } from 'vitest';
import { START_FEN, playUci, posFromFen, posKey } from '../../../core/chess';
import { answerShown, boardReplay, boardView, cardReducer, doneLine, inWarmup, movesOnBoard, warmupTurnNumber } from './cardMachine';
import { answer, card, FEN, fenOf, move, PATH, played, run, timer } from './testCards';

describe('cardMachine: reaching the position', () => {
  it('direct starts at the question', () => {
    const s = card();
    expect(s.phase).toEqual({ k: 'ask' });
    expect(s.step).toBe(0);
    expect(boardView(s)).toMatchObject({ fen: FEN, lastMove: 'e4d5', interactive: true, arrows: [] });
  });

  it('a replay plays, then asks; a skipped one asks at once', () => {
    const s = card({ mode: 'replay3' });
    expect(s.phase).toEqual({ k: 'auto' });
    expect(boardReplay(s)).toEqual({ fromFen: fenOf(PATH.slice(0, 3)), ucis: PATH.slice(3), kind: 'auto' });
    expect(run(s, played(s)).phase).toEqual({ k: 'ask' });
    expect(run(s, played(s, true)).phase).toEqual({ k: 'ask' });
  });

  it('ignores results for an earlier phase or card', () => {
    const s = card({ mode: 'replay1' });
    expect(cardReducer(s, { type: 'played', seq: s.seq, phaseId: s.phaseId - 1, skipped: false })).toBe(s);
    expect(cardReducer(s, { type: 'played', seq: s.seq + 1, phaseId: s.phaseId, skipped: false })).toBe(s);
  });

  it('warm-up: the opponent’s moves play, yours are asked; a miss flashes and counts', () => {
    let s = card({ mode: 'warmup', revealAfter: 'auto' });
    expect(s.plan.turns).toBe(4);
    expect(s.phase).toEqual({ k: 'auto' });
    expect(inWarmup(s)).toBe(false);
    s = run(s, played(s));
    expect(s.phase).toEqual({ k: 'turn' });
    expect(inWarmup(s)).toBe(true);
    expect(warmupTurnNumber(s)).toBe(1);
    expect(movesOnBoard(s)).toEqual(['e2e4']);

    s = cardReducer(s, move('a7a6'));
    expect(s.phase).toEqual({ k: 'flash', uci: 'a7a6', then: 'turn' });
    expect(s.feedback).toEqual({ k: 'warm-miss', uci: 'a7a6' });
    expect(s.turn).toEqual({ misses: 1, help: 0, shown: false });
    expect(boardView(s).mark).toEqual({ square: 'a6', tone: 'wrong' });
    s = run(s, timer(s));
    expect(s.phase).toEqual({ k: 'turn' });

    // The second miss shows the game's move (revealAfter auto: 2 for a warm-up turn).
    s = run(s, move('h7h6'));
    s = run(s, timer(s));
    expect(s.turn.shown).toBe(true);
    expect(s.warmMisses).toBe(2);
    expect(boardView(s).arrows).toEqual([{ from: 'e7', to: 'e5', color: 'best' }]);

    s = cardReducer(s, move('e7e5'));
    expect(s.phase).toEqual({ k: 'auto' });
    expect(s.turn).toEqual({ misses: 0, help: 0, shown: false });
    expect(s.feedback).toBeNull();
    expect(warmupTurnNumber(s)).toBe(2);
  });

  it('warm-up: skipping a reply goes to your next turn; Skip warm-up goes to the question', () => {
    let s = card({ mode: 'warmup' });
    s = run(s, played(s, true));
    expect(s.phase).toEqual({ k: 'turn' });
    expect(run(s, { type: 'skip-warmup' }).phase).toEqual({ k: 'ask' });
  });

  it('warm-up: H marks the piece, H again shows the move', () => {
    let s = card({ mode: 'warmup' });
    s = run(s, played(s), { type: 'hint' });
    expect(s.turn.help).toBe(1);
    expect(boardView(s).mark).toEqual({ square: 'e7', tone: 'hint' });
    s = run(s, { type: 'hint' });
    expect(s.turn.shown).toBe(true);
    expect(boardView(s).mark).toBeUndefined();
  });

  it('starts after your last recorded mistake on the way', () => {
    const flagged = new Set([`${fenKey(PATH.slice(0, 3))}|b8c6`]);
    const s = card({ mode: 'warmup', flaggedKeys: flagged });
    expect(s.plan.steps[0]).toMatchObject({ kind: 'auto', label: 'replay', fast: true, ucis: PATH.slice(0, 4) });
    expect(s.plan.turns).toBe(2);
  });
});

const fenKey = (ucis: readonly string[]): string => posKey(posFromFen(fenOf(ucis))!);

describe('cardMachine: the question', () => {
  it('a move is checked by the engine', () => {
    expect(cardReducer(card(), move('h7h6')).phase).toEqual({ k: 'checking', uci: 'h7h6', slow: false });
  });

  it('a wrong move flashes, then asks again', () => {
    let s = answer(card(), 'h7h6', { kind: 'wrong', loss: 20 });
    expect(s.phase).toEqual({ k: 'flash', uci: 'h7h6', then: 'ask' });
    expect(s.feedback).toEqual({ k: 'wrong', uci: 'h7h6', loss: 20, line: undefined });
    s = run(s, timer(s));
    expect(s.phase).toEqual({ k: 'ask' });
    expect(s.attempt.failures).toBe(1);
  });

  it('the habit flashes, its refutation plays and holds, then asks; it can be watched again', () => {
    let s = answer(card(), 'f6d5', { kind: 'habit' });
    expect(s.phase).toEqual({ k: 'flash', uci: 'f6d5', then: 'refute' });
    s = run(s, timer(s));
    expect(s.phase).toEqual({ k: 'refute', uci: 'f6d5', again: false });
    expect(boardReplay(s)).toEqual({ fromFen: playUci(FEN, 'f6d5'), ucis: ['g5f7', 'e8f7', 'd1f3'], kind: 'refute' });
    s = run(s, played(s));
    expect(s.phase).toEqual({ k: 'hold', uci: 'f6d5' });
    s = run(s, timer(s));
    expect(s.phase).toEqual({ k: 'ask' });
    expect(s.feedback).toEqual({ k: 'habit', uci: 'f6d5' });

    s = run(s, { type: 'watch-refutation' });
    expect(s.phase).toEqual({ k: 'refute', uci: 'f6d5', again: true });
    expect(boardReplay(s)).toEqual({ fromFen: FEN, ucis: ['f6d5', 'g5f7', 'e8f7', 'd1f3'], kind: 'refute' });
    expect(run(s, played(s, true)).phase).toEqual({ k: 'ask' });
  });

  it('reveals the answer at the threshold', () => {
    const s = answer(card({ revealAfter: 1 }), 'h7h6', { kind: 'wrong', loss: 20 });
    expect(answerShown(s)).toBe(true);
    expect(boardView(run(s, timer(s))).arrows).toEqual([{ from: 'c6', to: 'a5', color: 'best' }]);
  });

  it('an engine failure asks again without counting', () => {
    const s = answer(card(), 'h7h6', { kind: 'unknown' });
    expect(s.phase).toEqual({ k: 'ask' });
    expect(s.feedback).toEqual({ k: 'unknown', uci: 'h7h6' });
    expect(s.attempt.failures).toBe(0);
  });

  it('a slow check says so; a late slow notice is ignored', () => {
    const checking = cardReducer(card(), move('h7h6'));
    expect(cardReducer(checking, { type: 'slow', seq: 1, phaseId: checking.phaseId }).phase).toEqual({ k: 'checking', uci: 'h7h6', slow: true });
    expect(cardReducer(checking, { type: 'slow', seq: 1, phaseId: checking.phaseId - 1 })).toBe(checking);
  });

  it('H marks the piece, then shows the move', () => {
    let s = run(card(), { type: 'hint' });
    expect(s.attempt.help).toBe(1);
    expect(boardView(s).mark).toEqual({ square: 'c6', tone: 'hint' });
    s = run(s, { type: 'hint' });
    expect(answerShown(s)).toBe(true);
    expect(run(card(), { type: 'show' }).attempt.help).toBe(2);
  });

  it('with the answer shown only that move counts; it finishes without the engine', () => {
    const s = card({ guided: true });
    expect(answerShown(s)).toBe(true);
    const other = run(s, move('h7h6'));
    expect(other.phase).toEqual({ k: 'flash', uci: 'h7h6', then: 'ask' });
    expect(other.feedback).toEqual({ k: 'not-shown', uci: 'h7h6' });
    const done = run(s, move('c6a5'));
    expect(done.phase).toEqual({ k: 'done' });
    expect(done.played).toBe('c6a5');
    expect(done.verdict).toEqual({ kind: 'correct', best: true });
  });

  it('done shows the continuation, stepped with the line', () => {
    let s = answer(card(), 'c6a5', { kind: 'correct', best: true });
    expect(s.phase).toEqual({ k: 'done' });
    expect(doneLine(s)).toEqual(['c6a5', 'c4b5', 'c7c6']);
    expect(boardView(s).mark).toEqual({ square: 'a5', tone: 'right' });
    s = run(s, { type: 'line', index: 2 });
    expect(boardView(s)).toMatchObject({ fen: fenOf([...PATH, 'c6a5', 'c4b5', 'c7c6']), lastMove: 'c7c6', mark: undefined });
  });

  it('a good move that isn’t the top one continues with its own line', () => {
    const pv = ['d8e7', 'd1e2'];
    const s = answer(card(), 'd8e7', { kind: 'correct', best: false, line: { move: 'd8e7', score: { cp: -40 }, pv, depth: 12 } });
    expect(doneLine(s)).toEqual(pv);
  });

  it('R replays the moves so far, then comes back', () => {
    let s = run(card(), { type: 'replay' });
    expect(s.phase).toEqual({ k: 'replay', back: { k: 'ask' } });
    expect(boardReplay(s)).toEqual({ fromFen: START_FEN, ucis: PATH, kind: 'replay' });
    s = run(s, played(s));
    expect(s.phase).toEqual({ k: 'ask' });
  });
});
