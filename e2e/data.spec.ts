// Your data (#/data): what is saved, Create backup, Copy diagnostics, the two-step typed delete
// (reloads to #/?deleted=1), the restore preview (v3 and v2), invalid files, the in-dialog error when
// another tab starts a job, and the old #/settings address.
import { chooseFile, dbAll, expect, openApp, test } from './support/app';
import {
  exampleBackup,
  exampleBackupItems,
  exampleLine,
  jsonFile,
  legacyBackup,
  openExample,
  textFile,
} from './support/data/example';
import { demo, manifest } from './support/fixtures';

const BUSY_ELSEWHERE = 'Busy in another tab; wait for it to finish or close it.';

test.describe('Your data', () => {
  test('what is saved, and the typed delete', async ({ page }) => {
    await openExample(page, '#/data');
    await expect(page.getByRole('heading', { level: 1, name: 'Your data' })).toBeVisible();
    const saved = page.getByRole('region', { name: 'Saved in this browser' });
    await expect(saved.getByRole('definition').first()).toHaveText(exampleLine());
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
    // Plain sections: no card per action.
    await expect(page.locator('main .card')).toHaveCount(0);

    // Create backup downloads the file and says so in place, with its size (no toast).
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Create backup', exact: true }).click();
    expect((await download).suggestedFilename()).toMatch(/^chess-analyzer-backup-\d{4}-\d{2}-\d{2}\.json$/);
    await expect(page.getByRole('region', { name: 'Backup' }).getByRole('status')).toHaveText(
      /^Created chess-analyzer-backup-\d{4}-\d{2}-\d{2}\.json \(\d+(\.\d)? [KM]B\)\.$/,
    );
    await expect(page.locator('.toast')).toHaveCount(0);

    // Copy diagnostics says so on the button.
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const report = page.getByRole('region', { name: 'Report a problem' });
    await report.getByRole('button', { name: 'Copy diagnostics', exact: true }).click();
    await expect(report.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('"app": "chess-analyzer"');
    await expect(report.getByRole('link', { name: /^Report on GitHub/ })).toHaveAttribute('target', '_blank');

    // Step 1 lists what goes, with Cancel focused; Cancel gives focus back to the button.
    const open = page.getByRole('button', { name: 'Delete all data…', exact: true });
    await open.click();
    const warn = page.getByRole('dialog', { name: 'Delete all Chess Analyzer data?' });
    await expect(warn.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(warn.getByRole('listitem').first()).toHaveText(exampleLine());
    await expect(warn.getByRole('button', { name: 'Back up first' })).toBeVisible();
    await warn.getByRole('button', { name: 'Cancel' }).click();
    await expect(warn).toBeHidden();
    await expect(open).toBeFocused();

    // Step 2: the button waits for "delete"; Back returns to step 1 and forgets what was typed.
    await open.click();
    await warn.getByRole('button', { name: 'Continue' }).click();
    const confirm = page.getByRole('dialog', { name: 'Confirm deletion' });
    const field = confirm.getByLabel('Type delete to confirm');
    const submit = confirm.getByRole('button', { name: 'Delete all data', exact: true });
    await expect(field).toBeFocused();
    await expect(submit).toBeDisabled();
    await field.fill('delet');
    await expect(submit).toBeDisabled();
    await field.fill(' Delete ');
    await expect(submit).toBeEnabled();
    await confirm.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(warn).toBeVisible();
    await expect(warn.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await warn.getByRole('button', { name: 'Continue' }).click();
    await expect(field).toHaveValue('');
    await expect(submit).toBeDisabled();

    // Deleting reloads to #/?deleted=1 (the start page says so), and nothing is left.
    await field.fill('delete');
    const reloaded = page.waitForEvent('load', { timeout: 20_000 });
    await field.press('Enter');
    await reloaded;
    await expect(page).toHaveURL(/#\/(\?deleted=1)?$/);
    await expect(page.locator('#app .app')).toBeVisible();
    expect(await dbAll(page, 'profiles')).toEqual([]);
    expect(await dbAll(page, 'mistakes')).toEqual([]);
  });

  test('restore: invalid files, the v3 and v2 previews, then a restore', async ({ page }) => {
    await openExample(page, '#/data');
    const restore = page.getByRole('button', { name: 'Restore backup…', exact: true });
    const message = page.locator('.restore-msg');
    const dialog = page.getByRole('dialog', { name: 'Restore this backup?' });

    // Invalid files: an error after the button, no dialog.
    await chooseFile(page, restore, textFile());
    await expect(message).toHaveText('This file is not a Chess Analyzer backup.');
    await expect(message).toHaveAttribute('role', 'alert');
    await expect(restore).toBeFocused();
    await chooseFile(page, restore, jsonFile({ app: 'chess-analyzer', version: 4 }));
    await expect(message).toHaveText('This backup has version 4; this app reads version 3.');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // v3: what it holds; it replaces everything, so it offers a backup first.
    await chooseFile(page, restore, exampleBackup());
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(dialog.getByRole('listitem')).toHaveText(exampleBackupItems());
    await expect(dialog).toContainText('Created ');
    await expect(dialog).toContainText('This replaces everything saved in this browser.');
    await expect(dialog.getByRole('button', { name: 'Back up first' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Restore backup', exact: true })).toBeEnabled();
    await expect(message).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(restore).toBeFocused();

    // v2: merged into what is there.
    await chooseFile(page, restore, legacyBackup());
    await expect(dialog.getByRole('listitem')).toHaveText(['0 games · 0 mistakes']);
    await expect(dialog).toContainText('Version 2 backup: merged into your current data.');
    await expect(dialog).not.toContainText('This replaces everything');
    await expect(dialog.getByRole('button', { name: 'Merge backup' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();

    // Restoring: the toast, then Practice.
    await chooseFile(page, restore, exampleBackup());
    await dialog.getByRole('button', { name: 'Restore backup', exact: true }).click();
    await expect(page.locator('.toast')).toContainText(`Backup restored: ${demo.mistakes.length} mistakes, ${demo.games.length} games.`, {
      timeout: 20_000,
    });
    await expect(page).toHaveURL(/#\/$/);
  });

  test.describe('another tab starts a job', () => {
    test.use({ mockOptions: { holdLichessExport: true } });

    test('the restore dialog says so and stays open', async ({ page, context }) => {
      await openExample(page, '#/data');
      await chooseFile(page, page.getByRole('button', { name: 'Restore backup…', exact: true }), exampleBackup());
      const dialog = page.getByRole('dialog', { name: 'Restore this backup?' });
      await expect(dialog.getByRole('listitem').first()).toHaveText(exampleLine());

      // The other tab scouts a player; its download (held) keeps the job running.
      const other = await context.newPage();
      await openApp(other, '#/scout');
      const form = other.getByRole('region', { name: 'Scout a player' });
      await form.getByLabel('Lichess username').fill(manifest.lichess.hero);
      await form.getByRole('button', { name: 'Scout player' }).click();
      // This tab hears of it: the Restore button waits.
      await expect(page.locator('.restore-msg')).toHaveText(BUSY_ELSEWHERE, { timeout: 20_000 });

      await dialog.getByRole('button', { name: 'Restore backup', exact: true }).click();
      await expect(dialog.getByRole('alert')).toHaveText(BUSY_ELSEWHERE);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Restore backup', exact: true })).toBeEnabled();
      await expect(page.getByRole('region', { name: 'Saved in this browser' })).toContainText(exampleLine());
      await other.close();
    });
  });
});

test.describe('#/settings', () => {
  test('without a profile: Connect with Analysis settings open', async ({ page }) => {
    await openApp(page, '#/settings');
    await expect(page.locator('details.analysis-settings')).toHaveAttribute('open', '');
    await expect(page).toHaveURL(/#\/(\?settings=1)?$/);
  });

  test('with a profile: Mistakes with Analysis settings open in the left column', async ({ page }) => {
    await openExample(page, '#/settings');
    await expect(page.locator('.board-side details.analysis-settings')).toHaveAttribute('open', '');
    await expect(page).toHaveURL(/#\/leaks(\?games=settings)?$/);
  });
});
