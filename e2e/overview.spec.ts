// Practice home (#/): Connect (labels, validation, account errors, ?settings=1, ?deleted=1, dropped
// files), the first run (only the job card and Progress until a position exists) and the overview on the
// example report (head, Progress, session links, Settings, Browse positions). Nothing here may raise
// role=alert outside real errors, and the job's Cancel is the first "Cancel" on the page (live smoke test).
import { expect, onboard, openApp, savedSettings, test } from './support/app';
import { promotionBackup } from './support/backup';
import { demo, manifest, readFixture } from './support/fixtures';
import { demoSelf, demoTrainable, emptyLinesSeen, openExampleReport, progressRegion, watchEmptyLines } from './support/practice-home/home';

test.describe('Connect', () => {
  test('labels, the empty-submit error, and nothing labelled Cancel', async ({ page }) => {
    await openApp(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Your repeated opening mistakes' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Analyze my games', exact: true })).toBeVisible();
    const lichess = page.getByLabel('Lichess username', { exact: true });
    await expect(lichess).toHaveCount(1);
    await expect(page.getByLabel('Chess.com username', { exact: true })).toHaveCount(1);
    for (const name of ['Upload a PGN file', 'Restore a backup', 'See an example report']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
    await expect(page.locator('[role="alert"]')).toHaveCount(0);

    await page.getByRole('button', { name: 'Analyze my games' }).click();
    await expect(page.getByRole('alert')).toHaveText('Enter a Lichess or a Chess.com username.');
    await expect(lichess).toBeFocused();
    await expect(lichess).toHaveAttribute('aria-invalid', 'true');
    await lichess.fill('someone');
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
    await expect(lichess).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('an unknown account: the alert names it and its field is marked', async ({ page }) => {
    await onboard(page, { chesscom: 'nobody-here-123' });
    await expect(page.getByRole('alert')).toContainText('No Chess.com account “nobody-here-123”');
    const field = page.getByLabel('Chess.com username', { exact: true });
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toBeFocused();
    await expect(page.getByRole('button', { name: 'Analyze my games' })).toBeEnabled();
    await expect(page.getByRole('alert').getByRole('link', { name: 'Upload a PGN file instead' })).toHaveCount(0);
  });

  test.describe('Lichess unreachable', () => {
    test.use({ mockOptions: { lichess: 'unreachable' } });

    test('the alert leads to the PGN upload', async ({ page }) => {
      await onboard(page, { lichess: manifest.lichess.hero });
      const error = page.getByRole('alert').filter({ hasText: 'Couldn’t reach Lichess' });
      // fetch() retries network errors with a back-off before giving up.
      await expect(error).toBeVisible({ timeout: 30_000 });
      await error.getByRole('link', { name: 'Upload a PGN file instead' }).click();
      await expect(page.getByRole('button', { name: 'Upload a PGN file', exact: true })).toBeFocused();
      await expect(page.getByLabel('Lichess username', { exact: true })).toHaveValue(manifest.lichess.hero);
      await expect(page).toHaveURL(/#\/$/);
    });
  });

  test('#/settings and ?settings=1 open Analysis settings', async ({ page }) => {
    await openApp(page, '#/settings');
    await expect(page).toHaveURL(/#\/$/);
    const details = page.locator('details.analysis-settings');
    await expect(details).toHaveAttribute('open', '');
    await expect(details.locator('summary')).toBeFocused();
    await expect(page.getByRole('radio', { name: /^Standard/ })).toBeChecked();
    // Closed by hand, a later ?settings=1 opens it again.
    await details.locator('summary').click();
    await expect(details).not.toHaveAttribute('open', '');
    await page.evaluate(() => (location.hash = '#/?settings=1'));
    await expect(page.locator('details.analysis-settings')).toHaveAttribute('open', '');
    await expect(page).toHaveURL(/#\/$/);
  });

  test('?deleted=1 says the data was deleted', async ({ page }) => {
    await openApp(page, '#/?deleted=1');
    await expect(page.getByRole('status').filter({ hasText: 'All Chess Analyzer data was deleted from this browser.' })).toBeVisible();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
  });

  test('a dropped backup opens the restore dialog, a dropped PGN the name picker', async ({ page }) => {
    await openApp(page);
    const card = page.locator('.connect-card');
    const backup = await page.evaluateHandle(json => {
      const dt = new DataTransfer();
      dt.items.add(new File([json], 'backup.json', { type: 'application/json' }));
      return dt;
    }, JSON.stringify(promotionBackup(Date.now()).file));
    // On PgnImport's own drop area: Connect sees the backup first.
    const zone = page.locator('#connect-pgn');
    await zone.dispatchEvent('dragenter', { dataTransfer: backup });
    await zone.dispatchEvent('dragover', { dataTransfer: backup });
    await expect(card).toHaveClass(/is-dragging/);
    await zone.dispatchEvent('drop', { dataTransfer: backup });
    await expect(card).not.toHaveClass(/is-dragging/);
    const dialog = page.getByRole('dialog', { name: 'Restore this backup?' });
    await expect(dialog).toBeVisible();
    const picker = page.getByRole('group', { name: /Which of these is you\?/ });
    await expect(picker).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Anywhere else on the card, a PGN starts the import.
    const pgn = await page.evaluateHandle(text => {
      const dt = new DataTransfer();
      dt.items.add(new File([text], 'upload.pgn'));
      return dt;
    }, readFixture('upload.pgn'));
    await card.dispatchEvent('dragenter', { dataTransfer: pgn });
    await card.dispatchEvent('drop', { dataTransfer: pgn });
    await expect(picker).toBeVisible();
    await expect(page.getByRole('button', { name: 'Analyze my games' })).toBeHidden();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
  });
});

test.describe('first run', () => {
  test.use({ mockOptions: { holdLichessExport: true } });

  test('only the job card and Progress, until the first position exists', async ({ page, net }) => {
    await onboard(page, { lichess: manifest.lichess.hero });
    await expect(page.getByRole('heading', { level: 1, name: manifest.lichess.hero })).toBeVisible();
    await expect(page.locator('.page-sub')).toHaveText(`${manifest.lichess.hero} on Lichess`);
    await expect(page.locator('.progress-card')).toBeVisible();
    const cancel = page.getByRole('button', { name: 'Cancel' }).first();
    await expect(cancel).toBeVisible();
    expect(await cancel.evaluate(b => b.closest('.progress-card') !== null)).toBe(true);
    await expect(progressRegion(page)).toContainText('No positions yet.');
    await expect(page.getByRole('region', { name: 'Settings', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Browse positions/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Update games' })).toBeDisabled();
    await expect(page.locator('[role="alert"]')).toHaveCount(0);

    net.release();
    // Positions stream in while Stockfish works: the Learn link, Settings and Browse positions appear.
    await expect(progressRegion(page).getByRole('link', { name: /^Learn \d+/ })).toBeVisible({ timeout: 150_000 });
    await expect(page.getByRole('region', { name: 'Settings', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Browse positions \(\d+\)$/ })).toBeVisible();
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
  });

  test('#/train waits for the first positions, and stops waiting when the job ends without any', async ({ page, net }) => {
    await onboard(page, { lichess: manifest.lichess.hero });
    await expect(page.locator('.progress-card')).toBeVisible();
    await page.evaluate(() => {
      location.hash = '#/train';
    });
    await expect(page.getByRole('status').filter({ hasText: 'Waiting for positions…' })).toBeVisible();
    const cancel = page.getByRole('button', { name: 'Cancel' }).first();
    expect(await cancel.evaluate(b => b.closest('.progress-card') !== null)).toBe(true);
    await cancel.click();
    await expect(page.locator('#task-heading')).toHaveText('Nothing to practice');
    await expect(page.getByRole('link', { name: 'Back to Practice' })).toBeVisible();
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
    net.release();
  });
});

test.describe('overview on the example report', () => {
  test('head, Progress and the session links', async ({ page, net }) => {
    await openExampleReport(page);
    await expect(page.getByRole('heading', { level: 1, name: demoSelf().name })).toBeVisible();
    await expect(page.locator('.page-sub')).toHaveText(`Example report · ${demo.games.length} games`);
    await expect(page.getByRole('button', { name: 'Update games' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Manage games' })).toHaveAttribute('href', '#/leaks?games=1');
    await expect(page.locator('[role="alert"]')).toHaveCount(0);

    const progress = progressRegion(page);
    await expect(progress).toContainText(/\d+ due/);
    const review = progress.getByRole('link', { name: /^Review \d+ (of \d+ )?positions?$/ });
    const learn = progress.getByRole('link', { name: /^Learn \d+ (of \d+ )?new positions?$/ });
    await expect(review).toHaveAttribute('href', '#/train?mode=review');
    await expect(learn).toHaveAttribute('href', '#/train?mode=learn');
    await expect(progress.locator('a.btn.primary.big')).toHaveCount(1);
    await review.click();
    await expect(page).toHaveURL(/#\/train\?mode=review$/);
    await page.goBack();
    await learn.click();
    await expect(page).toHaveURL(/#\/train\?mode=learn$/);
    expect(net.requests).toEqual([]);
  });

  test('no empty state flashes while the data loads, after the example or a reload', async ({ page }) => {
    // The store publishes the profile a moment before its games and mistakes.
    await watchEmptyLines(page);
    await openExampleReport(page);
    await expect(progressRegion(page).locator('.practice-counts')).toBeVisible();
    expect(await emptyLinesSeen(page)).toEqual([]);
    await page.reload();
    await expect(progressRegion(page).locator('.practice-counts')).toBeVisible();
    await expect(page.locator('.page-sub')).toHaveText(`Example report · ${demo.games.length} games`);
    expect(await emptyLinesSeen(page)).toEqual([]);
  });

  test('Settings are saved at once', async ({ page }) => {
    await openExampleReport(page);
    const settings = page.getByRole('region', { name: 'Settings', exact: true });
    await settings.getByLabel('Playback speed').selectOption({ label: '1.5×' });
    await expect.poll(async () => (await savedSettings(page)).playbackSpeed).toBe(1.5);
    await page.getByLabel('Before a new position').selectOption({ label: 'Go straight to the position' });
    await expect.poll(async () => (await savedSettings(page)).newStart).toBe('direct');

    await settings.getByText('Advanced settings', { exact: true }).click();
    await settings.getByLabel('New positions per day').selectOption({ label: 'None (reviews only)' });
    await expect.poll(async () => (await savedSettings(page)).newPerDay).toBe(0);
    await expect(progressRegion(page).getByRole('link', { name: /^Learn / })).toHaveCount(0);
    // One muted facts line under the buttons: facts joined by " · ", no full stops.
    await expect(progressRegion(page).locator('.practice-facts')).toContainText(/^New positions are off( · |$)/);
  });

  test('Browse positions links one position, with a start override', async ({ page }) => {
    await openExampleReport(page);
    const listed = demoTrainable();
    const head = page.getByRole('button', { name: `Browse positions (${listed.length})` });
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    const rows = page.locator('.browse-row');
    await expect(rows).toHaveCount(Math.min(50, listed.length));
    const first = listed[0]!;
    const start = rows.first().locator('a.browse-item');
    await expect(start).toHaveAttribute('href', `#/train?leak=${first.shortId}&from=home`);
    const straight = page.getByRole('group', { name: 'For this position only' }).getByRole('button', { name: 'Go straight' });
    await straight.click();
    await expect(straight).toHaveAttribute('aria-pressed', 'true');
    await expect(start).toHaveAttribute('href', `#/train?leak=${first.shortId}&start=direct&from=home`);
    await expect(rows.first().getByRole('link', { name: /^View / })).toHaveAttribute('href', `#/leaks/${first.shortId}`);
  });
});
