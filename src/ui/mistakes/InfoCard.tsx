// The card under the board (OM .departure-info): how often you played it, the heading (or the Learn
// result), Type a move, what it costs, your move and the better ones (each shows its line on the board)
// and Practice this position. The Scout report shows their move and its punishment instead.
import type { JSX } from 'preact';
import type { Color, Mistake, PositionEval } from '../../core/types';
import { SNOOZE_DAYS, type StatusAction } from '../components/leakActions';
import { EvalChip } from '../components/EvalChip';
import { colorName, moveLabel, sideToMove } from '../components/format';
import { copyText, runAction } from '../components/hooks';
import { usedKeyboardLast } from '../components/keyboard';
import { ALT_LINE_PREFIX, lichessAnalysisUrl, type LeakTab } from '../components/leakView';
import type { LineCursor } from '../components/LineView';
import { MoreMenu, type MoreMenuItem } from '../components/MoreMenu';
import { MoveInput } from '../components/MoveInput';
import { href } from '../router';
import { unlockForSession } from '../sound';
import { opposite, type BoardModel } from './boardModel';
import { alsoFine, checkedTip, costText, gamesLinkText, learnHeading, learnWrongText, statusBanner, type LearnMove } from './mistakesView';

export const INFO_TITLE_ID = 'mistake-info-title';

export interface LearnResult {
  key: string;
  kind: LearnMove;
  uci: string;
}

export function focusGamesCard(): void {
  const el = document.getElementById('mistake-games');
  if (!el) return;
  el.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  el.focus({ preventScroll: true });
}

interface CommonProps {
  m: Mistake;
  model: BoardModel;
  /** Games with the habit and games reaching the position (under the filters). */
  k: number;
  n: number;
  cursor: LineCursor;
  learn: LearnResult | null;
  /** The board takes a move (Learn, at the position). */
  playable: boolean;
  onMove(uci: string): void;
}

export interface SelfInfoProps extends CommonProps {
  /** The mistake's bucket (tabOf), null for a dormant one. */
  bucket: LeakTab | null;
  now: number;
  evals: PositionEval | undefined;
  onStatus(action: StatusAction, viaKeyboard: boolean): void;
}

export interface ScoutInfoProps extends CommonProps {
  profileId: string;
}

/** The heading (or the Learn result) and Type a move: the part a Learn move changes. */
function LearnHead({ model, learn, playable, onMove }: Pick<CommonProps, 'model' | 'learn' | 'playable' | 'onMove'>): JSX.Element {
  const scout = model.subject === 'scout';
  const heading = learn ? learnHeading(learn.kind, model.rootFen, learn.uci, scout) : `${colorName(sideToMove(model.rootFen))} to move`;
  return (
    <>
      <div class="info-title" aria-live="polite">
        <h2 id={INFO_TITLE_ID} tabIndex={-1}>
          {heading}
        </h2>
        {learn?.kind === 'other' ? <p class="learn-wrong">{learnWrongText(model.rootFen, learn.uci)}</p> : null}
      </div>
      {model.learn ? (
        <details class="type-move">
          <summary>Type a move</summary>
          <MoveInput fen={model.rootFen} onSubmit={onMove} disabled={!playable} />
        </details>
      ) : null}
    </>
  );
}

function GamesLink({ k, n }: { k: number; n: number }): JSX.Element {
  return (
    <button type="button" class="link games-link" onClick={focusGamesCard}>
      {gamesLinkText(k, n)}
    </button>
  );
}

interface MoveButtonProps {
  fen: string;
  uci: string;
  /** The cursor line it shows ('best', 'played', `alt:<uci>`). */
  line: string;
  tone: 'best' | 'habit';
  cursor: LineCursor;
  /** "→" after the move: it leads somewhere better. */
  arrow?: boolean;
}

/** A move that shows its line on the board; pressed while the board is in that line (pressing again goes back). */
function MoveButton({ fen, uci, line, tone, cursor, arrow = false }: MoveButtonProps): JSX.Element {
  const on = cursor.cursor?.line === line;
  return (
    <button type="button" class={`move-link move-${tone}`} aria-pressed={on} onClick={() => (on ? cursor.toRoot() : cursor.select(line, 0))}>
      {moveLabel(fen, uci)}
      {arrow ? <span aria-hidden="true"> →</span> : null}
    </button>
  );
}

const Times = ({ k }: { k: number }): JSX.Element => (
  <span class="times">
    <span aria-hidden="true">×{k}</span>
    <span class="sr-only">{k === 1 ? 'once' : `${k} times`}</span>
  </span>
);

