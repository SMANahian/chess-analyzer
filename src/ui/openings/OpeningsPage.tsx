// Openings (#/openings): your own games as an opening explorer (no engine), laid out like every board
// page: your openings left of the board, the line and ‹ › under it, the moves from here right of it.
// The address holds the side and the line: `?side=white|black&moves=e2e4,c7c5`.
import type { JSX } from 'preact';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { sanOf, START_FEN } from '../../core/chess';
import { lineStats, mainLine, movesAfter } from '../../core/openingTree';
import type { Color } from '../../core/types';
import * as store from '../../state/store';
import { Board } from '../components/Board';
import { BoardPage, LineNav, PageHead } from '../components/BoardPage';
import { Segmented } from '../components/forms';
import { isShortcut } from '../components/gestures';
import { lastMoveLabel } from '../components/leakView';
import { LineView } from '../components/LineView';
import { href, navigate, type PageProps } from '../router';
import { useBoardSound } from '../sound';
import '../styles/openings.css';
import { Families } from './Families';
import { MovesCard } from './MovesCard';
import { boardLabel, explorerLine, keepLine, movesParam, nextStep, parseMoves, sideOf, stepAnnouncement } from './openingsView';
import { useOpeningBook } from './useOpeningBook';

const SIDES = [
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
] as const;

/** `#/openings?side=white&moves=e2e4,c7c5`, commas left as they are so the line reads in the address bar. */
function openingsHref(side: Color, path: readonly string[]): string {
  const moves = movesParam(path);
  return `${href('openings', undefined, { side })}${moves ? `&moves=${moves}` : ''}`;
}

export default function OpeningsPage({ route }: PageProps): JSX.Element {
  const games = store.games.value;
  const s = store.settings.value;
  const sound = useBoardSound();
  const side = sideOf(route.query.side, games);
  const moves = route.query.moves;
  const { path, fens, keys } = useMemo(() => explorerLine(parseMoves(moves)), [moves]);
  const fen = fens[fens.length - 1] ?? START_FEN;
  const [bookState, retryBook] = useOpeningBook();
  const book = bookState === null ? undefined : 'book' in bookState ? bookState.book : null;
  const named = book ? book.nameForKeys(keys) : undefined;
  const next = useMemo(() => movesAfter(games, side, path), [games, side, path]);
  const stats = useMemo(() => lineStats(games, side, path), [games, side, path]);
  const played = useMemo(() => games.some(g => g.color === side), [games, side]);

  // The line under the board is the one walked so far, so › goes forward along it again after ‹.
  const kept = useRef<{ side: Color; line: readonly string[] }>({ side, line: path });
  if (kept.current.side !== side) kept.current = { side, line: path };
  else kept.current.line = keepLine(kept.current.line, path);
  const line = kept.current.line;

  const lineHref = (to: readonly string[]): string => openingsHref(side, to);
  const go = (to: readonly string[]): void => navigate(lineHref(to), { replace: true });
  const play = (uci: string): void => {
    sound.unlock();
    sound.play(sanOf(fen, uci) || uci);
    go([...path, uci]);
  };
  const step = nextStep(line, path, next[0]?.uci);
  const back = path.length > 0 ? () => go(path.slice(0, -1)) : null;
  const forward = step ? () => go([...path, step]) : null;
  const toEnd = (): void => {
    const rest = line.length > path.length ? line.slice(path.length) : mainLine(games, side, path);
    if (rest.length > 0) go([...path, ...rest]);
  };

  // ← → step along the line and Home End go to its ends, anywhere on the page but in a field or a dialog.
  const steps = useRef({ back, forward, toEnd, toStart: () => go([]) });
  steps.current = { back, forward, toEnd, toStart: () => go([]) };
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.shiftKey || !isShortcut(e)) return;
      const k = steps.current;
      if (e.key === 'ArrowLeft') k.back?.();
      else if (e.key === 'ArrowRight') k.forward?.();
      else if (e.key === 'Home') k.toStart();
      else if (e.key === 'End') k.toEnd();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Screen readers hear each step (nothing on arrival).
  const pathKey = path.join(',');
  const seenKey = useRef(pathKey);
  const stepped = useRef(false);
  if (seenKey.current !== pathKey) {
    seenKey.current = pathKey;
    stepped.current = true;
  }

  const title = path.length === 0 ? 'Starting position' : (named?.name ?? lastMoveLabel(path) ?? 'Unnamed line');

  return (
    <BoardPage
      side={
        <>
          <PageHead title="Openings">
            <Segmented<Color> label="Side" hideLabel options={SIDES} value={side} onChange={c => navigate(openingsHref(c, []), { replace: true })} />
          </PageHead>
          <Families key={side} side={side} book={book} current={named?.name} lineHref={lineHref} onGo={go} onRetry={retryBook} />
        </>
      }
      board={
        <>
          <Board
            fen={fen}
            orientation={side}
            interactive
            steps
            onMove={play}
            lastMove={path[path.length - 1]}
            coordinates={s.coordinates}
            showDests={s.showDests}
            highlightLastMove={s.highlightLastMove}
            label={boardLabel(path, fen)}
          />
          <div class="line-row">
            {line.length > 0 ? (
              <LineView label="Moves" startFen={START_FEN} ucis={line} current={path.length - 1} maxPlies={line.length} onSelect={i => go(line.slice(0, i + 1))} />
            ) : (
              <span>Starting position</span>
            )}
            <LineNav onPrev={back} onNext={forward} />
          </div>
          <p class="sr-only" aria-live="polite">
            {stepped.current ? stepAnnouncement(named?.name, path, fen, stats.games, stats.score) : ''}
          </p>
        </>
      }
      panel={
        played ? (
          <MovesCard side={side} path={path} fen={fen} posKey={keys[keys.length - 1] ?? ''} title={title} eco={named?.eco} lineHref={lineHref} onPlay={play} />
        ) : null
      }
    />
  );
}
