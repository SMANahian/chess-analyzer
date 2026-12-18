// The storage note under the overview's head (spec §4.3): when the browser may clear this data and the
// last backup is over 14 days old (or there is none), one line with Create backup. It goes once a backup
// exists; the outcome shows in its place for a moment.
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { friendlyError } from '../components/errors';
import { isoDate } from '../components/format';
import { downloadBlob } from '../components/hooks';
import * as store from '../../state/store';
import { showsStorageNote } from './practiceView';

const DONE_MS = 8_000;

type BackupState = { k: 'idle' } | { k: 'busy' } | { k: 'done' } | { k: 'failed'; text: string };

export function StorageNote({ demo }: { demo: boolean }): JSX.Element | null {
  const s = store.settings.value;
  const count = store.mistakes.value.length;
  const [state, setState] = useState<BackupState>({ k: 'idle' });

  useEffect(() => {
    if (state.k !== 'done') return;
    const id = setTimeout(() => setState({ k: 'idle' }), DONE_MS);
    return () => clearTimeout(id);
  }, [state.k]);

  if (state.k === 'done') {
    return (
      <p class="storage-note" role="status">
        Backup created.
      </p>
    );
  }
  if (!showsStorageNote({ persisted: s.storagePersisted, mistakes: count, lastBackupAt: s.lastBackupAt, demo, now: Date.now() })) return null;

  const backup = async (): Promise<void> => {
    setState({ k: 'busy' });
    try {
      const blob = await store.exportData();
      downloadBlob(blob, `chess-analyzer-backup-${isoDate(Date.now())}.json`);
      setState({ k: 'done' });
    } catch (err) {
      setState({ k: 'failed', text: `Backup failed: ${friendlyError(err).text}` });
    }
  };

  return (
    <>
      <div class="storage-note warn" role="status">
        <p>Your browser may clear this data.</p>
        <button type="button" class="btn small" disabled={state.k === 'busy'} onClick={() => void backup()}>
          Create backup
        </button>
      </div>
      {state.k === 'failed' ? (
        <p class="error storage-note-error" role="alert">
          {state.text}
        </p>
      ) : null}
    </>
  );
}
