// What the workspace board shows for a mistake, from your side or a scouted player's (spec §4.5.2, §4.7):
// the position you're asked about, the path to it, the lines the cursor can step into, the arrows drawn
// at the position, the moves a Learn move is judged against and the board's name.
import type { Color, Mistake } from '../../core/types';
import { arrowFromUci, type BoardArrow } from '../components/Board';
import { ALT_LINE_PREFIX, leakBoardLabel, scoutBoardLabel } from '../components/leakView';
import type { Cursor, LineSource } from '../components/LineView';
import { alsoFine } from './mistakesView';

export type Subject = 'self' | 'scout';

export interface BoardModel {
  /** Changes with the mistake: resets the line cursor (useLineCursor's contentKey). */
  key: string;
  subject: Subject;
  /** The position the player is asked about. */
  rootFen: string;
  /** Moves from the start to rootFen. */
  path: readonly string[];
  /** Lines from rootFen: 'best', 'played' (self) and one `alt:<uci>` per other acceptable move. */
  lines: Readonly<Record<string, LineSource>>;
  /** The side the board is shown from (before Flip): yours. */
  orientation: Color;
  /** Drawn at rootFen only. */
  arrows: readonly BoardArrow[];
  /** What a Learn move is judged against; null when the board can't be played (no punishment yet). */
  learn: Pick<Mistake, 'move' | 'bestMove' | 'acceptable'> | null;
  label(cursor: Cursor): string;
}

export const opposite = (c: Color): Color => (c === 'white' ? 'black' : 'white');

/** A stored line that starts with `first`, or just that move. */
const lineFrom = (first: string, line: readonly string[]): readonly string[] => (line[0] === first ? line : [first]);

const altLines = (fen: string, moves: readonly string[]): Record<string, LineSource> =>
  Object.fromEntries(moves.map(u => [`${ALT_LINE_PREFIX}${u}`, { startFen: fen, ucis: [u] }]));

const arrows = (...list: (BoardArrow | undefined)[]): BoardArrow[] => list.filter((a): a is BoardArrow => a !== undefined);

/** Your mistake: the position before your habit, your move (blue dashed) and the better move (green). */
export function selfBoard(m: Mistake): BoardModel {
  return {
    key: m.id,
    subject: 'self',
    rootFen: m.fen,
    path: m.path,
    lines: {
      best: { startFen: m.fen, ucis: lineFrom(m.bestMove, m.bestLine) },
      played: { startFen: m.fen, ucis: lineFrom(m.move, m.playedLine) },
      ...altLines(m.fen, alsoFine(m)),
    },
    orientation: m.color,
    arrows: arrows(arrowFromUci(m.move, 'habit'), arrowFromUci(m.bestMove, 'best')),
    learn: { move: m.move, bestMove: m.bestMove, acceptable: m.acceptable },
    label: cursor => leakBoardLabel(m, cursor),
  };
}

/**
 * A scouted player's mistake, from your side: the position after their habit with the punishment
 * (green); without a computed punishment, the position before their move with their move (amber dashed).
 */
export function scoutBoard(m: Mistake): BoardModel {
  const r = m.refutation;
  const you = opposite(m.color);
  if (!r) {
    return {
      key: m.id,
      subject: 'scout',
      rootFen: m.fen,
      path: m.path,
      lines: {},
      orientation: you,
      arrows: arrows(arrowFromUci(m.move, 'theirs')),
      learn: null,
      label: cursor => scoutBoardLabel(m, cursor),
    };
  }
  const others = [...new Set(r.acceptable)].filter(u => u !== r.bestMove);
  return {
    key: m.id,
    subject: 'scout',
    rootFen: r.fen,
    path: [...m.path, m.move],
    lines: { best: { startFen: r.fen, ucis: lineFrom(r.bestMove, r.bestLine) }, ...altLines(r.fen, others) },
    orientation: you,
    arrows: arrows(arrowFromUci(r.bestMove, 'best')),
    learn: { move: '', bestMove: r.bestMove, acceptable: r.acceptable },
    label: cursor => scoutBoardLabel(m, cursor),
  };
}

export const boardModelOf = (m: Mistake, subject: Subject): BoardModel => (subject === 'self' ? selfBoard(m) : scoutBoard(m));
