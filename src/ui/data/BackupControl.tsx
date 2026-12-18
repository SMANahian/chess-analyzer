// "Create backup" with its outcome in place (OpenMoves' BackupButton): no toast, so it also works in
// dialogs and on the recovery screen.
import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import * as store from '../../state/store';
import { downloadBlob } from '../components/hooks';
import { backupFileName } from './inventory';

export interface BackupControlProps {
  label?: string;
  primary?: boolean;
  /** Shown next to the button until it is used ("Last backup 3 days ago"). */
  idle?: string;
}

interface Status {
  text: string;
  error?: boolean;
  busy?: boolean;
}

export function BackupControl({ label = 'Create backup', primary = false, idle }: BackupControlProps): JSX.Element {
  const [status, setStatus] = useState<Status | null>(null);
  const create = async (): Promise<void> => {
    if (store.profiles.value.length === 0) {
      setStatus({ text: 'Nothing to back up yet.' });
      return;
    }
    setStatus({ text: 'Creating backup…', busy: true });
    try {
      const blob = await store.exportData();
      const name = backupFileName(Date.now());
      downloadBlob(blob, name);
      setStatus({ text: `Created ${name}.` });
    } catch (err) {
      console.error('Backup failed', err);
      setStatus({ text: 'Couldn’t create a backup. Try again.', error: true });
    }
  };
  return (
    <div class="backup-control">
      <button type="button" class={primary ? 'btn primary' : 'btn'} disabled={status?.busy} onClick={() => void create()}>
        {label}
      </button>
      <p class={status?.error ? 'error' : 'muted small'} role="status">
        {status?.text ?? idle ?? ''}
      </p>
    </div>
  );
}
