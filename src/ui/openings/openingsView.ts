// Openings page helpers (pure): the line in the URL and the line kept for ›, the side shown, the line
// to each of your openings, the results after each move, row copy, which families show, and the
// mistakes that sit on a row.
import { Chess } from 'chessops/chess';
import { normalizeUci, parseStandardUci, playUci, posFromFen, posKey, START_FEN } from '../../core/chess';
import type { OpeningBook } from '../../core/openings';
import type { Color, Mistake, StoredGame } from '../../core/types';
import { colorName, formatPercent, plural } from '../components/format';
import { lastMoveLabel, openingFamily } from '../components/leakView';

/** Longest line the URL may carry (stored games hold 40 plies). */
const MAX_PLIES = 60;

export interface ExplorerLine {
  /** The legal prefix of the requested moves, in standard UCI. */
  path: string[];
  /** FEN of every position from the start: fens[i] is after i moves (length path.length + 1). */
  fens: string[];
  /** Position key of each of those positions. */
  keys: string[];
}

/** `?moves=e2e4,c7c5` → ['e2e4', 'c7c5'] (no checks yet; see explorerLine). */
export function parseMoves(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, MAX_PLIES);
}

/** Plays the moves from the start and keeps them up to the first illegal one. */
export function explorerLine(moves: readonly string[]): ExplorerLine {
  const fens = [START_FEN];
  const path: string[] = [];
  for (const raw of moves) {
    const fen = fens[fens.length - 1]!;
    const uci = normalizeUci(fen, raw);
    const next = uci ? playUci(fen, uci) : undefined;
    if (!uci || !next) break;
    path.push(uci);
    fens.push(next);
  }
  const keys = fens.map(f => {
    const pos = posFromFen(f);
    return pos ? posKey(pos) : f;
  });
  return { path, fens, keys };
}

/** `?moves=` for a line ('' for the start). */
export const movesParam = (path: readonly string[]): string => path.join(',');

/**
 * The line shown under the board: the one walked so far while `path` is a step back along it (so ›
 * goes forward along it again), else `path` itself.
 */
export function keepLine(line: readonly string[], path: readonly string[]): readonly string[] {
  return path.length <= line.length && path.every((m, i) => line[i] === m) ? line : path;
}

/** The move › plays from `path`: the next one of the kept line, else the most played one (`top`). */
export function nextStep(line: readonly string[], path: readonly string[], top: string | undefined): string | undefined {
  return line.length > path.length ? line[path.length] : top;
}

/** The colour with more of your games (White on a tie). */
export function defaultSide(games: readonly Pick<StoredGame, 'color'>[]): Color {
  let black = 0;
  for (const g of games) if (g.color === 'black') black++;
  return black > games.length - black ? 'black' : 'white';
}

/** `?side=` when valid, else the colour with more games. */
export function sideOf(raw: string | undefined, games: readonly Pick<StoredGame, 'color'>[]): Color {
  return raw === 'white' || raw === 'black' ? raw : defaultSide(games);
}

/**
 * The line to each opening in your games as `side`: for every family ("Sicilian Defense") and every
 * named position ("Sicilian Defense: Najdorf Variation") reached within the first `plies` plies, the
 * moves most of those games played to reach it first (ties: the shorter line, then the first seen).
 */
export function openingLines(
  games: readonly Pick<StoredGame, 'color' | 'moves'>[],
  side: Color,
  book: Pick<OpeningBook, 'lookup'>,
  plies: number,
): Map<string, string[]> {
  const tally = new Map<string, Map<string, { n: number; plies: number }>>();
  // The name at each line, shared by the games that pass through it (a book lookup costs a posKey).
  const named = new Map<string, string | null>();
  for (const g of games) {
    if (g.color !== side || !g.moves) continue;
    const ucis = g.moves.split(' ');
    const pos = Chess.default();
    const reached = new Set<string>();
    let line = '';
    for (let i = 0; i < Math.min(plies, ucis.length); i++) {
      const uci = ucis[i]!;
      const move = parseStandardUci(pos, uci);
      if (!move) break;
      pos.play(move);
      line = i === 0 ? uci : `${line} ${uci}`;
      let name = named.get(line);
      if (name === undefined) named.set(line, (name = book.lookup(posKey(pos))?.name ?? null));
      if (!name) continue;
      for (const n of [openingFamily(name), name]) {
        if (reached.has(n)) continue;
        reached.add(n);
        let lines = tally.get(n);
        if (!lines) tally.set(n, (lines = new Map()));
        const t = lines.get(line);
        if (t) t.n++;
        else lines.set(line, { n: 1, plies: i + 1 });
      }
    }
  }
  const out = new Map<string, string[]>();
  for (const [name, lines] of tally) {
    let best: { line: string; n: number; plies: number } | null = null;
    for (const [line, t] of lines) {
      if (!best || t.n > best.n || (t.n === best.n && t.plies < best.plies)) best = { line, ...t };
    }
    if (best) out.set(name, best.line.split(' '));
  }
  return out;
}

