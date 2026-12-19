// "Games from this position (N)" under the info card (OM "Recent encounters"): the games that
// reached the position under the filters, newest first, in a list that scrolls, with your score split
// between the habit and other moves. Each row links to the game at the position.
import type { JSX } from 'preact';
import { filterOccurrences } from '../../core/filters';
import type { Mistake, Occurrence, StoredGame, ViewFilters } from '../../core/types';
import { formatPercent, gameUrl, localDate, moveLabel, parseGameKey, plural, speedName } from '../components/format';
import { GameLink } from '../components/GameLink';
import { scoreSplit, type ScorePart } from '../components/leakView';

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
  const visits = gameVisits(m, filters);
  const habit = moveLabel(m.fen, m.move);
  const split = scoreLine(scout ? 'Their' : 'Your', habit, scoreSplit(m, filters));
  return (
    <section class="card mistake-games" id="mistake-games" tabIndex={-1} aria-labelledby="mistake-games-title">
      <div class="card-title-row">
        <h2 id="mistake-games-title">Games from this position ({visits.length})</h2>
        <span class="muted small">Newest first</span>
      </div>
      {split ? <p class="muted small">{split}</p> : null}
      {visits.length === 0 ? (
        <p class="muted small">No games match the filters.</p>
      ) : (
        <ul class="games-list">
          {visits.map(o => {
            const game = games.get(o.g);
            const ref = game ?? parseGameKey(o.g);
            const isHabit = o.m === m.move;
            const played = (
              <>
                {scout ? 'They played ' : 'You played '}
                <span class={`move${isHabit ? (scout ? ' move-theirs' : ' move-habit') : ''}`}>{moveLabel(m.fen, o.m)}</span>
              </>
            );
            return (
              <li key={o.g}>
                <span>
                  {localDate(o.t)} · {speedName(o.s)}
                  {game ? ` · vs ${game.opponent}` : ''} · {RESULT[o.o]}
                </span>
                {ref && gameUrl(ref) ? (
                  <GameLink game={ref} ply={m.ply} color={m.color}>
                    {played}
                  </GameLink>
                ) : (
                  <span class="game-played">{played}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
