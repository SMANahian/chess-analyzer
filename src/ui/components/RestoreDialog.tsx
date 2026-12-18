// Restore a backup (spec §4.8.3, ported from OpenMoves' restore dialog): the file is read and checked
// by store.previewBackup first, then "Restore this backup?" lists what it holds before anything is
// replaced. Used by Your data and by Connect (a picked or dropped .json file).
import type { JSX } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import * as store from '../../state/store';
import { BackupControl } from '../data/BackupControl';
import { DataDialog } from '../data/DataDialog';
import { previewContents } from '../data/inventory';
import { href, navigate } from '../router';
import { blockKeyRepeat } from './buttons';
import { messageOf } from './errors';
import { FileButton } from './forms';

export const BACKUP_ACCEPT = '.json,application/json';

const READ_FAILED = 'Couldn’t read this file. Choose a Chess Analyzer backup (.json).';
const WAIT_HERE = 'Wait for the current download or analysis to finish.';
const WAIT_OTHER_TAB = 'Busy in another tab; wait for it to finish or close it.';

type Loaded = Awaited<ReturnType<typeof store.previewBackup>>;

/** Why a file can't be restored: the store's sentence (it says what to do), else a fixed one. */
function readError(err: unknown): string {
  const text = messageOf(err).trim();
  return text && text.length <= 160 ? text : READ_FAILED;
}

export interface RestoreBackupButtonProps {
  label: string;
  class?: string;
}

/** A file button: the chosen file is checked first (an invalid file shows an error after the button), then the dialog opens. */
export function RestoreBackupButton({ label, class: cls = 'btn' }: RestoreBackupButtonProps): JSX.Element {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A later pick wins over one still being read. The button stays enabled (and focused) meanwhile.
  const request = useRef(0);
  const messageId = useId();
  const wait = store.busy.value ? WAIT_HERE : store.otherTabBusy.value ? WAIT_OTHER_TAB : null;

  const choose = async (file: File): Promise<void> => {
    const n = ++request.current;
    setError(null);
    try {
      const l = await store.previewBackup(file);
      if (request.current === n) setLoaded(l);
    } catch (err) {
      if (request.current === n) setError(readError(err));
    }
  };

  const message = error ?? wait;
  return (
    <>
      <FileButton
        accept={BACKUP_ACCEPT}
        class={cls}
        onFile={f => void choose(f)}
        disabled={wait !== null}
        aria-describedby={message ? messageId : undefined}
      >
        {label}
      </FileButton>
      {message ? (
        <p id={messageId} class={error ? 'restore-msg error' : 'restore-msg muted small'} role={error ? 'alert' : undefined}>
          {message}
        </p>
      ) : null}
      {loaded ? <RestoreBody loaded={loaded} failed={null} onClose={() => setLoaded(null)} /> : null}
    </>
  );
}

export interface RestoreDialogProps {
  file: File;
  onClose(): void;
}

/** The dialog for a file chosen elsewhere (Connect's drop zone): reads it, then asks. */
export function RestoreDialog({ file, onClose }: RestoreDialogProps): JSX.Element {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setLoaded(null);
    setFailed(null);
    store.previewBackup(file).then(
      l => live && setLoaded(l),
      (err: unknown) => live && setFailed(readError(err)),
    );
    return () => {
      live = false;
    };
  }, [file]);
  return <RestoreBody loaded={loaded} failed={failed} onClose={onClose} />;
}

function RestoreBody({ loaded, failed, onClose }: { loaded: Loaded | null; failed: string | null; onClose(): void }): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const effectId = useId();
  const preview = loaded?.preview ?? null;
  // From Connect nothing is saved yet: there is nothing to replace or back up.
  const replaces = !!preview && !preview.merges && store.profiles.value.length > 0;

  const restore = async (): Promise<void> => {
    if (!loaded || busy) return;
    setBusy(true);
    setError(null);
    try {
      await loaded.restore();
    } catch (err) {
      setError(messageOf(err).trim() || 'Couldn’t restore the backup. Nothing was changed.');
      setBusy(false);
      return;
    }
    onClose();
    navigate(href('home'));
  };

  const items = preview ? previewContents(preview) : [];
  return (
    <DataDialog title="Restore this backup?" describedBy={preview?.merges || replaces ? effectId : undefined} busy={busy} onClose={onClose} focus={cancel}>
      <div class="ask-body">
        {!preview && !failed ? (
          <p class="muted" role="status">
            Reading backup…
          </p>
        ) : null}
        {failed ? (
          <p class="error" role="alert">
            {failed}
          </p>
        ) : null}
        {preview && preview.exportedAt > 0 ? <p>Created {new Date(preview.exportedAt).toLocaleString('en-US')}</p> : null}
        {items.length > 0 ? (
          <ul class="restore-list">
            {items.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        ) : null}
        {preview?.merges ? <p id={effectId}>Version 2 backup: merged into your current data.</p> : null}
        {replaces ? (
          <p id={effectId}>
            <strong>This replaces everything saved in this browser.</strong>
          </p>
        ) : null}
        {replaces ? <BackupControl label="Back up first" /> : null}
        {error ? (
          <p class="error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <footer class="dialog-foot">
        <button ref={cancel} type="button" class="btn" disabled={busy} onClick={onClose}>
          {failed ? 'Close' : 'Cancel'}
        </button>
        {failed ? null : (
          <button
            type="button"
            class={replaces ? 'btn danger' : 'btn primary'}
            disabled={!loaded || busy}
            onClick={() => void restore()}
            onKeyDown={blockKeyRepeat}
          >
            {busy ? 'Restoring…' : preview?.merges ? 'Merge backup' : 'Restore backup'}
          </button>
        )}
      </footer>
    </DataDialog>
  );
}
