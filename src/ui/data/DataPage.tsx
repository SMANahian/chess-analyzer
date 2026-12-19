// Your data (#/data): what is saved in this browser, backup and restore, the PGN export, what to send
// with a bug report, and Delete all data. Plain sections ruled off from each other, as OpenMoves' page.
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import * as store from '../../state/store';
import { CopyButton } from '../components/buttons';
import { DeleteAllData } from '../components/DeleteAllData';
import { collectDiagnostics } from '../components/diagnostics';
import { formatCount, plural } from '../components/format';
import { downloadBlob, useNow } from '../components/hooks';
import { RestoreBackupButton } from '../components/RestoreDialog';
import { ISSUES_URL } from '../components/siteInfo';
import { Tip } from '../components/Tip';
import type { PageProps } from '../router';
import '../styles/data.css';
import { BackupControl } from './BackupControl';
import { lastBackupLine, pgnFileName, profileLine, scoutedLine, storageLine } from './inventory';

type Loaded = store.DataInventory | 'error' | null;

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
      <div class="data-buttons">
        <p class="error">Couldn’t read what’s saved.</p>
        <button type="button" class="btn sm" onClick={onRetry}>
          Try again
        </button>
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
          <dd>{profileLine(self)}</dd>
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
          <dd>
            {inventory.storage.persisted === false ? (
              <span class="with-tip">
                {storage}
                <Tip label="About storage">
                  The browser may clear it to free up space. Safari clears it after 7 days without a visit, unless the app is on your Home Screen.
                </Tip>
              </span>
            ) : (
              storage
            )}
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

function ExportSection(): JSX.Element {
  const count = store.visibleMistakes.value.length;
  const [status, setStatus] = useState<{ text: string; error?: boolean; busy?: boolean } | null>(null);
  const run = async (): Promise<void> => {
    setStatus({ text: 'Exporting…', busy: true });
    try {
      const blob = await store.exportMistakesPgn();
      // The file keeps its old name; the status says what went into it instead.
      downloadBlob(blob, pgnFileName(Date.now()));
      setStatus({ text: `Exported ${plural(count, 'mistake')}.` });
    } catch (err) {
      console.error('PGN export failed', err);
      setStatus({ text: 'Couldn’t export. Try again.', error: true });
    }
  };
  return (
    <section class="data-section" aria-labelledby="data-export">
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
    <div class="start-page">
      <section class="hero">
        <h1>Your data</h1>
        <p class="muted">There’s no account and no online copy.</p>
      </section>
      <section class="data-section" aria-labelledby="data-saved">
        <h2 id="data-saved">Saved in this browser</h2>
        <Inventory inventory={inventory} onRetry={retry} />
      </section>
      <section class="data-section" aria-labelledby="data-backup">
        <h2 id="data-backup">Backup</h2>
        <div class="data-buttons">
          <BackupControl primary idle={lastBackupLine(lastBackupAt, now)} />
          <RestoreBackupButton label="Restore backup…" />
        </div>
      </section>
      <ExportSection />
      <section class="data-section" aria-labelledby="data-report">
        <h2 id="data-report">Report a problem</h2>
        <div class="data-buttons">
          <CopyButton text={() => collectDiagnostics()} label="Copy diagnostics" class="btn" />
          <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
            Report on GitHub
            <span class="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </section>
      <div class="data-section">
        <DeleteAllData />
      </div>
    </div>
  );
}
