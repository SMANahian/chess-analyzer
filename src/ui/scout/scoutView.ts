// Pure view helpers for Scout (spec §4.7): the player card's account and status lines, their
// listed mistakes under the report's own filters ("They play" and the search), the report's states and
// subtitle, and the "Their openings" rows. No DOM and no clock: callers pass `now`.
import { applyFilters } from '../../core/filters';
import {
  DEFAULT_FILTERS,
  type Account,
  type AnalysisProgress,
  type Color,
  type Mistake,
  type Profile,
  type SyncProgress,
  type ViewFilters,
  type ViewMistake,
} from '../../core/types';
import { formatCount, formatPercent, platformName, plural, relativeTime } from '../components/format';
import { inOpening, type Family } from '../components/leakView';

/** "ForkStorm433 on Lichess · rival_2 on Chess.com"; '' without accounts. */
export const accountsLine = (accounts: readonly Account[]): string =>
  accounts.map(a => `${a.username} on ${platformName(a.platform)}`).join(' · ');

/** The card's line under the name: "ForkStorm433 on Lichess · synced 2 h ago" (no sync time while a job runs). */
export function cardAccountLine(accounts: readonly Account[], lastSyncAt: number | undefined, now: number, working: boolean): string {
  const base = accountsLine(accounts) || 'Games from PGN files';
  return lastSyncAt && !working ? `${base} · synced ${relativeTime(lastSyncAt, now)}` : base;
}

/** The report's subtitle: "ForkStorm433 on Lichess · 412 games · synced 2 h ago". */
export function reportSubtitle(accounts: readonly Account[], games: number, lastSyncAt: number | undefined, now: number): string {
  return [accountsLine(accounts), plural(games, 'game'), lastSyncAt ? `synced ${relativeTime(lastSyncAt, now)}` : 'not synced yet']
    .filter(Boolean)
    .join(' · ');
}

// ── Their mistakes ──────────────────────────────────────────────────────

export interface ScoutFilters {
  /** "They play": the scouted player's color. */
  color: Color | 'both';
  query: string;
}

export const NO_SCOUT_FILTERS: ScoutFilters = { color: 'both', query: '' };

/**
 * The filters a scouted player's list uses: every game, book and borderline findings included (a
 * club opponent's dubious book line is still worth punishing), sorted by impact; the report adds its
 * own "They play" and search. The global Mistakes filters never apply here.
 */
export function viewFilters(f: ScoutFilters = NO_SCOUT_FILTERS): ViewFilters {
  return { ...DEFAULT_FILTERS, showBook: true, showLowConfidence: true, color: f.color, query: f.query, sort: 'impact' };
}

/** Their listed mistakes, biggest impact first. */
export function theirMistakes(ms: readonly Mistake[], now: number, f: ScoutFilters = NO_SCOUT_FILTERS): ViewMistake[] {
  return applyFilters(ms, viewFilters(f), now);
}

/** Whether "They play" or the search narrows the list. */
export const isFiltered = (f: ScoutFilters): boolean => f.color !== 'both' || f.query.trim() !== '';

export interface ScoutSummary {
  games: number;
  mistakes: number;
  /** Listed mistakes with a computed punishment: the prep drill's positions. */
  drills: number;
}

export function scoutSummary(games: number, listed: readonly Pick<Mistake, 'refutation'>[]): ScoutSummary {
  return { games, mistakes: listed.length, drills: listed.filter(m => m.refutation).length };
}

/** The card's status line once analyzed: "412 games · 21 mistakes · 18 to drill". */
export function summaryText(s: ScoutSummary): string {
  return [plural(s.games, 'game'), plural(s.mistakes, 'mistake'), s.drills > 0 ? `${formatCount(s.drills)} to drill` : '']
    .filter(Boolean)
    .join(' · ');
}

// ── Jobs and states ─────────────────────────────────────────────────────

/**
 * The card's line while their job runs: "Downloading their games · 120", "Analyzing · 42%",
 * "Lichess asked us to pause"; null when no job of theirs runs.
 */
export function cardJobText(
  sync: Pick<SyncProgress, 'profileId' | 'phase' | 'added' | 'account'> | null,
  analysis: Pick<AnalysisProgress, 'profileId' | 'phase' | 'weightDone' | 'weightTotal'> | null,
  profileId: string,
): string | null {
  if (sync?.profileId === profileId) {
    if (sync.phase === 'running') return sync.added > 0 ? `Downloading their games · ${formatCount(sync.added)}` : 'Downloading their games';
    if (sync.phase === 'cooldown') return `${sync.account ? platformName(sync.account.platform) : 'The site'} asked us to pause`;
  }
  if (analysis?.profileId === profileId) {
    if (analysis.phase === 'preparing') return 'Analyzing';
    if (analysis.phase === 'evaluating') {
      return analysis.weightTotal > 0 ? `Analyzing · ${formatPercent(Math.min(1, analysis.weightDone / analysis.weightTotal))}` : 'Analyzing';
    }
  }
  return null;
}

