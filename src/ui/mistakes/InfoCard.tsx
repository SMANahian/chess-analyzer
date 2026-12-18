// The info card beside the board (spec §4.5.5; OM .departure-info): badges, the Learn heading and move
// entry, your move and the better one with their lines, one facts line, and the actions. The Scout
// report shows their move and its punishment instead (spec §4.7).
import type { JSX } from 'preact';
import type { Color, Mistake, PositionEval } from '../../core/types';
import { SNOOZE_DAYS, type StatusAction } from '../components/leakActions';
import { EvalChip } from '../components/EvalChip';
import { colorName, moveLabel, sideToMove } from '../components/format';
import { copyText, runAction } from '../components/hooks';
import { usedKeyboardLast } from '../components/keyboard';
import { lichessAnalysisUrl, outcomeBadge, type LeakTab } from '../components/leakView';
import { LineView, type LineCursor } from '../components/LineView';
import { MoreMenu, type MoreMenuItem } from '../components/MoreMenu';
import { MoveInput } from '../components/MoveInput';
import { SeverityBadge } from '../components/SeverityPill';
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

const grade = (m: Pick<Mistake, 'severity' | 'confidence'>): 'bad' | 'dubious' =>
  m.confidence === 'low' || m.severity === 'inaccuracy' ? 'dubious' : 'bad';

