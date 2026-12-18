// Scout (spec §4.7, §9.2): the form while there are no players, and a restored hand-made backup with
// one scouted player and no own profile: the list, the report's punishment arrow and the prep drill.
import { boardArrows, expect, openApp, test } from './support/app';
import { PUNISHMENT, SCOUT_ID, SCOUT_NAME, scoutBackup } from './support/scout/backup';
import { restoreBackup } from './support/scout/restore';

test.describe('scout', () => {
  test('without players the form shows by default', async ({ page }) => {
    await openApp(page, '#/scout');
    await expect(page.getByRole('heading', { level: 1, name: 'Scout' })).toBeVisible();
    const form = page.getByRole('region', { name: 'Scout a player' });
    await expect(form).toBeVisible();
    await expect(page.getByRole('button', { name: 'Scout a player', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await expect(form.getByLabel('Lichess username')).toBeVisible();
    await expect(form.getByLabel('Chess.com username')).toBeVisible();
    await expect(form.getByRole('button', { name: 'Close' })).toHaveCount(0);
  });

  test('the report of a player who isn’t there offers only the way back', async ({ page }) => {
    await openApp(page, '#/scout/no-such-player');
    await expect(page.getByRole('heading', { level: 1, name: 'Couldn’t open this report' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to Scout' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  });

  test('a scouted player without an own profile: the list, the report and the prep drill', async ({ page }) => {
    const { file } = scoutBackup(Date.now());
    await restoreBackup(page, file);

    // The list: the player's card; the form waits behind + Scout a player.
    await page.goto('/#/scout');
    await expect(page.locator('.scout-card').filter({ hasText: SCOUT_NAME })).toBeVisible();
    const add = page.getByRole('button', { name: 'Scout a player', exact: true });
    await expect(add).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('region', { name: 'Scout a player' })).toHaveCount(0);
    await add.click();
    const form = page.getByRole('region', { name: 'Scout a player' });
    await expect(form).toBeVisible();
    await expect(add).toHaveAttribute('aria-expanded', 'true');
    await form.getByRole('button', { name: 'Close' }).click();
    await expect(form).toHaveCount(0);
    await expect(add).toBeFocused();

    // The report: the stored punishment is the best arrow.
    await page.getByRole('link', { name: `Review ${SCOUT_NAME}` }).click();
    await expect(page).toHaveURL(new RegExp(`#/scout/${SCOUT_ID}`));
    await expect(page.getByRole('heading', { level: 1, name: SCOUT_NAME })).toBeVisible();
    const board = page.locator('.mistake-board .board');
    await expect.poll(() => boardArrows(board)).toContainEqual({ from: PUNISHMENT.slice(0, 2), to: PUNISHMENT.slice(2, 4), brush: 'best' });

    // Prep drill: the trainer with the PREP DRILL badge, under the Scout tab.
    await page.locator('.setup-actions').getByRole('link', { name: 'Prep drill' }).click();
    await expect(page).toHaveURL(new RegExp(`#/train\\?.*scout=${SCOUT_ID}`));
    await expect(page.locator('section.drill-task .badge').first()).toHaveText(/^prep drill$/i, { timeout: 20_000 });
    await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('link', { name: /^Scout/ })).toHaveAttribute('aria-current', 'page');
  });
});
