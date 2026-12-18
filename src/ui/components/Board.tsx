// Chessboard: a thin Preact wrapper around @lichess-org/chessground, driven by props.
// Moves leave as standard UCI (castling e1g1, promotions e7e8n) via core/chess. Under-promotions go
// through a picker. A controller (via `controller` ref) replays lines with animation and resets the board.
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { DrawBrush, DrawBrushes, DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type { Role, SquareName } from 'chessops/types';
import type { JSX, Ref } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { groundDests, moveFromGround, needsPromotion, playUci, posFromFen, sanOf } from '../../core/chess';
import type { Color } from '../../core/types';
import { prefersReducedMotion } from './hooks';
import { Icon } from './Icon';
import { PromotionPicker } from './PromotionPicker';

/**
 * Arrow meanings (spec §5.6): best = the better move (green), habit = the user's move (blue, dashed),
 * theirs = the opponent's or a scouted player's move (amber, dashed); green, red, blue and yellow are
 * the plain chessground colors (user drawing). There is no orange.
 */
export type ArrowColor = 'best' | 'habit' | 'theirs' | 'green' | 'red' | 'blue' | 'yellow';

export const ARROW_COLORS: readonly ArrowColor[] = ['best', 'habit', 'theirs', 'green', 'red', 'blue', 'yellow'];

/**
 * Literal colors: SVG attributes cannot read CSS variables. Every ArrowColor needs a brush (chessground
 * throws on an unknown brush name). The dashes of habit and theirs are static CSS keyed on the markers.
 * board.css shows the shapes layer at full opacity (chessground dims it to .6), so each brush carries its
 * real opacity: best and habit as in OpenMoves, the hand-drawn colors .6 (chessground's look).
 */
export const BRUSHES: DrawBrushes & Readonly<Record<ArrowColor, DrawBrush>> = {
  green: { key: 'g', color: '#15781B', opacity: 0.6, lineWidth: 10 },
  red: { key: 'r', color: '#882020', opacity: 0.6, lineWidth: 10 },
  blue: { key: 'b', color: '#003088', opacity: 0.6, lineWidth: 10 },
  yellow: { key: 'y', color: '#e68f00', opacity: 0.6, lineWidth: 10 },
  best: { key: 'best', color: '#15781b', opacity: 0.8, lineWidth: 10 },
  habit: { key: 'habit', color: '#2354ad', opacity: 0.85, lineWidth: 10 },
  theirs: { key: 'theirs', color: '#855006', opacity: 0.85, lineWidth: 10 },
};

export interface BoardArrow {
  from: SquareName;
  to: SquareName;
  color: ArrowColor;
}

/** Arrow for a standard UCI move ('e1g1' points the king at g1), or undefined for junk. */
export function arrowFromUci(uci: string | undefined, color: ArrowColor): BoardArrow | undefined {
  if (!uci || !/^[a-h][1-8][a-h][1-8]/.test(uci)) return undefined;
  return { from: uci.slice(0, 2) as SquareName, to: uci.slice(2, 4) as SquareName, color };
}

export interface Replay {
  /** true when the line played to the end, false when skipped or interrupted. */
  done: Promise<boolean>;
  skip(): void;
}

/** Wait in ms before move `i` (0-based) of `n` is played, or one wait for every move. */
export type ReplayDelay = number | ((i: number, n: number) => number);

export interface BoardController {
  /**
   * Animates `ucis` from `fromFen`, waiting `delay` before each move (default 450 ms); onAutoMove runs
   * for each move shown. With prefers-reduced-motion the final position is shown at once. Tapping the
   * board or the Skip button jumps to the end. `done` resolves when the last move's animation ended.
   * The board stays on the final position, view-only, until a prop changes or reset() is called. To
   * avoid a flash of the props' position, call it from a useLayoutEffect. Props that change during a
   * replay are applied when it ends.
   */
  replayLine(fromFen: string, ucis: readonly string[], delay?: ReplayDelay): Replay;
  /** Re-applies the props (after a rejected move, or to leave a replay's final position). */
  reset(): void;
}

/** A colored square: the trainer's feedback (wrong flash, right destination) and the hint's piece. */
export interface BoardMark {
  square: SquareName;
  tone: 'wrong' | 'right' | 'hint' | 'other';
}

/** none: never focused; programmatic: focus() only (tabindex −1); keyboard: in the Tab order. */
export type BoardFocusTarget = 'none' | 'programmatic' | 'keyboard';

export interface BoardProps {
  fen: string;
  orientation?: Color;
  /** Lets the side to move play (legal moves only). Default false. */
  interactive?: boolean;
  /** Called with standard UCI after a legal user move. The board then shows the move, view-only, until props change. */
  onMove?(uci: string): void;
  arrows?: readonly BoardArrow[];
  /** Standard UCI of the move that led to `fen` (highlighted). */
  lastMove?: string;
  /** Highlight the king of the side to move; default: whether the FEN is check. */
  check?: boolean;
  /** Show a–h / 1–8 inside the edge squares. Default true; toggling never rebuilds the board. */
  coordinates?: boolean;
  /** Accessible description, e.g. "Position after 5…Nc6. You are White, to move." */
  label?: string;
  /** Id of an element that describes the board further (e.g. the moves so far, as text). */
  describedBy?: string;
  /** Default 'none' (or 'keyboard' with the old `focusable`). */
  focusTarget?: BoardFocusTarget;
  /** Old name of focusTarget="keyboard". */
  focusable?: boolean;
  /** The board steps through a line with ← → Home End while focused (sets data-steps; NextButton leaves those keys alone). */
  steps?: boolean;
  /** Focus the board after a user move (the trainer: focus must not stay on a stale button). */
  focusAfterUserMove?: boolean;
  mark?: BoardMark;
  /** Playback speed multiplier: pieces animate in round(220 / speed) ms. Default 1. */
  speed?: number;
  /** Dots on the squares the picked piece can move to. Default true. */
  showDests?: boolean;
  /** Highlight the last move's squares. Default true. */
  highlightLastMove?: boolean;
  /** Each move a replay shows (for sounds); not called when a replay is skipped or shown at once. */
  onAutoMove?(uci: string, san: string): void;
  controller?: Ref<BoardController | null>;
  class?: string;
}

const ANIMATION_MS = 220;
const DEFAULT_PLY_MS = 450;
const TABINDEX: Readonly<Record<BoardFocusTarget, number | undefined>> = { none: undefined, programmatic: -1, keyboard: 0 };

/** Piece animation for a playback speed (0 with reduced motion). */
export const animationMs = (speed = 1): number => Math.round(ANIMATION_MS / (Number.isFinite(speed) && speed > 0 ? speed : 1));

const delayOf = (delay: ReplayDelay, i: number, n: number): number => Math.max(0, typeof delay === 'number' ? delay : delay(i, n));

const squares = (uci: string | undefined): Key[] | undefined =>
  uci && uci.length >= 4 ? [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key] : undefined;

function shapesOf(arrows: readonly BoardArrow[] | undefined): DrawShape[] {
  return (arrows ?? []).map(a => ({ orig: a.from, dest: a.to, brush: a.color }));
}

const marksOf = (mark: BoardMark | undefined): Map<Key, string> =>
  mark ? new Map([[mark.square as Key, `feedback-${mark.tone}`]]) : new Map();

interface PendingPromotion {
  orig: SquareName;
  dest: SquareName;
  color: Color;
}

export function Board(props: BoardProps): JSX.Element {
  const { fen, orientation = 'white', interactive = false, lastMove, check, arrows, coordinates = true, label, mark } = props;
  const { speed = 1, showDests = true, highlightLastMove = true } = props;
  const focusTarget: BoardFocusTarget = props.focusTarget ?? (props.focusable ? 'keyboard' : 'none');
  const rootRef = useRef<HTMLDivElement>(null);
  const groundRef = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const replay = useRef<{ skip(): void } | null>(null);
  const syncAfterReplay = useRef(false);
  const [replaying, setReplaying] = useState(false);
  const [promotion, setPromotion] = useState<PendingPromotion | null>(null);
  const shownOrientation = useRef<Color>(orientation);

  /** Applies the current props to chessground. */
  const sync = (): void => {
    const ground = api.current;
    if (!ground) return;
    const p = propsRef.current;
    const pos = posFromFen(p.fen);
    const canMove = (p.interactive ?? false) && pos !== undefined && !pos.isEnd();
    const orient = p.orientation ?? 'white';
    ground.set({
      fen: p.fen,
      orientation: orient,
      turnColor: pos?.turn ?? 'white',
      check: p.check ?? pos?.isCheck() ?? false,
      lastMove: squares(p.lastMove),
      movable: { color: canMove ? pos.turn : undefined, dests: canMove ? groundDests(pos) : new Map(), showDests: p.showDests ?? true },
      highlight: { lastMove: p.highlightLastMove ?? true, check: true, custom: marksOf(p.mark) },
      animation: { enabled: !prefersReducedMotion(), duration: animationMs(p.speed) },
      drawable: { autoShapes: shapesOf(p.arrows) },
    });
    if (orient !== shownOrientation.current) {
      shownOrientation.current = orient;
      ground.redrawAll(); // coordinates are laid out per orientation
    }
  };

  const onUserMove = (orig: Key, dest: Key): void => {
    const p = propsRef.current;
    const pos = posFromFen(p.fen);
    if (!pos) return sync();
    if (needsPromotion(pos, orig as SquareName, dest as SquareName)) {
      setPromotion({ orig: orig as SquareName, dest: dest as SquareName, color: pos.turn });
      return;
    }
    finishMove(orig as SquareName, dest as SquareName);
  };

  const finishMove = (orig: SquareName, dest: SquareName, role?: Role): void => {
    const p = propsRef.current;
    const pos = posFromFen(p.fen);
    const uci = pos ? moveFromGround(pos, orig, dest, role) : undefined;
    const after = uci ? playUci(p.fen, uci) : undefined;
    if (!uci || !after) return sync();
    const next = posFromFen(after);
    // Show the position after the move (also replaces the pawn chessground leaves on the last rank).
    api.current?.set({
      fen: after,
      turnColor: next?.turn,
      check: next?.isCheck() ?? false,
      lastMove: squares(uci),
      movable: { color: undefined, dests: new Map() },
      drawable: { autoShapes: [] },
    });
    if (p.focusAfterUserMove) rootRef.current?.focus({ preventScroll: true });
    p.onMove?.(uci);
  };

  // Mount chessground once (layout effect: before paint, and before a parent's layout effect replays).
  useLayoutEffect(() => {
    const el = groundRef.current;
    if (!el) return;
    const p = propsRef.current;
    const config: Config = {
      // Always drawn; [data-coordinates=false] hides them, so the setting never rebuilds the board.
      coordinates: true,
      coordinatesOnSquares: false,
      animation: { enabled: !prefersReducedMotion(), duration: animationMs(p.speed) },
      highlight: { lastMove: p.highlightLastMove ?? true, check: true, custom: marksOf(p.mark) },
      movable: { free: false, showDests: p.showDests ?? true, rookCastle: false, events: { after: (o, d) => onUserMove(o, d) } },
      premovable: { enabled: false },
      draggable: { enabled: true, showGhost: true },
      selectable: { enabled: true },
      drawable: { enabled: true, visible: true, brushes: BRUSHES },
      disableContextMenu: true,
    };
    api.current = Chessground(el, config);
    sync();
    return () => {
      replay.current?.skip();
      // A queued chessground frame can outlive the element: don't draw shapes against zero-sized bounds.
      if (api.current?.state.drawable.autoShapes.length) api.current.setAutoShapes([]);
      api.current?.destroy();
      api.current = null;
      el.innerHTML = ''; // destroy() leaves the DOM
    };
    // Mounted once: handlers read the latest props through propsRef.
  }, []);

  const arrowsKey = (arrows ?? []).map(a => `${a.from}${a.to}${a.color}`).join(',');
  const markKey = mark ? `${mark.square}:${mark.tone}` : '';
  const positionKey = `${fen}|${orientation}|${interactive}|${lastMove ?? ''}|${check ?? ''}`;
  const shownPosition = useRef(positionKey);
  useEffect(() => {
    // During a replay the new props are applied when it ends.
    if (replay.current) {
      syncAfterReplay.current = true;
      return;
    }
    // A new position drops a piece still held or picked on the old one (OpenMoves does the same).
    if (positionKey !== shownPosition.current) {
      shownPosition.current = positionKey;
      api.current?.cancelMove();
    }
    setPromotion(null);
    sync();
  }, [fen, orientation, interactive, lastMove, check, arrowsKey]);
  useEffect(() => {
    // Display options only: the position and any replay stay as they are.
    api.current?.set({
      movable: { showDests },
      highlight: { lastMove: highlightLastMove, check: true, custom: marksOf(propsRef.current.mark) },
      animation: { enabled: !prefersReducedMotion(), duration: animationMs(speed) },
    });
  }, [markKey, showDests, highlightLastMove, speed]);

  const controller: BoardController = {
    replayLine(fromFen, ucis, delay = DEFAULT_PLY_MS) {
      replay.current?.skip();
      syncAfterReplay.current = false;
      return startReplay(fromFen, ucis, delay);
    },
    reset() {
      replay.current?.skip();
      setPromotion(null);
      sync();
    },
  };
  useLayoutEffect(() => assignRef(props.controller, controller));
  useLayoutEffect(() => () => assignRef(props.controller, null), [props.controller]);

  function startReplay(fromFen: string, ucis: readonly string[], delay: ReplayDelay): Replay {
    const frames = replayFrames(fromFen, ucis);
    const moves = frames.length - 1;
    const ground = api.current;
    const show = (f: Frame): void =>
      ground?.set({ fen: f.fen, turnColor: f.turn, check: f.check, lastMove: squares(f.lastMove), movable: { color: undefined, dests: new Map() } });
    const last = frames[frames.length - 1];
    if (!ground || !last) return { done: Promise.resolve(true), skip: () => undefined };
    ground.set({ drawable: { autoShapes: [] } });
    if (prefersReducedMotion() || frames.length === 1) {
      show(last);
      return { done: Promise.resolve(true), skip: () => undefined };
    }
    show(frames[0]!);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let resolve: (complete: boolean) => void = () => undefined;
    const done = new Promise<boolean>(r => (resolve = r));
    const finish = (complete: boolean): void => {
      clearTimeout(timer);
      if (replay.current === handle) replay.current = null;
      setReplaying(false);
      if (syncAfterReplay.current) {
        syncAfterReplay.current = false;
        sync();
      }
      resolve(complete);
    };
    const handle = {
      skip: (): void => {
        if (replay.current !== handle) return;
        show(last);
        finish(false);
      },
    };
    // Frame i + 1 is the position after move i; the last move gets time to finish animating.
    const step = (i: number): void => {
      const frame = frames[i + 1];
      if (!frame) return finish(true);
      show(frame);
      if (frame.lastMove) propsRef.current.onAutoMove?.(frame.lastMove, frame.san ?? frame.lastMove);
      timer = setTimeout(() => step(i + 1), i + 1 < moves ? delayOf(delay, i + 1, moves) : animationMs(propsRef.current.speed));
    };
    replay.current = handle;
    setReplaying(true);
    timer = setTimeout(() => step(0), delayOf(delay, 0, moves));
    return { done, skip: handle.skip };
  }

  const pickPromotion = (role: Role | null): void => {
    const pending = promotion;
    setPromotion(null);
    // The picker's buttons had focus and are about to go: hand it back to the board (when it takes focus).
    const root = rootRef.current;
    if (root?.hasAttribute('tabindex') && root.contains(document.activeElement)) root.focus({ preventScroll: true });
    if (!pending || !role) return sync();
    finishMove(pending.orig, pending.dest, role);
  };

  return (
    <div
      ref={rootRef}
      class={`board${replaying ? ' is-replaying' : ''}${props.class ? ` ${props.class}` : ''}`}
      role="group"
      aria-label={label ?? 'Chess board'}
      aria-describedby={props.describedBy}
      tabIndex={TABINDEX[focusTarget]}
      data-steps={props.steps ? '' : undefined}
      data-coordinates={String(coordinates)}
    >
      <div class="board-ground" ref={groundRef} />
      {promotion ? <PromotionPicker {...promotion} orientation={orientation} onPick={pickPromotion} /> : null}
      {replaying ? (
        <button type="button" class="board-skip" onClick={() => replay.current?.skip()} aria-label="Skip the replay">
          <span class="board-skip-hit" aria-hidden="true" />
          <span class="board-skip-chip">
            Skip <Icon name="skip" size={16} />
          </span>
        </button>
      ) : null}
    </div>
  );
}

export interface Frame {
  fen: string;
  turn: Color;
  check: boolean;
  /** The move that led here (standard UCI), and its SAN. */
  lastMove?: string;
  san?: string;
}

/** Positions of a replay: the start, then after each move. Stops at the first illegal move. */
export function replayFrames(fromFen: string, ucis: readonly string[]): Frame[] {
  const start = posFromFen(fromFen);
  if (!start) return [];
  const frames: Frame[] = [{ fen: fromFen, turn: start.turn, check: start.isCheck() }];
  let fen = fromFen;
  for (const uci of ucis) {
    const next = playUci(fen, uci);
    const pos = next ? posFromFen(next) : undefined;
    if (!next || !pos) break;
    frames.push({ fen: next, turn: pos.turn, check: pos.isCheck(), lastMove: uci, san: sanOf(fen, uci) });
    fen = next;
  }
  return frames;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T): void {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
}
