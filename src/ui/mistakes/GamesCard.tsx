// "Your games from this position (N)" under the workspace (spec §4.5.7; OM "Recent encounters"): the
// games that reached the position under the filters, newest first, with your score split between the
// habit and other moves. The Scout report shows "Their games from this position".
import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { filterOccurrences } from '../../core/filters';
import type { Mistake, Occurrence, StoredGame, ViewFilters } from '../../core/types';
import { formatPercent, gameUrl, isoDate, moveLabel, parseGameKey, plural, speedName } from '../components/format';
import { GameLink } from '../components/GameLink';
import { scoreSplit, type ScorePart } from '../components/leakView';

/** Rows shown before "Show all N games". */
export const GAMES_SHOWN = 6;

const RESULT: Readonly<Record<Occurrence['o'], string>> = { win: 'Won', loss: 'Lost', draw: 'Draw', unknown: 'Result unknown' };

/** "Your score: 31% with 6…Nxe4 (7 games) · 75% with other moves (2)"; '' when no result is known. */
export function scoreLine(who: 'Your' | 'Their', habit: string, split: { habit: ScorePart; other: ScorePart }): string {
  const parts: string[] = [];
  if (split.habit.score !== null) parts.push(`${formatPercent(split.habit.score)} with ${habit} (${plural(split.habit.games, 'game')})`);
  if (split.other.score !== null) parts.push(`${formatPercent(split.other.score)} with other moves (${split.other.games})`);
  return parts.length > 0 ? `${who} score: ${parts.join(' · ')}` : '';
}

/** One row per game (a game reaching the position twice is listed once), newest first. */
export function gameVisits(m: Pick<Mistake, 'occurrences'>, f: ViewFilters): Occurrence[] {
  const seen = new Set<string>();
  return [...filterOccurrences(m.occurrences, f)]
    .sort((a, b) => b.t - a.t)
    .filter(o => (seen.has(o.g) ? false : (seen.add(o.g), true)));
}

export interface GamesCardProps {
  scout: boolean;
  m: Mistake;
  filters: ViewFilters;
  /** The profile's games, to name the opponent and link the game. */
  games: ReadonlyMap<string, StoredGame>;
}

export function GamesCard({ scout, m, filters, games }: GamesCardProps): JSX.Element {
  const [all, setAll] = useState(false);
  const visits = gameVisits(m, filters);
  const shown = all ? visits : visits.slice(0, GAMES_SHOWN);
  const habit = moveLabel(m.fen, m.move);
  const split = scoreLine(scout ? 'Their' : 'Your', habit, scoreSplit(m, filters));
  return (
    <section class="card mistake-games" id="mistake-games" tabIndex={-1} aria-labelledby="mistake-games-title">
      <div class="card-head">
        <h2 id="mistake-games-title">
          {scout ? 'Their games from this position' : 'Your games from this position'} ({visits.length})
        </h2>
        {split ? <p>{split}</p> : null}
      </div>
      {visits.length === 0 ? (
        <p class="muted small">No games match the filters.</p>
      ) : (
        <ul class="games-list">
          {shown.map(o => {
            const game = games.get(o.g);
            const ref = game ?? parseGameKey(o.g);
            const isHabit = o.m === m.move;
            return (
              <li key={o.g}>
                <span class="game-when">
                  {isoDate(o.t)} · {speedName(o.s)}
                  {game ? ` · vs ${game.opponent}` : ''} · <span class="game-result">{RESULT[o.o]}</span>
                </span>
                <span class="game-played">
                  {scout ? 'They played ' : 'You played '}
                  <span class={`move${isHabit ? (scout ? ' move-theirs' : ' move-habit') : ''}`}>{moveLabel(m.fen, o.m)}</span>
                </span>
                {ref && gameUrl(ref) ? <GameLink game={ref} ply={m.ply} color={m.color} /> : null}
              </li>
            );
          })}
        </ul>
      )}
      {visits.length > GAMES_SHOWN ? (
        <button type="button" class="btn ghost small games-more" aria-expanded={all} onClick={() => setAll(x => !x)}>
          {all ? 'Show fewer' : `Show all ${visits.length} games`}
        </button>
      ) : null}
    </section>
  );
}
