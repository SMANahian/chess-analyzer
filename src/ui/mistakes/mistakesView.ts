// Pure view helpers for the Mistakes workspace and the Scout report: row paging, the
// workspace keys, ranking rows and their text, the neighbour after a status change, and the Learn
// board's move classes. No DOM and no clock: callers pass `now`.
import { START_FEN } from '../../core/chess';
import {
  DEFAULT_FILTERS,
  type AnalysisProgress,
  type Mistake,
  type Speed,
  type StoredGame,
  type SyncProgress,
  type ViewFilters,
  type ViewMistake,
} from '../../core/types';
import { colorName, formatCount, formatPercent, localDate, moveLabel, plural, relativeTime, shortLine } from '../components/format';
import { groupByParent, habitLabel, lineText, punishmentOf, statusBadge, tabList, viewOfMistake, type LeakTab } from '../components/leakView';
import type { NextTargetKind } from '../components/NextButton';
import { SEVERITY_WORD } from '../components/SeverityPill';

// ── Paging ──────────────────────────────────────────────────────────────

/** Rows rendered at first (and added by "Show 50 more"); the selected row is always rendered. */
export const ROW_PAGE = 50;

/** How many rows to render: a page at a time, and always far enough to include the selected row. */
export function rowsToRender(total: number, limit: number, selectedIndex: number): number {
  return Math.min(total, Math.max(limit, selectedIndex + 1));
}

// ── Keys ────────────────────────────────────────────────────────────────

export type StepAction = 'back' | 'forward' | 'start' | 'end';

/** The focused board (data-steps) steps through the line with ← → and jumps with Home End; elsewhere nothing. */
export function stepKey(key: string, onBoard: boolean): StepAction | null {
  if (!onBoard) return null;
  switch (key) {
    case 'ArrowLeft':
      return 'back';
    case 'ArrowRight':
      return 'forward';
    case 'Home':
      return 'start';
    case 'End':
      return 'end';
    default:
      return null;
  }
}

export type PageAction = 'previous' | 'next' | 'flip';

/**
 * The workspace keys besides Next's own (→ Enter, and ↓ Space inside the workspace: NextButton handles
 * those). ← goes to the previous mistake wherever → would press Next (not in a field, a widget, the
 * ranking or a stepping board). J / K / F are single-key shortcuts (`shortcuts`): next, previous, flip,
 * anywhere but a text field or an open ⋯ menu (`inMenu`: its items would then act on another mistake).
 */
export function pageKey(key: string, target: NextTargetKind, shortcuts: boolean, inMenu = false): PageAction | null {
  if (inMenu) return null;
  if (key === 'ArrowLeft') return target === 'other' || target === 'button' || target === 'self' ? 'previous' : null;
  if (!shortcuts || target === 'editable') return null;
  if (key === 'j') return 'next';
  if (key === 'k') return 'previous';
  if (key === 'f') return 'flip';
  return null;
}

// ── Ranking rows ────────────────────────────────────────────────────────

export interface RankRow {
  m: Mistake;
  /** Games with the habit move and games that reached the position (under the filters in the active bucket). */
  k: number;
  n: number;
  /** 0 for a top-level row, 1+ when listed right under the mistake it follows from. */
  depth: number;
  /** The earlier mistake this position follows from (line 2: "after 6.Bc5?!"). */
  parent?: Mistake;
}

/**
 * The ranking of a bucket: the filtered, sorted active list with each row under its parent; the other
 * buckets as tabList orders them, with their full counts.
 */
export function rankRows(tab: LeakTab, visible: readonly ViewMistake[], all: readonly Mistake[], now: number): RankRow[] {
  if (tab === 'active') {
    return groupByParent(visible, all).map(e => ({ m: e.m, k: e.m.viewCount, n: e.m.viewPositionCount, depth: e.depth, ...(e.parent ? { parent: e.parent } : {}) }));
  }
  return tabList(all, tab, now).map(m => ({ m, k: m.count, n: m.positionCount, depth: 0 }));
}

/** Rows from a plain list (a scouted player's mistakes, already filtered and sorted). */
export function plainRows(list: readonly ViewMistake[], all: readonly Mistake[]): RankRow[] {
  return groupByParent(list, all).map(e => ({ m: e.m, k: e.m.viewCount, n: e.m.viewPositionCount, depth: e.depth, ...(e.parent ? { parent: e.parent } : {}) }));
}

