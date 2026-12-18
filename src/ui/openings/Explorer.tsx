// The opening explorer (spec §4.6, laid out like OpenMoves' Explore lines, OM:08c): the board at a line
// of your games with Start / Back / Next under it, and beside it the opening's name, the moves so far
// and what you (or your opponents) played next.
import type { JSX } from 'preact';
import { useMemo } from 'preact/hooks';
import { START_FEN, sanOf } from '../../core/chess';
import { lineStats, mainLine, movesAfter } from '../../core/openingTree';
import type { OpeningBook } from '../../core/openings';
import type { Color } from '../../core/types';
import * as store from '../../state/store';
import { Board } from '../components/Board';
import { moveLabel } from '../components/format';
import { isShortcut } from '../components/gestures';
import { useNow } from '../components/hooks';
import { lastMoveLabel } from '../components/leakView';
import { LineView } from '../components/LineView';
import { SeverityBadge } from '../components/SeverityPill';
import { Skeleton } from '../components/Skeleton';
import { href } from '../router';
import { useBoardSound } from '../sound';
import { boardLabel, mistakesByMove, rowText, statsText, type ExplorerLine } from './openingsView';

const HELP_ID = 'openings-board-help';

export interface ExplorerProps {
  side: Color;
  line: ExplorerLine;
  /** The openings book: undefined while it loads, null when it failed. */
  book: OpeningBook | null | undefined;
  onGo(path: readonly string[]): void;
}

export function Explorer({ side, line, book, onGo }: ExplorerProps): JSX.Element {
  const games = store.games.value;
  const s = store.settings.value;
  const now = useNow(60_000);
  const sound = useBoardSound();
  const { path, fens, keys } = line;
  const fen = fens[fens.length - 1] ?? START_FEN;
  const key = keys[keys.length - 1] ?? '';
  const yourTurn = (fen.split(' ')[1] === 'b' ? 'black' : 'white') === side;
  const next = useMemo(() => movesAfter(games, side, path), [games, side, path]);
  const stats = useMemo(() => lineStats(games, side, path), [games, side, path]);
  const mistakes = useMemo(() => mistakesByMove(store.mistakes.value, side, now), [store.mistakes.value, side, now]);
  const total = next.reduce((n, m) => n + m.games, 0);

  const back = (): void => {
    if (path.length > 0) onGo(path.slice(0, -1));
  };
  const forward = (): void => {
    const top = next[0];
    if (top) onGo([...path, top.uci]);
  };
  const toEnd = (): void => {
    const rest = mainLine(games, side, path);
    if (rest.length > 0) onGo([...path, ...rest]);
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.shiftKey || !isShortcut(e)) return;
    if (!(e.target instanceof Element && e.target.closest('.board[data-steps]'))) return;
    if (e.key === 'ArrowLeft') back();
    else if (e.key === 'ArrowRight') forward();
    else if (e.key === 'Home') onGo([]);
    else if (e.key === 'End') toEnd();
    else return;
    e.preventDefault();
  };
  const onMove = (uci: string): void => {
    sound.play(sanOf(fen, uci) || uci);
    onGo([...path, uci]);
  };

  const named = book ? book.nameForKeys(keys) : undefined;
  const title =
    path.length === 0 ? 'Starting position'
    : named ? named.name
    : book === null ? (lastMoveLabel(path) ?? 'Unnamed line')
    : book ? 'Unnamed line'
    : null;

  return (
    <div class="openings-grid">
      <div class="openings-board" onKeyDown={onKeyDown} onPointerDown={sound.unlock}>
        <Board
          fen={fen}
          orientation={side}
          interactive
          onMove={onMove}
          lastMove={path[path.length - 1]}
          coordinates={s.coordinates}
          showDests={s.showDests}
          highlightLastMove={s.highlightLastMove}
          label={boardLabel(path, fen)}
          describedBy={HELP_ID}
          focusTarget="keyboard"
          steps
        />
        <p id={HELP_ID} class="sr-only">
          Play a move on the board to follow it. With the board focused, the left and right arrow keys step back and along your most
          played line; Home goes to the start and End to the end of that line.
        </p>
        <div class="explorer-nav">
          <button type="button" class="btn" disabled={path.length === 0} onClick={() => onGo([])}>
            Start
          </button>
          <button type="button" class="btn" disabled={path.length === 0} onClick={back}>
            <span aria-hidden="true">← </span>Back
          </button>
          <button type="button" class="btn" disabled={next.length === 0} onClick={forward}>
            Next<span aria-hidden="true"> →</span>
          </button>
        </div>
      </div>

      <section class="card explorer" aria-labelledby="explorer-title">
        <h2 id="explorer-title">
          {title ?? <Skeleton width="14rem" height={20} />}
          {named ? <span class="explorer-eco">{named.eco}</span> : null}
        </h2>
        {path.length > 0 ? (
          <div class="explorer-path">
            <LineView label="Moves so far" startFen={START_FEN} ucis={path} current={path.length - 1} maxPlies={path.length} onSelect={i => onGo(path.slice(0, i + 1))} />
          </div>
        ) : null}
        <p class="explorer-count">{statsText(stats.games, stats.score)}</p>
        {next.length > 0 ? (
          <>
            <h3 id="explorer-moves" class="explorer-moves-title">
              {yourTurn ? 'Your moves from here' : 'Their moves from here'}
            </h3>
            <ol class="next-moves" aria-labelledby="explorer-moves">
              {next.map(m => {
                const label = moveLabel(fen, m.uci);
                const mistake = yourTurn ? mistakes.get(`${key}|${m.uci}`) : undefined;
                return (
                  <li key={m.uci} class="game-row move-row">
                    <button type="button" class="btn small move-btn" onClick={() => onGo([...path, m.uci])}>
                      {label}
                    </button>
                    <span class="move-stats">{rowText(m.games, total, m.score)}</span>
                    {mistake ? (
                      <span class="move-flag">
                        <SeverityBadge mistake={mistake} />
                        <a class="move-review" href={href('leaks', mistake.shortId)} aria-label={`Review ${label}`}>
                          Review<span aria-hidden="true"> →</span>
                        </a>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </>
        ) : (
          <div class="explorer-empty">
            <p class="muted">{stats.games === 0 ? 'No games reached this position.' : 'No later moves saved.'}</p>
            {path.length > 0 ? (
              <button type="button" class="btn small" onClick={back}>
                Back
              </button>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
