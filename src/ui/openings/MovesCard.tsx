// Right of the board: the opening's name and the moves played from this position in your games, as
// lichess.org's explorer lists them (move, share, games, White / Draw / Black). A row plays its move; a
// move you keep getting wrong carries its mark and a link to the mistake.
import type { JSX } from 'preact';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { sanOfCached } from '../../core/chess';
import { lineStats, movesAfter } from '../../core/openingTree';
import type { Color } from '../../core/types';
import * as store from '../../state/store';
import { formatCount, formatPercent } from '../components/format';
import { useNow } from '../components/hooks';
import { fromKeyboard } from '../components/leakActions';
import { isPlainLeftClick } from '../components/shell';
import { SEVERITY_GLYPH } from '../components/SeverityPill';
import { href } from '../router';
import { mistakesByMove, positionLine, resultsAfter, resultShares, resultsLabel, shareText, type Results } from './openingsView';

/** The keys the page steps the line with (OpeningsPage). */
const STEP_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End']);

export interface MovesCardProps {
  side: Color;
  path: readonly string[];
  /** The board's position and its key. */
  fen: string;
  posKey: string;
  title: string;
  eco?: string;
  /** The address of the explorer at a line. */
  lineHref(path: readonly string[]): string;
  onPlay(uci: string): void;
}

export function MovesCard({ side, path, fen, posKey, title, eco, lineHref, onPlay }: MovesCardProps): JSX.Element {
  const games = store.games.value;
  const now = useNow(60_000);
  const next = useMemo(() => movesAfter(games, side, path), [games, side, path]);
  const results = useMemo(() => resultsAfter(games, side, path), [games, side, path]);
  const stats = useMemo(() => lineStats(games, side, path), [games, side, path]);
  const mistakes = useMemo(() => mistakesByMove(store.mistakes.value, side, now), [store.mistakes.value, side, now]);
  const yourTurn = (fen.split(' ')[1] === 'b' ? 'black' : 'white') === side;
  const total = next.reduce((n, m) => n + m.games, 0);
  const flags = next.map(m => (yourTurn ? mistakes.get(`${posKey}|${m.uci}`) : undefined));
  const flagged = flags.some(Boolean);

  // A row's link, or a step key pressed in the list, leaves the page with another position. When the
  // focus went with the old rows, it goes to the first move of the new list (scrolling only for keyboard
  // users).
  const card = useRef<HTMLElement>(null);
  const refocus = useRef<{ keyboard: boolean } | null>(null);
  useLayoutEffect(() => {
    const want = refocus.current;
    refocus.current = null;
    const active = document.activeElement;
    if (!want || (active && active !== document.body && active.isConnected)) return;
    card.current?.querySelector<HTMLElement>('.openings-move')?.focus({ preventScroll: !want.keyboard });
  }, [path]);

  return (
    <section
      class="card openings-moves"
      aria-labelledby="openings-title"
      ref={card}
      onKeyDown={e => {
        if (STEP_KEYS.has(e.key)) refocus.current = { keyboard: true };
      }}
    >
      <div>
        <h2 id="openings-title">{title}</h2>
        {stats.games > 0 ? <p class="openings-sub">{positionLine(eco, stats.games)}</p> : null}
      </div>
      {next.length > 0 ? (
        <table class="openings-table openings-next">
          <caption class="sr-only">{yourTurn ? 'Your moves from here' : 'Their moves from here'}</caption>
          <thead>
            <tr>
              <th scope="col">{yourTurn ? 'Your move' : 'Their move'}</th>
              <th scope="col" colSpan={2} class="num">
                Games
              </th>
              <th scope="col" class="openings-bar-col">
                White / Draw / Black
              </th>
              {flagged ? (
                <th scope="col">
                  <span class="sr-only">Mistake</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {next.map((m, i) => {
              const flag = flags[i];
              const san = sanOfCached(fen, m.uci) || m.uci;
              const mark = flag ? SEVERITY_GLYPH[flag.severity] : '';
              return (
                <tr
                  key={m.uci}
                  onClick={e => {
                    if (!isPlainLeftClick(e) || (e.target instanceof Element && e.target.closest('a:not(.openings-move)'))) return;
                    e.preventDefault();
                    refocus.current = { keyboard: fromKeyboard(e) };
                    onPlay(m.uci);
                  }}
                >
                  <th scope="row">
                    <a class="openings-move" href={lineHref([...path, m.uci])} data-uci={m.uci}>
                      {san}
                      {mark ? <span class="danger-text">{mark}</span> : null}
                    </a>
                  </th>
                  <td class="num">{shareText(m.games, total)}</td>
                  <td class="num">{formatCount(m.games)}</td>
                  <td>
                    <ResultBar results={results.get(m.uci)} />
                  </td>
                  {flagged ? (
                    <td>
                      {flag ? (
                        <a href={href('leaks', flag.shortId)} aria-label={`Review ${san}${mark}`}>
                          Review
                        </a>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p class="muted">{stats.games === 0 ? 'No games reached this position.' : 'No later moves saved.'}</p>
      )}
    </section>
  );
}

/** A part narrower than this shows no number (the bar's label still has it). */
const LABELLED = 0.12;
/** A part narrower than this loses its number when the bar itself is narrow (see openings.css). */
const ROOMY = 0.3;

/** White wins, draws and Black wins as one bar, like lichess.org's explorer. */
function ResultBar({ results }: { results: Results | undefined }): JSX.Element | null {
  const s = resultShares(results);
  if (!s) return null;
  const parts = [
    ['white', s.white],
    ['draws', s.draws],
    ['black', s.black],
  ] as const;
  return (
    <div class="results-bar" role="img" aria-label={resultsLabel(s)}>
      {parts.map(([part, f]) =>
        f > 0 ? (
          <span key={part} class={f < ROOMY ? `${part} tight` : part} style={{ width: `${f * 100}%` }}>
            {f >= LABELLED ? formatPercent(f) : null}
          </span>
        ) : null,
      )}
    </div>
  );
}
