// Dev-only component gallery at #/dev (`npm run dev`); never part of the production bundle. It shows the
// shared components of the redesign, kept and new, and is a fixture for checking Board by hand (moves,
// castling, the promotion picker, replays with sounds, arrows and feedback squares). Components that
// write to the database (AnalysisSettings, PgnImport, DeleteAllData, RestoreDialog) and the store-driven
// job surfaces (ProgressCard, JobStatusPill) are left out; their pages show them.
import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { START_FEN, playUci } from '../../core/chess';
import type { SoundSet } from '../../core/types';
import { playMove, previewSounds, unlockAudio } from '../sound';
import { Badge, type BadgeTone } from './Badge';
import { Board, arrowFromUci, type BoardArrow, type BoardController, type BoardMark } from './Board';
import { ConfirmButton, CopyButton } from './buttons';
import { ask, confirm } from './dialogs';
import { EmptyState } from './EmptyState';
import { EvalChip } from './EvalChip';
import { EvalText } from './EvalText';
import { Choice, DropZone, FileButton, RangeField, Segmented, SettingsGroup, Toggle } from './forms';
import { GameLink } from './GameLink';
import { toast } from './hooks';
import { Icon } from './Icon';
import { LineView } from './LineView';
import { Modal, Sheet } from './Modal';
import { MoreMenu } from './MoreMenu';
import { MoveInput } from './MoveInput';
import { NextButton } from './NextButton';
import { Banner } from './Notice';
import { LearnBar, ProgressBar } from './Progress';
import { ScoreBar } from './ScoreBar';
import { ShortcutKeys, openShortcutsDialog } from './ShortcutsDialog';
import { SeverityBadge } from './SeverityPill';
import { Skeleton, SkeletonBoard, SkeletonRows } from './Skeleton';
import { Spinner } from './Spinner';

const POSITIONS = {
  start: START_FEN,
  castle: 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 6 8',
  promotion: '8/4P1k1/8/8/8/8/6K1/8 w - - 0 1',
  blackPromotion: '8/8/8/8/8/8/4p1k1/K7 b - - 0 1',
} as const;
type PositionName = keyof typeof POSITIONS;
const MARKS: readonly (BoardMark['tone'] | 'none')[] = ['none', 'wrong', 'right', 'hint', 'other'];