/**
 * "k of n games" for a mistake shown outside the ranking (another bucket, or hidden by the filters): its
 * numbers under the filters, or all of its games when the filters leave none.
 */
export function countsOf(m: Mistake, f: ViewFilters, now: number): { k: number; n: number } {
  const v = viewOfMistake(m, f, now);
  return v.viewPositionCount > 0 ? { k: v.viewCount, n: v.viewPositionCount } : { k: m.count, n: m.positionCount };
}

/** After a status change moves the row `shortId` out of the list: the next row, else the previous one, else null. */
export function neighbourAfter<T extends { m: Pick<Mistake, 'shortId'> }>(rows: readonly T[], shortId: string): T | null {
  const i = rows.findIndex(r => r.m.shortId === shortId);
  if (i < 0) return rows[0] ?? null;
  return rows[i + 1] ?? rows[i - 1] ?? null;
}

/** The row `step` places away from `shortId` (−1 previous, 1 next); null past either end or when absent. */
export function stepRow<T extends { m: Pick<Mistake, 'shortId'> }>(rows: readonly T[], shortId: string | undefined, step: 1 | -1): T | null {
  const i = shortId === undefined ? -1 : rows.findIndex(r => r.m.shortId === shortId);
  if (i < 0) return step === 1 ? rows[0] ?? null : null;
  return rows[i + step] ?? null;
}

/** "blunder", "book choice", "inaccuracy (borderline)": the severity in words, for row names. */
export function severityWords(m: Pick<Mistake, 'severity' | 'kind' | 'confidence'>): string {
  const word = m.kind === 'book' ? 'book choice' : SEVERITY_WORD[m.severity].toLowerCase();
  return m.confidence === 'low' ? `${word} (borderline)` : word;
}

export interface Line2Part {
  text: string;
  tone?: 'good' | 'warn' | 'neutral';
}

/**
 * Line 2 of a ranking row: "after 2…d5? · Last played 2026-09-30", plus "Fixed ✓" once you stopped
 * playing it (most rows are still played: saying so on each would be noise; the row's name says it).
 * The color is in the notation ("2…c4" is Black's move). The other buckets end with their status
 * ("Mastered 2026-12-03", "My repertoire", "Until 2027-01-16").
 */
export function rowLine2(row: RankRow, tab: LeakTab): Line2Part[] {
  const { m, parent } = row;
  const parts: Line2Part[] = [];
  if (parent) parts.push({ text: `after ${habitLabel(parent)}` });
  parts.push({ text: `Last played ${localDate(m.lastPlayedAt)}` });
  if (tab !== 'active') parts.push({ text: statusBadge(m, tab).text, tone: tab === 'mastered' ? 'good' : 'neutral' });
  else if (m.lastOutcome === 'fixed') parts.push({ text: 'Fixed ✓', tone: 'good' });
  return parts;
}

const OUTCOME_WORDS: Readonly<Partial<Record<Mistake['lastOutcome'], (m: Pick<Mistake, 'fixedStreak'>) => string>>> = {
  fixed: m => (m.fixedStreak > 1 ? `fixed in your last ${m.fixedStreak} games` : 'fixed in your last game'),
  habit: () => 'still playing it',
  'other-bad': () => 'a different mistake last time',
};

/**
 * What a ranking row adds for screen readers to the text it shows. The row is named by its content, so
 * its name always holds what is on screen (WCAG 2.5.3) in either layout: the wide list (index, habit
 * with its glyph, opening, line 2, count) or the phone strip (index, habit, severity word and count,
 * date). Read in order, the wide list says "1. 2…c4?? blunder, as Black, Sicilian Defense Last played
 * 2026-09-30 36 of 60 games, still playing it"; the strip "1. 2…c4?? as Black, Blunder · 36 of 60
 * games, still playing it, last played 2026-09-30". No part starts with a comma: browsers put a space
 * around a positioned (sr-only) part, which would land before the comma.
 */
