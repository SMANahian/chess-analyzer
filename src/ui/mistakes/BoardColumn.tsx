// The workspace's board column (spec §4.5.2): the board, the moves that led to the position ("How you
// got here", named for screen readers) and the board toolbar (roving tabindex). The focused board steps
// through the line with ← → Home End.
import type { JSX, Ref } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { START_FEN } from '../../core/chess';
import * as store from '../../state/store';
import { Board, type BoardController, type BoardMark } from '../components/Board';
import { isShortcut } from '../components/gestures';
import { Icon, type IconName } from '../components/Icon';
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
  onFlip(): void;
  interactive: boolean;
  onMove(uci: string): void;
  mark?: BoardMark;
  controller: Ref<BoardController | null>;
  /** A centred line over the board ("Looking for your recurring mistakes… 92% done"). */
  status?: string | null;
}

export function BoardColumn({ model, cursor, mode, flipped, onFlip, interactive, onMove, mark, controller, status }: BoardColumnProps): JSX.Element {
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
    <div class="mistake-diagram">
      <div class="mistake-board" onKeyDown={onKeyDown}>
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
      {model && cursor && learn ? (
        <div class="board-bar">
          {model.path.length > 0 ? <PathLine model={model} cursor={cursor} /> : null}
          <BoardToolbar cursor={cursor} onFlip={onFlip} />
        </div>
      ) : null}
    </div>
  );
}

function PathLine({ model, cursor }: { model: BoardModel; cursor: LineCursor }): JSX.Element {
  const current = cursor.cursor?.line === 'path' ? cursor.cursor.index : undefined;
  return (
    <div class="mistake-path">
      <LineView
        label="How you got here"
        startFen={START_FEN}
        ucis={model.path}
        current={current}
        maxPlies={model.path.length}
        onSelect={i => cursor.select('path', i)}
      />
    </div>
  );
}

interface ToolButton {
  key: string;
  label: string;
  title?: string;
  icon?: IconName;
  text?: string;
  disabled: boolean;
  run(): void;
}

/** Starting position · Previous move · Back to the position (while away) · Next move · End of the line · Flip. */
function BoardToolbar({ cursor, onFlip }: { cursor: LineCursor; onFlip(): void }): JSX.Element {
  const away = cursor.cursor !== null;
  const atStart = cursor.cursor?.line === 'path' && cursor.cursor.index < 0;
  const buttons: ToolButton[] = [
    { key: 'start', label: 'Starting position', icon: 'first', disabled: atStart || !cursor.canBack, run: cursor.toStart },
    { key: 'back', label: 'Previous move', icon: 'back', disabled: !cursor.canBack, run: () => cursor.step(-1) },
    ...(away ? [{ key: 'root', label: 'Back to the position', text: 'Back to the position', disabled: false, run: cursor.toRoot }] : []),
    { key: 'forward', label: 'Next move', icon: 'chevron', disabled: !cursor.canForward, run: () => cursor.step(1) },
    { key: 'end', label: 'End of the line', icon: 'last', disabled: !cursor.canForward, run: cursor.toEnd },
    { key: 'flip', label: 'Flip', title: 'Flip (F)', icon: 'flip', disabled: false, run: onFlip },
  ];
  const [focusKey, setFocusKey] = useState('flip');
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const tabKey = buttons.some(b => b.key === focusKey) ? focusKey : 'flip';
  // "Back to the position" goes away once it has done its job: focus moves on to Next move.
  const focusAfter = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = focusAfter.current;
    if (!key) return;
    focusAfter.current = null;
    refs.current.get(key)?.focus();
  });

  const onKeyDown = (e: KeyboardEvent): void => {
    const i = buttons.findIndex(b => b.key === tabKey);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % buttons.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + buttons.length) % buttons.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = buttons.length - 1;
    else return;
    e.preventDefault();
    const key = buttons[next]!.key;
    setFocusKey(key);
    refs.current.get(key)?.focus();
  };

  return (
    <div class="board-toolbar" role="toolbar" aria-label="Board" onKeyDown={onKeyDown}>
      {buttons.map(b => (
        <button
          key={b.key}
          type="button"
          ref={el => {
            if (el) refs.current.set(b.key, el);
            else refs.current.delete(b.key);
          }}
          class={b.text ? 'btn small back-to-position' : 'btn ghost icon'}
          aria-label={b.text ? undefined : b.label}
          title={b.title ?? b.label}
          aria-disabled={b.disabled ? 'true' : undefined}
          tabIndex={b.key === tabKey ? 0 : -1}
          onFocus={() => setFocusKey(b.key)}
          onClick={e => {
            if (b.disabled) return;
            if (b.key === 'root' && e.currentTarget === document.activeElement) {
              focusAfter.current = 'forward';
              setFocusKey('forward');
            }
            b.run();
          }}
        >
          {b.icon ? <Icon name={b.icon} size={18} /> : null}
          {b.text ?? null}
        </button>
      ))}
    </div>
  );
}
