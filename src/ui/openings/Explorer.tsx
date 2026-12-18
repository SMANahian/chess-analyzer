// The opening explorer (spec §4.6, laid out like OpenMoves' Explore lines, OM:08c): the board at a line
// of your games with Start / Back / Next under it, and beside it the opening's name, the moves so far
// and what you (or your opponents) played next. Start / Back / Next use aria-disabled at the ends so
// they keep their place in the Tab order; a row that navigates hands focus to the new list.
import type { JSX } from 'preact';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { START_FEN, sanOf } from '../../core/chess';
import { lineStats, mainLine, movesAfter } from '../../core/openingTree';
import type { OpeningBook } from '../../core/openings';
import type { Color } from '../../core/types';
import * as store from '../../state/store';
import { Board } from '../components/Board';
import { moveLabel } from '../components/format';
import { isShortcut } from '../components/gestures';
import { useNow } from '../components/hooks';
import { fromKeyboard } from '../components/leakActions';
import { lastMoveLabel } from '../components/leakView';
import { LineView } from '../components/LineView';
import { SeverityBadge } from '../components/SeverityPill';
import { Skeleton } from '../components/Skeleton';
import { href } from '../router';
import { useBoardSound } from '../sound';
import { boardLabel, mistakesByMove, rowParts, statsText, stepAnnouncement, type ExplorerLine } from './openingsView';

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
  const atStart = path.length === 0;
  const atEnd = next.length === 0;

  // A row (or the empty state's Back) navigates and its button leaves the page. When focus was lost
  // with it, it goes to the new list (to the move just taken back when there is one), scrolling only
  // for keyboard users.
  const card = useRef<HTMLElement>(null);
  const refocus = useRef<{ uci?: string; keyboard: boolean } | null>(null);
  useLayoutEffect(() => {
    const want = refocus.current;
    refocus.current = null;
    const el = card.current;
    if (!want || !el) return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const rows = [...el.querySelectorAll<HTMLElement>('.move-btn')];
    const target = rows.find(b => b.dataset.uci === want.uci) ?? rows[0] ?? el.querySelector<HTMLElement>('.explorer-empty .btn');
    target?.focus({ preventScroll: !want.keyboard });
  }, [path]);

  // Screen readers hear each step (the focused board's new name isn't announced); nothing on arrival.
  const pathKey = path.join(',');
  const seenKey = useRef(pathKey);
  const stepped = useRef(false);
  if (seenKey.current !== pathKey) {
    seenKey.current = pathKey;
    stepped.current = true;
  }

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

  const boardName = boardLabel(path, fen);
  const count = statsText(stats.games, stats.score);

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
          label={boardName}
          describedBy={HELP_ID}
          focusTarget="keyboard"
          steps
        />
        <p id={HELP_ID} class="sr-only">
          Play a move on the board to follow it. With the board focused, the left and right arrow keys step back and along your most
          played line; Home goes to the start and End to the end of that line.
        </p>
        <div class="explorer-nav">
          <button
            type="button"
            class="btn"
            aria-disabled={atStart ? 'true' : undefined}
            onClick={() => {
              if (!atStart) onGo([]);
            }}
          >
            Start
          </button>
          <button type="button" class="btn" aria-disabled={atStart ? 'true' : undefined} onClick={back}>
            <span aria-hidden="true">← </span>Back
          </button>
          <button type="button" class="btn" aria-disabled={atEnd ? 'true' : undefined} onClick={forward}>
            Next<span aria-hidden="true"> →</span>
          </button>
        </div>
        <p class="sr-only" aria-live="polite">
          {stepped.current ? stepAnnouncement(named?.name, path, fen, stats.games, stats.score) : ''}
        </p>
      </div>

      <section class="card explorer" aria-labelledby="explorer-title" ref={card}>
        <h2 id="explorer-title">
          {title ?? <Skeleton width="14rem" height={20} />}
          {named ? <span class="explorer-eco">{named.eco}</span> : null}
        </h2>
        {path.length > 0 ? (
          <div class="explorer-path">
            <LineView label="Moves so far" startFen={START_FEN} ucis={path} current={path.length - 1} maxPlies={path.length} onSelect={i => onGo(path.slice(0, i + 1))} />
          </div>
        ) : null}
        {stats.games > 0 ? <p class="explorer-count">{count}</p> : null}
        {next.length > 0 ? (
          <>
            <h3 id="explorer-moves" class="explorer-moves-title">
              {yourTurn ? 'Your moves from here' : 'Their moves from here'}
            </h3>
            <ol class="next-moves" aria-labelledby="explorer-moves">
              {next.map(m => {
                const label = moveLabel(fen, m.uci);
                const row = rowParts(m.games, total, m.score);
                const mistake = yourTurn ? mistakes.get(`${key}|${m.uci}`) : undefined;
                return (
                  <li key={m.uci} class="game-row move-row">
                    <button
                      type="button"
                      class="move-btn"
                      data-uci={m.uci}
                      onClick={e => {
                        refocus.current = { keyboard: fromKeyboard(e) };
                        onGo([...path, m.uci]);
                      }}
                    >
                      {label}
                    </button>
                    <span class="move-stats">
                      <span class="nowrap">
                        {row.share}
                        {row.score ? ' ·' : null}
                      </span>
                      {row.score ? (
                        <>
                          {' '}
                          <span class="nowrap">{row.score}</span>
                        </>
                      ) : null}
                    </span>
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
              <button
                type="button"
                class="btn small"
                onClick={e => {
                  refocus.current = { uci: path[path.length - 1], keyboard: fromKeyboard(e) };
                  back();
                }}
              >
                Back
              </button>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