export interface RowSpeech {
  /** After the habit, in the wide list only (it shows just the glyph; the strip shows the word): " blunder,". */
  severity: string;
  /** After the habit, in both layouts: " as Black,". */
  color: string;
  /** After the wide list's count: " games", plus the outcome line 2 doesn't show (" games, still playing it"). */
  wideCount: string;
  /** After the strip's severity word: " (borderline)" for a low-confidence finding, else ''. */
  stripSeverity: string;
  /** After the strip's count: " games,". */
  stripCount: string;
  /** Before the strip's date (the strip has no line 2): the outcome or the bucket's status, then "last played ". */
  stripDate: string;
}

export function rowSpeech(row: RankRow, tab: LeakTab): RowSpeech {
  const { m } = row;
  const games = row.n === 1 ? ' game' : ' games';
  const outcome = tab === 'active' ? OUTCOME_WORDS[m.lastOutcome]?.(m) : statusBadge(m, tab).text;
  // Line 2 (wide list) shows "Fixed ✓" and the buckets' status; "still playing it" shows nowhere.
  const onLine2 = tab !== 'active' || m.lastOutcome === 'fixed';
  return {
    severity: ` ${severityWords(m)},`,
    color: ` as ${colorName(m.color)},`,
    wideCount: outcome && !onLine2 ? `${games}, ${outcome}` : games,
    stripSeverity: m.confidence === 'low' ? ' (borderline)' : '',
    stripCount: `${games},`,
    stripDate: outcome ? `${outcome}, last played ` : 'last played ',
  };
}

/** The row's tooltip: the whole game up to and including the habit ("1.e4 c5 2.Nf3 … 6…Nxe4"). */
export function rowTitle(m: Pick<Mistake, 'path' | 'move'>): string {
  return lineText(START_FEN, [...m.path, m.move]);
}

/**
 * The muted text after the habit on line 1: the opening name, or — when another row shows the same
 * habit and opening (look-alike rows) — the moves that led there, shortened ("1.e4 c5 … 5.Nc3 g6").
 */