/** The heading (or the Learn result) and the move entry: the part a Learn move changes. */
function LearnHead({ model, learn, playable, onMove }: Pick<CommonProps, 'model' | 'learn' | 'playable' | 'onMove'>): JSX.Element {
  const scout = model.subject === 'scout';
  const heading = learn ? learnHeading(learn.kind, model.rootFen, learn.uci, scout) : `${colorName(sideToMove(model.rootFen))} to move`;
  return (
    <>
      <div class="info-title" aria-live="polite">
        <h2 id={INFO_TITLE_ID} tabIndex={-1}>
          {heading}
        </h2>
        {learn?.kind === 'other' ? <span class="learn-wrong">{learnWrongText(model.rootFen, learn.uci)}</span> : null}
      </div>
      {model.learn ? <MoveInput fen={model.rootFen} onSubmit={onMove} disabled={!playable} /> : null}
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

const lineCurrent = (cursor: LineCursor, line: string): number | undefined => (cursor.cursor?.line === line ? cursor.cursor.index : undefined);

/** Your mistake (spec §4.5.5). */
export function SelfInfoCard({ m, model, k, n, cursor, learn, playable, onMove, bucket, now, evals, onStatus }: SelfInfoProps): JSX.Element {
  const side = sideToMove(m.fen);
  const outcome = outcomeBadge(m);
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
    <section class="card mistake-info" aria-labelledby={INFO_TITLE_ID}>
      {banner ? (
        <div class={`status-banner${m.status === 'mastered' ? ' is-good' : ''}`}>
          <span>{banner}</span>
          {bucket && !active ? (
            <button type="button" class="btn small" onClick={e => onStatus('restore', e.detail === 0)}>
              Restore
            </button>
          ) : null}
        </div>
      ) : null}
      <div class="info-badges">
        <SeverityBadge mistake={m} />
        {outcome ? <span class={`outcome outcome-${outcome.tone}`}>{outcome.text}</span> : null}
        <GamesLink k={k} n={n} />
      </div>
      <LearnHead model={model} learn={learn} playable={playable} onMove={onMove} />
      <div class="info-moves">
        <div class="info-row">
          <span class="info-label">You play</span>
          <strong class="move move-habit">{moveLabel(m.fen, m.move)}</strong>
          <span class="times">
            <span aria-hidden="true">×{k}</span>
            <span class="sr-only">{k === 1 ? 'once' : `${k} times`}</span>
          </span>
          <EvalChip score={m.scorePlayed} sideToMove={side} viewer={m.color} grade={grade(m)} />
        </div>
        <div class="info-line">
          <LineView
            label="After your move"
            startFen={m.fen}
            ucis={model.lines.played?.ucis ?? [m.move]}
            lead="habit"
            maxPlies={10}
            current={lineCurrent(cursor, 'played')}
            onSelect={i => cursor.select('played', i)}
          />
        </div>
        <div class="info-row">
          <span class="info-label">Better</span>
          <strong class="move move-best">{moveLabel(m.fen, m.bestMove)}</strong>
          <EvalChip score={m.scoreBest} sideToMove={side} viewer={m.color} grade="best" />
        </div>
        <div class="info-line">
          <LineView
            label="Better line"
            startFen={m.fen}
            ucis={model.lines.best?.ucis ?? [m.bestMove]}
            lead="best"
            maxPlies={10}
            current={lineCurrent(cursor, 'best')}
            onSelect={i => cursor.select('best', i)}
          />
        </div>
        {others.length > 0 ? (
          <div class="info-row">
            <span class="info-label">Also fine</span>
            {others.map(u => {
              const score = evals?.moves[u]?.score;
              return (
                <span class="info-alt" key={u}>
                  <strong class="move move-best">{moveLabel(m.fen, u)}</strong>
                  {score ? <EvalChip score={score} sideToMove={side} viewer={m.color} grade="best" /> : null}
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
      <p class="info-facts" title={checkedTip(m, now)}>
        {costText(m)}
      </p>
      <div class="info-actions">
        <a class="btn practice" href={href('train', undefined, { leak: m.shortId, from: 'leaks' })} onClick={unlockForSession}>
          Practice this position
        </a>
        {hint && active ? (
          <button type="button" class="btn" onClick={e => onStatus('repertoire', e.detail === 0)}>
            It’s my repertoire
          </button>
        ) : null}
        <MoreMenu items={items} />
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

/** A scouted player's mistake, from your side (spec §4.7). */
export function ScoutInfoCard({ m, model, k, n, cursor, learn, playable, onMove, profileId }: ScoutInfoProps): JSX.Element {
  const r = m.refutation;
  const you = opposite(m.color);
  const their = moveLabel(m.fen, m.move);
  const others = r ? [...new Set(r.acceptable)].filter(u => u !== r.bestMove) : [];
  return (
    <section class="card mistake-info" aria-labelledby={INFO_TITLE_ID}>
      <div class="info-badges">
        <SeverityBadge mistake={m} />
        <GamesLink k={k} n={n} />
      </div>
      <LearnHead model={model} learn={learn} playable={playable} onMove={onMove} />
      <div class="info-moves">
        <div class="info-row">
          <span class="info-label">They play</span>
          <strong class="move move-theirs">{their}</strong>
          <span class="times">
            <span aria-hidden="true">×{k}</span>
            <span class="sr-only">{k === 1 ? 'once' : `${k} times`}</span>
          </span>
        </div>
        {r ? (
          <>
            <div class="info-row">
              <span class="info-label">Punish with</span>
              <strong class="move move-best">{moveLabel(r.fen, r.bestMove)}</strong>
              <EvalChip score={r.score} sideToMove={sideToMove(r.fen)} viewer={you} grade="best" />
            </div>
            <div class="info-line">
              <LineView
                label="Punishment line"
                startFen={r.fen}
                ucis={model.lines.best?.ucis ?? [r.bestMove]}
                lead="best"
                maxPlies={10}
                current={lineCurrent(cursor, 'best')}
                onSelect={i => cursor.select('best', i)}
              />
            </div>
            {others.length > 0 ? (
              <div class="info-row">
                <span class="info-label">Also good</span>
                {others.map(u => (
                  <strong class="move move-best" key={u}>
                    {moveLabel(r.fen, u)}
                  </strong>
                ))}
              </div>
            ) : null}
          </>
        ) : (
          <p class="info-facts">Punishment not computed yet.</p>
        )}
      </div>
      <div class="info-actions">
        {r ? (
          <a class="btn practice" href={href('train', undefined, { scout: profileId, leak: m.shortId, from: 'scout' })} onClick={unlockForSession}>
            Drill this position
          </a>
        ) : null}
        <MoreMenu items={fenItems(r ? r.fen : m.fen, you, false)} />
      </div>
    </section>
  );
}
