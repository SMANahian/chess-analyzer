// Scout: the form while there are no players, and a restored hand-made backup with
// one scouted player and no own profile: the page opens on them, the form in place of the player card,
// the punishment arrow and the prep drill.
import { boardArrows, expect, openApp, test } from './support/app';
import { PUNISHMENT, SCOUT_ID, SCOUT_NAME, scoutBackup } from './support/scout/backup';
import { restoreBackup } from './support/scout/restore';

test.describe('scout', () => {
  test('without players the form shows by default', async ({ page }) => {
    await openApp(page, '#/scout');
    await expect(page.getByRole('heading', { level: 1, name: 'Scout' })).toBeVisible();
    const form = page.getByRole('region', { name: 'Scout a player' });
    await expect(form).toBeVisible();
    await expect(form.getByLabel('Lichess username')).toBeVisible();
    await expect(form.getByLabel('Chess.com username')).toBeVisible();
    await expect(form.getByRole('button', { name: 'Close' })).toHaveCount(0);
  });

  test('a player who isn’t there opens Scout', async ({ page }) => {
    await openApp(page, '#/scout/no-such-player');
    await expect(page).toHaveURL(/#\/scout$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Scout' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Scout a player' })).toBeVisible();
  });

  test('a scouted player without an own profile: the page, the form, the arrow and the prep drill', async ({ page }) => {
    const { file } = scoutBackup(Date.now());
    await restoreBackup(page, file);

    // Scout opens on the player; Scout a player shows the form in place of their card.
    await page.goto('/#/scout');
    await expect(page).toHaveURL(new RegExp(`#/scout/${SCOUT_ID}`));
    const card = page.locator('.player-card');
    await expect(card.locator('.player-name')).toHaveText(SCOUT_NAME);
    await expect(page.getByRole('region', { name: 'Scout a player' })).toHaveCount(0);
    await card.getByRole('button', { name: 'Scout a player', exact: true }).click();
    const form = page.getByRole('region', { name: 'Scout a player' });
    await expect(form).toBeVisible();
    await expect(card).toHaveCount(0);
    await form.getByRole('button', { name: 'Close' }).click();
    await expect(form).toHaveCount(0);
    await expect(page.locator('.player-card .player-add')).toBeFocused();

    // The stored punishment is the best arrow.
    const board = page.locator('.review-workspace .board-wrap .board');
    await expect.poll(() => boardArrows(board)).toContainEqual({ from: PUNISHMENT.slice(0, 2), to: PUNISHMENT.slice(2, 4), brush: 'best' });

    // Prep drill: the trainer with the PREP DRILL badge, under the Scout tab.
    await page.locator('.player-card').getByRole('link', { name: 'Prep drill' }).click();
    await expect(page).toHaveURL(new RegExp(`#/train\\?.*scout=${SCOUT_ID}`));
    await expect(page.locator('section.drill-task .badge').first()).toHaveText(/^prep drill$/i, { timeout: 20_000 });
    await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('link', { name: /^Scout/ })).toHaveAttribute('aria-current', 'page');
  });
});
