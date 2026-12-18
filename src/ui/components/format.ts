// Pure formatting helpers for UI copy (no DOM). Everything user-facing reads from the USER's side.
import { lineToSan, posFromFen, sanOfCached } from '../../core/chess';
import { formatScore, scoreForColor } from '../../core/winrate';
import type { Color, Platform, Score, Speed } from '../../core/types';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const ELLIPSIS = '…';

export function formatCount(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/** plural(1, 'game') → '1 game'; plural(3, 'leak') → '3 leaks'; plural(2, 'match', 'matches'). */
export function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}

/** 0.456 → '46%'. */
export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** '5 min ago', '3 days ago', 'in 2 h'; 'never' for 0/undefined. */
export function relativeTime(ms: number | undefined, now: number): string {
  if (!ms) return 'never';
  const diff = now - ms;
  const abs = Math.abs(diff);
  const ago = (s: string): string => (diff >= 0 ? `${s} ago` : `in ${s}`);
  if (abs < MINUTE) return 'just now';
  if (abs < HOUR) return ago(`${Math.floor(abs / MINUTE)} min`);
  if (abs < DAY) return ago(`${Math.floor(abs / HOUR)} h`);
  const days = Math.floor(abs / DAY);
  if (days === 1) return diff >= 0 ? 'yesterday' : 'tomorrow';
  if (days < 14) return ago(`${days} days`);
  if (days < 60) return ago(`${Math.floor(days / 7)} weeks`);
  if (days < 730) return ago(`${Math.floor(days / 30)} months`);
  return ago(`${Math.floor(days / 365)} years`);
}

/**
 * Remaining-time copy for progress, read after " · ": 'a few seconds', 'about 10 s' (5 s steps),
 * 'about 4 min', 'about 1 h 20 min'.
 */