export function rowContexts(rows: readonly RankRow[]): Map<string, string> {
  const groups = new Map<string, Mistake[]>();
  for (const { m } of rows) {
    const key = `${habitLabel(m)}|${m.openingName ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  const out = new Map<string, string>();
  for (const group of groups.values()) {
    const name = group[0]?.openingName;
    if (group.length === 1 && name) {
      out.set(group[0]!.id, name);
      continue;
    }
    const texts = distinctLines(group.map(m => m.path));
    group.forEach((m, i) => out.set(m.id, texts[i] || (m.openingName ?? '')));
  }
  return out;
}

/** Shortened paths ("1.e4 c5 … 5.Nc3 g6"), keeping as many final moves as it takes to tell them apart. */
function distinctLines(paths: readonly (readonly string[])[]): string[] {
  const longest = Math.max(0, ...paths.map(p => p.length));
  for (let keep = 3; keep <= longest; keep++) {
    const texts = paths.map(p => shortLine(START_FEN, p, keep));
    if (new Set(texts).size === texts.length) return texts;
  }
  return paths.map(p => lineText(START_FEN, p));
}

// ── Copy ────────────────────────────────────────────────────────────────

export const SORT_OPTION_LABEL: Readonly<Record<ViewFilters['sort'], string>> = {
  impact: 'Biggest impact',
  frequency: 'Most frequent',
  loss: 'Worst loss',
  recent: 'Most recent',
  due: 'Due for review',
};

/** The ranking header's sort label: "Biggest impact first". */
export const sortLabel = (sort: ViewFilters['sort']): string => `${SORT_OPTION_LABEL[sort]} first`;

export const BUCKET_LABEL: Readonly<Record<LeakTab, string>> = {
  active: 'Active',
  mastered: 'Mastered',
  ignored: 'My repertoire',
  snoozed: 'Snoozed',
};

/** An option of the Show select: "Active (37)". */
export const bucketOption = (tab: LeakTab, count: number): string => `${BUCKET_LABEL[tab]} (${formatCount(count)})`;

export const EMPTY_BUCKET: Readonly<Record<Exclude<LeakTab, 'active'>, string>> = {
  mastered: 'Nothing mastered yet',
  ignored: 'Nothing marked as repertoire',
  snoozed: 'Nothing snoozed',
};

/**
 * The status on the info card of a mistake outside the active list: "Mastered", "My repertoire",
 * "Snoozed until 2027-01-16" (ISO, as in its ranking row), or "No longer flagged" (dormant: kept for
 * its practice history). null for an active mistake.
 */
export function statusBanner(m: Pick<Mistake, 'status' | 'ignoreReason' | 'snoozedUntil' | 'dormant'>, now: number): string | null {
  if (m.status === 'mastered') return 'Mastered';
  if (m.status === 'ignored') return m.ignoreReason === 'other' ? 'Ignored' : 'My repertoire';
  if (m.snoozedUntil !== undefined && m.snoozedUntil > now) return `Snoozed until ${localDate(m.snoozedUntil)}`;
  if (m.dormant) return 'No longer flagged';
  return null;
}

const standingWords = (standing: string): string => standing.replace(/^(you are|the game is|you get) /, '');

/**
 * The info card's facts line: what the habit costs and why — "−12% winning chances · loses a piece
 * after 7.Qe2", or without material lost "−8% winning chances · clearly worse after 7.Qe2".
 */
export function costText(m: Pick<Mistake, 'fen' | 'move' | 'bestMove' | 'playedLine' | 'bestLine' | 'scorePlayed' | 'scoreBest' | 'color' | 'winLoss'>): string {
  const pct = Math.round(m.winLoss);
  const p = punishmentOf(m);
  const what = p.why || standingWords(p.standing);
  return `${pct < 1 ? 'Under 1%' : `−${pct}%`} winning chances · ${p.reply ? `${what} after ${p.reply}` : what}`;
}

/** The facts line's tooltip, what the verdict rests on: "Stockfish depth 14 · checked 3 days ago · sf19-lite@1". */
export const checkedTip = (m: Pick<Mistake, 'evalDepth' | 'engine' | 'updatedAt'>, now: number): string =>
  `Stockfish depth ${m.evalDepth} · checked ${relativeTime(m.updatedAt, now)} · ${m.engine}`;

/**
 * The page subtitle: "37 recurring mistakes in 400 games · 2 filters"; just "400 games" before the
 * first analysis, and nothing without games (the info column says so).
 */
export function mistakesSubtitle(count: number, games: number, activeFilters: number, analyzed = true): string {
  if (games === 0) return '';
  if (!analyzed) return plural(games, 'game');
  const base = `${plural(count, 'recurring mistake')} in ${plural(games, 'game')}`;
  return activeFilters > 0 ? `${base} · ${plural(activeFilters, 'filter')}` : base;
}

/** "7 of 9 games ↓": the info card's link to the games list. */
export const gamesLinkText = (k: number, n: number): string => `${formatCount(k)} of ${plural(n, 'game')} ↓`;

// ── States ──────────────────────────────────────────────────────────────

/**
 * What the ranking holds: rows; or why not — another bucket that is empty, a job still looking, no
 * games, games never analyzed, filters hiding everything, or nothing found.
 */
export type ListState = 'rows' | 'empty-bucket' | 'working' | 'no-games' | 'not-analyzed' | 'filtered-out' | 'none-found';

export interface ListStateInput {
  tab: LeakTab;
  rows: number;
  games: number;
  analyzed: boolean;
  /** A download or an analysis of this profile is running. */
  working: boolean;
  /** Filter chips or a search are active. */
  filtered: boolean;
}

export function listState({ tab, rows, games, analyzed, working, filtered }: ListStateInput): ListState {
  if (rows > 0) return 'rows';
  if (tab !== 'active') return 'empty-bucket';
  if (working) return 'working';
  if (games === 0) return 'no-games';
  if (!analyzed) return 'not-analyzed';
  return filtered ? 'filtered-out' : 'none-found';
}

/** The profile's running job: whether one runs, whether it is the analysis, and the line over the board. */
export interface JobState {
  working: boolean;
  analyzing: boolean;
  /** "Looking for your recurring mistakes… 92% done", "Downloading your games…", or null. */
  text: string | null;
}

export function jobState(
  sync: Pick<SyncProgress, 'profileId' | 'phase'> | null,
  analysis: Pick<AnalysisProgress, 'profileId' | 'phase' | 'weightDone' | 'weightTotal'> | null,
  profileId: string,
  whose: 'your' | 'their',
): JobState {
  if (analysis?.profileId === profileId && (analysis.phase === 'preparing' || analysis.phase === 'evaluating')) {
    const share = analysis.phase === 'evaluating' && analysis.weightTotal > 0 ? Math.min(1, analysis.weightDone / analysis.weightTotal) : null;
    return { working: true, analyzing: true, text: `Looking for ${whose} recurring mistakes…${share === null ? '' : ` ${formatPercent(share)} done`}` };
  }
  if (sync?.profileId === profileId && sync.phase === 'running') return { working: true, analyzing: false, text: `Downloading ${whose} games…` };
  return { working: false, analyzing: false, text: null };
}

// ── Learn board ─────────────────────────────────────────────────────────

export type LearnMove = 'habit' | 'best' | 'also-fine' | 'other';

/**
 * What a move played on the Learn board is, judged from the stored mistake alone (no engine): the
 * habit, the better move, another acceptable move, or anything else.
 */
export function learnMove(m: Pick<Mistake, 'move' | 'bestMove' | 'acceptable'>, uci: string): LearnMove {
  if (uci === m.move) return 'habit';
  if (uci === m.bestMove) return 'best';
  if (m.acceptable.includes(uci)) return 'also-fine';
  return 'other';
}

/** The acceptable moves other than the best one, in their stored order ("Also fine"). */
export function alsoFine(m: Pick<Mistake, 'move' | 'bestMove' | 'acceptable'>): string[] {
  return [...new Set(m.acceptable)].filter(u => u !== m.bestMove && u !== m.move);
}

/** The Learn card's heading after a move: "You play · 6…Nxe4", "Better · 6…e5", "Also fine · 6…e6", "Try again". */
export function learnHeading(kind: LearnMove, fen: string, uci: string, scout = false): string {
  const move = moveLabel(fen, uci);
  switch (kind) {
    case 'habit':
      return `You play · ${move}`;
    case 'best':
      return scout ? `Punish · ${move}` : `Better · ${move}`;
    case 'also-fine':
      return scout ? `Also good · ${move}` : `Also fine · ${move}`;
    default:
      return 'Try again';
  }
}

/** "6…g5 isn’t one of these lines." */
export const learnWrongText = (fen: string, uci: string): string => `${moveLabel(fen, uci)} isn’t one of these lines.`;

// ── Quiz ────────────────────────────────────────────────────────────────

/** The moves a wrong quiz answer is pointed to: the best one and at most one other ("6…e5", "6…e6"). */
export function betterMoves(fen: string, best: string, others: readonly string[]): string[] {
  return [best, ...others.filter(u => u !== best)].slice(0, 2).map(u => moveLabel(fen, u));
}

/** "Next mistake in 3 seconds." */
export const autoNextText = (ms: number): string => `Next mistake in ${plural(Math.max(1, Math.round(ms / 1000)), 'second')}.`;

/** Advance automatically: `advanceDelay` 0 means Automatic (3 s). */
export const AUTOMATIC_ADVANCE_MS = 3000;
export const advanceMs = (delay: number): number => (delay > 0 ? delay : AUTOMATIC_ADVANCE_MS);

// ── Filters column ──────────────────────────────────────────────────────

/** Speeds that occur in the games, in the usual order; at least one, so the time-control chips never vanish. */
export function presentSpeeds(games: readonly Pick<StoredGame, 'speed'>[]): Speed[] {
  const seen = new Set(games.map(g => g.speed));
  const list = DEFAULT_FILTERS.speeds.filter(sp => seen.has(sp));
  return list.length > 0 ? list : ['blitz'];
}

/** "More filters · 2 active": the active filters inside the disclosure (all but Color). */
export const moreFiltersText = (active: number): string => (active > 0 ? `More filters · ${formatCount(active)} active` : 'More filters');

/** Phone mode of the workspace: the Games and filters sheet and the ranking strip. */
export const PHONE_QUERY = '(max-width: 800px)';

export const FILTERS_HIDDEN_KEY = 'ca:filtersHidden';

/** The Hide filters choice for this tab (sessionStorage; false when storage is unavailable). */
export function readFiltersHidden(storage: Pick<Storage, 'getItem'> | undefined): boolean {
  try {
    return storage?.getItem(FILTERS_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeFiltersHidden(storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined, hidden: boolean): void {
  try {
    if (hidden) storage?.setItem(FILTERS_HIDDEN_KEY, '1');
    else storage?.removeItem(FILTERS_HIDDEN_KEY);
  } catch {
    // Storage disabled: the choice lasts until the page is left.
  }
}
