// Restoring a hand-made backup for e2e/scout.spec.ts (P3): "Restore a backup" (Connect, P2a), the
// "Restore this backup?" dialog and its toast. On the development server, before Connect exists, the
// store module restores it instead (then the page reloads); otherwise this throws.
import type { Page } from '@playwright/test';
import type { BackupFile } from '../../../src/db/backup';
import { chooseFile, expect, openApp } from '../app';

export async function restoreBackup(page: Page, file: BackupFile): Promise<void> {
  const json = JSON.stringify(file);
  await openApp(page);
  // Connect renders in steps: wait for the button itself (a count taken as soon as main has content
  // can miss it), and fall back only when it never comes.
  const button = page.getByRole('button', { name: 'Restore a backup', exact: true });
  const found = await button.waitFor({ state: 'visible', timeout: 15_000 }).then(
    () => true,
    () => false,
  );
  if (found) {
    await chooseFile(page, button, { name: 'scout-backup.json', mimeType: 'application/json', buffer: Buffer.from(json) });
    await page.getByRole('dialog', { name: 'Restore this backup?' }).getByRole('button', { name: 'Restore backup', exact: true }).click();
    await expect(page.locator('.toast')).toContainText(/Backup restored: \d+ mistakes?, \d+ games?\./, { timeout: 20_000 });
  } else {
    const restored = await page.evaluate(async text => {
      try {
        const path = '/src/state/store.ts';
        const store = (await import(/* @vite-ignore */ path)) as { importData(file: Blob): Promise<void> };
        await store.importData(new Blob([text], { type: 'application/json' }));
        return true;
      } catch {
        return false;
      }
    }, json);
    if (!restored) throw new Error('No "Restore a backup" button: Connect (P2a) is missing from this build.');
    // The development server may hand the page a newer copy of the store module (after a hot update):
    // the app reads what was written once it reloads.
    await page.reload();
    await expect(page.locator('#app .app')).toBeVisible();
  }
}
