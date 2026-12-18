// Openings page helpers (pure): the line in the URL, the side shown, row copy, which families show,
// and the mistakes that sit on an explorer row.
import { normalizeUci, playUci, posFromFen, posKey, START_FEN } from '../../core/chess';
import type { Color, Mistake, StoredGame } from '../../core/types';
import { colorName, formatPercent, plural } from '../components/format';
import { lastMoveLabel } from '../components/leakView';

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

/** "212 games · you score 54%" (the score left out when no result is known). */
export function statsText(games: number, score: number | null): string {
  return score === null ? plural(games, 'game') : `${plural(games, 'game')} · you score ${formatPercent(score)}`;
}

/** "62%", or "<1%" for a share that would round to nothing. */
function shareText(games: number, total: number): string {
  const fraction = games / Math.max(1, total);
  return fraction > 0 && fraction < 0.005 ? '<1%' : formatPercent(fraction);
}

/** A moves-list row's numbers in two parts, so a narrow row wraps between them, not inside one. */
export function rowParts(games: number, total: number, score: number | null): { share: string; score: string | null } {
  return {
    share: `${plural(games, 'game')} (${shareText(games, total)})`,
    score: score === null ? null : `you score ${formatPercent(score)}`,
  };
}

/** "41 games (62%) · you score 58%": the share of the games that continued from this position. */
export function rowText(games: number, total: number, score: number | null): string {
  const row = rowParts(games, total, score);
  return row.score === null ? row.share : `${row.share} · ${row.score}`;
}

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

/** Families always listed, and the games a family needs to be listed beyond those. */
export const MIN_SHOWN = 8;
export const TAIL_GAMES = 3;

/** The first MIN_SHOWN families and any with TAIL_GAMES or more games; the rest wait behind "Show N more". */
export function splitFamilies<F extends { games: number }>(families: readonly F[]): { main: F[]; rest: F[] } {
  const main: F[] = [];
  const rest: F[] = [];
  families.forEach((f, i) => (i < MIN_SHOWN || f.games >= TAIL_GAMES ? main : rest).push(f));
  return { main, rest };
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