function BoardLab(): JSX.Element {
  const [name, setName] = useState<PositionName>('start');
  const [fen, setFen] = useState<string>(POSITIONS.start);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [lastMove, setLastMove] = useState<string | undefined>();
  const [coordinates, setCoordinates] = useState(true);
  const [mark, setMark] = useState<BoardMark['tone'] | 'none'>('none');
  const [speed, setSpeed] = useState(1);
  const [log, setLog] = useState<string[]>([]);
  const ctl = useRef<BoardController | null>(null);
  const arrows = [arrowFromUci('g1f3', 'best'), arrowFromUci('f2f4', 'habit'), arrowFromUci('e7e5', 'theirs')].filter(
    (a): a is BoardArrow => !!a,
  );
  const load = (n: PositionName): void => {
    setName(n);
    setFen(POSITIONS[n]);
    setLastMove(undefined);
    setOrientation(n === 'blackPromotion' ? 'black' : 'white');
  };
  const play = (uci: string): void => {
    setLog(l => [...l, uci]);
    const next = playUci(fen, uci);
    if (next) {
      setFen(next);
      setLastMove(uci);
    }
  };
  const replay = (): void => {
    load('start');
    unlockAudio();
    void ctl.current
      ?.replayLine(START_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'], i => (i === 0 ? 300 : 500))
      .done.then(done => setLog(l => [...l, `replay ${done ? 'done' : 'skipped'}`]));
  };
  return (
    <div class="dev-board">
      <div class="dev-board-col">
        <Board
          fen={fen}
          orientation={orientation}
          interactive
          onMove={play}
          lastMove={lastMove}
          arrows={name === 'start' && !lastMove ? arrows : []}
          coordinates={coordinates}
          speed={speed}
          focusTarget="keyboard"
          {...(mark === 'none' ? {} : { mark: { square: 'e4', tone: mark } })}
          onAutoMove={(_uci, san) => void playMove(san)}
          controller={ctl}
          label="Test board"
        />
      </div>
      <div class="stack">
        <Segmented<PositionName>
          label="Position"
          options={[
            { value: 'start', label: 'Start' },
            { value: 'castle', label: 'Castling' },
            { value: 'promotion', label: 'Promote' },
            { value: 'blackPromotion', label: 'Black promotes' },
          ]}
          value={name}
          onChange={load}
        />
        <Choice<string>
          label="Feedback square on e4"
          value={mark}
          options={MARKS.map(m => ({ value: m, label: m }))}
          onChange={v => setMark(MARKS.find(m => m === v) ?? 'none')}
        />
        <RangeField label="Playback speed" min={0.5} max={2} step={0.25} value={speed} onChange={setSpeed} format={v => `${v}×`} />
        <Toggle label="Coordinates" checked={coordinates} onChange={setCoordinates} />
        <div class="row">
          <button type="button" class="btn small" onClick={() => setOrientation(o => (o === 'white' ? 'black' : 'white'))}>
            <Icon name="flip" size={16} /> Flip
          </button>
          <button type="button" class="btn small" onClick={replay}>
            <Icon name="replay" size={16} /> Replay Italian
          </button>
          <button type="button" class="btn small" onClick={() => ctl.current?.reset()}>
            Reset
          </button>
        </div>
        <MoveInput fen={fen} onSubmit={play} compact />
        <p class="note">
          Moves: <code>{log.join(' ')}</code>
        </p>
      </div>
    </div>
  );
}

const BADGE_TONES: readonly BadgeTone[] = ['new', 'due', 'neutral', 'danger', 'good', 'outline'];
const CHIPS = ['All', 'White', 'Black', 'Blunders'] as const;
const ITALIAN = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6'];

function Chips(): JSX.Element {
  const [chip, setChip] = useState<(typeof CHIPS)[number]>('All');
  return (
    <div class="row" role="group" aria-label="Filter">
      {CHIPS.map(c => (
        <button key={c} type="button" class={`chip${c === chip ? ' on' : ''}`} aria-pressed={c === chip} onClick={() => setChip(c)}>
          {c}
        </button>
      ))}
    </div>
  );
}

function Lines(): JSX.Element {
  const [current, setCurrent] = useState<number | undefined>(2);
  return (
    <div class="stack-sm">
      <LineView startFen={START_FEN} ucis={ITALIAN} current={current} onSelect={setCurrent} lead="best" label="Best line" />
      <LineView startFen={START_FEN} ucis={['f2f4', 'e7e5', 'f4e5']} lead="habit" label="Your habit" />
    </div>
  );
}

export default function Gallery(): JSX.Element {
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<'quick' | 'standard' | 'thorough'>('standard');
  const [on, setOn] = useState(true);
  const [n, setN] = useState(20);
  const [games, setGames] = useState(1000);
  const [soundSet, setSoundSet] = useState<SoundSet>('standard');
  const [answer, setAnswer] = useState('');
  const [sheet, setSheet] = useState(false);
  return (
    <div class="dev-gallery stack">
      <div class="hero">
        <h1>Component gallery</h1>
        <p class="page-sub">Shared components of the redesign (development only).</p>
      </div>

      <section class="card stack">
        <h2>Buttons and links</h2>
        <div class="row">
          <button type="button" class="btn">
            Default
          </button>
          <button type="button" class="btn primary">
            Primary
          </button>
          <button type="button" class="btn ghost">
            Ghost
          </button>
          <button type="button" class="btn danger">
            Danger
          </button>
          <button type="button" class="btn danger-outline">
            Danger outline
          </button>
          <button type="button" class="btn" disabled>
            Disabled
          </button>
        </div>
        <div class="row">
          <button type="button" class="btn big primary">
            Big
          </button>
          <button type="button" class="btn small">
            Small
          </button>
          <button type="button" class="btn tiny">
            Tiny
          </button>
          <button type="button" class="btn icon" aria-label="Flip board">
            <Icon name="flip" size={18} />
          </button>
          <button type="button" class="link">
            Link button
          </button>
          <CopyButton text="copied text" />
          <ConfirmButton onConfirm={() => toast('info', 'Confirmed.')}>Delete</ConfirmButton>
          <NextButton class="btn primary" onClick={() => toast('info', 'Next pressed.')}>
            Next <Icon name="arrow-right" size={18} />
          </NextButton>
          <Spinner />
        </div>
      </section>

      <section class="card stack">
        <h2>Chips and keys</h2>
        <Chips />
        <p class="row">
          <ShortcutKeys keys="Space or →" /> <ShortcutKeys keys="?" />
        </p>
      </section>

      <section class="card stack">
        <h2>Badges, evaluations, links</h2>
        <div class="row">
          {BADGE_TONES.map(t => (
            <Badge key={t} tone={t}>
              {t}
            </Badge>
          ))}
        </div>
        <div class="row">
          <SeverityBadge mistake={{ severity: 'inaccuracy', kind: 'mistake', confidence: 'normal' }} />
          <SeverityBadge mistake={{ severity: 'inaccuracy', kind: 'mistake', confidence: 'low' }} />
          <SeverityBadge mistake={{ severity: 'mistake', kind: 'mistake', confidence: 'normal' }} />
          <SeverityBadge mistake={{ severity: 'blunder', kind: 'mistake', confidence: 'normal' }} />
          <SeverityBadge mistake={{ severity: 'blunder', kind: 'mistake', confidence: 'normal' }} compact />
          <SeverityBadge mistake={{ severity: 'inaccuracy', kind: 'book', confidence: 'normal' }} />
        </div>
        <div class="row">
          <EvalChip score={{ cp: 31 }} sideToMove="white" viewer="white" grade="best" />
          <EvalChip score={{ cp: -120 }} sideToMove="white" viewer="white" grade="bad" />
          <EvalChip score={{ mate: 3 }} sideToMove="black" viewer="black" />
          <EvalChip score={{ cp: 0 }} sideToMove="white" viewer="white" pending />
        </div>
        <p>
          <EvalText from={{ cp: 30 }} to={{ cp: -80 }} sideToMove="black" user="black" />
        </p>
        <p class="row">
          <GameLink game={{ platform: 'lichess', sourceId: 'abcdEFGH' }} ply={12} color="black" />
          <GameLink game="p|chesscom:live/123" />
          <GameLink game={{ platform: 'pgn', sourceId: 'x' }} />
        </p>
      </section>

      <section class="card stack">
        <h2>Progress</h2>
        <ProgressBar value={42} max={100} label="Analyzing" />
        <ProgressBar value={null} max={100} label="Preparing" />
        <LearnBar upToDate={12} due={4} total={40} />
        <div class="row">
          <ScoreBar score={0.62} label="Score" />
          <ScoreBar score={0.5} label="Score" />
          <ScoreBar score={0.31} label="Score" />
          <ScoreBar score={null} label="Score" />
          <ScoreBar score={0.62} label="Score" compact />
        </div>
      </section>

      <section class="card stack">
        <h2>Lines and loading</h2>
        <Lines />
        <Skeleton width="60%" />
        <SkeletonRows rows={3} />
        <div class="dev-board">
          <SkeletonBoard />
        </div>
      </section>

      <section class="card stack">
        <h2>Controls</h2>
        <Segmented<'quick' | 'standard' | 'thorough'>
          label="Depth"
          options={[
            { value: 'quick', label: 'Quick', hint: 'Fastest' },
            { value: 'standard', label: 'Standard', hint: 'Recommended' },
            { value: 'thorough', label: 'Thorough', hint: 'Deepest' },
          ]}
          value={preset}
          onChange={setPreset}
        />
        <Choice<number>
          label="Games kept per account"
          value={games}
          options={[300, 1000, 3000, 10000].map(v => ({ value: v, label: v.toLocaleString('en-US') }))}
          onChange={setGames}
          hint="Older games are removed first."
        />
        <Toggle label="A switch" hint="With a hint" checked={on} onChange={setOn} />
        <RangeField label="Moves analyzed per game" min={10} max={40} step={2} value={n} onChange={setN} format={v => `first ${v} moves`} />
        <SettingsGroup title="A settings group">
          <p class="note">Content of the group.</p>
        </SettingsGroup>
        <DropZone title="Drop a file" hint="Any file" onFile={f => toast('info', `Got ${f.name}.`)} />
        <div class="row">
          <MoreMenu
            items={[
              { label: 'Practice this position', onSelect: () => toast('info', 'Practice.') },
              { label: 'Open in Lichess', href: 'https://lichess.org/analysis', external: true, onSelect: () => undefined },
              { label: 'Snooze 30 days', onSelect: () => toast('info', 'Snoozed.'), separatorBefore: true },
              { label: 'Remove', danger: true, onSelect: () => toast('info', 'Removed.') },
            ]}
          />
          <button
            type="button"
            class="btn"
            onClick={() =>
              void ask({
                title: 'Remove Club rival?',
                body: <p>Their games and report are deleted from this browser.</p>,
                choices: [
                  { id: 'cancel', label: 'Cancel', kind: 'ghost' },
                  { id: 'remove', label: 'Remove', kind: 'danger' },
                ],
              }).then(a => setAnswer(`ask → ${a ?? 'null'}`))
            }
          >
            Ask dialog
          </button>
          <button
            type="button"
            class="btn"
            onClick={() => void confirm({ title: 'Confirm?', body: 'A confirm dialog.', ok: 'OK' }).then(a => setAnswer(`confirm → ${a}`))}
          >
            Confirm dialog
          </button>
          <button type="button" class="btn" onClick={() => setOpen(true)}>
            Open modal
          </button>
          <button type="button" class="btn" onClick={() => setSheet(true)}>
            Open sheet
          </button>
          <FileButton onFile={f => toast('info', `Got ${f.name}.`)} accept=".pgn">
            Choose a PGN file
          </FileButton>
          <button type="button" class="btn" onClick={openShortcutsDialog}>
            Keyboard shortcuts
          </button>
          <span class="note" role="status">
            {answer}
          </span>
        </div>
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="A modal"
          actions={
            <button type="button" class="btn" onClick={() => setOpen(false)}>
              Close
            </button>
          }
        >
          <p>Content</p>
        </Modal>
        <Sheet open={sheet} onClose={() => setSheet(false)} title="A sheet">
          <p>Slides up from the bottom on phones.</p>
        </Sheet>
      </section>

      <section class="card stack">
        <h2>Board</h2>
        <BoardLab />
      </section>

      <section class="card stack">
        <h2>Sounds</h2>
        <Segmented<SoundSet>
          label="Sound set"
          options={[
            { value: 'standard', label: 'Standard' },
            { value: 'soft', label: 'Soft' },
          ]}
          value={soundSet}
          onChange={setSoundSet}
        />
        <div class="row">
          <button
            type="button"
            class="btn"
            onClick={() => {
              unlockAudio(soundSet);
              void previewSounds(soundSet);
            }}
          >
            <Icon name="volume" size={18} /> Preview
          </button>
        </div>
      </section>

      <section class="card stack">
        <h2>Messages</h2>
        <div class="row">
          <button
            type="button"
            class="btn primary"
            onClick={() => toast('success', 'Snoozed for 30 days.', { label: 'Undo', run: () => toast('info', 'Undone.') })}
          >
            Toast with undo
          </button>
          <button type="button" class="btn" onClick={() => toast('error', 'Something failed.')}>
            Error toast
          </button>
        </div>
        <p class="warn">A warning line.</p>
        <p class="error">An error line.</p>
        <p class="note">A note.</p>
        <p class="data-notice">A data notice.</p>
        <Banner tone="warn" title="A warning banner" onDismiss={() => undefined}>
          Text
        </Banner>
        <Banner tone="danger" title="An error banner">
          Text
        </Banner>
        <EmptyState
          title="Empty state"
          actions={
            <button type="button" class="btn">
              Action
            </button>
          }
        >
          Something helpful.
        </EmptyState>
      </section>
    </div>
  );
}
