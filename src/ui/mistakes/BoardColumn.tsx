// The workspace's board and the row under it: the moves from the start to the position, then the line
// being looked at (one row, as under Lichess's board), with ‹ › to step through them. The focused board
// steps with ← → Home End.
import type { JSX, Ref } from 'preact';
import { useRef } from 'preact/hooks';
import { START_FEN } from '../../core/chess';
import * as store from '../../state/store';
import { Board, type BoardController, type BoardMark } from '../components/Board';
import { LineNav } from '../components/BoardPage';
import { isShortcut } from '../components/gestures';
import { LineView, type LineCursor } from '../components/LineView';
import { opposite, type BoardModel } from './boardModel';
import { stepKey } from './mistakesView';

export const BOARD_HELP_ID = 'mistake-board-help';

export interface BoardColumnProps {
  /** null: the starting position (nothing to show yet). */
  model: BoardModel | null;
  cursor: LineCursor | null;
  mode: 'learn' | 'quiz';
  flipped: boolean;
  interactive: boolean;
  onMove(uci: string): void;
  mark?: BoardMark;
  controller: Ref<BoardController | null>;
  /** A centred line over the board ("Looking for your recurring mistakes… 92% done"). */
  status?: string | null;
}

export function BoardColumn({ model, cursor, mode, flipped, interactive, onMove, mark, controller, status }: BoardColumnProps): JSX.Element {
  const s = store.settings.value;
  const learn = mode === 'learn';
  const atRoot = !cursor || cursor.cursor === null;
  const view = cursor?.view ?? null;
  const fen = model ? (view?.fen ?? model.rootFen) : START_FEN;
  const lastMove = model ? (view ? view.lastMove : model.path[model.path.length - 1]) : undefined;
  const base = model?.orientation ?? 'white';
  const orientation = flipped ? opposite(base) : base;
  const arrows = model && learn && atRoot ? model.arrows : undefined;
  const label = model && cursor ? model.label(cursor.cursor) : 'Chess board, starting position.';

  // Screen readers hear each step (the focused board's new name isn't announced); nothing when a
  // mistake opens or another one is selected.
  const at = cursor?.cursor ? `${cursor.cursor.line}:${cursor.cursor.index}` : '';
  const seen = useRef({ key: model?.key, at, stepped: false });
  if (seen.current.key !== model?.key) seen.current = { key: model?.key, at, stepped: false };
  else if (seen.current.at !== at) seen.current = { key: model?.key, at, stepped: true };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (!cursor || !learn || e.shiftKey || !isShortcut(e)) return;
    const onBoard = e.target instanceof Element && !!e.target.closest('.board[data-steps]');
    const step = stepKey(e.key, onBoard);
    if (!step) return;
    e.preventDefault();
    if (step === 'back') cursor.step(-1);
    else if (step === 'forward') cursor.step(1);
    else if (step === 'start') cursor.toStart();
    else cursor.toEnd();
  };

  return (
    <>
      <div class="board-wrap" onKeyDown={onKeyDown}>
        <Board
          fen={fen}
          orientation={orientation}
          interactive={interactive}
          onMove={onMove}
          arrows={arrows}
          lastMove={lastMove}
          coordinates={s.coordinates}
          showDests={s.showDests}
          highlightLastMove={s.highlightLastMove}
          label={label}
          describedBy={model && learn ? BOARD_HELP_ID : undefined}
          focusTarget="keyboard"
          steps={!!model && learn}
          mark={mark}
          controller={controller}
        />
        {status ? (
          <div class="board-status">
            <p role="status">{status}</p>
          </div>
        ) : null}
      </div>
      <p class="sr-only" aria-live="polite">
        {model && learn && seen.current.stepped ? label : ''}
      </p>
      {model && learn ? (
        <p id={BOARD_HELP_ID} class="sr-only">
          With the board focused, the left and right arrow keys step through the moves; Home and End go to the start and the end of the line.
        </p>
      ) : null}
      {model && cursor && learn ? <LineRow model={model} cursor={cursor} /> : null}
    </>
  );
}

/** The moves from the start to the position, then the line the board is in (if it has left the path). */
function LineRow({ model, cursor }: { model: BoardModel; cursor: LineCursor }): JSX.Element {
  const c = cursor.cursor;
  const line = c && c.line !== 'path' ? c.line : null;
  const tail = line ? (model.lines[line]?.ucis ?? []) : [];
  const ucis = [...model.path, ...tail];
  const pathLen = model.path.length;
  const current = c === null ? pathLen - 1 : c.line === 'path' ? c.index : pathLen + c.index;
  const lead = line === 'played' ? 'habit' : line ? 'best' : undefined;
  return (
    <div class="line-row">
      {ucis.length > 0 ? (
        <LineView
          label="Moves"
          startFen={START_FEN}
          ucis={ucis}
          current={current >= 0 ? current : undefined}
          lead={lead}
          leadAt={pathLen}
          maxPlies={ucis.length}
          onSelect={i => (i < pathLen ? cursor.select('path', i) : cursor.select(line!, i - pathLen))}
        />
      ) : (
        <span>Starting position</span>
      )}
      <LineNav onPrev={cursor.canBack ? () => cursor.step(-1) : null} onNext={cursor.canForward ? () => cursor.step(1) : null} />
    </div>
  );
}
