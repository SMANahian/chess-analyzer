// "Upload a PGN file" with the inline "Which of these is you?" picker (moved from the old Onboarding
// page). The games go into the own profile, created when there is none; the store
// reports the result as a toast and analyzes in the background. Nothing here is labelled "Cancel": the
// live smoke test presses the first "Cancel" on the page.
import { signal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import * as store from '../../state/store';
import type { Color } from '../../core/types';
import { errorLine, friendlyError } from './errors';
import { FileButton } from './forms';
import { plural } from './format';
import { runAction } from './hooks';
import { Spinner } from './Spinner';

export const PGN_ACCEPT = '.pgn,application/x-chess-pgn,application/vnd.chess-pgn,text/plain';
const MAX_NAMES = 8;

/** Whether a dropped file is one the file picker offers (PGN_ACCEPT): a .pgn file, or plain text. */
export function isPgnFile(file: Pick<File, 'name' | 'type'>): boolean {
  return /\.pgn$/i.test(file.name) || ['application/x-chess-pgn', 'application/vnd.chess-pgn', 'text/plain'].includes(file.type);
}

type PgnStep =
  | { step: 'idle' }
  | { step: 'scanning'; file: File }
  | { step: 'pick'; file: File; names: { name: string; games: number }[] }
  | { step: 'importing'; file: File };

const request = signal<{ id: string; file: File } | null>(null);

/** Focus that was dropped when the focused control was replaced (or is still inside `root`) may be moved. */
const mayMoveFocus = (root: HTMLElement | null): boolean => {
  const active = document.activeElement;
  return !active || active === document.body || !!root?.contains(active);
};

/** Starts the PGN flow of the mounted PgnImport with this `id` (Connect forwards a .pgn dropped on its card). */
export function requestPgnImport(id: string, file: File): void {
  request.value = { id, file };
}

export interface PgnImportProps {
  /** Prefix of the element ids: `${id}` (the block), `${id}-title` (heading), `${id}-upload` (the button). */
  id: string;
  /** Heading above the button; none on Connect, where the button sits in "Other ways to start". */
  title?: string;
  headingLevel?: 2 | 3;
  class?: string;
  /** The upload button's text and classes (default "Upload a PGN file", 'btn'). */
  buttonLabel?: string;
  buttonClass?: string;
  /** Runs after the import was handed to the store (the summary toast follows). */
  onImported?(): void;
}

export function PgnImport({
  id,
  title,
  headingLevel = 2,
  class: cls,
  buttonLabel = 'Upload a PGN file',
  buttonClass,
  onImported,
}: PgnImportProps): JSX.Element {
  const [state, setState] = useState<PgnStep>({ step: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const upload = useRef<HTMLButtonElement>(null);
  const lastStep = useRef<PgnStep['step']>('idle');

  const onFile = async (file: File): Promise<void> => {
    setError(null);
    setState({ step: 'scanning', file });
    try {
      const names = await store.scanPgn(file);
      if (names.length === 0) {
        setError(`No games found in “${file.name}”: choose a PGN file.`);
        setState({ step: 'idle' });
        return;
      }
      setState({ step: 'pick', file, names: names.slice(0, MAX_NAMES) });
    } catch (err) {
      setError(errorLine(friendlyError(err)));
      setState({ step: 'idle' });
    }
  };

  const startImport = async (file: File, opts: { aliases?: string[]; asColor?: Color }): Promise<void> => {
    setState({ step: 'importing', file });
    const ok = await runAction(() => store.importPgn(file, opts));
    setState({ step: 'idle' });
    if (ok) onImported?.();
  };

  /** A dropped file (here or forwarded by Connect): anything the picker would not offer is refused. */
  const onDropped = (file: File): void => {
    if (isPgnFile(file)) void onFile(file);
    else setError(`“${file.name}” isn’t a PGN file: choose a .pgn file.`);
  };

  useEffect(() => {
    const r = request.value;
    if (!r || r.id !== id) return;
    request.value = null;
    onDropped(r.file);
  }, [request.value, id]);

  // Back to the button after "Choose another file", a file without games or a finished import: the control
  // that had focus is gone by then.
  useEffect(() => {
    const was = lastStep.current;
    lastStep.current = state.step;
    if (state.step === 'idle' && was !== 'idle' && mayMoveFocus(root.current)) upload.current?.focus();
  }, [state.step]);

  const busy = state.step === 'scanning' || state.step === 'importing';
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  return (
    <div
      class={['pgn-import', over ? 'is-over' : '', state.step === 'pick' ? 'is-picking' : '', cls].filter(Boolean).join(' ')}
      id={id}
      ref={root}
      role={title ? 'group' : undefined}
      aria-labelledby={title ? `${id}-title` : undefined}
      onDragOver={e => {
        if (busy || !e.dataTransfer?.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        setOver(false);
        const file = e.dataTransfer?.files[0];
        if (!file || busy || e.defaultPrevented) return;
        e.preventDefault();
        onDropped(file);
      }}
    >
      {title ? <Heading id={`${id}-title`}>{title}</Heading> : null}
      {state.step === 'pick' ? (
        <NamePicker
          file={state.file}
          names={state.names}
          focusFirst={() => mayMoveFocus(root.current)}
          onChooseAnother={() => setState({ step: 'idle' })}
          onImport={opts => void startImport(state.file, opts)}
        />
      ) : state.step === 'idle' ? (
        <FileButton id={`${id}-upload`} class={buttonClass} buttonRef={upload} accept={PGN_ACCEPT} onFile={file => void onFile(file)}>
          {buttonLabel}
        </FileButton>
      ) : (
        <p class="pgn-status" role="status">
          <Spinner label="" size={18} />
          {state.step === 'scanning' ? `Reading “${state.file.name}”…` : `Importing “${state.file.name}”…`}
        </p>
      )}
      {error ? (
        <p class="error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function NamePicker({
  file,
  names,
  focusFirst,
  onImport,
  onChooseAnother,
}: {
  file: File;
  names: { name: string; games: number }[];
  /** Whether the first name may take focus (the upload button that had it is gone). */
  focusFirst(): boolean;
  onImport(opts: { aliases?: string[]; asColor?: Color }): void;
  onChooseAnother(): void;
}): JSX.Element {
  // The most frequent name is pre-checked: in a personal export it is almost always the owner.
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(names[0] ? [names[0].name] : []));
  const [asColor, setAsColor] = useState<Color | null>(null);
  const radioName = `${useId()}-color`;
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusFirst()) first.current?.focus();
  }, []);
  const toggle = (name: string): void => {
    setAsColor(null);
    const next = new Set(picked);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setPicked(next);
  };
  const chooseColor = (c: Color): void => {
    setPicked(new Set());
    setAsColor(c);
  };
  const canImport = picked.size > 0 || asColor !== null;
  const submit = (e: Event): void => {
    e.preventDefault();
    // As shown (the store lower-cases aliases): the first one also names a new profile.
    if (asColor) onImport({ asColor });
    else if (picked.size > 0) onImport({ aliases: [...picked] });
  };
  return (
    <form class="name-picker" noValidate onSubmit={submit}>
      <fieldset>
        <legend>
          Which of these is you? <span class="muted">({file.name})</span>
        </legend>
        {names.map((n, i) => (
          <label key={n.name} class="check name-option">
            <input ref={i === 0 ? first : undefined} type="checkbox" checked={picked.has(n.name)} onChange={() => toggle(n.name)} />
            <span class="name-option-text">{n.name}</span>
            <span class="muted num">{plural(n.games, 'game')}</span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Or: I played every game as</legend>
        <div class="name-colors">
          {(['white', 'black'] as const).map(c => (
            <label key={c} class="check">
              <input type="radio" name={radioName} checked={asColor === c} onChange={() => chooseColor(c)} />
              {c === 'white' ? 'White' : 'Black'}
            </label>
          ))}
        </div>
      </fieldset>
      <div class="name-picker-actions">
        <button type="submit" class="btn filled sm" disabled={!canImport}>
          Import games
        </button>
        <button type="button" class="link" onClick={onChooseAnother}>
          Choose another file
        </button>
      </div>
    </form>
  );
}