/** Whether a download or an analysis of this profile is running (a paused download counts). */
export function isWorking(
  sync: Pick<SyncProgress, 'profileId' | 'phase'> | null,
  analysis: Pick<AnalysisProgress, 'profileId' | 'phase'> | null,
  profileId: string,
): boolean {
  const syncing = sync?.profileId === profileId && (sync.phase === 'running' || sync.phase === 'cooldown');
  const analyzing = analysis?.profileId === profileId && (analysis.phase === 'preparing' || analysis.phase === 'evaluating');
  return syncing || analyzing;
}

/** What the report's ranking holds: rows, or why not (spec §4.7 states). */
export type ScoutState = 'rows' | 'working' | 'queued' | 'not-analyzed' | 'filtered-out' | 'none-found';

export interface ScoutStateInput {
  rows: number;
  /** Their download or analysis runs. */
  working: boolean;
  /** Another job runs (theirs waits in the queue). */
  busy: boolean;
  analyzed: boolean;
  filtered: boolean;
}

export function scoutState({ rows, working, busy, analyzed, filtered }: ScoutStateInput): ScoutState {
  if (rows > 0) return 'rows';
  if (working) return 'working';
  if (!analyzed) return busy ? 'queued' : 'not-analyzed';
  return filtered ? 'filtered-out' : 'none-found';
}

/** The card's status line without a running job: queued, never analyzed, or null (show the summary). */
export function idleStatus(analyzed: boolean, busy: boolean): string | null {
  if (analyzed) return null;
  return busy ? 'Queued' : 'Not analyzed yet';
}

// ── Their openings ──────────────────────────────────────────────────────

/** Rows in "Their openings" per color. */
export const OPENING_ROWS = 8;

export interface OpeningRow {
  name: string;
  /** "B20" or "B20–B99". */
  eco: string;
  games: number;
  /** Of their named games with this color. */
  share: number;
  /** Their score, 0..1. */
  score: number;
  /** Their listed mistakes with this color in the opening. */
  mistakes: number;
}

/** The most played families with this color, with their share, score and listed mistakes. */
export function openingRows(
  families: readonly Family[],
  listed: readonly Pick<Mistake, 'color' | 'openingName'>[],
  color: Color,
  limit = OPENING_ROWS,
): OpeningRow[] {
  const named = families.reduce((n, f) => n + f.games, 0);
  return families.slice(0, limit).map(f => ({
    name: f.name,
    eco: f.eco,
    games: f.games,
    share: named > 0 ? f.games / named : 0,
    score: f.score,
    mistakes: listed.filter(m => m.color === color && inOpening(m, f.name)).length,
  }));
}

/** "42 games (31%)": a row's games and their share of the color's named games. */
export const openingGamesText = (r: Pick<OpeningRow, 'games' | 'share'>): string => `${plural(r.games, 'game')} (${formatPercent(r.share)})`;

/** The color they have more games with (White on a tie): the first tab of "Their openings". */
export function mainColor(games: readonly { color: Color }[]): Color {
  const white = games.filter(g => g.color === 'white').length;
  return games.length - white > white ? 'black' : 'white';
}

// ── Data reloads ────────────────────────────────────────────────────────

/** What a scouted player's data looks like to the report: enough to tell a reload that changed nothing. */
export interface ScoutDataLike {
  profile: Pick<Profile, 'name' | 'accounts' | 'lastSyncAt' | 'lastAnalysisAt'>;
  mistakes: readonly Pick<Mistake, 'id' | 'updatedAt'>[];
  games: readonly unknown[];
}

/** Whether a reload brought nothing new (the report then keeps its objects, so the board isn't reset). */
export function sameScoutData(a: ScoutDataLike, b: ScoutDataLike): boolean {
  if (a.games.length !== b.games.length || a.mistakes.length !== b.mistakes.length) return false;
  const p = a.profile;
  const q = b.profile;
  if (p.name !== q.name || p.lastSyncAt !== q.lastSyncAt || p.lastAnalysisAt !== q.lastAnalysisAt) return false;
  if (accountsLine(p.accounts) !== accountsLine(q.accounts)) return false;
  return a.mistakes.every((m, i) => m.id === b.mistakes[i]!.id && m.updatedAt === b.mistakes[i]!.updatedAt);
}
