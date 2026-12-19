// Lichess unreachable (a CORS rejection, an ad-blocker, a filtering network): Connect explains it and
// offers the PGN upload instead of creating a profile without games. When only the game export fails,
// Practice says so once (never "no mistakes", and no second copy as a toast) and leads to the PGN
// upload in Mistakes › Your games. With a second account that works, the error still shows as a toast.
// A rate limit on the export shows as the job card's pause, once (a toast while that card is hidden).
import { chooseFile, dbAll, expect, onboard, seenElements, test, waitForAnalysis, watchElements } from './support/app';
import { fixturePath, manifest } from './support/fixtures';

test.describe('Lichess unreachable', () => {
  test.use({ mockOptions: { lichess: 'unreachable' } });

  test('a CORS / network failure shows the friendly error with "Upload PGN instead"', async ({ page, net }) => {
    await watchElements(page, '[role="alert"]');
    await onboard(page, { lichess: manifest.lichess.hero });
    const error = page.getByRole('alert').filter({ hasText: 'Couldn’t reach Lichess' });
    // fetch() retries network errors with a back-off (1 + 2 + 4 s) before giving up.
    await expect(error).toBeVisible({ timeout: 30_000 });
    await expect(error).toContainText('Upload PGN instead');
    // (The recorder that other specs use for "no role=alert" sees this one.)
    expect(await seenElements(page, '[role="alert"]')).toContainEqual(expect.stringContaining('Couldn’t reach Lichess'));
    expect(net.requests.length).toBeGreaterThan(0);
    expect(net.requests.every(r => r.includes('lichess.org/api/user/'))).toBe(true);

    // Still on Connect, with nothing stored; the link leads to the PGN upload.
    expect(await dbAll(page, 'profiles')).toEqual([]);
    await error.getByRole('link', { name: 'Upload PGN instead' }).click();
    await expect(page.getByRole('button', { name: 'Upload PGN', exact: true })).toBeFocused();
    await expect(page.getByLabel('Lichess username')).toHaveValue(manifest.lichess.hero);
  });
});

test.describe('Lichess game export unreachable', () => {
  test.use({ mockOptions: { lichess: 'export-unreachable' } });

  test('Practice reports it once, shows no games (not "no mistakes") and leads to the PGN upload', async ({ page, net }) => {
    await watchElements(page, '.toast');
    await onboard(page, { lichess: manifest.lichess.hero });
    await expect(page.getByRole('heading', { level: 1, name: 'Practice', exact: true })).toBeVisible();
    // The failed job's box, in the app's words, as Connect's alert and the notice say it, not the
    // source's "Could not reach lichess.org".
    const failed = page.getByRole('alert').filter({ hasText: 'Couldn’t reach Lichess' });
    await expect(failed).toBeVisible({ timeout: 30_000 });
    await expect(failed).not.toContainText('lichess.org');
    await expect(page.locator('section.job')).toHaveCount(0);
    await expect(page.locator('#task-heading')).toHaveText('No games yet');
    await expect(page.getByText('No recurring mistakes found')).toHaveCount(0);
    // The failed job box says it: the same error is not repeated as a toast, not even for a moment.
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(1);
    expect(await seenElements(page, '.toast')).toEqual([]);
    // One failed export (with its retries); no backfill attempt after a sync that got nothing.
    expect(new Set(net.requests.filter(r => r.includes('/api/games/user/'))).size).toBe(1);
    expect((await dbAll<{ lastAnalysisAt?: number }>(page, 'profiles'))[0]?.lastAnalysisAt).toBeUndefined();

    await failed.getByRole('link', { name: 'Upload PGN instead' }).click();
    const upload = page.locator('#games-pgn');
    const button = upload.getByRole('button', { name: 'Upload PGN', exact: true });
    await expect(button).toBeFocused();
    // Mistakes strips ?games=pgn once it has acted on it (a replace), so either address is fine.
    await expect(page).toHaveURL(/#\/leaks(\?games=pgn)?$/);
    await chooseFile(page, button, fixturePath('upload.pgn'));
    await upload.getByRole('button', { name: 'Import games' }).click();
    await expect(page.locator('.toast')).toContainText(`Imported ${manifest.pgn.count} games`);
    // (The recorder that found no error toast above does see toasts.)
    expect(await seenElements(page, '.toast')).toContainEqual(expect.stringContaining(`Imported ${manifest.pgn.count} games`));
    await expect(button).toBeVisible();
    await waitForAnalysis(page);
    await page.goto('/#/');
    await expect(page.locator('section.drill-task')).toHaveAttribute('data-short-id', /./);
    await expect(failed).toHaveCount(0);
  });

  test('with a second account that works, the error still shows as a toast during the analysis', async ({ page }) => {
    await onboard(page, { lichess: manifest.lichess.hero, chesscom: manifest.chesscom.hero });
    // Chess.com's games are analyzed; Lichess's failure is not the job card's, so it must not be swallowed.
    const toast = page.locator('.toast').filter({ hasText: 'Couldn’t reach Lichess' });
    await expect(toast).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('section.job')).toBeVisible();
    await expect(page.locator('section.job .job-title')).toHaveText(/^(Finding recurring positions|Checking with Stockfish)$/);
  });
});

test.describe('Lichess game export rate-limited', () => {
  test.use({ mockOptions: { lichess: 'export-rate-limited' } });

  test('Practice shows the pause once: the card counts down and its notice is not repeated as a toast', async ({ page, net }) => {
    await watchElements(page, '.toast');
    await onboard(page, { lichess: manifest.lichess.hero });
    await expect(page.getByRole('heading', { level: 1, name: 'Practice', exact: true })).toBeVisible();
    const card = page.locator('section.job');
    await expect(card.locator('.job-title')).toHaveText('Lichess asked us to pause', { timeout: 30_000 });
    await expect(card).toContainText(/Try again in \d/);
    // Nothing runs during the pause, so there is nothing to cancel.
    await expect(card.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
    expect(net.requests.some(r => r.includes('/api/games/user/'))).toBe(true);
    // The store's rate-limit notice says the same thing as the card: dropped, not even shown for a moment.
    await expect(page.locator('.toast')).toHaveCount(0);
    expect(await seenElements(page, '.toast')).toEqual([]);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('on a phone with Games and filters folded, the card there shows nothing, so the pause shows as a toast', async ({ page }) => {
    await onboard(page, { lichess: manifest.lichess.hero });
    await expect(page.locator('section.job .job-title')).toHaveText('Lichess asked us to pause', { timeout: 30_000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/leaks');
    // Nothing is synced yet, so opening the app again syncs again: the pause comes back with the fold closed.
    await page.reload();
    const fold = page.locator('details.setup-fold');
    await expect(fold.locator('.job-title')).toHaveText('Lichess asked us to pause', { timeout: 30_000 });
    await expect(fold.locator('.job-title')).toBeHidden();
    // That card is not on screen, so it does not stand in for the notice (which stays until dismissed).
    const toast = page.locator('.toast').filter({ hasText: 'Lichess asked us to slow down' });
    await expect(toast).toBeVisible();
    // Opened, the fold's card says it, and the toast goes (as on Practice).
    await fold.locator('summary').filter({ hasText: 'Games and filters' }).click();
    await expect(fold.locator('.job-title')).toBeVisible();
    await expect(toast).toHaveCount(0);
  });
});