export function formatEta(ms: number | undefined): string | undefined {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return undefined;
  if (ms < 5_000) return 'a few seconds';
  if (ms < 45_000) return `about ${Math.round(ms / 5_000) * 5} s`;
  const minutes = Math.max(1, Math.round(ms / MINUTE));
  if (minutes < 60) return `about ${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `about ${h} h` : `about ${h} h ${m} min`;
}

/** Countdown copy: '45 s', '1:05'. */
export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The move as a chess player writes it in a sentence: '6…Nxe4', '7.Qe2'. Falls back to the UCI string. */
export function moveLabel(fen: string, uci: string): string {
  // Memoised: list rows ask for the same labels on every render.
  const san = sanOfCached(fen, uci);
  if (!san) return uci;
  const parts = fen.split(' ');
  const moveNo = Number(parts[5]) || 1;
  return parts[1] === 'b' ? `${moveNo}${ELLIPSIS}${san}` : `${moveNo}.${san}`;
}

/**
 * A line shortened for one row: the first two plies, " … ", then the last `keepLast` plies, numbered like
 * moveLabel: "1.e4 c5 … 4.Nxd4 Nf6 5.Nc3 a6". Lines of at most 2 + keepLast plies are shown in full
 * ("1.e4 c5 2.Nf3"). A part that starts with Black's move gets "N…" ("5…Nc6 6.O-O"). Stops at the
 * first illegal move; '' for an empty line.
 */
export function shortLine(startFen: string, ucis: readonly string[], keepLast = 4): string {
  const sans = lineToSan(startFen, ucis);
  const parts = startFen.split(' ');
  const firstNo = Number(parts[5]) || 1;
  const blackFirst = parts[1] === 'b';
  const label = (i: number, runStart: boolean): string => {
    const ply = i + (blackFirst ? 1 : 0);
    const no = firstNo + Math.floor(ply / 2);
    const san = sans[i] ?? '';
    if (ply % 2 === 0) return `${no}.${san}`;
    return runStart ? `${no}${ELLIPSIS}${san}` : san;
  };
  const run = (from: number, to: number): string => {
    const out: string[] = [];
    for (let i = from; i < to; i++) out.push(label(i, i === from));
    return out.join(' ');
  };
  const tail = Math.max(0, Math.floor(keepLast));
  if (sans.length <= 2 + tail) return run(0, sans.length);
  return tail === 0 ? `${run(0, 2)} ${ELLIPSIS}` : `${run(0, 2)} ${ELLIPSIS} ${run(sans.length - tail, sans.length)}`;
}

/** Which side moves in `fen` ('white' for an unparsable FEN). */
export function sideToMove(fen: string): Color {
  return posFromFen(fen)?.turn ?? 'white';
}

/** Plain-language assessment of a score from the viewer's side (cp thresholds as on Lichess-style eval bars). */
export function evalWords(s: Score): string {
  if (s.mate !== undefined) {
    if (s.mate > 0) return `mate in ${s.mate}`;
    return s.mate === 0 ? 'checkmated' : `gets mated in ${-s.mate}`;
  }
  const cp = s.cp ?? 0;
  const abs = Math.abs(cp);
  if (abs <= 30) return 'about equal';
  const side = cp > 0 ? 'better' : 'worse';
  if (abs <= 80) return `slightly ${side}`;
  if (abs <= 180) return side;
  if (abs <= 400) return `clearly ${side}`;
  return cp > 0 ? 'winning' : 'losing';
}

/** Centipawns beyond this count as "≥10 pawns" (the engine scale the win-% curve is clamped to). */
const PAWN_DROP_CLAMP_CP = 1000;

/**
 * The engine's own drop between the best move and the move played, in pawns: '≈5.0 pawns', '≥10 pawns'.
 * Both are side-to-move scores of the same position, so no sign flip is needed. A mate in either score
 * (or a drop of 10 pawns or more) reads '≥10 pawns'. Unlike describeLoss (win-% converted as if the
 * position were level), this agrees with the before → after evaluation printed next to it.
 */
export function describePawnDrop(best: Score, played: Score): string {
  if (best.mate !== undefined || played.mate !== undefined) return '≥10 pawns';
  const clamp = (cp: number | undefined): number => Math.max(-PAWN_DROP_CLAMP_CP, Math.min(PAWN_DROP_CLAMP_CP, cp ?? 0));
  const pawns = Math.max(0, clamp(best.cp) - clamp(played.cp)) / 100;
  if (pawns >= PAWN_DROP_CLAMP_CP / 100) return '≥10 pawns';
  const shown = pawns.toFixed(1);
  return `≈${shown} ${shown === '1.0' ? 'pawn' : 'pawns'}`;
}

/** A side-to-move score as '+0.30' from `viewer`'s side. */
export function scoreFor(s: Score, sideToMoveColor: Color, viewer: Color): string {
  return formatScore(scoreForColor(s, sideToMoveColor, viewer));
}

const COLOR_NAMES: Readonly<Record<Color, string>> = { white: 'White', black: 'Black' };
export const colorName = (c: Color): string => COLOR_NAMES[c];

const SPEED_NAMES: Readonly<Record<Speed, string>> = {
  ultraBullet: 'UltraBullet',
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Daily',
  unknown: 'Other',
};
export const speedName = (s: Speed): string => SPEED_NAMES[s];

const PLATFORM_NAMES: Readonly<Record<Platform, string>> = { lichess: 'Lichess', chesscom: 'Chess.com', pgn: 'PGN file' };
export const platformName = (p: Platform): string => PLATFORM_NAMES[p];

export interface GameRef {
  platform: Platform;
  sourceId: string;
  url?: string;
}

/** `${profileId}|${platform}:${sourceId}` (StoredGame.key / Occurrence.g) → platform + sourceId. */
export function parseGameKey(key: string): GameRef | undefined {
  const bar = key.lastIndexOf('|');
  const rest = key.slice(bar + 1);
  const colon = rest.indexOf(':');
  if (bar < 0 || colon < 0) return undefined;
  const platform = rest.slice(0, colon);
  if (platform !== 'lichess' && platform !== 'chesscom' && platform !== 'pgn') return undefined;
  return { platform, sourceId: rest.slice(colon + 1) };
}

/**
 * Link to a game on its site. Lichess: board from `color`'s side at `ply` (plies played, so
 * Mistake.ply shows the position before the habit move and ply + 1 the position after it).
 * Chess.com: the game page. PGN imports: undefined.
 */
export function gameUrl(game: GameRef, opts: { ply?: number; color?: Color } = {}): string | undefined {
  if (game.platform === 'lichess') {
    const id = game.sourceId.slice(0, 8);
    if (!/^[A-Za-z0-9]{8}$/.test(id)) return game.url;
    const side = opts.color === 'black' ? '/black' : '';
    const anchor = opts.ply !== undefined && opts.ply > 0 ? `#${opts.ply}` : '';
    return `https://lichess.org/${id}${side}${anchor}`;
  }
  if (game.platform === 'chesscom') {
    if (game.url) return game.url;
    return /^(live|daily)\/\d+$/.test(game.sourceId) ? `https://www.chess.com/game/${game.sourceId}` : undefined;
  }
  return undefined;
}

/** 'YYYY-MM-DD' (UTC) for file names. */
export function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' of the local calendar day (the day the store counts in): dates shown on screen. */
export function localDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 'Mar 5, 2024' style date. */
export function shortDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}