/** Games with a known result, by who won. */
export interface Results {
  white: number;
  draws: number;
  black: number;
}

/** The results of your games as `side` after `path`, by the move played next (games matched by their moves, as movesAfter). */
export function resultsAfter(games: readonly Pick<StoredGame, 'color' | 'moves' | 'outcome'>[], side: Color, path: readonly string[]): Map<string, Results> {
  const prefix = path.length > 0 ? `${path.join(' ')} ` : '';
  const out = new Map<string, Results>();
  for (const g of games) {
    if (g.color !== side || g.outcome === 'unknown') continue;
    if (prefix && !g.moves.startsWith(prefix)) continue;
    const end = g.moves.indexOf(' ', prefix.length);
    const uci = end === -1 ? g.moves.slice(prefix.length) : g.moves.slice(prefix.length, end);
    if (!uci) continue;
    let r = out.get(uci);
    if (!r) out.set(uci, (r = { white: 0, draws: 0, black: 0 }));
    if (g.outcome === 'draw') r.draws++;
    else if ((g.outcome === 'win') === (side === 'white')) r.white++;
    else r.black++;
  }
  return out;
}

/** The three parts of a results bar as shares of the games with a known result; null when there are none. */
export function resultShares(r: Results | undefined): Results | null {
  const n = r ? r.white + r.draws + r.black : 0;
  return r && n > 0 ? { white: r.white / n, draws: r.draws / n, black: r.black / n } : null;
}

/** "White wins 45%, draws 10%, Black wins 45%": the bar for screen readers. */
export const resultsLabel = (s: Results): string =>
  `White wins ${formatPercent(s.white)}, draws ${formatPercent(s.draws)}, Black wins ${formatPercent(s.black)}`;

/** "62%", or "<1%" for a share that would round to nothing. */
export function shareText(games: number, total: number): string {
  const fraction = games / Math.max(1, total);
  return fraction > 0 && fraction < 0.005 ? '<1%' : formatPercent(fraction);
}

/** "B90 · 212 games" under the opening's name (no code when the position has none). */
export const positionLine = (eco: string | undefined, games: number): string => [eco, plural(games, 'game')].filter(Boolean).join(' · ');

/** "Position after 2…c5. White to move." for the board's accessible name. */
export function boardLabel(path: readonly string[], fen: string): string {
  const turn: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const after = path.length > 0 ? `Position after ${lastMoveLabel(path) ?? 'the last move'}` : 'Starting position';
  return `${after}. ${colorName(turn)} to move.`;
}

/** What screen readers hear after a step: "Sicilian Defense. Position after 1…c5. White to move. 50 games, you score 57%." */
export function stepAnnouncement(name: string | undefined, path: readonly string[], fen: string, games: number, score: number | null): string {
  const numbers = score === null ? plural(games, 'game') : `${plural(games, 'game')}, you score ${formatPercent(score)}`;
  return `${name ? `${name}. ` : ''}${boardLabel(path, fen)} ${numbers}.`;
}

/** Families always listed, variations always listed under the board's family, and the games a row needs to be listed beyond those. */
export const MIN_SHOWN = 8;
export const MIN_VARIATIONS = 3;
export const TAIL_GAMES = 3;

/** The rows that wait behind "Show N more": after the first `first` (most played first), those with fewer than TAIL_GAMES games. */
export function foldedRows<R extends { games: number }>(rows: readonly R[], first = MIN_SHOWN): R[] {
  return rows.filter((r, i) => i >= first && r.games < TAIL_GAMES);
}

/**
 * Your listed mistakes as `color`, by `${posKey}|${move}`: active, not dormant (the latest analysis no
 * longer finds it) and not snoozed, as in the Mistakes list.
 */
export function mistakesByMove(ms: readonly Mistake[], color: Color, now: number): Map<string, Mistake> {
  const out = new Map<string, Mistake>();
  for (const m of ms) {
    if (m.status !== 'active' || m.dormant || m.color !== color) continue;
    if (m.snoozedUntil !== undefined && m.snoozedUntil > now) continue;
    out.set(`${m.posKey}|${m.move}`, m);
  }
  return out;
}

/** "Sicilian Defense: Najdorf Variation" under "Sicilian Defense" → "Najdorf Variation". */
export function variationName(family: string, name: string): string {
  return name.startsWith(family) ? name.slice(family.length).replace(/^[:,\s]+/, '') || name : name;
}