/** Your mistake. */
export function SelfInfoCard({ m, model, k, n, cursor, learn, playable, onMove, bucket, now, evals, onStatus }: SelfInfoProps): JSX.Element {
  const side = sideToMove(m.fen);
  const banner = statusBanner(m, now);
  const active = bucket === 'active';
  const hint = m.kind === 'book' || m.confidence === 'low';
  const others = alsoFine(m);
  const keyboard = (): boolean => usedKeyboardLast();
  const items: MoreMenuItem[] = [
    ...(active
      ? [
          { label: 'Mark mastered', onSelect: () => onStatus('mastered', keyboard()) },
          ...(hint ? [] : [{ label: 'It’s my repertoire', onSelect: () => onStatus('repertoire', keyboard()) }]),
          { label: `Snooze ${SNOOZE_DAYS} days`, onSelect: () => onStatus('snooze', keyboard()) },
        ]
      : bucket
        ? [{ label: 'Restore', onSelect: () => onStatus('restore', keyboard()) }]
        : []),
    ...fenItems(m.fen, m.color, bucket !== null),
  ];
  return (
    <section class="card info-card" aria-labelledby={INFO_TITLE_ID}>
      <div class="info-head">
        <GamesLink k={k} n={n} />
        <MoreMenu items={items} />
      </div>
      {banner ? (
        <p class="info-status">
          {banner}
          {bucket && !active ? (
            <button type="button" class="btn xs" onClick={e => onStatus('restore', e.detail === 0)}>
              Restore
            </button>
          ) : null}
        </p>
      ) : null}
      <LearnHead model={model} learn={learn} playable={playable} onMove={onMove} />
      <p class="info-facts" title={checkedTip(m, now)}>
        {costText(m)}
      </p>
      <dl class="info-moves">
        <div>
          <dt>You play</dt>
          <dd>
            <MoveButton fen={m.fen} uci={m.move} line="played" tone="habit" cursor={cursor} />
            <Times k={k} />
            <EvalChip score={m.scorePlayed} sideToMove={side} viewer={m.color} />
          </dd>
        </div>
        <div>
          <dt>Better</dt>
          <dd>
            <MoveButton fen={m.fen} uci={m.bestMove} line="best" tone="best" cursor={cursor} arrow />
            <EvalChip score={m.scoreBest} sideToMove={side} viewer={m.color} />
          </dd>
        </div>
        {others.length > 0 ? (
          <div>
            <dt>Also fine</dt>
            <dd>
              {others.map(u => {
                const score = evals?.moves[u]?.score;
                return (
                  <span class="info-alt" key={u}>
                    <MoveButton fen={m.fen} uci={u} line={`${ALT_LINE_PREFIX}${u}`} tone="best" cursor={cursor} />
                    {score ? <EvalChip score={score} sideToMove={side} viewer={m.color} /> : null}
                  </span>
                );
              })}
            </dd>
          </div>
        ) : null}
      </dl>
      <div class="info-actions">
        <a class="btn block" href={href('train', undefined, { leak: m.shortId, from: 'leaks' })} onClick={unlockForSession}>
          Practice this position
        </a>
        {hint && active ? (
          <button type="button" class="btn subtle block" onClick={e => onStatus('repertoire', e.detail === 0)}>
            It’s my repertoire
          </button>
        ) : null}
      </div>
    </section>
  );
}

function fenItems(fen: string, color: Color, separator: boolean): MoreMenuItem[] {
  return [
    { label: 'Copy FEN', separatorBefore: separator, onSelect: () => void runAction(() => copyText(fen), { success: 'FEN copied.' }) },
    { label: 'Open on Lichess', href: lichessAnalysisUrl(fen, color), external: true, onSelect: () => undefined },
  ];
}

/** A scouted player's mistake, from your side. */
export function ScoutInfoCard({ m, model, k, n, cursor, learn, playable, onMove, profileId }: ScoutInfoProps): JSX.Element {
  const r = m.refutation;
  const you = opposite(m.color);
  const others = r ? [...new Set(r.acceptable)].filter(u => u !== r.bestMove) : [];
  return (
    <section class="card info-card" aria-labelledby={INFO_TITLE_ID}>
      <div class="info-head">
        <GamesLink k={k} n={n} />
        <MoreMenu items={fenItems(r ? r.fen : m.fen, you, false)} />
      </div>
      <LearnHead model={model} learn={learn} playable={playable} onMove={onMove} />
      <dl class="info-moves">
        <div>
          <dt>They play</dt>
          <dd>
            <span class="move move-theirs">{moveLabel(m.fen, m.move)}</span>
            <Times k={k} />
          </dd>
        </div>
        {r ? (
          <div>
            <dt>Punish with</dt>
            <dd>
              <MoveButton fen={r.fen} uci={r.bestMove} line="best" tone="best" cursor={cursor} arrow />
              <EvalChip score={r.score} sideToMove={sideToMove(r.fen)} viewer={you} />
            </dd>
          </div>
        ) : null}
        {r && others.length > 0 ? (
          <div>
            <dt>Also good</dt>
            <dd>
              {others.map(u => (
                <MoveButton key={u} fen={r.fen} uci={u} line={`${ALT_LINE_PREFIX}${u}`} tone="best" cursor={cursor} />
              ))}
            </dd>
          </div>
        ) : null}
      </dl>
      {r ? (
        <div class="info-actions">
          <a class="btn block" href={href('train', undefined, { scout: profileId, leak: m.shortId, from: 'scout' })} onClick={unlockForSession}>
            Drill this position
          </a>
        </div>
      ) : (
        <p class="info-facts">Punishment not computed yet.</p>
      )}
    </section>
  );
}
