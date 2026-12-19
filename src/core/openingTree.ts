// The opening explorer's numbers: which moves followed a line in your games, how often, and how you
// scored. Games are matched by their move string (standard UCI from the start), so a position reached
// by another move order is a different line (no transposition merge).
import type { Color, Outcome, StoredGame } from './types';

export interface NextMove {
  /** Standard UCI of the move played next. */
  uci: string;
  /** Games that continued with it. */
  games: number;
  /** Your mean score over those games (win 1, draw ½, loss 0, unknown results left out); null when none is known. */
  score: number | null;
}

export interface LineStats {
  /** Games of that colour whose moves start with the line. */
  games: number;
  score: number | null;
}

const POINTS: Readonly<Record<Outcome, number | null>> = { win: 1, draw: 0.5, loss: 0, unknown: null };

interface ColorGames {
  moves: string[];
  points: (number | null)[];
}

// One pass per games array and colour; the store replaces the array whenever games change.
const memo = new WeakMap<readonly StoredGame[], Partial<Record<Color, ColorGames>>>();

function gamesOf(games: readonly StoredGame[], color: Color): ColorGames {
  let byColor = memo.get(games);
  if (!byColor) memo.set(games, (byColor = {}));
  let found = byColor[color];
  if (!found) {
    found = { moves: [], points: [] };
    for (const g of games) {
      if (g.color !== color) continue;
      found.moves.push(g.moves);
      found.points.push(POINTS[g.outcome]);
    }
    byColor[color] = found;
  }
  return found;
}

const joined = (path: readonly string[]): string => path.join(' ');

/** The moves played after `path` in your games as `color`, most played first. */
export function movesAfter(games: readonly StoredGame[], color: Color, path: readonly string[]): NextMove[] {
  const { moves, points } = gamesOf(games, color);
  const prefix = path.length > 0 ? `${joined(path)} ` : '';
  const start = prefix.length;
  const tally = new Map<string, { games: number; sum: number; known: number }>();
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]!;
    if (start > 0 && !m.startsWith(prefix)) continue;
    const end = m.indexOf(' ', start);
    const uci = end === -1 ? m.slice(start) : m.slice(start, end);
    if (!uci) continue;
    let t = tally.get(uci);
    if (!t) tally.set(uci, (t = { games: 0, sum: 0, known: 0 }));
    t.games++;
    const p = points[i];
    if (p !== null && p !== undefined) {
      t.sum += p;
      t.known++;
    }
  }
  const rows: NextMove[] = [];
  for (const [uci, t] of tally) rows.push({ uci, games: t.games, score: t.known > 0 ? t.sum / t.known : null });
  return rows.sort((a, b) => b.games - a.games || (b.score ?? -1) - (a.score ?? -1) || (a.uci < b.uci ? -1 : a.uci > b.uci ? 1 : 0));
}

/** How many of your games as `color` followed `path` (including games whose stored moves end there), and your score. */
export function lineStats(games: readonly StoredGame[], color: Color, path: readonly string[]): LineStats {
  const { moves, points } = gamesOf(games, color);
  const line = joined(path);
  const prefix = path.length > 0 ? `${line} ` : '';
  let n = 0;
  let sum = 0;
  let known = 0;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]!;
    if (prefix && m !== line && !m.startsWith(prefix)) continue;
    n++;
    const p = points[i];
    if (p !== null && p !== undefined) {
      sum += p;
      known++;
    }
  }
  return { games: n, score: known > 0 ? sum / known : null };
}

/** The most played continuation from `path`, following the top move at each step (at most `max` plies). */
export function mainLine(games: readonly StoredGame[], color: Color, path: readonly string[], max = 40): string[] {
  const line: string[] = [];
  let at = [...path];
  while (line.length < max) {
    const next = movesAfter(games, color, at)[0];
    if (!next) break;
    line.push(next.uci);
    at = [...at, next.uci];
  }
  return line;
}
