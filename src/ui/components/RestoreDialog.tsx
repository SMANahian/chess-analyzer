// Restore a backup: a file button, then "Restore this backup?" with what the file holds (spec §4.8.3).
// DAY-0 STUB with the frozen API; P4 owns this file and replaces the body (full preview copy, the
// "Back up this browser first" callout, the v2 merge wording and the job checks).
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import * as store from '../../state/store';
import { friendlyError } from './errors';
import { FileButton } from './forms';
import { plural } from './format';
import { Modal } from './Modal';
import { Spinner } from './Spinner';

export const BACKUP_ACCEPT = '.json,application/json';

export interface RestoreBackupButtonProps {
  label: string;
  class?: string;
}

/** A file button that opens RestoreDialog for the chosen file. */
export function RestoreBackupButton({ label, class: cls = 'btn' }: RestoreBackupButtonProps): JSX.Element {
  const [file, setFile] = useState<File | null>(null);
  return (
    <>
      <FileButton accept={BACKUP_ACCEPT} class={cls} onFile={setFile}>
        {label}
      </FileButton>
      {file ? <RestoreDialog file={file} onClose={() => setFile(null)} /> : null}
    </>
  );
}

export interface RestoreDialogProps {
  file: File;
  onClose(): void;
}

type Loaded = Awaited<ReturnType<typeof store.previewBackup>>;

export function RestoreDialog({ file, onClose }: RestoreDialogProps): JSX.Element {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let live = true;
    setLoaded(null);
    setError(null);
    store.previewBackup(file).then(
      l => live && setLoaded(l),
      (err: unknown) => live && setError(friendlyError(err).text),
    );
    return () => {
      live = false;
    };
  }, [file]);

  const restore = async (): Promise<void> => {
    if (!loaded) return;
    setPending(true);
    setError(null);
    try {
      await loaded.restore();
      onClose();
    } catch (err) {
      setError(friendlyError(err).text);
    } finally {
      setPending(false);
    }
  };

  const merges = loaded?.preview.merges ?? false;
  return (
    <Modal
      open
      onClose={() => !pending && onClose()}
      title="Restore this backup?"
      actions={
        <>
          <button type="button" class="btn" autoFocus onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button type="button" class={merges ? 'btn primary' : 'btn danger'} disabled={!loaded || pending} onClick={() => void restore()}>
            {pending ? <Spinner label="" size={18} /> : null}
            {merges ? 'Merge backup' : 'Restore backup'}
          </button>
        </>
      }
    >
      {loaded ? (
        <div class="restore-preview">
          {loaded.preview.exportedAt > 0 ? <p class="muted">Created {new Date(loaded.preview.exportedAt).toLocaleString()}</p> : null}
          <ul>
            {loaded.preview.profiles.map((p, i) => (
              <li key={i}>
                {p.name} · {plural(p.games, 'game')} · {plural(p.mistakes, 'mistake')}
              </li>
            ))}
            {loaded.preview.hasSettings ? <li>Settings</li> : null}
          </ul>
          <p>
            {merges
              ? 'This backup is from version 2. Its mistakes and progress are merged into your current data.'
              : 'This replaces everything Chess Analyzer saved in this browser.'}
          </p>
        </div>
      ) : error ? null : (
        <p role="status">
          <Spinner label="" size={18} /> Reading “{file.name}”…
        </p>
      )}
      {error ? (
        <p class="error" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
