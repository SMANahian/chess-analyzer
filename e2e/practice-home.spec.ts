// Practice home (#/): Connect (labels, validation, account errors, ?settings=1, ?deleted=1, dropped
// files), the first run (the job card and an empty question until a position exists, then practice
// starts by itself) and the board page on the example report (a question at once, Progress, Practice
// settings, Your games). Nothing here may raise role=alert outside real errors, and the job's Cancel is
// the first "Cancel" on the page (live smoke test).
import { expect, firstCancelOutsideJobCard, onboard, openApp, savedSettings, test } from './support/app';
import { promotionBackup } from './support/backup';
import { manifest, readFixture } from './support/fixtures';
import { emptyLinesSeen, openExampleReport, progressRegion, taskCard, watchEmptyLines } from './support/practice-home/home';

test.describe('Connect', () => {
  test('labels, the empty-submit error, and nothing labelled Cancel', async ({ page }) => {
    await openApp(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Your games' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Analyze my games', exact: true })).toBeVisible();
    const lichess = page.getByLabel('Lichess username', { exact: true });
    await expect(lichess).toHaveCount(1);
    await expect(page.getByLabel('Chess.com username', { exact: true })).toHaveCount(1);
    for (const name of ['Upload PGN', 'Restore backup…', 'See an example report']) {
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
    await expect(page.getByRole('alert').getByRole('link', { name: 'Upload PGN instead' })).toHaveCount(0);
  });

  test.describe('Lichess unreachable', () => {
    test.use({ mockOptions: { lichess: 'unreachable' } });

    test('the alert leads to the PGN upload', async ({ page }) => {
      await onboard(page, { lichess: manifest.lichess.hero });
      const error = page.getByRole('alert').filter({ hasText: 'Couldn’t reach Lichess' });
      // fetch() retries network errors with a back-off before giving up.
      await expect(error).toBeVisible({ timeout: 30_000 });
      await error.getByRole('link', { name: 'Upload PGN instead' }).click();
      await expect(page.getByRole('button', { name: 'Upload PGN', exact: true })).toBeFocused();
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

    // Anywhere else on the card, a PGN starts the import: the picker takes the card, Restore steps aside.
    const pgn = await page.evaluateHandle(text => {
      const dt = new DataTransfer();
      dt.items.add(new File([text], 'upload.pgn'));
      return dt;
    }, readFixture('upload.pgn'));
    await card.dispatchEvent('dragenter', { dataTransfer: pgn });
    await card.dispatchEvent('drop', { dataTransfer: pgn });
    await expect(picker).toBeVisible();
    await expect(page.getByRole('button', { name: 'Analyze my games' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Restore backup…' })).toBeHidden();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
  });
});

test.describe('first run', () => {
  test.use({ mockOptions: { holdLichessExport: true } });

  test('the job card and an empty question until the first position exists, then practice starts', async ({ page, net }) => {
    await onboard(page, { lichess: manifest.lichess.hero });
    await expect(page.getByRole('heading', { level: 1, name: 'Practice', exact: true })).toBeVisible();
    const job = page.locator('.job');
    await expect(job.getByRole('heading', { name: 'Downloading your Lichess games' })).toBeVisible();
    await expect(job.getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(await firstCancelOutsideJobCard(page), 'the first Cancel on the page is the job’s').toBeNull();
    await expect(page.locator('#task-heading')).toHaveText('No positions yet');
    await expect(progressRegion(page)).toContainText('0 due');
    // Your games stays open until the first analysis: that is where the games come from.
    await expect(page.locator('details.practice-games')).toHaveAttribute('open', '');
    await expect(page.locator('[role="alert"]')).toHaveCount(0);

    net.release();
    // Positions stream in while Stockfish works: the first question replaces the empty card.
    await expect(taskCard(page)).toHaveAttribute('data-short-id', /./, { timeout: 150_000 });
    await expect(page.locator('#task-heading')).not.toHaveText('No positions yet');
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
  });

  test('#/train waits for the first positions, and says why when the job ends without any', async ({ page, net }) => {
    await onboard(page, { lichess: manifest.lichess.hero });
    await expect(page.locator('.job')).toBeVisible();
    await page.evaluate(() => {
      location.hash = '#/train';
    });
    await expect(page.locator('#task-heading')).toHaveText('No positions yet');
    const cancel = page.getByRole('button', { name: 'Cancel' }).first();
    expect(await cancel.evaluate(b => b.closest('.job') !== null)).toBe(true);
    await cancel.click();
    // Stopped before any game arrived: the one way on is Your games, opened and focused.
    await expect(page.locator('#task-heading')).toHaveText('No games yet');
    await page.getByRole('button', { name: 'Add your games' }).click();
    await expect(page.locator('details.practice-games')).toHaveAttribute('open', '');
    await expect(page.locator('#your-games')).toBeFocused();
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
    net.release();
  });
});

test.describe('the board page on the example report', () => {
  test('a question at once, Progress, Practice settings and Your games', async ({ page, net }) => {
    await openExampleReport(page);
    await expect(taskCard(page).locator('.badge')).toHaveText(/^(new|review)$/i);
    const progress = progressRegion(page);
    await expect(progress).toContainText(/\d+ due/);
    // The mixed session (due, then new): nothing to switch to.
    await expect(progress.getByRole('link')).toHaveCount(0);
    await expect(page.locator('.practice-settings')).toBeVisible();
    const games = page.locator('details.practice-games');
    await expect(games).toHaveAttribute('open', '');
    await expect(games).toContainText('An example report: load your games to replace it.');
    // The example never downloads games.
    await expect(page.getByRole('button', { name: 'Update games' })).toHaveCount(0);
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
    expect(net.requests).toEqual([]);
  });

  test('no empty state flashes while the data loads, after the example or a reload', async ({ page }) => {
    // The store publishes the profile a moment before its games and mistakes.
    await watchEmptyLines(page);
    await openExampleReport(page);
    expect(await emptyLinesSeen(page)).toEqual([]);
    await page.reload();
    await expect(taskCard(page)).toHaveAttribute('data-short-id', /./, { timeout: 30_000 });
    expect(await emptyLinesSeen(page)).toEqual([]);
  });

  test('Practice settings are saved at once', async ({ page }) => {
    await openExampleReport(page);
    const settings = page.locator('.practice-settings');
    await settings.getByLabel('Positions per session').selectOption({ label: '5' });
    await expect.poll(async () => (await savedSettings(page)).sessionSize).toBe(5);
    await settings.getByLabel('New positions per day').selectOption({ label: 'None' });
    await expect.poll(async () => (await savedSettings(page)).newPerDay).toBe(0);

    // Advanced settings folds its groups, as OpenMoves' Study settings.
    await settings.getByText('Advanced settings', { exact: true }).click();
    await settings.getByText('Playback', { exact: true }).click();
    await settings.getByLabel('Playback speed').selectOption({ label: '1.5×' });
    await expect.poll(async () => (await savedSettings(page)).playbackSpeed).toBe(1.5);
    await settings.getByLabel('Before a new position').selectOption({ label: 'Go straight to the position' });
    await expect.poll(async () => (await savedSettings(page)).newStart).toBe('direct');
  });

  test('during a review, Progress offers the other kind of session', async ({ page }) => {
    await openExampleReport(page);
    await page.goto('/#/train?mode=review');
    await expect(taskCard(page).locator('.badge')).toHaveText(/^review$/i);
    const progress = progressRegion(page);
    const review = progress.getByRole('link', { name: /^Review \d+ (of \d+ )?positions?/ });
    const learn = progress.getByRole('link', { name: /^Learn \d+ (of \d+ )?new positions?/ });
    // The running session's button is the filled one.
    await expect(review).toHaveClass(/\bfilled\b/);
    await expect(learn).not.toHaveClass(/\bfilled\b/);
    await expect(learn).toHaveAttribute('href', '#/train?mode=learn');
    await learn.click();
    await expect(page).toHaveURL(/#\/train\?mode=learn$/);
    await expect(taskCard(page).locator('.badge')).toHaveText(/^new$/i);
  });
});
