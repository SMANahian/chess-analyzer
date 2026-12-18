// Your data (#/data, spec §4.8): what is saved in this browser, back up, restore, export and delete.
// Accounts, PGN files and analysis settings live in Mistakes › Your games.
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import * as store from '../../state/store';
import { DeleteAllData } from '../components/DeleteAllData';
import { formatCount, plural } from '../components/format';
import { downloadBlob, useNow } from '../components/hooks';
import { RestoreBackupButton } from '../components/RestoreDialog';
import { href, type PageProps } from '../router';
import '../styles/data.css';
import { BackupControl } from './BackupControl';
import { CopyDiagnostics } from './CopyDiagnostics';
import { lastBackupLine, pgnFileName, profileLine, scoutedLine, storageLine } from './inventory';

type Loaded = store.DataInventory | 'error' | null;

const MAY_BE_CLEARED = 'Safari clears site data after 7 days without a visit, unless the app is on your Home Screen.';

/** store.dataInventory(), read again whenever the saved data changes. */
function useInventory(): [Loaded, () => void] {
  const [inventory, setInventory] = useState<Loaded>(null);
  const [attempt, setAttempt] = useState(0);
  const changes = [store.profiles.value, store.games.value, store.mistakes.value, store.reviews.value];
  useEffect(() => {
    let live = true;
    store.dataInventory().then(
      inv => live && setInventory(inv),
      (err: unknown) => {
        console.error('Reading the inventory failed', err);
        if (live) setInventory('error');
      },
    );
    return () => {
      live = false;
    };
  }, [attempt, ...changes]);
  return [inventory, () => setAttempt(n => n + 1)];
}

function Inventory({ inventory, onRetry }: { inventory: Loaded; onRetry(): void }): JSX.Element {
  if (inventory === null) {
    return (
      <p class="muted" role="status">
        Loading…
      </p>
    );
  }
  if (inventory === 'error') {
    return (
      <div class="backup-control">
        <button type="button" class="btn small" onClick={onRetry}>
          Try again
        </button>
        <p class="error">Couldn’t read what’s saved.</p>
      </div>
    );
  }
  const self = inventory.profiles.find(p => p.kind === 'self');
  const scouted = inventory.profiles.filter(p => p.kind === 'opponent');
  if (!self && scouted.length === 0) return <p class="muted">Nothing saved yet.</p>;
  const storage = storageLine(inventory.storage);
  return (
    <dl class="data-list">
      {self ? (
        <div>
          <dt>You</dt>
          <dd>
            {profileLine(self)}
            <a class="link small" href={href('leaks', undefined, { games: '1' })}>
              Your games
            </a>
          </dd>
        </div>
      ) : null}
      {scouted.length > 0 ? (
        <div>
          <dt>Scouted</dt>
          <dd>{scoutedLine(scouted)}</dd>
        </div>
      ) : null}
      {storage ? (
        <div>
          <dt>Storage</dt>
          <dd title={inventory.storage.persisted === false ? MAY_BE_CLEARED : undefined}>{storage}</dd>
        </div>
      ) : null}
    </dl>
  );
}

function ExportCard(): JSX.Element {
  const count = store.visibleMistakes.value.length;
  const [status, setStatus] = useState<{ text: string; error?: boolean; busy?: boolean } | null>(null);
  const run = async (): Promise<void> => {
    setStatus({ text: 'Exporting…', busy: true });
    try {
      const blob = await store.exportMistakesPgn();
      // The file keeps its old name (spec §4.8); the status says what went into it instead.
      downloadBlob(blob, pgnFileName(Date.now()));
      setStatus({ text: `Exported ${plural(count, 'mistake')}.` });
    } catch (err) {
      console.error('PGN export failed', err);
      setStatus({ text: 'Couldn’t export. Try again.', error: true });
    }
  };
  return (
    <section class="card data-card" aria-labelledby="data-export">
      <h2 id="data-export">Export mistakes</h2>
      <div class="backup-control">
        <button type="button" class="btn" disabled={count === 0 || status?.busy} onClick={() => void run()}>
          Export as PGN
        </button>
        <p class={status?.error ? 'error' : 'muted small'} role="status">
          {status?.text ?? `${formatCount(count)} shown in Mistakes`}
        </p>
      </div>
    </section>
  );
}

export default function DataPage(_props: PageProps): JSX.Element {
  const [inventory, retry] = useInventory();
  const now = useNow(60_000);
  const lastBackupAt = store.settings.value.lastBackupAt;
  return (
    <div class="data-page">
      <section class="hero">
        <h1>Your data</h1>
      </section>
      <section class="card data-card" aria-labelledby="data-saved">
        <h2 id="data-saved">Saved in this browser</h2>
        <Inventory inventory={inventory} onRetry={retry} />
      </section>
      <div class="data-actions">
        <section class="card data-card" aria-labelledby="data-backup">
          <h2 id="data-backup">Back up</h2>
          <BackupControl primary idle={lastBackupLine(lastBackupAt, now)} />
        </section>
        <section class="card data-card" aria-labelledby="data-restore">
          <h2 id="data-restore">Restore</h2>
          <RestoreBackupButton label="Restore backup…" />
        </section>
      </div>
      <ExportCard />
      <section class="card data-card data-danger" aria-labelledby="data-delete">
        <h2 id="data-delete">Delete all data</h2>
        <DeleteAllData />
      </section>
      <CopyDiagnostics />
    </div>
  );
}
