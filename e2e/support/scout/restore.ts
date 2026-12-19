// Restoring a hand-made backup for e2e/scout.spec.ts: Connect's "Restore backup…", the "Restore this
// backup?" dialog and its toast.
import type { Page } from '@playwright/test';
import type { BackupFile } from '../../../src/db/backup';
import { chooseFile, expect, openApp } from '../app';

export async function restoreBackup(page: Page, file: BackupFile): Promise<void> {
  await openApp(page);
  const button = page.getByRole('button', { name: 'Restore backup…', exact: true });
  await chooseFile(page, button, { name: 'scout-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await page.getByRole('dialog', { name: 'Restore this backup?' }).getByRole('button', { name: 'Restore backup', exact: true }).click();
  await expect(page.locator('.toast')).toContainText(/Backup restored: \d+ mistakes?, \d+ games?\./, { timeout: 20_000 });
}
