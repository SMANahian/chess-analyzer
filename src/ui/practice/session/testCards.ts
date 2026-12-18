// Test helpers for the card loop: one position (Black to move after 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d5
// 5.exd5; the habit 5…Nxd5, the best move 5…Na5), its queue item and card state, and action builders.
// Imported by tests only.
import { START_FEN, playUci } from '../../../core/chess';
import type { Mistake, MoveVerdict, RevealAfter, StartMode } from '../../../core/types';
import type { QueueItem } from '../sessionQueue';
import { cardReducer, initCard, type CardAction, type CardState } from './cardMachine';

export const NOW = 1_800_000_000_000;
export const PATH = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5'];
export const fenOf = (ucis: readonly string[]): string => ucis.reduce((fen, uci) => playUci(fen, uci)!, START_FEN);
export const FEN = fenOf(PATH);

export function mistake(p: Partial<Mistake> = {}): Mistake {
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
    bestLine: ['c6a5', 'c4b5', 'c7c6'],
    playedLine: ['f6d5', 'g5f7', 'e8f7', 'd1f3'],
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

export const item = (p: Partial<QueueItem> = {}, m: Partial<Mistake> = {}): QueueItem => ({ card: { mistake: mistake(m), isNew: true }, retry: null, ...p });

export function card(o: { mode?: StartMode; guided?: boolean; revealAfter?: RevealAfter; item?: QueueItem; flaggedKeys?: ReadonlySet<string> } = {}): CardState {
  return initCard({ seq: 1, item: o.item ?? item(), mode: o.mode ?? 'direct', guided: o.guided ?? false, revealAfter: o.revealAfter ?? 0, flaggedKeys: o.flaggedKeys });
}

export const run = (s: CardState, ...actions: CardAction[]): CardState => actions.reduce(cardReducer, s);
export const played = (s: CardState, skipped = false): CardAction => ({ type: 'played', seq: s.seq, phaseId: s.phaseId, skipped });
export const timer = (s: CardState): CardAction => ({ type: 'timer', seq: s.seq, phaseId: s.phaseId });
export const verdict = (s: CardState, v: MoveVerdict): CardAction => ({ type: 'verdict', seq: s.seq, phaseId: s.phaseId, verdict: v });
export const move = (uci: string): CardAction => ({ type: 'move', uci });

/** Plays `uci` at the question and feeds back the engine's verdict `v`. */
export function answer(s: CardState, uci: string, v: MoveVerdict): CardState {
  const checking = cardReducer(s, move(uci));
  return cardReducer(checking, verdict(checking, v));
}
